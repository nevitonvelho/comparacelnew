//go:build integration

package httpapi

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"comparacel/backend/internal/config"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"comparacel/backend/internal/testsupport"
	"github.com/redis/go-redis/v9"
)

func TestAdminSearchConsoleRedirectAndCallback(t *testing.T) {
	pool := testsupport.Database(t)
	ctx := context.Background()
	redisURL := os.Getenv("TEST_REDIS_URL")
	parsed, e := url.Parse(redisURL)
	if e != nil || parsed.Hostname() != "127.0.0.1" {
		t.Fatal("TEST_REDIS_URL must point at isolated loopback Redis")
	}
	options, e := redis.ParseURL(redisURL)
	if e != nil {
		t.Fatal(e)
	}
	cache := redis.NewClient(options)
	t.Cleanup(func() { _ = cache.Close() })
	users := &identity.Service{Pool: pool}
	user, e := users.Resolve(ctx, identity.GoogleIdentity{UID: "seo-owner", Subject: "google-seo-owner", Email: "owner@example.test"}, false, time.Now())
	if e != nil {
		t.Fatal(e)
	}
	cipher, _ := identity.NewCookieCipher("base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
	sessions := &identity.Sessions{Users: users, Cipher: cipher, CookieName: "session", Lifetime: time.Hour, Now: time.Now}
	login := httptest.NewRecorder()
	if e = sessions.Save(ctx, login, httptest.NewRequest("GET", "http://127.0.0.1/", nil), &identity.Session{User: &user, Data: map[string]any{"_token": "seo-csrf"}}, true); e != nil {
		t.Fatal(e)
	}
	cookie := login.Result().Cookies()[0]
	token := strings.Repeat("x", 40)
	// Only the gateway protocol is simulated here. Provider exchange, encrypted
	// tokens and state validation remain responsibilities of the TS service.
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Admin-Service") != "Bearer "+token {
			t.Error("service authentication missing")
		}
		if _, e := r.Cookie("unrelated"); e == nil {
			t.Error("unrelated browser cookie forwarded")
		}
		switch r.URL.Path {
		case "/api/admin/seo/oauth":
			if r.Method != "POST" {
				t.Error("start method differs")
			}
			http.SetCookie(w, &http.Cookie{Name: "comparacel_search_oauth", Value: "fixture-state", Path: "/api/admin/seo/oauth", HttpOnly: true, SameSite: http.SameSiteLaxMode})
			http.SetCookie(w, &http.Cookie{Name: "unrelated", Value: "must-not-forward"})
			io.WriteString(w, `{"url":"https://accounts.google.com/o/oauth2/v2/auth?state=fixture-state"}`)
		case "/api/admin/seo/oauth/callback":
			state, e := r.Cookie("comparacel_search_oauth")
			if e != nil || state.Value != "fixture-state" || r.URL.Query().Get("state") != "fixture-state" || r.URL.Query().Get("code") != "fixture-code" || r.URL.Query().Has("unexpected") {
				t.Error("callback cookie/query contract differs")
			}
			// Never trust an upstream redirect's origin: only extract the status.
			w.Header().Set("Location", "https://untrusted.example/painel/seo?search-console=connected")
			w.WriteHeader(302)
		default:
			http.NotFound(w, r)
		}
	}))
	defer upstream.Close()
	backend := httptest.NewUnstartedServer(nil)
	origin := "http://" + backend.Listener.Addr().String()
	api := New(config.Config{ServiceToken: strings.Repeat("s", 40), WritesEnabled: true, OperationTimeout: 5 * time.Second, PublicOrigin: origin, FrontendOrigin: origin, AdminManagementOrigin: origin, LaravelKey: "base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", SessionCookie: "session", SessionLifetime: time.Hour, AdminEnabled: true, AdminOwnerEmails: []string{"owner@example.test"}, AdminServiceURL: upstream.URL, AdminServiceToken: token}, documents.New(pool, "fixture"), cache, slog.New(slog.NewTextHandler(io.Discard, nil)))
	router := api.Router()
	backend.Config.Handler = router
	backend.Start()
	defer backend.Close()
	request := func(path string, cookies ...*http.Cookie) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", origin+path, nil)
		for _, c := range cookies {
			r.AddCookie(c)
		}
		out := httptest.NewRecorder()
		router.ServeHTTP(out, r)
		return out
	}
	start := request("/painel/seo/conectar", cookie)
	if start.Code != 302 || start.Header().Get("Location") != "https://accounts.google.com/o/oauth2/v2/auth?state=fixture-state" {
		t.Fatal("Search Console start redirect differs", start.Code)
	}
	var state *http.Cookie
	for _, c := range start.Result().Cookies() {
		if c.Name == "comparacel_search_oauth" {
			state = c
		}
		if c.Name == "unrelated" {
			t.Fatal("unrelated service cookie forwarded")
		}
	}
	if state == nil || !state.HttpOnly || state.Path != "/api/admin/seo/oauth" {
		t.Fatal("OAuth cookie scope or allowlist differs")
	}
	callback := request("/api/admin/seo/oauth/callback?state=fixture-state&code=fixture-code&unexpected=drop", cookie, state, &http.Cookie{Name: "unrelated", Value: "private"})
	if callback.Code != 302 || callback.Header().Get("Location") != origin+"/painel/seo?search-console=connected" || callback.Header().Get("Referrer-Policy") != "no-referrer" {
		t.Fatal("callback redirect or referrer differs", callback.Code)
	}
	cleared := callback.Result().Cookies()
	if len(cleared) != 1 || cleared[0].MaxAge != -1 || cleared[0].Path != "/api/admin/seo/oauth" {
		t.Fatal("callback must clear scoped OAuth cookie")
	}
	if script := os.Getenv("TEST_ADMIN_BROWSER_SCRIPT"); script != "" {
		browserCtx, cancel := context.WithTimeout(ctx, time.Minute)
		defer cancel()
		browser := exec.CommandContext(browserCtx, "node", filepath.Join(filepath.Dir(script), "seo.mjs"))
		browser.Env = []string{"PATH=" + os.Getenv("PATH"), "HOME=" + os.Getenv("HOME"), "TEST_ADMIN_URL=" + origin, "TEST_ADMIN_COOKIE=" + cookie.Value}
		if output, e := browser.CombinedOutput(); e != nil {
			t.Fatalf("SEO browser flow failed: %v\n%s", e, output)
		}
	}
}
