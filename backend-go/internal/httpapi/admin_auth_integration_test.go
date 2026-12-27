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
	var browserMark *http.Cookie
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
		if browserMark != nil {
			r.AddCookie(browserMark)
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
			if cookie.Name == "comparacel_browser" {
				if cookie.Domain != "example.test" {
					t.Fatal("browser cookie is not shared", cookie.Domain)
				}
				browserMark = cookie
			}
		}
		return out
	}
	for _, path := range []string{"/painel", "/painel/produtos", "/painel/usuarios", "/painel/seo"} {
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
		"/painel/precos", "/painel/seo",
		"/painel/extensao", "/painel/importar", "/painel/integracoes",
		"/painel/categorias", "/painel/marcas",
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
	// Articles and stories moved to WordPress.
	for _, path := range []string{"/painel/blog", "/painel/blog/novo", "/painel/stories", "/painel/stories/novo", "/painel/assets/blog-editor/editorjs.js"} {
		if page := request("GET", "management.example.test", path, "", "", nil); page.Code != 404 {
			t.Fatalf("removed page %s still answers: %d", path, page.Code)
		}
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
	if out.Code != 302 || out.Header().Get("Location") != "/painel/entrar?manual=1" {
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

	// Single sign-on: the public site's login opens the panel without Google.
	siteSession := func() (string, bool) {
		out := request("GET", "example.test", "/auth/session", "", "", nil)
		session.User = nil
		if json.Unmarshal(out.Body.Bytes(), &session) != nil {
			t.Fatal("site session unavailable", out.Code)
		}
		return session.CSRF, session.User != nil
	}
	siteLogin := func() {
		remote = fmt.Sprintf("127.%d.%d.%d:4000", byte(seed>>8), byte(seed), byte(provider.calls+1))
		out := request("GET", "example.test", "/auth/google/redirect", "", "", nil)
		var start struct {
			URL string `json:"url"`
		}
		if json.Unmarshal(out.Body.Bytes(), &start) != nil || out.Code != 200 {
			t.Fatal("site login start", out.Code)
		}
		target, _ := url.Parse(start.URL)
		if out = request("GET", "example.test", "/auth/google/callback?code=valid-code&state="+url.QueryEscape(target.Query().Get("state")), "", "", nil); out.Code != 200 {
			t.Fatal("site login", out.Code, out.Body.String())
		}
	}
	// Leaving the panel above also left the site in this browser.
	if _, in := siteSession(); in {
		t.Fatal("panel logout kept the site signed in")
	}
	siteLogin()
	navigate := map[string]string{"Sec-Fetch-Mode": "navigate"}
	follow := func(path string) (string, *httptest.ResponseRecorder) {
		host := "management.example.test"
		for range 8 {
			out := request("GET", host, path, "", "", navigate)
			if out.Code != 302 {
				return host + path, out
			}
			next, e := url.Parse(out.Header().Get("Location"))
			if e != nil {
				t.Fatal(e)
			}
			if next.Host == "accounts.google.com" {
				return next.Host, out
			}
			if next.Host != "" {
				host = next.Host
			}
			path = next.RequestURI()
		}
		t.Fatal("login redirect loop")
		return "", nil
	}
	remote = fmt.Sprintf("127.%d.%d.%d:4000", byte(seed>>8), byte(seed), byte(seed>>16))
	calls := provider.calls
	delete(cookies, "management.example.test")
	if at, page := follow("/painel"); at != "management.example.test/painel" || page.Code != 200 || provider.calls != calls {
		t.Fatal("site login did not open the panel", at, page.Code)
	}
	// A page fetched by script is never sent to another origin.
	signedIn := cookies["management.example.test"]
	delete(cookies, "management.example.test")
	if out = request("GET", "management.example.test", "/painel/entrar", "", "", map[string]string{"Sec-Fetch-Mode": "cors"}); out.Code != 200 {
		t.Fatal("scripted request left the panel", out.Code)
	}
	// A ticket made for one browser is useless in another.
	stolen := request("GET", "example.test", "/painel/google?handoff="+strings.Repeat("a", 64), "", "", nil)
	foreign, _ := url.Parse(stolen.Header().Get("Location"))
	if out = request("GET", "management.example.test", foreign.RequestURI(), "", "", nil); foreign.Host != "management.example.test" || out.Code != 401 {
		t.Fatal("ticket accepted without the browser nonce", out.Code)
	}
	cookies["management.example.test"] = signedIn
	alive := func() int {
		return request("GET", "management.example.test", "/painel/sessao", "", "", map[string]string{"Accept": "application/json"}).Code
	}
	if alive() != 204 {
		t.Fatal("panel session check failed")
	}
	// Another device with the same account must survive the logout below.
	phoneMark, phoneSite, phonePanel := browserMark, cookies["example.test"], cookies["management.example.test"]
	browserMark, cookies = nil, map[string]*http.Cookie{}
	siteLogin()
	follow("/painel")
	if browserMark.Value == phoneMark.Value || alive() != 204 {
		t.Fatal("second device did not sign in on its own")
	}
	// Leaving the site leaves the panel of the same browser only.
	token, _ := siteSession()
	if out = request("DELETE", "example.test", "/auth/session", "", "", map[string]string{"X-CSRF-TOKEN": token}); out.Code != 200 {
		t.Fatal("site logout", out.Code)
	}
	if alive() != 401 {
		t.Fatal("site logout kept the panel signed in")
	}
	if at, _ := follow("/painel"); at != "management.example.test/painel/entrar?manual=1" {
		t.Fatal("panel opened after the site logout", at)
	}
	browserMark = phoneMark
	cookies = map[string]*http.Cookie{"example.test": phoneSite, "management.example.test": phonePanel}
	if _, in := siteSession(); !in || alive() != 204 {
		t.Fatal("logout reached another device")
	}
	// Without a site login the button page is shown, with no loop.
	cookies = map[string]*http.Cookie{}
	if at, page := follow("/painel"); at != "management.example.test/painel/entrar?manual=1" || page.Code != 200 {
		t.Fatal("anonymous visitor did not reach the login page", at, page.Code)
	}
	// A site account without staff access gains nothing.
	out = request("GET", "example.test", "/auth/session", "", "", nil)
	if json.Unmarshal(out.Body.Bytes(), &session) != nil {
		t.Fatal("site session unavailable")
	}
	if out = request("POST", "example.test", "/auth/google", `{"idToken":"valid-fixture"}`, "application/json", map[string]string{"X-CSRF-TOKEN": session.CSRF}); out.Code != 200 {
		t.Fatal("site login failed", out.Code)
	}
	if at, _ := follow("/painel"); at != "management.example.test/painel/entrar?manual=1" {
		t.Fatal("customer account entered the panel", at)
	}
	if at, _ := follow("/painel/google"); at != "accounts.google.com" {
		t.Fatal("customer account cannot choose another login", at)
	}
}
