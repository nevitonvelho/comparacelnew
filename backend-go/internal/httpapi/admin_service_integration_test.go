//go:build integration

package httpapi

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"comparacel/backend/internal/config"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"comparacel/backend/internal/testsupport"
)

func TestAdminGatewaySessionPermissionsCSRFWritesAndUpstream(t *testing.T) {
	pool := testsupport.Database(t)
	ctx := context.Background()
	now := time.Now().UTC()
	users := &identity.Service{Pool: pool}
	user, e := users.Resolve(ctx, identity.GoogleIdentity{UID: "staff", Subject: "google-staff", Email: "staff@example.test"}, false, now)
	if e != nil {
		t.Fatal(e)
	}
	store := documents.New(pool, "test")
	store.Now = func() time.Time { return now }
	if e = store.Commit(ctx, []documents.Write{{Path: "adminUserAccess/staff", Operation: "create", Data: map[string]any{"role": "employee", "permissions": []any{"products.view", "import.manage"}}}}, nil); e != nil {
		t.Fatal(e)
	}
	cipher, _ := identity.NewCookieCipher("base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
	sessions := &identity.Sessions{Users: users, Cipher: cipher, CookieName: "session", Secure: true, Lifetime: time.Hour, Now: store.Now}
	state := &identity.Session{User: &user, Data: map[string]any{"_token": "fixture-csrf"}}
	login := httptest.NewRecorder()
	if e = sessions.Save(ctx, login, httptest.NewRequest("GET", "https://api.example.test/", nil), state, true); e != nil {
		t.Fatal(e)
	}
	cookie := login.Result().Cookies()[0]
	calls := 0
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Path != "/api/admin/products/phone" || r.Header.Get("X-Admin-Service") != "Bearer "+strings.Repeat("x", 40) {
			t.Error("upstream contract differs")
		}
		w.WriteHeader(409)
		io.WriteString(w, `{"error":"revision changed"}`)
	}))
	defer upstream.Close()
	settings := config.Config{ServiceToken: strings.Repeat("s", 40), WritesEnabled: true, OperationTimeout: time.Second, PublicOrigin: "https://api.example.test", FrontendOrigin: "https://example.test", LaravelKey: "base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", SessionCookie: "session", SessionSecure: true, SessionLifetime: time.Hour, AdminManagementOrigin: "https://management.example.test", AdminEnabled: true, AdminServiceURL: upstream.URL, AdminServiceToken: strings.Repeat("x", 40)}
	router := New(settings, store, nil, slog.New(slog.NewTextHandler(io.Discard, nil))).Router()
	request := func(method, path, csrf, origin string, authenticated bool) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "https://api.example.test"+path, strings.NewReader(`{"name":"phone"}`))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-CSRF-TOKEN", csrf)
		r.Header.Set("Origin", origin)
		if authenticated {
			r.AddCookie(cookie)
		}
		out := httptest.NewRecorder()
		router.ServeHTTP(out, r)
		return out
	}
	for _, path := range []string{"/painel/produtos", "/painel/importar", "/painel/integracoes"} {
		out := request("GET", path, "", "", true)
		if out.Code != 200 {
			t.Fatalf("employee page %s: %d %s", path, out.Code, out.Body.String())
		}
		if strings.Contains(out.Body.String(), `href="/painel/usuarios"`) || strings.Contains(out.Body.String(), `href="/painel/seo"`) {
			t.Fatal("navigation exposes modules outside employee permissions")
		}
	}
	for _, path := range []string{"/painel/usuarios", "/painel/seo", "/painel/blog/novo", "/painel/produtos/novo"} {
		if out := request("GET", path, "", "", true); out.Code != 403 {
			t.Fatalf("employee accessed forbidden page %s: %d", path, out.Code)
		}
	}
	for _, test := range []struct {
		method, path, csrf, origin string
		auth                       bool
		status                     int
	}{
		{"GET", "/painel/servicos/products/phone", "", "", false, 401},
		{"GET", "/painel/servicos/users", "", "", true, 403},
		{"POST", "/painel/servicos/products/phone", "", "", true, 419},
		{"POST", "/painel/servicos/products/phone", "fixture-csrf", "https://evil.invalid", true, 419},
		{"GET", "/painel/servicos/seo/oauth/callback", "", "", true, 404},
		{"PATCH", "/painel/servicos/products/phone", "fixture-csrf", "https://api.example.test", true, 409},
		{"PATCH", "/painel/servicos/products/phone", "fixture-csrf", "https://management.example.test", true, 409},
	} {
		out := request(test.method, test.path, test.csrf, test.origin, test.auth)
		if out.Code != test.status {
			t.Fatalf("%s %s: expected %d got %d", test.method, test.path, test.status, out.Code)
		}
		if out.Header().Get("X-Robots-Tag") != "noindex, nofollow" {
			t.Fatal("admin robots policy missing")
		}
	}
	if calls != 2 {
		t.Fatal("unauthorized request reached upstream")
	}
	settings.WritesEnabled = false
	router = New(settings, store, nil, slog.New(slog.NewTextHandler(io.Discard, nil))).Router()
	if out := request("PATCH", "/painel/servicos/products/phone", "fixture-csrf", "", true); out.Code != 503 || calls != 2 {
		t.Fatal("read-only gate failed")
	}
	settings.AdminEnabled = false
	router = New(settings, store, nil, slog.New(slog.NewTextHandler(io.Discard, nil))).Router()
	if out := request("GET", "/painel/servicos/products/phone", "", "", true); out.Code != 404 || calls != 2 {
		t.Fatal("disabled admin exposed")
	}
}
