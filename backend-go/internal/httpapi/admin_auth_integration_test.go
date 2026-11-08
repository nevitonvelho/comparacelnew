//go:build integration

package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"comparacel/backend/internal/config"
)

func TestManagementOAuthHandoffHTMLAndLogout(t *testing.T) {
	router, provider, _ := testAuthSettings(t, func(c *config.Config) {
		c.AdminEnabled = true
		c.AdminManagementOrigin = "https://management.example.test"
		c.AdminOwnerEmails = []string{"oauth@example.test"}
	})
	cookies := map[string]*http.Cookie{}
	// Keep one browser IP throughout the flow without sharing Redis rate-limit
	// counters with previous invocations of this test.
	seed := time.Now().UnixNano()
	remote := fmt.Sprintf("127.%d.%d.%d:4000", byte(seed>>16), byte(seed>>8), byte(seed))
	request := func(method, host, path, body, kind string, headers map[string]string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "https://"+host+path, strings.NewReader(body))
		r.RemoteAddr = remote
		if cookie := cookies[host]; cookie != nil {
			r.AddCookie(cookie)
		}
		if kind != "" {
			r.Header.Set("Content-Type", kind)
		}
		for k, v := range headers {
			r.Header.Set(k, v)
		}
		out := httptest.NewRecorder()
		router.ServeHTTP(out, r)
		for _, cookie := range out.Result().Cookies() {
			if cookie.Name == "session" {
				cookies[host] = cookie
			}
		}
		return out
	}
	for _, path := range []string{"/painel", "/painel/produtos", "/painel/usuarios", "/painel/blog/novo"} {
		out := request("GET", "management.example.test", path, "", "", nil)
		if out.Code != 302 || out.Header().Get("Location") != "/painel/entrar" {
			t.Fatalf("anonymous access to %s: %d", path, out.Code)
		}
	}
	out := request("GET", "management.example.test", "/painel/entrar", "", "", nil)
	if out.Code != 200 || !strings.Contains(out.Body.String(), "/painel/google") || !strings.Contains(out.Header().Get("Content-Security-Policy"), "frame-ancestors 'none'") || out.Header().Get("X-Robots-Tag") != "noindex, nofollow" {
		t.Fatal("management login or security headers differ", out.Code)
	}
	out = request("GET", "management.example.test", "/painel/google", "", "", nil)
	target, e := url.Parse(out.Header().Get("Location"))
	if e != nil || out.Code != 302 || target.Host != "example.test" || !handoffNonce.MatchString(target.Query().Get("handoff")) {
		t.Fatal("browser handoff was not bound", out.Code)
	}
	out = request("GET", "example.test", target.RequestURI(), "", "", nil)
	authorize, e := url.Parse(out.Header().Get("Location"))
	if e != nil || out.Code != 302 || authorize.Host != "accounts.google.com" || authorize.Query().Get("code_challenge") == "" {
		t.Fatal("management OAuth PKCE missing", out.Code)
	}
	callback := "/api/auth/google/callback?state=" + url.QueryEscape(authorize.Query().Get("state")) + "&code=valid-code"
	out = request("GET", "example.test", callback, "", "", nil)
	back, e := url.Parse(out.Header().Get("Location"))
	if e != nil || out.Code != 302 || back.Host != "management.example.test" || !handoffNonce.MatchString(back.Query().Get("ticket")) || provider.calls != 1 {
		t.Fatal("callback handoff failed", out.Code)
	}
	if out.Header().Get("Referrer-Policy") != "no-referrer" {
		t.Fatal("ticket leaked through referrer policy")
	}
	// Wrong-host return must not consume the management browser's nonce.
	wrong := request("GET", "example.test", back.RequestURI(), "", "", nil)
	if wrong.Code != 401 {
		t.Fatal("handoff accepted on wrong host")
	}
	out = request("GET", "management.example.test", back.RequestURI(), "", "", nil)
	if out.Code != 302 || out.Header().Get("Location") != "/painel" {
		t.Fatal("handoff did not log in", out.Code)
	}
	loggedIn := cookies["management.example.test"]
	// Exercise the actual HTML routes after the cross-host login, not just
	// isolated templates: database-backed pages must render with an empty catalog.
	for _, path := range []string{
		"/painel", "/painel/produtos", "/painel/produtos/novo",
		"/painel/precos", "/painel/blog", "/painel/blog/novo",
		"/painel/stories", "/painel/stories/novo", "/painel/seo",
		"/painel/extensao", "/painel/importar", "/painel/integracoes",
		"/painel/awin", "/painel/categorias", "/painel/marcas",
		"/painel/lojas", "/painel/atividade", "/painel/usuarios",
	} {
		t.Run(path, func(t *testing.T) {
			page := request("GET", "management.example.test", path, "", "", nil)
			if page.Code != 200 || !strings.Contains(page.Header().Get("Content-Type"), "text/html") {
				t.Fatalf("page failed: status=%d body=%s", page.Code, page.Body.String())
			}
			if !strings.Contains(page.Body.String(), `id="admin-config"`) || strings.Contains(page.Body.String(), "ZgotmplZ") {
				t.Fatal("missing configuration or rejected template URL")
			}
			if page.Header().Get("X-Robots-Tag") != "noindex, nofollow" || !strings.Contains(page.Header().Get("Cache-Control"), "no-store") {
				t.Fatal("administrative HTML must remain private and unindexed")
			}
		})
	}
	out = request("GET", "management.example.test", "/auth/session", "", "", nil)
	var session struct {
		CSRF string `json:"csrfToken"`
		User any    `json:"user"`
	}
	if json.Unmarshal(out.Body.Bytes(), &session) != nil || out.Code != 200 || session.User == nil {
		t.Fatal("management session unavailable", out.Code)
	}
	out = request("POST", "management.example.test", "/painel/sair", "_token=wrong", "application/x-www-form-urlencoded", nil)
	if out.Code != 419 {
		t.Fatal("logout bypassed CSRF")
	}
	out = request("POST", "management.example.test", "/painel/sair", "_token="+url.QueryEscape(session.CSRF), "application/x-www-form-urlencoded", map[string]string{"Origin": "https://management.example.test"})
	if out.Code != 302 || out.Header().Get("Location") != "/painel/entrar" {
		t.Fatal("form logout failed", out.Code)
	}
	cookies["management.example.test"] = loggedIn
	out = request("GET", "management.example.test", "/painel", "", "", nil)
	if out.Code != 302 || out.Header().Get("Location") != "/painel/entrar" {
		t.Fatal("old management cookie retained panel access after logout", out.Code)
	}
	out = request("GET", "management.example.test", "/auth/identity", "", "", map[string]string{"Authorization": "Bearer fixture-token-with-at-least-32-characters"})
	if out.Code != 200 || !strings.Contains(out.Body.String(), `"account":null`) {
		t.Fatal("old management cookie restored logout", out.Code)
	}
	out = request("GET", "management.example.test", back.RequestURI(), "", "", nil)
	if out.Code != 401 {
		t.Fatal("management ticket reused", out.Code)
	}
	// Callback replay renders a failed HTML page without another exchange.
	out = request("GET", "example.test", callback, "", "", nil)
	if out.Code != 200 || !strings.Contains(out.Body.String(), "const ok= false") && !strings.Contains(out.Body.String(), "const ok=false") || provider.calls != 1 {
		t.Fatal("callback replay accepted", out.Code)
	}
	if !strings.Contains(out.Header().Get("Content-Security-Policy"), "script-src 'nonce-") {
		t.Fatal("callback CSP nonce missing")
	}
}
