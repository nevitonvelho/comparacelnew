package httpapi

import (
	"crypto/hmac"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"github.com/gin-gonic/gin"
)

func secureString(a, b string) bool { return hmac.Equal([]byte(a), []byte(b)) }

func profile(user *identity.User) any {
	if user == nil {
		return nil
	}
	a := user.Account
	return gin.H{"uid": a.UID, "displayName": a.DisplayName, "email": a.Email, "photoURL": a.PhotoURL}
}

func (s *Server) authUsers(c *gin.Context) {
	var input struct {
		UID       *string         `json:"uid"`
		PageToken json.RawMessage `json:"pageToken"`
	}
	if e := decode(c, &input); e != nil {
		s.failure(c, e)
		return
	}
	users := &identity.Service{Pool: s.Store.Pool}
	if input.UID != nil {
		if *input.UID == "" || len(*input.UID) > 128 {
			s.failure(c, &documents.Error{Status: 422, Message: "Invalid uid"})
			return
		}
		user, e := users.ByUID(c.Request.Context(), *input.UID)
		if identity.NotFound(e) {
			s.failure(c, &documents.Error{Status: 404, Message: "No query results for model [App\\Models\\User]."})
			return
		}
		if e != nil {
			s.failure(c, e)
			return
		}
		c.JSON(200, gin.H{"user": user.Account})
		return
	}
	offset := int64(0)
	if len(input.PageToken) > 0 && string(input.PageToken) != "null" {
		value := strings.Trim(string(input.PageToken), `"`)
		n, e := strconv.ParseInt(value, 10, 32)
		if e != nil || n < 0 || n > 100000000 {
			s.failure(c, &documents.Error{Status: 422, Message: "Invalid pageToken"})
			return
		}
		offset = n
	}
	page, e := users.List(c.Request.Context(), int32(offset))
	if e != nil {
		s.failure(c, e)
		return
	}
	c.JSON(200, page)
}

func (s *Server) authRoutes(r *gin.Engine) {
	users := &identity.Service{Pool: s.Store.Pool}
	keys := append([]string{s.Config.LaravelKey}, strings.Split(s.Config.LaravelPreviousKeys, ",")...)
	cipher, e := identity.NewCookieCipher(keys...)
	unavailable := func(c *gin.Context) {
		s.failure(c, &documents.Error{Status: 503, Message: "Authentication configuration required"})
	}
	if e != nil || s.Config.LaravelKey == "" {
		for _, methodPath := range [][2]string{{"GET", "/auth/session"}, {"DELETE", "/auth/session"}, {"GET", "/auth/identity"}, {"POST", "/auth/google"}, {"GET", "/auth/google/redirect"}, {"GET", "/auth/google/callback"}} {
			if methodPath[0] == "GET" {
				get(r, methodPath[1], unavailable)
			} else {
				r.Handle(methodPath[0], methodPath[1], unavailable)
			}
		}
		return
	}
	name := s.Config.SessionCookie
	if name == "" {
		name = "comparacel_backend_session"
	}
	lifetime := s.Config.SessionLifetime
	if lifetime == 0 {
		lifetime = 120 * time.Minute
	}
	sessions := &identity.Sessions{Users: users, Cipher: cipher, CookieName: name, Domain: s.Config.SessionDomain, Secure: s.Config.SessionSecure, Lifetime: lifetime, Now: s.Store.Now, Encrypted: s.Config.SessionEncrypted, BrowserDomain: sharedDomain(s.Config.FrontendOrigin, s.Config.AdminManagementOrigin)}
	s.adminServiceRoutes(r, sessions)
	client := &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	verifier := s.IdentityVerifier
	if verifier == nil {
		verifier = &identity.Verifier{Project: s.Config.FirebaseProject, Now: s.Store.Now, Keys: &identity.Certificates{Client: client, Now: s.Store.Now}}
	}
	provider := s.OAuthProvider
	if provider == nil {
		provider = &identity.OAuth{Client: client, ClientID: s.Config.GoogleClientID, ClientSecret: s.Config.GoogleClientSecret, Redirect: s.Config.GoogleRedirect}
	}
	load := func(c *gin.Context) (*identity.Session, bool) {
		state, e := sessions.Load(c.Request.Context(), c.Request)
		if e != nil {
			s.failure(c, e)
			return nil, false
		}
		return state, true
	}
	save := func(c *gin.Context, state *identity.Session, rotate bool) bool {
		if e := sessions.Save(c.Request.Context(), c.Writer, c.Request, state, rotate); e != nil {
			s.failure(c, e)
			return false
		}
		return true
	}
	writable := func(c *gin.Context) bool {
		if !s.Config.WritesEnabled {
			s.failure(c, &documents.Error{Status: 503, Message: "Writes disabled during migration"})
			return false
		}
		return true
	}
	csrf := func(c *gin.Context, state *identity.Session) bool {
		origin := c.GetHeader("Origin")
		if origin != "" && origin != s.Config.FrontendOrigin && origin != s.Config.PublicOrigin {
			c.JSON(419, gin.H{"message": "CSRF token mismatch."})
			return false
		}
		if !sessions.CSRF(c.Request, state) {
			c.JSON(419, gin.H{"message": "CSRF token mismatch."})
			return false
		}
		return true
	}
	get(r, "/auth/session", func(c *gin.Context) {
		if !writable(c) {
			return
		}
		state, ok := load(c)
		if !ok {
			return
		}
		if state.User != nil && state.User.Account.Disabled {
			if e := sessions.Logout(c.Request.Context(), c.Writer, c.Request, state); e != nil {
				s.failure(c, e)
				return
			}
			c.JSON(403, gin.H{"error": "Esta conta está desativada."})
			return
		}
		if !save(c, state, false) {
			return
		}
		c.JSON(200, gin.H{"user": profile(state.User), "csrfToken": state.Data["_token"]})
	})
	get(r, "/auth/identity", s.authorize(), func(c *gin.Context) {
		state, ok := load(c)
		if !ok {
			return
		}
		if state.User != nil && state.User.Account.Disabled {
			s.failure(c, &documents.Error{Status: 403, Message: ""})
			return
		}
		var account any
		if state.User != nil {
			account = state.User.Account
		}
		c.JSON(200, gin.H{"account": account})
	})
	r.DELETE("/auth/session", func(c *gin.Context) {
		if !writable(c) {
			return
		}
		state, ok := load(c)
		if !ok || !csrf(c, state) {
			return
		}
		if e := sessions.Logout(c.Request.Context(), c.Writer, c.Request, state); e != nil {
			s.failure(c, e)
			return
		}
		c.JSON(200, gin.H{"user": nil})
	})
	r.POST("/auth/google", s.authLimit(), func(c *gin.Context) {
		if !writable(c) {
			return
		}
		state, ok := load(c)
		if !ok || !csrf(c, state) {
			return
		}
		var input struct {
			IDToken string `json:"idToken"`
		}
		if e := decode(c, &input); e != nil {
			s.failure(c, e)
			return
		}
		if input.IDToken == "" || len(input.IDToken) > 16000 {
			s.failure(c, &documents.Error{Status: 422, Message: "Invalid idToken"})
			return
		}
		verified, e := verifier.Verify(c.Request.Context(), input.IDToken)
		if e != nil {
			if errors.Is(e, identity.ErrProvider) {
				c.JSON(503, gin.H{"error": "A confirmação do Google está indisponível. Tente novamente."})
			} else {
				c.JSON(401, gin.H{"error": "Não foi possível confirmar o acesso com Google."})
			}
			return
		}
		user, e := users.Resolve(c.Request.Context(), verified, false, s.Store.Now())
		if e != nil {
			s.failure(c, e)
			return
		}
		state.User = &user
		if !save(c, state, true) {
			return
		}
		c.JSON(200, gin.H{"user": profile(&user)})
	})
	get(r, "/auth/google/redirect", s.authLimit(), func(c *gin.Context) {
		if !s.oauthConfigured(c) {
			return
		}
		state, ok := load(c)
		if !ok {
			return
		}
		delete(state.Data, "admin_mvc_login")
		delete(state.Data, "admin_mvc_handoff")
		target, e := s.beginOAuth(c, sessions, provider, state)
		if e != nil {
			s.failure(c, e)
			return
		}
		c.JSON(200, gin.H{"url": target})
	})
	get(r, "/auth/google/callback", s.authLimit(), func(c *gin.Context) {
		if !writable(c) {
			return
		}
		result := s.completeOAuth(c, sessions, users, provider)
		if result.Err != nil {
			s.failure(c, result.Err)
			return
		}
		if result.Status != 200 {
			c.JSON(result.Status, gin.H{result.Field: result.Message})
			return
		}
		c.JSON(200, gin.H{"user": profile(result.State.User)})
	})
	s.adminAuthRoutes(r, sessions, users, provider)
	s.adminSEORoutes(r, sessions)
	s.adminCatalogRoutes(r, sessions)
	s.adminLegacyProductRoutes(r, sessions)
	s.adminPageRoutes(r, sessions)
	s.adminReviewRoutes(r, sessions)

}

func (s *Server) authLimit() gin.HandlerFunc {
	return func(c *gin.Context) {
		key := "comparacel:auth-rate:" + c.ClientIP() + ":" + strconv.FormatInt(time.Now().Unix()/60, 10)
		n, e := s.Redis.Eval(c.Request.Context(), `local n=redis.call('INCR',KEYS[1]);if n==1 then redis.call('EXPIRE',KEYS[1],61) end;return n`, []string{key}).Int64()
		if e != nil {
			s.failure(c, &documents.Error{Status: 503, Message: "Rate limiter unavailable"})
			c.Abort()
			return
		}
		if n > 20 {
			c.Header("Retry-After", "60")
			c.AbortWithStatusJSON(429, gin.H{"message": "Too Many Attempts."})
			return
		}
		c.Next()
	}
}
