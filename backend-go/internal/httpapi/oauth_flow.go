package httpapi

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"

	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"github.com/gin-gonic/gin"
)

// Both public JSON login and the management HTML callback use this flow. State
// is consumed with session CAS before any external request or account mutation.
type oauthResult struct {
	State          *identity.Session
	Native         bool
	BrowserNonce   string
	Status         int
	Field, Message string
	Err            error
}

func (s *Server) beginOAuth(c *gin.Context, sessions *identity.Sessions, provider identity.OAuthProvider, state *identity.Session) (string, error) {
	nonce, e := identity.RandomString()
	if e != nil {
		return "", e
	}
	var random [64]byte
	if _, e = rand.Read(random[:]); e != nil {
		return "", e
	}
	proof := base64.RawURLEncoding.EncodeToString(random[:])
	state.Data["state"] = nonce
	state.Data["code_verifier"] = proof
	state.Data["google_login_started_at"] = s.Store.Now().Unix()
	if e = sessions.Save(c.Request.Context(), c.Writer, c.Request, state, true); e != nil {
		return "", e
	}
	return provider.Authorization(nonce, proof), nil
}

func (s *Server) completeOAuth(c *gin.Context, sessions *identity.Sessions, users *identity.Service, provider identity.OAuthProvider) oauthResult {
	out := oauthResult{Status: 200}
	state, e := sessions.Load(c.Request.Context(), c.Request)
	if e != nil {
		out.Err = e
		return out
	}
	out.State = state
	out.Native, _ = state.Data["admin_mvc_login"].(bool)
	out.BrowserNonce, _ = state.Data["admin_mvc_handoff"].(string)
	started, number := state.Data["google_login_started_at"].(json.Number)
	at, e := started.Int64()
	expected, _ := state.Data["state"].(string)
	proof, _ := state.Data["code_verifier"].(string)
	for _, key := range []string{"google_login_started_at", "state", "code_verifier", "admin_mvc_login", "admin_mvc_handoff"} {
		delete(state.Data, key)
	}
	if err := sessions.Save(c.Request.Context(), c.Writer, c.Request, state, false); err != nil {
		out.Err = err
		return out
	}
	fail := func(status int, field, message string) oauthResult {
		out.Status = status
		out.Field = field
		out.Message = message
		return out
	}
	if !number || e != nil || s.Store.Now().Unix()-at < 0 || s.Store.Now().Unix()-at > 600 {
		return fail(401, "message", "Login expirado.")
	}
	if _, cancelled := c.GetQuery("error"); cancelled {
		return fail(401, "error", "O login foi cancelado.")
	}
	if actual := c.Query("state"); expected == "" || actual == "" || !secureString(expected, actual) || proof == "" {
		return fail(401, "error", "Login inválido ou expirado. Tente novamente.")
	}
	verified, e := provider.Exchange(c.Request.Context(), c.Query("code"), proof)
	if e != nil {
		if errors.Is(e, identity.ErrIdentity) {
			return fail(401, "error", "Login inválido ou expirado. Tente novamente.")
		}
		return fail(503, "error", "A confirmação do Google está indisponível. Tente novamente.")
	}
	user, e := users.Resolve(c.Request.Context(), verified, true, s.Store.Now())
	if e != nil {
		out.Err = e
		return out
	}
	state.User = &user
	if e = sessions.Save(c.Request.Context(), c.Writer, c.Request, state, true); e != nil {
		out.Err = e
	}
	return out
}

func (s *Server) oauthConfigured(c *gin.Context) bool {
	if !s.Config.WritesEnabled {
		s.failure(c, &documents.Error{Status: 503, Message: "Writes disabled during migration"})
		return false
	}
	if s.Config.GoogleClientID == "" || s.Config.GoogleClientSecret == "" || s.Config.GoogleRedirect == "" {
		s.failure(c, &documents.Error{Status: http.StatusServiceUnavailable, Message: "Login Google não configurado."})
		return false
	}
	return true
}
