package httpapi

import (
	"encoding/json"
	"io"
	"log/slog"
	"os"
	"regexp"
	"strings"
	"testing"

	"comparacel/backend/internal/config"
	"comparacel/backend/internal/documents"
)

func TestLaravelRuntimeRouteSurfaceExistsInGo(t *testing.T) {
	raw, e := os.ReadFile("../../../reports/migration/laravel-routes.json")
	if e != nil {
		t.Fatal(e)
	}
	var inventory []struct {
		Method string `json:"method"`
		URI    string `json:"uri"`
	}
	if e = json.Unmarshal(raw, &inventory); e != nil {
		t.Fatal(e)
	}
	settings := config.Config{LaravelKey: "base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", AdminEnabled: true, AdminManagementOrigin: "https://gerencia.comparacel.com.br"}
	routes := New(settings, documents.New(nil, "fixture"), nil, slog.New(slog.NewTextHandler(io.Discard, nil))).Router().Routes()
	// Files of the previous panel and brand: the React panel loads /painel/assets/app/*.
	retired := map[string]bool{"admin.js": true, "brand-icon.svg": true, "inter.woff2": true, "logo-2026.png": true, "logo.webp": true}
	editorial := regexp.MustCompile(`^painel/(blog|stories|assets/blog-editor)/`)
	cases := 0
	for _, source := range inventory {
		if name, asset := strings.CutPrefix(strings.TrimPrefix(source.URI, "/"), "painel/assets/"); asset && retired[name] {
			continue
		}
		// Articles and stories are written in WordPress since 2026-12-27.
		if editorial.MatchString(strings.TrimPrefix(source.URI, "/")) {
			continue
		}
		examples := []string{source.URI}
		if strings.Contains(source.URI, "{action}") {
			examples = nil
			for _, action := range []string{"get", "query", "count", "commit", "upload"} {
				examples = append(examples, strings.ReplaceAll(source.URI, "{action}", action))
			}
		}
		for _, example := range examples {
			replacement := strings.NewReplacer("{hash}", strings.Repeat("a", 64), "{asset}", "header", "{slug}", "fixture", "{id}", "fixture", "{path}", "products", "{module}", "integracoes")
			path := "/" + strings.TrimPrefix(replacement.Replace(example), "/")
			for _, method := range strings.Split(source.Method, "|") {
				found := false
				for _, route := range routes {
					if route.Method != method {
						continue
					}
					segments := strings.Split(route.Path, "/")
					for i, value := range segments {
						if strings.HasPrefix(value, ":") {
							segments[i] = "[^/]+"
						} else if strings.HasPrefix(value, "*") {
							segments[i] = ".*"
						} else {
							segments[i] = regexp.QuoteMeta(value)
						}
					}
					pattern := strings.Join(segments, "/")
					if regexp.MustCompile("^" + pattern + "$").MatchString(path) {
						found = true
						break
					}
				}
				if !found {
					t.Errorf("Laravel route missing in Go: %s %s", method, path)
				}
				cases++
			}
		}
	}
	t.Logf("%d Laravel route entries, %d method/path examples checked", len(inventory), cases)
}
