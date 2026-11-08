package httpapi

import (
	"bytes"
	"encoding/json"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"strings"

	"comparacel/backend/internal/adminproxy"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"github.com/gin-gonic/gin"
)

func (s *Server) adminServiceRoutes(r *gin.Engine, sessions *identity.Sessions) {
	client, configurationError := adminproxy.New(s.Config.AdminServiceURL, s.Config.AdminServiceToken, sessions.CookieName)
	access := &identity.Authorization{Documents: s.Store, OwnerEmails: s.Config.AdminOwnerEmails}
	handle := func(c *gin.Context) {
		c.Header("X-Robots-Tag", "noindex, nofollow")
		c.Header("X-Frame-Options", "DENY")
		c.Header("Referrer-Policy", "same-origin")
		if !s.Config.AdminEnabled {
			c.Status(404)
			return
		}
		path := strings.TrimPrefix(c.Param("path"), "/")
		permission, allowed := adminproxy.Permission(path)
		if !allowed {
			c.Status(404)
			return
		}
		state, e := sessions.Load(c.Request.Context(), c.Request)
		if e != nil {
			s.failure(c, e)
			return
		}
		if state.User == nil {
			c.JSON(401, gin.H{"error": "Sua sessão expirou. Entre com Google novamente."})
			return
		}
		staff, e := access.Resolve(c.Request.Context(), state.User)
		if e != nil {
			s.failure(c, e)
			return
		}
		if staff.Role == "user" || permission != "" && !staff.Allows(permission) {
			c.JSON(403, gin.H{"message": "Sua conta não tem permissão para este módulo."})
			return
		}
		if c.Request.Method != "GET" && c.Request.Method != "HEAD" {
			if !s.Config.WritesEnabled {
				s.failure(c, &documents.Error{Status: 503, Message: "Writes disabled during migration"})
				return
			}
			origin := c.GetHeader("Origin")
			if origin != "" && origin != s.Config.PublicOrigin && origin != s.Config.FrontendOrigin && origin != s.Config.AdminManagementOrigin {
				c.JSON(419, gin.H{"message": "CSRF token mismatch."})
				return
			}
			if !sessions.CSRF(c.Request, state) {
				c.JSON(419, gin.H{"message": "CSRF token mismatch."})
				return
			}
		}
		if s.Config.AdminNativeCategories && path == "categories" && c.Request.Method == http.MethodPost {
			s.nativeAdminCategories(c, staff, state.User)
			return
		}
		if s.Config.AdminNativeProducts && s.nativeAdminProducts(c, path, staff, state.User) {
			return
		}
		if configurationError != nil {
			s.failure(c, &documents.Error{Status: 503, Message: "Serviço administrativo não configurado."})
			return
		}
		body, contentType, e := adminServiceBody(c, path)
		if e != nil {
			s.failure(c, e)
			return
		}
		response, e := client.Do(c.Request.Context(), c.Request, "/api/admin/"+path, c.Request.URL.RawQuery, contentType, bytes.NewReader(body))
		if e != nil {
			c.JSON(422, gin.H{"message": "O serviço está indisponível. Aguarde e tente novamente; não foi possível confirmar a gravação.", "errors": gin.H{"operation": []string{"O serviço está indisponível. Aguarde e tente novamente; não foi possível confirmar a gravação."}}})
			return
		}
		defer response.Body.Close()
		// Buffer before sending status so an interrupted upstream never looks like a
		// successful, truncated JSON response. No upstream body is logged.
		raw, e := io.ReadAll(io.LimitReader(response.Body, 32<<20+1))
		if e != nil || len(raw) > 32<<20 {
			s.failure(c, &documents.Error{Status: 502, Message: "Invalid administrative response"})
			return
		}
		c.Data(response.StatusCode, "application/json; charset=utf-8", raw)
	}
	get(r, "/painel/servicos/*path", handle)
	for _, method := range []string{"POST", "PATCH", "PUT", "DELETE"} {
		r.Handle(method, "/painel/servicos/*path", handle)
	}
}

func adminServiceBody(c *gin.Context, path string) ([]byte, string, error) {
	invalid := func(status int, message string) ([]byte, string, error) {
		return nil, "", &documents.Error{Status: status, Message: message}
	}
	if c.Request.ContentLength > 6100000 {
		return invalid(413, "Content Too Large")
	}
	if c.Request.Method == "GET" || c.Request.Method == "HEAD" {
		return nil, "", nil
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 6100000)
	if path == "upload" {
		if e := c.Request.ParseMultipartForm(6100000); e != nil {
			return invalid(422, "Invalid image")
		}
		if c.Request.MultipartForm != nil {
			defer c.Request.MultipartForm.RemoveAll()
		}
		file, _, e := c.Request.FormFile("image")
		if e != nil {
			return invalid(422, "Invalid image")
		}
		defer file.Close()
		raw, e := io.ReadAll(io.LimitReader(file, 5120*1024+1))
		if e != nil || len(raw) > 5120*1024 {
			return invalid(422, "Invalid image")
		}
		kind := http.DetectContentType(raw)
		extension := map[string]string{"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}[kind]
		if extension == "" {
			return invalid(422, "Invalid image")
		}
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		// A generated basename avoids forwarding client-controlled paths or headers.
		header := make(textproto.MIMEHeader)
		header.Set("Content-Disposition", `form-data; name="image"; filename="upload.`+extension+`"`)
		header.Set("Content-Type", kind)
		part, e := writer.CreatePart(header)
		if e != nil {
			return nil, "", e
		}
		if _, e = part.Write(raw); e != nil {
			return nil, "", e
		}
		if e = writer.Close(); e != nil {
			return nil, "", e
		}
		return body.Bytes(), writer.FormDataContentType(), nil
	}
	kind, _, e := mime.ParseMediaType(c.GetHeader("Content-Type"))
	if e != nil || kind != "application/json" {
		return invalid(415, "Unsupported Media Type")
	}
	raw, e := io.ReadAll(io.LimitReader(c.Request.Body, 400001))
	if e != nil || len(raw) > 400000 {
		return invalid(413, "Content Too Large")
	}
	var value any
	if e = documents.DecodeJSON(raw, &value); e != nil {
		return invalid(400, "Invalid JSON")
	}
	// Laravel passes decoded JSON data to the existing integration service.
	if _, ok := value.(map[string]any); !ok {
		if _, ok = value.([]any); !ok {
			return invalid(400, "Invalid JSON")
		}
	}
	normalized, e := json.Marshal(value)
	return normalized, "application/json", e
}
