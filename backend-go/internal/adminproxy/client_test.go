package adminproxy

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestBoundaryCredentialsCookiesAndRedirect(t *testing.T) {
	calls := 0
	service := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Path != "/api/admin/products/model-a" || r.URL.Query().Get("q") != "a b" || r.Header.Get("X-Admin-Service") != "Bearer "+strings.Repeat("s", 40) || r.Header.Get("Authorization") != "" || r.Header.Get("X-User-ID") != "" {
			t.Error("upstream boundary differs")
		}
		cookies := r.Cookies()
		if len(cookies) != 2 || cookies[0].Name != "legacy_session" || cookies[1].Name != "comparacel_search_oauth" {
			t.Error("unexpected cookie forwarded")
		}
		raw, _ := io.ReadAll(r.Body)
		if string(raw) != `{"name":"model"}` {
			t.Error("body differs")
		}
		w.Header().Set("Location", "https://example.invalid/never-follow")
		w.WriteHeader(302)
	}))
	defer service.Close()
	client, e := New(service.URL, strings.Repeat("s", 40), "legacy_session")
	if e != nil {
		t.Fatal(e)
	}
	in := httptest.NewRequest("PATCH", "https://api.example/painel/servicos/products/model-a", nil)
	in.Header.Set("Authorization", "Bearer browser-secret")
	in.Header.Set("X-User-ID", "forged")
	in.AddCookie(&http.Cookie{Name: "legacy_session", Value: "session"})
	in.AddCookie(&http.Cookie{Name: "comparacel_search_oauth", Value: "oauth"})
	in.AddCookie(&http.Cookie{Name: "unrelated_secret", Value: "never-forward"})
	response, e := client.Do(context.Background(), in, "/api/admin/products/model-a", "q=a+b", "application/json", strings.NewReader(`{"name":"model"}`))
	if e != nil {
		t.Fatal(e)
	}
	response.Body.Close()
	if response.StatusCode != 302 || calls != 1 {
		t.Fatal("redirect was followed")
	}
	for _, path := range []string{"/api/admin/products/../users", "/api/admin/products/a?path=/users", "//evil.invalid/api/admin/users", "/api/admin/products/a%2fusers", "/api/admin/unknown"} {
		if _, e = client.Do(context.Background(), in, path, "", "", nil); e == nil {
			t.Fatalf("unsafe path accepted: %s", path)
		}
	}
}

func TestConfigurationAndPermissionBoundary(t *testing.T) {
	for _, origin := range []string{"https://127.0.0.1:3011", "http://localhost:3011", "http://127.0.0.1:3011/private", "http://user:pass@127.0.0.1:3011", "http://127.0.0.1:3011?x=1", "http://169.254.169.254"} {
		if _, e := New(origin, strings.Repeat("x", 40), "session"); e == nil {
			t.Fatalf("invalid origin accepted: %s", origin)
		}
	}
	cases := map[string]string{"products/phone/price": "products.view", "awin/feed": "import.manage", "users": "users.manage", "seo/oauth": "seo.manage", "references": "", "specs-ai": "products.edit"}
	for path, expected := range cases {
		actual, ok := Permission(path)
		if !ok || actual != expected {
			t.Fatalf("permission differs: %s", path)
		}
	}
	if _, ok := Permission("seo/oauth/callback"); ok {
		t.Fatal("OAuth callback exposed through generic proxy")
	}
}
