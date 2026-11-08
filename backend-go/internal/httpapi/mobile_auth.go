package httpapi

import (
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"errors"
	"github.com/gin-gonic/gin"
	"net/http"
)

// authMobile is reachable only through the service-authenticated internal router.
// It verifies the Firebase proof but resolves by the verified Google subject,
// exactly like browser OAuth. A newly issued Firebase UID must not fork a site account.
func (s *Server) authMobile(c *gin.Context) {
	if !s.Config.WritesEnabled {
		s.failure(c, &documents.Error{Status: 503, Message: "Writes disabled during migration"})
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
		c.JSON(400, gin.H{"error": "Invalid identity proof"})
		return
	}
	verifier := s.IdentityVerifier
	if verifier == nil {
		client := &http.Client{Timeout: s.Config.OperationTimeout, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
		verifier = &identity.Verifier{Project: s.Config.FirebaseProject, Now: s.Store.Now, Keys: &identity.Certificates{Client: client, Now: s.Store.Now}}
	}
	verified, e := verifier.Verify(c.Request.Context(), input.IDToken)
	if e != nil || verified.Subject == "" {
		if errors.Is(e, identity.ErrProvider) {
			c.JSON(503, gin.H{"error": "Google identity provider unavailable"})
		} else {
			c.JSON(401, gin.H{"error": "Verified Google identity required"})
		}
		return
	}
	users := &identity.Service{Pool: s.Store.Pool}
	user, e := users.Resolve(c.Request.Context(), verified, true, s.Store.Now())
	if e != nil {
		s.failure(c, e)
		return
	}
	c.JSON(200, gin.H{"user": user.Account})
}
