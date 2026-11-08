package jobs

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCacheAcknowledgementAndRedirectProtection(t *testing.T) {
	token := strings.Repeat("t", 40)
	for _, scenario := range []struct {
		status int
		body   string
		ok     bool
	}{{200, `{"updated":true}`, true}, {200, `{"updated":false}`, false}, {200, `<html>wrong endpoint</html>`, false}, {200, `{"updated":true} {}`, false}, {401, `{"updated":true}`, false}, {302, `{"updated":true}`, false}} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method != "POST" || r.Header.Get("Authorization") != "Bearer "+token {
				t.Error("callback protocol changed")
			}
			w.Header().Set("Location", "https://example.invalid/")
			w.WriteHeader(scenario.status)
			io.WriteString(w, scenario.body)
		}))
		handler, e := CacheInvalidationHandler(server.URL, token)
		if e != nil {
			t.Fatal(e)
		}
		e = handler(context.Background(), nil)
		server.Close()
		if (e == nil) != scenario.ok {
			t.Fatalf("unexpected acknowledgement for %d %s", scenario.status, scenario.body)
		}
	}
	for _, endpoint := range []string{"http://example.com/cache", "https://user:pass@example.com/cache", "https://example.com/cache?token=x", "https://example.com/cache#x"} {
		if _, e := CacheInvalidationHandler(endpoint, token); e == nil {
			t.Fatal("unsafe callback destination accepted")
		}
	}
}
