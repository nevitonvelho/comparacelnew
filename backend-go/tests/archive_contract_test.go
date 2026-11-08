//go:build archive

package tests

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/http/httptest"
	"os"
	"os/exec"
	"reflect"
	"testing"
	"time"

	"comparacel/backend/internal/config"
	"comparacel/backend/internal/database"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/httpapi"
	"github.com/redis/go-redis/v9"
)

func TestHistoricalArchiveContracts(t *testing.T) {
	if os.Getenv("MIGRATION_TEST_ARCHIVE") == "" || os.Getenv("LARAVEL_REFERENCE_DIR") == "" {
		t.Fatal("use isolated archive harness; no production connections")
	}
	ctx := context.Background()
	pool, e := database.Open(ctx, os.Getenv("CONTRACT_DATABASE_URL"), 4)
	if e != nil {
		t.Fatal("isolated archive PG unavailable")
	}
	defer pool.Close()
	options, e := redis.ParseURL(os.Getenv("CONTRACT_REDIS_URL"))
	if e != nil {
		t.Fatal(e)
	}
	cache := redis.NewClient(options)
	defer cache.Close()
	token := "contract-fixture-token-with-at-least-32-bytes"
	api := httpapi.New(config.Config{ServiceToken: token, OperationTimeout: 15 * time.Second, PublicOrigin: "https://api.comparacel.com.br", MediaRoot: os.Getenv("CONTRACT_MEDIA_ROOT")}, documents.New(pool, "test"), cache, slog.New(slog.NewTextHandler(io.Discard, nil))).Router()
	compare := func(t *testing.T, action string, payload any) {
		t.Helper()
		cmd := exec.Command("php", "reference.php")
		cmd.Stdin = bytes.NewReader(documents.JSON(map[string]any{"action": action, "payload": payload, "authenticated": true}))
		var stderr bytes.Buffer
		cmd.Stderr = &stderr
		raw, e := cmd.Output()
		if e != nil {
			t.Fatal("isolated Laravel archive reference failed; private details redacted")
		}
		var expected struct {
			Status int `json:"status"`
			Body   any `json:"body"`
		}
		if documents.DecodeJSON(raw, &expected) != nil {
			t.Fatal("invalid private reference response; redacted")
		}
		request := httptest.NewRequest("POST", "https://api.comparacel.com.br/api/v1/internal/"+action, bytes.NewReader(documents.JSON(payload)))
		request.Header.Set("Authorization", "Bearer "+token)
		request.Header.Set("Content-Type", "application/json")
		response := httptest.NewRecorder()
		api.ServeHTTP(response, request)
		var actual any
		if documents.DecodeJSON(response.Body.Bytes(), &actual) != nil {
			t.Fatal("invalid Go archive response; redacted")
		}
		if expected.Status != response.Code || !reflect.DeepEqual(expected.Body, actual) {
			t.Fatalf("archive contract mismatch for %s: status %d/%d, response digests %s/%s; private document values redacted", action, expected.Status, response.Code, documents.Hash(string(documents.JSON(expected.Body))), documents.Hash(string(documents.JSON(actual))))
		}
	}
	rows, e := pool.Query(ctx, "SELECT collection_path,count(*) FROM firebase_documents GROUP BY collection_path ORDER BY collection_path COLLATE \"C\"")
	if e != nil {
		t.Fatal("archive collections unavailable")
	}
	type collection struct {
		path  string
		count int
	}
	collections := []collection{}
	for rows.Next() {
		var c collection
		if e = rows.Scan(&c.path, &c.count); e != nil {
			t.Fatal("archive collection scan failed")
		}
		collections = append(collections, c)
	}
	e = rows.Err()
	rows.Close()
	if e != nil {
		t.Fatal("archive collection scan failed")
	}
	checked := 0
	for i, c := range collections {
		t.Run(fmt.Sprintf("collection_%03d_%s", i, documents.Hash(c.path)[:12]), func(t *testing.T) {
			compare(t, "count", map[string]any{"collection": c.path})
			compare(t, "query", map[string]any{"collection": c.path, "limit": 10000, "order": []any{map[string]any{"field": "__name__", "direction": "asc"}}})
			compare(t, "query", map[string]any{"collection": c.path, "limit": 2, "fields": []string{}})
			checked += c.count
		})
	}
	for _, flag := range []bool{true, false} {
		for _, action := range []string{"query", "count"} {
			t.Run(fmt.Sprintf("products_active_%v_%s", flag, action), func(t *testing.T) {
				compare(t, action, map[string]any{"collection": "products", "filters": []any{map[string]any{"field": "isActive", "operator": "==", "value": flag}}, "limit": 10000})
			})
		}
	}
	t.Run("accounts", func(t *testing.T) { compare(t, "auth-users", map[string]any{}) })
	t.Run("public_media_bytes_and_cache", func(t *testing.T) {
		rows, e := pool.Query(ctx, `SELECT object_hash,sha256,content_type FROM firebase_storage_objects WHERE object_name LIKE 'products/%' AND content_type IN ('image/jpeg','image/png','image/webp','image/gif','image/avif') ORDER BY object_hash LIMIT 25`)
		if e != nil {
			t.Fatal("media metadata unavailable")
		}
		defer rows.Close()
		checked := 0
		for rows.Next() {
			var hash, digest, mime string
			if e = rows.Scan(&hash, &digest, &mime); e != nil {
				t.Fatal("media metadata scan failed")
			}
			request := httptest.NewRequest("GET", "https://api.comparacel.com.br/api/v1/media/"+hash, nil)
			out := httptest.NewRecorder()
			api.ServeHTTP(out, request)
			if out.Code != 200 || documents.Hash(out.Body.String()) != digest || out.Header().Get("Content-Type") != mime || out.Header().Get("Cache-Control") != "public, max-age=31536000, immutable" {
				t.Fatal("historical image URL, bytes or cache contract differs; private metadata redacted")
			}
			checked++
		}
		if rows.Err() != nil {
			t.Fatal("media scan failed")
		}
		t.Logf("Public historical media samples verified: %d", checked)
	})
	t.Logf("Historical private archive checked: %d collections, %d documents; values not logged", len(collections), checked)
}
