//go:build integration

package httpapi

import (
	"bytes"
	"comparacel/backend/internal/config"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"comparacel/backend/internal/testsupport"
	"context"
	"encoding/json"
	"github.com/gin-gonic/gin"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestMobileIdentityPreservesTheBrowserOAuthAccount(t *testing.T) {
	pool := testsupport.Database(t)
	now := time.Now().UTC()
	users := &identity.Service{Pool: pool}
	google := identity.GoogleIdentity{Subject: "mobile-google-subject", Email: "mobile@example.test"}
	canonical, e := users.Resolve(context.Background(), google, true, now)
	if e != nil {
		t.Fatal(e)
	}
	google.UID = "different-firebase-uid"
	store := documents.New(pool, "test")
	store.Now = func() time.Time { return now }
	server := &Server{Config: config.Config{WritesEnabled: true}, Store: store, IdentityVerifier: &mobileFixtureVerifier{value: google}}
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.POST("/", server.authMobile)
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/", bytes.NewBufferString(`{"idToken":"proof"}`))
	request.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(recorder, request)
	if recorder.Code != 200 {
		t.Fatalf("got %d: %s", recorder.Code, recorder.Body.String())
	}
	var payload struct {
		User identity.Account `json:"user"`
	}
	if e = json.Unmarshal(recorder.Body.Bytes(), &payload); e != nil {
		t.Fatal(e)
	}
	if payload.User.UID == nil || canonical.Account.UID == nil || *payload.User.UID != *canonical.Account.UID {
		t.Fatal("native login forked the browser identity")
	}
	var count int
	if e = pool.QueryRow(context.Background(), "SELECT count(*) FROM users WHERE google_subject=$1", google.Subject).Scan(&count); e != nil || count != 1 {
		t.Fatal("duplicate account", count, e)
	}
}
