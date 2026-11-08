//go:build integration

package httpapi

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"comparacel/backend/internal/config"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"comparacel/backend/internal/testsupport"
)

func TestNativeProductHTTPNeedsPermissionsCSRFAndNoTypeScript(t *testing.T) {
	ctx := context.Background()
	pool := testsupport.Database(t)
	store := documents.New(pool, "test")
	users := &identity.Service{Pool: pool}
	user, e := users.Resolve(ctx, identity.GoogleIdentity{UID: "native-staff", Subject: "native-google", Email: "staff@example.test"}, false, time.Now())
	if e != nil {
		t.Fatal(e)
	}
	setPermissions := func(values ...string) {
		t.Helper()
		a := []any{}
		for _, v := range values {
			a = append(a, v)
		}
		if e := store.Commit(ctx, []documents.Write{{Path: "adminUserAccess/native-staff", Operation: "set", Data: map[string]any{"role": "employee", "permissions": a}}}, nil); e != nil {
			t.Fatal(e)
		}
	}
	setPermissions("products.view")
	if e = store.Commit(ctx, []documents.Write{{Path: "categories/celulares", Operation: "create", Data: map[string]any{"slug": "celulares", "name": "Celulares"}}, {Path: "brands/brand", Operation: "create", Data: map[string]any{"name": "Marca"}}, {Path: "stores/store", Operation: "create", Data: map[string]any{"name": "Loja"}}}, nil); e != nil {
		t.Fatal(e)
	}
	cipher, _ := identity.NewCookieCipher("base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
	sessions := &identity.Sessions{Users: users, Cipher: cipher, CookieName: "session", Secure: true, Lifetime: time.Hour, Now: store.Now}
	login := httptest.NewRecorder()
	if e = sessions.Save(ctx, login, httptest.NewRequest("GET", "https://api.example.test/", nil), &identity.Session{User: &user, Data: map[string]any{"_token": "native-csrf"}}, true); e != nil {
		t.Fatal(e)
	}
	cookie := login.Result().Cookies()[0]
	settings := config.Config{ServiceToken: strings.Repeat("s", 40), WritesEnabled: true, OperationTimeout: 5 * time.Second, PublicOrigin: "https://api.example.test", FrontendOrigin: "https://example.test", LaravelKey: "base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", SessionCookie: "session", SessionSecure: true, SessionLifetime: time.Hour, AdminManagementOrigin: "https://management.example.test", AdminEnabled: true, AdminNativeProducts: true}
	settings.AdminNativeCategories = true
	// No service token or upstream is configured: successful mutations must be Go.
	router := New(settings, store, nil, slog.New(slog.NewTextHandler(io.Discard, nil))).Router()
	payload := map[string]any{"id": "native-phone", "revision": json.Number("0"), "name": "Celular nativo", "description": "", "brandId": "brand", "category": "celulares", "imageUrl": "", "isActive": false, "overallScore": json.Number("0"), "metaTitle": "", "metaDescription": "", "specs": []any{}, "offers": []any{}, "highlights": []any{}}
	request := func(method, path string, value any, csrf, origin string, authenticated bool) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "https://api.example.test/painel/servicos/"+path, strings.NewReader(string(documents.JSON(value))))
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
	for _, scenario := range []struct {
		csrf, origin string
		auth         bool
		want         int
	}{{"native-csrf", "https://api.example.test", false, 401}, {"", "https://api.example.test", true, 419}, {"native-csrf", "https://evil.invalid", true, 419}, {"native-csrf", "https://api.example.test", true, 403}} {
		if out := request("POST", "products", payload, scenario.csrf, scenario.origin, scenario.auth); out.Code != scenario.want {
			t.Fatalf("guard: %d want %d", out.Code, scenario.want)
		}
	}
	setPermissions("products.view", "products.create", "products.edit", "products.delete")
	out := request("POST", "products", payload, "native-csrf", "https://api.example.test", true)
	if out.Code != 201 {
		t.Fatal("native create", out.Code, out.Body.String())
	}
	if out.Header().Get("Cache-Control") != "no-store, private" {
		t.Fatal("native response cached")
	}
	current, _ := store.Get(ctx, []string{"products/native-phone"}, nil)
	legacy := url.Values{"_token": {"native-csrf"}, "version": {*current[0].Version}, "revision": {"1"}, "name": {"Celular legado"}, "description": {"Salvo pelo formulário"}, "brandId": {"brand"}, "category": {"celulares"}, "imageUrl": {""}, "overallScore": {"0"}, "metaTitle": {""}, "metaDescription": {""}, "isActive": {"0"}, "offers": {"injected-ignored"}}
	legacyRequest := func() *httptest.ResponseRecorder {
		r := httptest.NewRequest("PUT", "https://api.example.test/painel/produtos/native-phone", strings.NewReader(legacy.Encode()))
		r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		r.Header.Set("Origin", "https://api.example.test")
		r.AddCookie(cookie)
		out := httptest.NewRecorder()
		router.ServeHTTP(out, r)
		return out
	}
	legacy.Set("_token", "bad")
	if out = legacyRequest(); out.Code != 419 {
		t.Fatal("legacy CSRF", out.Code)
	}
	legacy.Set("_token", "native-csrf")
	legacy.Set("version", strings.Repeat("f", 64))
	if out = legacyRequest(); out.Code != 409 {
		t.Fatal("legacy stale version", out.Code)
	}
	legacy.Set("version", *current[0].Version)
	if out = legacyRequest(); out.Code != 302 || out.Header().Get("Location") != "/painel/produtos/native-phone" {
		t.Fatal("legacy PUT", out.Code, out.Body.String())
	}
	current, _ = store.Get(ctx, []string{"products/native-phone"}, nil)
	if current[0].Data["name"] != "Celular legado" || len(current[0].Data["offers"].([]any)) != 0 {
		t.Fatal("legacy fields or injected offers")
	}
	payload["revision"] = json.Number("2")
	payload["description"] = "Native edit"
	if out = request("PATCH", "products/native-phone", payload, "native-csrf", "https://api.example.test", true); out.Code != 200 {
		t.Fatal("native edit", out.Code, out.Body.String())
	}
	if out = request("PATCH", "products/native-phone", payload, "native-csrf", "https://api.example.test", true); out.Code != 409 {
		t.Fatal("stale edit not rejected", out.Code)
	}
	if out = request("PATCH", "products/other", payload, "native-csrf", "https://api.example.test", true); out.Code != 400 {
		t.Fatal("URL mutation accepted", out.Code)
	}
	if out = request("PATCH", "products/native-phone/status", map[string]any{"revision": json.Number("3"), "isActive": true}, "native-csrf", "https://api.example.test", true); out.Code != 200 {
		t.Fatal("native status", out.Code, out.Body.String())
	}
	settings.WritesEnabled = false
	blocked := New(settings, store, nil, slog.New(slog.NewTextHandler(io.Discard, nil))).Router()
	original := router
	router = blocked
	if out = request("DELETE", "products/native-phone", map[string]any{"revision": json.Number("4")}, "native-csrf", "https://api.example.test", true); out.Code != 503 {
		t.Fatal("write gate ignored", out.Code)
	}
	router = original
	if out = request(http.MethodDelete, "products/native-phone", map[string]any{"revision": json.Number("4")}, "native-csrf", "https://api.example.test", true); out.Code != 200 {
		t.Fatal("native delete", out.Code, out.Body.String())
	}
	docs, _ := store.Get(ctx, []string{"products/native-phone"}, nil)
	if docs[0].Version != nil {
		t.Fatal("delete did not persist")
	}
	ref := map[string]any{"kind": "brands", "slug": "new-brand", "name": "Nova marca", "website": "https://example.test"}
	if out = request("POST", "references", ref, "native-csrf", "https://api.example.test", true); out.Code != 403 {
		t.Fatal("reference permission bypass", out.Code)
	}
	setPermissions("products.view", "brands.manage", "stores.manage")
	if out = request("POST", "references", ref, "native-csrf", "https://api.example.test", true); out.Code != 201 {
		t.Fatal("native reference", out.Code, out.Body.String())
	}
	if out = request("POST", "references", ref, "native-csrf", "https://api.example.test", true); out.Code != 409 {
		t.Fatal("duplicate reference", out.Code)
	}
	category := map[string]any{"name": "Áudio e Vídeo"}
	if out = request("POST", "categories", category, "native-csrf", "https://api.example.test", true); out.Code != 403 {
		t.Fatal("category permission bypass", out.Code)
	}
	setPermissions("categories.manage")
	if out = request("POST", "categories", category, "", "https://api.example.test", true); out.Code != 419 {
		t.Fatal("category CSRF bypass", out.Code)
	}
	if out = request("POST", "categories", category, "native-csrf", "https://evil.invalid", true); out.Code != 419 {
		t.Fatal("category origin bypass", out.Code)
	}
	if out = request("POST", "categories", category, "native-csrf", "https://api.example.test", true); out.Code != 200 {
		t.Fatal("native category", out.Code, out.Body.String())
	}
	if out = request("POST", "categories", category, "native-csrf", "https://api.example.test", true); out.Code != 409 {
		t.Fatal("duplicate category", out.Code)
	}
	home := map[string]any{"homeLimit": json.Number("0"), "categories": []any{}}
	if out = request("POST", "categories", home, "native-csrf", "https://api.example.test", true); out.Code != 200 {
		t.Fatal("native home settings", out.Code, out.Body.String())
	}
	router = blocked
	if out = request("POST", "categories", home, "native-csrf", "https://api.example.test", true); out.Code != 503 {
		t.Fatal("category write gate bypass", out.Code)
	}
}
