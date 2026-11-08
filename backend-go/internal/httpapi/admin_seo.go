package httpapi

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strings"

	"comparacel/backend/internal/adminproxy"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"github.com/gin-gonic/gin"
)

func (s *Server) adminSEORoutes(r *gin.Engine, sessions *identity.Sessions) {
	client, configurationError := adminproxy.New(s.Config.AdminServiceURL, s.Config.AdminServiceToken, sessions.CookieName)
	configured := func(c *gin.Context) bool {
		if !s.Config.WritesEnabled || configurationError != nil {
			s.failure(c, &documents.Error{Status: 503, Message: "Serviço administrativo não configurado ou gravações desativadas."})
			return false
		}
		return true
	}
	get(r, "/painel/seo/conectar", s.adminGuard(sessions, "users.manage"), func(c *gin.Context) {
		if !configured(c) {
			return
		}
		request := c.Request.Clone(c.Request.Context())
		request.Method = "POST"
		response, e := client.Do(c.Request.Context(), request, "/api/admin/seo/oauth", "", "application/json", bytes.NewBufferString("[]"))
		if e != nil {
			s.failure(c, &documents.Error{Status: 503, Message: "Não foi possível iniciar a autorização do Search Console."})
			return
		}
		defer response.Body.Close()
		if response.StatusCode < 200 || response.StatusCode >= 300 {
			s.failure(c, &documents.Error{Status: 503, Message: "Não foi possível iniciar a autorização do Search Console."})
			return
		}
		raw, e := io.ReadAll(io.LimitReader(response.Body, 65537))
		var payload struct {
			URL string `json:"url"`
		}
		if e != nil || len(raw) > 65536 || json.Unmarshal(raw, &payload) != nil {
			c.Status(502)
			return
		}
		target, e := url.Parse(payload.URL)
		if e != nil || target.Scheme != "https" || target.Hostname() != "accounts.google.com" || target.User != nil {
			c.Status(502)
			return
		}
		for _, cookie := range response.Cookies() {
			if cookie.Name == "comparacel_search_oauth" {
				http.SetCookie(c.Writer, cookie)
			}
		}
		c.Redirect(302, payload.URL)
	})
	get(r, "/api/admin/seo/oauth/callback", s.authLimit(), func(c *gin.Context) {
		adminHeaders(c)
		c.Header("Referrer-Policy", "no-referrer")
		if !configured(c) {
			return
		}
		query := url.Values{}
		for _, key := range []string{"code", "state", "error"} {
			if value, ok := c.GetQuery(key); ok {
				if len(value) > 16000 {
					c.Status(422)
					return
				}
				query.Set(key, value)
			}
		}
		response, e := client.Do(c.Request.Context(), c.Request, "/api/admin/seo/oauth/callback", query.Encode(), "", nil)
		if e != nil {
			s.failure(c, &documents.Error{Status: 503, Message: "O serviço está indisponível."})
			return
		}
		defer response.Body.Close()
		status := "failed"
		if location, e := url.Parse(response.Header.Get("Location")); e == nil {
			if value := location.Query().Get("search-console"); value != "" && len(value) <= 100 {
				status = value
			}
		}
		http.SetCookie(c.Writer, &http.Cookie{Name: "comparacel_search_oauth", Value: "", Path: "/api/admin/seo/oauth", MaxAge: -1, Secure: true, HttpOnly: true, SameSite: http.SameSiteLaxMode})
		c.Redirect(302, strings.TrimRight(s.Config.AdminManagementOrigin, "/")+"/painel/seo?search-console="+url.QueryEscape(status))
	})
}
