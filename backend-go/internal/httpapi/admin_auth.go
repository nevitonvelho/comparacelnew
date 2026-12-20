package httpapi

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"net/http"
	"net/url"
	"regexp"
	"strings"

	"comparacel/backend/internal/adminui"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"github.com/gin-gonic/gin"
)

var handoffNonce = regexp.MustCompile(`^[a-f0-9]{64}$`)

// sharedDomain is the public site's host when the panel is one of its subdomains.
func sharedDomain(site, management string) string {
	a, e := url.Parse(site)
	b, f := url.Parse(management)
	if e != nil || f != nil || a.Hostname() == "" || !strings.HasSuffix(b.Hostname(), "."+a.Hostname()) {
		return ""
	}
	return a.Hostname()
}

func adminHeaders(c *gin.Context) {
	c.Header("Cache-Control", "no-store, private")
	c.Header("X-Robots-Tag", "noindex, nofollow")
	c.Header("X-Frame-Options", "DENY")
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Referrer-Policy", "same-origin")
	c.Header("Content-Security-Policy", "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' https: data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'")
}

func hostMatches(request *http.Request, origin string) bool {
	u, e := url.Parse(origin)
	if e != nil || u.Hostname() == "" {
		return false
	}
	actual, e := url.Parse("http://" + request.Host)
	return e == nil && strings.EqualFold(u.Hostname(), actual.Hostname())
}

func (s *Server) adminAuthRoutes(r *gin.Engine, sessions *identity.Sessions, users *identity.Service, provider identity.OAuthProvider) {
	access := &identity.Authorization{Documents: s.Store, OwnerEmails: s.Config.AdminOwnerEmails}
	handoff := &identity.Handoff{Documents: s.Store, Users: users, Access: access, ManagementOrigin: s.Config.AdminManagementOrigin}
	enabled := func(c *gin.Context) {
		adminHeaders(c)
		if !s.Config.AdminEnabled {
			c.AbortWithStatus(404)
			return
		}
		c.Next()
	}
	writable := func(c *gin.Context) bool {
		if !s.Config.WritesEnabled {
			s.failure(c, &documents.Error{Status: 503, Message: "Writes disabled during migration"})
			return false
		}
		return true
	}
	load := func(c *gin.Context) *identity.Session {
		state, e := sessions.Load(c.Request.Context(), c.Request)
		if e != nil {
			s.failure(c, e)
			return nil
		}
		return state
	}
	save := func(c *gin.Context, state *identity.Session, rotate bool) bool {
		if e := sessions.Save(c.Request.Context(), c.Writer, c.Request, state, rotate); e != nil {
			s.failure(c, e)
			return false
		}
		return true
	}
	get(r, "/painel/entrar", enabled, func(c *gin.Context) {
		state := load(c)
		if state == nil {
			return
		}
		if state.User != nil {
			c.Redirect(302, "/painel")
			return
		}
		// Someone already signed in on the public site enters without a second
		// login. Only for page visits (the panel also fetches pages by script),
		// and once per visit.
		if s.Config.WritesEnabled && c.Query("manual") == "" && c.GetHeader("Sec-Fetch-Mode") == "navigate" && hostMatches(c.Request, s.Config.AdminManagementOrigin) && !hostMatches(c.Request, s.Config.FrontendOrigin) {
			c.Redirect(302, "/painel/google?auto=1")
			return
		}
		if !writable(c) || !save(c, state, false) {
			return
		}
		token, _ := state.Data["_token"].(string)
		var out bytes.Buffer
		if e := adminui.RenderLogin(&out, s.Config.FrontendOrigin, token); e != nil {
			s.failure(c, e)
			return
		}
		c.Data(200, "text/html; charset=utf-8", out.Bytes())
	})
	get(r, "/painel/google", enabled, s.authLimit(), func(c *gin.Context) {
		if !writable(c) {
			return
		}
		state := load(c)
		if state == nil {
			return
		}
		if !hostMatches(c.Request, s.Config.FrontendOrigin) {
			var random [32]byte
			if _, e := rand.Read(random[:]); e != nil {
				s.failure(c, e)
				return
			}
			nonce := hex.EncodeToString(random[:])
			state.Data["admin_browser_nonce"] = nonce
			if !save(c, state, false) {
				return
			}
			target := s.Config.FrontendOrigin + "/painel/google?handoff=" + nonce
			if c.Query("auto") == "1" {
				target += "&auto=1"
			}
			c.Redirect(302, target)
			return
		}
		nonce := c.Query("handoff")
		if nonce != "" && !handoffNonce.MatchString(nonce) {
			s.failure(c, &documents.Error{Status: 422, Message: "Invalid handoff"})
			return
		}
		// The ticket only works in the browser that holds the nonce, on the
		// management host, and Consume checks the account's access again.
		if nonce != "" {
			staff, e := access.Resolve(c.Request.Context(), state.User)
			if e != nil {
				s.failure(c, e)
				return
			}
			if staff.Role != "user" {
				ticket, e := handoff.Issue(c.Request.Context(), *state.User, nonce)
				if e != nil {
					s.failure(c, e)
					return
				}
				c.Header("Referrer-Policy", "no-referrer")
				c.Redirect(302, s.Config.AdminManagementOrigin+"/painel/retorno?ticket="+ticket)
				return
			}
			if c.Query("auto") == "1" {
				c.Redirect(302, s.Config.AdminManagementOrigin+"/painel/entrar?manual=1")
				return
			}
		}
		if !s.oauthConfigured(c) {
			return
		}
		state.Data["admin_mvc_login"] = true
		state.Data["admin_mvc_handoff"] = nonce
		target, e := s.beginOAuth(c, sessions, provider, state)
		if e != nil {
			s.failure(c, e)
			return
		}
		c.Redirect(302, target)
	})
	get(r, "/api/auth/google/callback", s.authLimit(), func(c *gin.Context) {
		if !writable(c) {
			return
		}
		result := s.completeOAuth(c, sessions, users, provider)
		ok := result.Err == nil && result.Status == 200
		if ok && result.Native && result.BrowserNonce != "" {
			ticket, e := handoff.Issue(c.Request.Context(), *result.State.User, result.BrowserNonce)
			if e != nil {
				s.failure(c, e)
				return
			}
			c.Header("Referrer-Policy", "no-referrer")
			c.Redirect(302, s.Config.AdminManagementOrigin+"/painel/retorno?ticket="+ticket)
			return
		}
		var random [24]byte
		if _, e := rand.Read(random[:]); e != nil {
			s.failure(c, e)
			return
		}
		nonce := base64.StdEncoding.EncodeToString(random[:])
		adminHeaders(c)
		c.Header("Referrer-Policy", "no-referrer")
		c.Header("Content-Security-Policy", "default-src 'none'; script-src 'nonce-"+nonce+"'; base-uri 'none'; frame-ancestors 'none'")
		var out bytes.Buffer
		if e := adminui.RenderCallback(&out, s.Config.FrontendOrigin, nonce, ok, result.Native); e != nil {
			s.failure(c, e)
			return
		}
		c.Data(200, "text/html; charset=utf-8", out.Bytes())
	})
	get(r, "/painel/retorno", enabled, s.authLimit(), func(c *gin.Context) {
		if !writable(c) {
			return
		}
		c.Header("Referrer-Policy", "no-referrer")
		if !hostMatches(c.Request, s.Config.AdminManagementOrigin) {
			c.Status(401)
			return
		}
		state := load(c)
		if state == nil {
			return
		}
		nonce, _ := state.Data["admin_browser_nonce"].(string)
		delete(state.Data, "admin_browser_nonce")
		if !save(c, state, false) {
			return
		}
		user, e := handoff.Consume(c.Request.Context(), c.Query("ticket"), nonce)
		if e != nil {
			s.failure(c, e)
			return
		}
		state.User = &user
		if !save(c, state, true) {
			return
		}
		c.Redirect(302, "/painel")
	})
	r.POST("/painel/sair", enabled, func(c *gin.Context) {
		if !writable(c) {
			return
		}
		state := load(c)
		if state == nil {
			return
		}
		staff, e := access.Resolve(c.Request.Context(), state.User)
		if e != nil {
			s.failure(c, e)
			return
		}
		if staff.Role == "user" {
			c.Status(403)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 65536)
		if strings.HasPrefix(c.GetHeader("Content-Type"), "application/x-www-form-urlencoded") && c.GetHeader("X-CSRF-TOKEN") == "" {
			if e = c.Request.ParseForm(); e != nil {
				c.Status(413)
				return
			}
			c.Request.Header.Set("X-CSRF-TOKEN", c.Request.PostForm.Get("_token"))
		}
		origin := c.GetHeader("Origin")
		if origin != "" && origin != s.Config.FrontendOrigin && origin != s.Config.AdminManagementOrigin && origin != s.Config.PublicOrigin || !sessions.CSRF(c.Request, state) {
			c.Status(419)
			return
		}
		if e = sessions.Logout(c.Request.Context(), c.Writer, c.Request, state); e != nil {
			s.failure(c, e)
			return
		}
		// The site session in this browser ended too. "manual" also keeps the
		// form's redirect on this host, as the CSP form-action requires.
		c.Redirect(302, "/painel/entrar?manual=1")
	})
	for _, asset := range []string{"inter-ui.woff2", "manrope-ui.woff2", "logo-escuro.svg", "logo-claro.svg", "icone.svg"} {
		get(r, "/painel/assets/"+asset, enabled, func(c *gin.Context) {
			raw, e := adminui.Assets.ReadFile("assets/" + asset)
			if e != nil {
				c.Status(404)
				return
			}
			kind := http.DetectContentType(raw)
			if strings.HasSuffix(asset, ".svg") {
				kind = "image/svg+xml"
			}
			if strings.HasSuffix(asset, ".woff2") {
				kind = "font/woff2"
			}
			c.Header("Cache-Control", "public, max-age=86400")
			c.Data(200, kind, raw)
		})
	}
}
