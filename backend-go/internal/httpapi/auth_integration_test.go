//go:build integration

package httpapi

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"comparacel/backend/internal/config"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"comparacel/backend/internal/testsupport"
	"github.com/redis/go-redis/v9"
)

type fixtureVerifier struct{}

func (fixtureVerifier) Verify(_ context.Context, token string) (identity.GoogleIdentity, error) {
	if token != "valid-fixture" {
		return identity.GoogleIdentity{}, identity.ErrIdentity
	}
	return identity.GoogleIdentity{UID: "uid", Subject: "google-uid", Email: "person@example.test"}, nil
}

type fixtureOAuth struct {
	calls int
	proof string
}

func (f *fixtureOAuth) Authorization(state, proof string) string {
	f.proof = proof
	sum := sha256.Sum256([]byte(proof))
	return "https://accounts.google.com/o/oauth2/auth?state=" + state + "&code_challenge=" + base64.RawURLEncoding.EncodeToString(sum[:]) + "&code_challenge_method=S256"
}
func (f *fixtureOAuth) Exchange(_ context.Context, code, proof string) (identity.GoogleIdentity, error) {
	f.calls++
	if proof != f.proof || code != "valid-code" {
		return identity.GoogleIdentity{}, identity.ErrIdentity
	}
	return identity.GoogleIdentity{Subject: "oauth-subject", Email: "oauth@example.test"}, nil
}

func testAuth(t *testing.T) (http.Handler, *fixtureOAuth, *time.Time) {
	return testAuthSettings(t, nil)
}
func testAuthSettings(t *testing.T, configure func(*config.Config)) (http.Handler, *fixtureOAuth, *time.Time) {
	t.Helper()
	pool := testsupport.Database(t)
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
	t.Cleanup(func() { cache.Close() })
	if e = cache.Ping(context.Background()).Err(); e != nil {
		t.Fatal(e)
	}
	now := time.Now().UTC()
	store := documents.New(pool, "test")
	store.Now = func() time.Time { return now }
	provider := &fixtureOAuth{}
	settings := config.Config{ServiceToken: "fixture-token-with-at-least-32-characters", WritesEnabled: true, OperationTimeout: 5 * time.Second, PublicOrigin: "https://api.example.test", FrontendOrigin: "https://example.test", MediaRoot: t.TempDir(), LaravelKey: "base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", SessionCookie: "session", SessionSecure: true, FirebaseProject: "fixture", GoogleClientID: "fixture", GoogleClientSecret: "fixture", GoogleRedirect: "https://example.test/api/auth/google/callback"}
	if configure != nil {
		configure(&settings)
	}
	api := New(settings, store, cache, slog.New(slog.NewTextHandler(io.Discard, nil)))
	api.IdentityVerifier = fixtureVerifier{}
	api.OAuthProvider = provider
	return api.Router(), provider, &now
}

type browser struct {
	handler    http.Handler
	cookie, ip string
}

func (b *browser) request(t *testing.T, method, path string, body any, headers map[string]string) (int, map[string]any, *httptest.ResponseRecorder) {
	t.Helper()
	r := httptest.NewRequest(method, "https://api.example.test"+path, bytes.NewReader(documents.JSON(body)))
	r.RemoteAddr = b.ip
	r.Header.Set("Cookie", b.cookie)
	r.Header.Set("Content-Type", "application/json")
	for key, value := range headers {
		r.Header.Set(key, value)
	}
	out := httptest.NewRecorder()
	b.handler.ServeHTTP(out, r)
	for _, cookie := range out.Result().Cookies() {
		if cookie.Name == "session" {
			b.cookie = cookie.Name + "=" + cookie.Value
		}
	}
	value := map[string]any{}
	if out.Body.Len() > 0 {
		if e := json.Unmarshal(out.Body.Bytes(), &value); e != nil {
			t.Fatal(e, out.Body.String())
		}
	}
	return out.Code, value, out
}
func TestNativeLoginCSRFSessionRotationLogoutAndCORS(t *testing.T) {
	api, _, _ := testAuth(t)
	b := browser{handler: api, ip: "127.1.1.10:4000"}
	status, value, _ := b.request(t, "GET", "/auth/session", nil, nil)
	if status != 200 || value["user"] != nil {
		t.Fatal(status, value)
	}
	token := value["csrfToken"].(string)
	anonymous := b.cookie
	status, _, _ = b.request(t, "POST", "/auth/google", map[string]any{"idToken": "valid-fixture"}, nil)
	if status != 419 {
		t.Fatal("missing CSRF", status)
	}
	status, _, _ = b.request(t, "POST", "/auth/google", map[string]any{"idToken": "valid-fixture"}, map[string]string{"X-CSRF-TOKEN": token, "Origin": "https://attacker.test"})
	if status != 419 {
		t.Fatal("cross-origin login", status)
	}
	status, _, _ = b.request(t, "POST", "/auth/google", map[string]any{"idToken": "bad-fixture"}, map[string]string{"X-CSRF-TOKEN": token})
	if status != 401 {
		t.Fatal(status)
	}
	status, value, _ = b.request(t, "POST", "/auth/google", map[string]any{"idToken": "valid-fixture"}, map[string]string{"X-CSRF-TOKEN": token})
	if status != 200 || b.cookie == anonymous {
		t.Fatal("login/rotation", status, value)
	}
	authenticated := b.cookie
	status, value, _ = b.request(t, "GET", "/auth/identity", nil, map[string]string{"Authorization": "Bearer fixture-token-with-at-least-32-characters"})
	if status != 200 || value["account"].(map[string]any)["uid"] != "uid" {
		t.Fatal(status, value)
	}
	status, _, _ = b.request(t, "DELETE", "/auth/session", nil, map[string]string{"X-CSRF-TOKEN": token})
	if status != 200 || b.cookie == authenticated {
		t.Fatal("logout rotation", status)
	}
	b.cookie = authenticated
	status, value, _ = b.request(t, "GET", "/auth/identity", nil, map[string]string{"Authorization": "Bearer fixture-token-with-at-least-32-characters"})
	if status != 200 || value["account"] != nil {
		t.Fatal("old session authenticated", status, value)
	}
	status, _, response := b.request(t, "OPTIONS", "/auth/session", nil, map[string]string{"Origin": "https://example.test", "Access-Control-Request-Method": "DELETE"})
	if status != 204 || response.Header().Get("Access-Control-Allow-Origin") != "https://example.test" || response.Header().Get("Access-Control-Allow-Credentials") != "true" {
		t.Fatal("allowed CORS", response.Header())
	}
	_, _, response = b.request(t, "OPTIONS", "/auth/session", nil, map[string]string{"Origin": "https://attacker.test"})
	if response.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatal("untrusted CORS origin allowed")
	}
}
func TestOAuthStatePKCEConsumptionExpiryAndStableUID(t *testing.T) {
	api, provider, now := testAuth(t)
	b := browser{handler: api, ip: "127.1.1.11:4000"}
	begin := func() string {
		status, value, _ := b.request(t, "GET", "/auth/google/redirect", nil, nil)
		if status != 200 {
			t.Fatal(status, value)
		}
		target, e := url.Parse(value["url"].(string))
		if e != nil || target.Host != "accounts.google.com" || target.Query().Get("code_challenge") == "" || len(provider.proof) < 43 {
			t.Fatal(target, e)
		}
		return target.Query().Get("state")
	}
	state := begin()
	status, _, _ := b.request(t, "GET", "/auth/google/callback?state=wrong&code=valid-code", nil, nil)
	if status != 401 || provider.calls != 0 {
		t.Fatal("invalid state exchanged", status, provider.calls)
	}
	status, _, _ = b.request(t, "GET", "/auth/google/callback?state="+state+"&code=valid-code", nil, nil)
	if status != 401 || provider.calls != 0 {
		t.Fatal("consumed state accepted", status)
	}
	state = begin()
	status, value, _ := b.request(t, "GET", "/auth/google/callback?state="+state+"&code=valid-code", nil, nil)
	if status != 200 || provider.calls != 1 {
		t.Fatal("valid callback", status, value)
	}
	uid := value["user"].(map[string]any)["uid"]
	state = begin()
	status, value, _ = b.request(t, "GET", "/auth/google/callback?state="+state+"&code=valid-code", nil, nil)
	if status != 200 || value["user"].(map[string]any)["uid"] != uid {
		t.Fatal("subject changed UID", status, value)
	}
	state = begin()
	*now = now.Add(601 * time.Second)
	status, value, _ = b.request(t, "GET", "/auth/google/callback?state="+state+"&code=valid-code", nil, nil)
	if status != 401 || !strings.Contains(value["message"].(string), "expirado") || provider.calls != 2 {
		t.Fatal("expired state", status, value)
	}
}
