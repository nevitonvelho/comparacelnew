package httpapi

import (
	"bytes"
	"comparacel/backend/internal/config"
	"comparacel/backend/internal/identity"
	"context"
	"github.com/gin-gonic/gin"
	"net/http"
	"net/http/httptest"
	"testing"
)

type mobileFixtureVerifier struct {
	value identity.GoogleIdentity
	err   error
	calls int
}

func (v *mobileFixtureVerifier) Verify(context.Context, string) (identity.GoogleIdentity, error) {
	v.calls++
	return v.value, v.err
}
func TestMobileIdentityRejectsUnverifiedAndSubjectlessProofs(t *testing.T) {
	for _, row := range []struct {
		name, token string
		value       identity.GoogleIdentity
		err         error
		status      int
	}{
		{"empty", "", identity.GoogleIdentity{}, nil, 400},
		{"invalid", "proof", identity.GoogleIdentity{}, identity.ErrIdentity, 401},
		{"unavailable", "proof", identity.GoogleIdentity{}, identity.ErrProvider, 503},
		{"noGoogleSubject", "proof", identity.GoogleIdentity{UID: "firebase-only", Email: "a@example.test"}, nil, 401},
	} {
		t.Run(row.name, func(t *testing.T) {
			gin.SetMode(gin.TestMode)
			verifier := &mobileFixtureVerifier{value: row.value, err: row.err}
			server := &Server{Config: config.Config{WritesEnabled: true}, IdentityVerifier: verifier}
			router := gin.New()
			router.POST("/", server.authMobile)
			recorder := httptest.NewRecorder()
			body := []byte(`{"idToken":"` + row.token + `"}`)
			request := httptest.NewRequest(http.MethodPost, "/", bytes.NewReader(body))
			request.Header.Set("Content-Type", "application/json")
			router.ServeHTTP(recorder, request)
			if recorder.Code != row.status {
				t.Fatalf("got %d: %s", recorder.Code, recorder.Body.String())
			}
		})
	}
}
