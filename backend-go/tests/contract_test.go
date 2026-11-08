//go:build contract

package tests

import (
	"bytes"
	"comparacel/backend/internal/config"
	"comparacel/backend/internal/database"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/httpapi"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"github.com/redis/go-redis/v9"
	"image"
	"image/color"
	"image/png"
	"io"
	"log/slog"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

type response struct {
	Status int `json:"status"`
	Body   any `json:"body"`
}
type requestOptions struct {
	Method, Path, Cookie string
	Headers              map[string]string
}

func TestLaravelGoCoreContracts(t *testing.T) {
	if os.Getenv("LARAVEL_REFERENCE_DIR") == "" || os.Getenv("CONTRACT_DATABASE_URL") == "" {
		t.Fatal("isolated reference and imported PostgreSQL snapshot required; use scripts/test-contracts.mjs")
	}
	ctx := context.Background()
	pool, e := database.Open(ctx, os.Getenv("CONTRACT_DATABASE_URL"), 4)
	if e != nil {
		t.Fatal(e)
	}
	defer pool.Close()
	store := documents.New(pool, "test")
	store.Now = func() time.Time { v, _ := time.Parse(time.RFC3339Nano, "2026-10-30T12:34:56.123456Z"); return v }
	options, e := redis.ParseURL(os.Getenv("CONTRACT_REDIS_URL"))
	if e != nil {
		t.Fatal(e)
	}
	cache := redis.NewClient(options)
	defer cache.Close()
	token := "contract-fixture-token-with-at-least-32-bytes"
	fixedUUID := "00000000-0000-4000-8000-000000000000"
	uuidCounter := 0
	matcher := config.DefaultMatching()
	matcher.PythonScript = os.Getenv("MATCHER_SCRIPT")
	server := httpapi.New(config.Config{AdminEnabled: true, AdminManagementOrigin: "https://gerencia.comparacel.com.br", ServiceToken: token, WritesEnabled: true, OperationTimeout: 5 * time.Second, MediaRoot: t.TempDir(), PublicOrigin: "https://api.comparacel.com.br", LaravelKey: "base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", SessionCookie: "comparacel_backend_session", SessionSecure: true, FrontendOrigin: "https://comparacel.com.br", FirebaseProject: "test", CatalogMatching: &matcher, SessionEncrypted: os.Getenv("CONTRACT_ENCRYPTED_SESSIONS") == "true"}, store, cache, slog.New(slog.NewTextHandler(io.Discard, nil)))
	server.MatchingUUID = func() (string, error) { return fixedUUID, nil }
	api := server.Router()
	compare := func(t *testing.T, action string, payload any, authenticated bool, options ...requestOptions) response {
		t.Helper()
		uuidCounter++
		fixedUUID = fmt.Sprintf("00000000-0000-4000-8000-%012d", uuidCounter)
		option := requestOptions{Method: "POST", Path: "/api/v1/internal/" + action}
		if len(options) > 0 {
			option = options[0]
		}
		command := exec.Command("php", "reference.php")
		command.Stdin = bytes.NewReader(documents.JSON(map[string]any{"action": action, "payload": payload, "authenticated": authenticated, "path": option.Path, "method": option.Method, "cookie": option.Cookie, "headers": option.Headers, "uuid": fixedUUID}))
		var stderr bytes.Buffer
		command.Stderr = &stderr
		out, e := command.Output()
		if e != nil {
			t.Fatalf("reference failed: %v %s", e, stderr.String())
		}
		var want response
		if e = documents.DecodeJSON(out, &want); e != nil {
			t.Fatalf("invalid reference: %s", out)
		}
		request := httptest.NewRequest(option.Method, "https://api.comparacel.com.br"+option.Path, bytes.NewReader(documents.JSON(payload)))
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("Cookie", option.Cookie)
		for key, value := range option.Headers {
			request.Header.Set(key, value)
		}
		if authenticated {
			request.Header.Set("Authorization", "Bearer "+token)
		}
		recorder := httptest.NewRecorder()
		api.ServeHTTP(recorder, request)
		var got response
		got.Status = recorder.Code
		if e = documents.DecodeJSON(recorder.Body.Bytes(), &got.Body); e != nil {
			t.Fatal(e, recorder.Body.String())
		}
		if !reflect.DeepEqual(want, got) {
			t.Fatalf("contract mismatch\nLaravel: %s\nGo:      %s", documents.JSON(want), documents.JSON(got))
		}
		return got
	}
	cases := []struct {
		name, action string
		payload      string
	}{
		{"get_missing_order_and_duplicates", "get", `{"paths":["products/a","products/missing","products/a","products/ação-😀"]}`},
		{"projection_with_empty_object_array_null_timestamp_integer", "get", `{"paths":["products/a"],"fields":["emptyObject","emptyArray","nullable","updatedAt","large","offers","specs"]}`},
		{"empty_mask", "get", `{"paths":["products/a"],"fields":[]}`},
		{"query_binary_id_and_hash_unicode", "query", `{"collection":"products","order":[{"field":"__name__","direction":"asc"}]}`},
		{"active_category_projection", "query", `{"collection":"products","filters":[{"field":"isActive","operator":"==","value":true},{"field":"categorySlug","operator":"==","value":"celulares"}],"fields":["name","offers"]}`},
		{"numeric_filter", "query", `{"collection":"products","filters":[{"field":"bestPriceCents","operator":">","value":100000}]}`},
		{"array_contains", "query", `{"collection":"products","filters":[{"field":"tags","operator":"array-contains","value":"NFC"}]}`},
		{"in_filter", "query", `{"collection":"products","filters":[{"field":"categorySlug","operator":"in","value":["celulares"]}]}`},
		{"lexical_numeric_sort", "query", `{"collection":"products","order":[{"field":"adminRevision","direction":"asc"}]}`},
		{"id_cursor_descending", "query", `{"collection":"products","order":[{"field":"__name__","direction":"desc"}],"after":"b","limit":1}`},
		{"count_limit", "count", `{"collection":"products","limit":1}`},
		{"count_ignores_missing_order_fields", "count", `{"collection":"products","order":[{"field":"notPresent","direction":"asc"}]}`},
		{"unknown_collection_preserved", "query", `{"collection":"seoPages","filters":[{"field":"path","operator":"==","value":"/comparar/a-vs-b"}]}`},
		{"collection_group", "query", `{"collection":"likedProducts","group":true}`},
		{"missing_and_explicit_null", "query", `{"collection":"products","filters":[{"field":"nullable","operator":"==","value":null}]}`},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			var payload any
			if e := documents.DecodeJSON([]byte(test.payload), &payload); e != nil {
				t.Fatal(e)
			}
			compare(t, test.action, payload, true)
		})
	}
	t.Run("service_authentication", func(t *testing.T) { compare(t, "get", map[string]any{"paths": []string{"products/a"}}, false) })
	// Both databases use the same fixed clock. Compare versions too; do not discard
	// concurrency hashes to conceal serializer differences.
	t.Run("commit_and_read_exact_version", func(t *testing.T) {
		var payload any
		_ = documents.DecodeJSON([]byte(`{"writes":[{"path":"products/new","operation":"create","data":{"name":"Novo aparelho ação","categorySlug":"celulares","isActive":true,"bestPriceCents":100,"empty":{}}}]}`), &payload)
		compare(t, "commit", payload, true)
		compare(t, "get", map[string]any{"paths": []string{"products/new"}}, true)
	})
	t.Run("duplicate_create_conflict", func(t *testing.T) {
		compare(t, "commit", map[string]any{"writes": []any{map[string]any{"path": "products/new", "operation": "create", "data": map[string]any{}}}}, true)
	})
	t.Run("commit_json_types_and_numeric_boundaries", func(t *testing.T) {
		var payload any
		_ = documents.DecodeJSON([]byte(`{"writes":[{"path":"products/typed-values","operation":"create","data":{"emptyObject":{},"emptyArray":[],"largeInteger":9007199254740993,"wholeDouble":1.0,"tinyDouble":1e-7,"largeDouble":1e20,"negativeZero":-0.0,"name":"Ação / 中文 <>&"}}]}`), &payload)
		compare(t, "commit", payload, true)
		compare(t, "get", map[string]any{"paths": []string{"products/typed-values"}}, true)
	})
	t.Run("commit_empty_document", func(t *testing.T) {
		compare(t, "commit", map[string]any{"writes": []any{map[string]any{"path": "seoPages/empty", "operation": "create", "data": map[string]any{}}}}, true)
		compare(t, "get", map[string]any{"paths": []string{"seoPages/empty"}}, true)
	})
	for _, step := range []struct{ name, payload string }{
		{"update_preserves_unknown_fields", `{"writes":[{"path":"products/new","operation":"update","data":{"name":"Atualizado","details":{"color":"preto"},"offers":[{"id":"o","priceCents":123456}],"decimal":1.25}}]}`},
		{"merge_preserves_fields", `{"writes":[{"path":"products/new","operation":"set","merge":true,"data":{"categorySlug":"notebooks"}}]}`},
		{"optimistic_conflict", `{"writes":[{"path":"products/new","operation":"update","data":{"name":"não gravar"}}],"checks":[{"path":"products/new","version":"wrong"}]}`},
		{"atomic_batch_conflict", `{"writes":[{"path":"products/rollback","operation":"create","data":{"name":"rollback"}},{"path":"products/new","operation":"create","data":{}}]}`},
		{"delete", `{"writes":[{"path":"products/new","operation":"delete"}]}`},
	} {
		t.Run(step.name, func(t *testing.T) {
			var payload any
			_ = documents.DecodeJSON([]byte(step.payload), &payload)
			compare(t, "commit", payload, true)
			compare(t, "get", map[string]any{"paths": []string{"products/new", "products/rollback"}}, true)
		})
	}
	t.Run("image_map_missing", func(t *testing.T) {
		compare(t, "images", map[string]any{"names": []string{"products/import/missing.png"}}, true)
	})
	var imageBytes bytes.Buffer
	picture := image.NewRGBA(image.Rect(0, 0, 2, 2))
	picture.Set(0, 0, color.RGBA{R: 255, A: 255})
	if e = png.Encode(&imageBytes, picture); e != nil {
		t.Fatal(e)
	}
	upload := map[string]any{"name": "products/import/contract.png", "bytes": base64.StdEncoding.EncodeToString(imageBytes.Bytes()), "contentType": "image/png"}
	t.Run("upload_hash_url", func(t *testing.T) { compare(t, "upload", upload, true) })
	t.Run("upload_replay", func(t *testing.T) { compare(t, "upload", upload, true) })
	t.Run("image_map_existing", func(t *testing.T) {
		compare(t, "images", map[string]any{"names": []string{"products/import/contract.png", "products/import/missing.png"}}, true)
	})
	for _, test := range []struct{ name, payload string }{
		{"account_by_uid", `{"uid":"uid-1"}`}, {"disabled_account_record", `{"uid":"uid-2"}`}, {"imported_provider_and_unverified_email", `{"uid":"uid-3"}`},
		{"account_missing", `{"uid":"missing"}`}, {"accounts_first_page", `{}`}, {"accounts_next_page", `{"pageToken":"1000"}`}, {"accounts_empty_page", `{"pageToken":1002}`},
	} {
		t.Run(test.name, func(t *testing.T) {
			var payload any
			_ = documents.DecodeJSON([]byte(test.payload), &payload)
			compare(t, "auth-users", payload, true)
		})
	}
	var sessions map[string]string
	raw, e := os.ReadFile(filepath.Join(os.Getenv("LARAVEL_REFERENCE_DIR"), "session-fixtures.json"))
	if e != nil {
		t.Fatal(e)
	}
	if e = json.Unmarshal(raw, &sessions); e != nil {
		t.Fatal(e)
	}
	for _, kind := range []string{"valid", "disabled", "anonymous"} {
		t.Run("laravel_session_identity_"+kind, func(t *testing.T) {
			compare(t, "", nil, true, requestOptions{Method: "GET", Path: "/auth/identity", Cookie: sessions[kind]})
		})
	}
	for _, path := range []string{"/painel/referencias", "/painel/produto-dados/a", "/painel/produto-dados/b", "/painel/precos-dados", "/painel/modulos/produtos", "/painel/modulos/produtos?q=Modelo", "/painel/modulos/produtos?page=2"} {
		t.Run("admin_read_"+path, func(t *testing.T) {
			compare(t, "", nil, true, requestOptions{Method: "GET", Path: path, Cookie: sessions["valid"]})
		})
	}
	t.Run("session_identity_requires_service_token", func(t *testing.T) {
		compare(t, "", nil, false, requestOptions{Method: "GET", Path: "/auth/identity", Cookie: sessions["valid"]})
	})
	t.Run("session_state_preserves_csrf_and_principal", func(t *testing.T) {
		compare(t, "", nil, true, requestOptions{Method: "GET", Path: "/auth/session", Cookie: sessions["valid"]})
	})
	for _, test := range []struct{ name, action, payload string }{
		{"awin_same_variant", "catalog-match-awin", `{"checks":[{"key":"same","product_id":"galaxy-s25","capture":{"name":"Celular Samsung Galaxy S25 128GB 8GB RAM Preto","brand":"Samsung","ean":"4006381333931","mpn":"SM-S931B"}}]}`},
		{"awin_variant_and_missing", "catalog-match-awin", `{"checks":[{"key":"different","product_id":"galaxy-s25","capture":{"name":"Celular Samsung Galaxy S25 256GB 8GB RAM Azul","brand":"Samsung","ean":"4006381333931"}},{"key":"missing","product_id":"not-found","capture":{"name":"Produto"}}]}`},
		{"match_gtin", "catalog-match", `{"capture":{"source":"amazon","external_id":"B0NEW00001","name":"Celular Samsung Galaxy S25 128GB 8GB RAM Preto","brand":"Samsung","category":"celulares","ean":"4006381333931"}}`},
		{"match_new_model", "catalog-match", `{"capture":{"source":"kabum","external_id":"new-mouse","name":"Mouse Óptico Modelo AX99 Preto","brand":"MarcaNova","category":"mouses"}}`},
		{"match_pending_variant", "catalog-match", `{"capture":{"source":"amazon","external_id":"B0NEW00002","name":"Celular Samsung Galaxy S25 256GB 8GB RAM Preto","brand":"Samsung","category":"celulares","ean":"4006381333931"}}`},
		{"match_external_listing", "catalog-match", `{"capture":{"source":"amazon","external_id":"B0LINK0001","name":"Celular Samsung Galaxy S25 128GB 8GB RAM Preto","brand":"Samsung","category":"celulares"}}`},
		{"offer_external_owner", "catalog-match", `{"purpose":"offer","target_product_id":"galaxy-s25","capture":{"source":"amazon","external_id":"B0LINK0001","name":"Celular Samsung Galaxy S25 128GB 8GB RAM Preto","brand":"Samsung","category":"celulares"}}`},
		{"offer_other_owner_blocked", "catalog-match", `{"purpose":"offer","target_product_id":"galaxy-s25","capture":{"source":"amazon","external_id":"B0OTHER001","name":"Celular Samsung Galaxy S25 128GB 8GB RAM Preto","brand":"Samsung","category":"celulares"}}`},
		{"audit_family", "catalog-match", `{"purpose":"audit","target_product_id":"galaxy-s25","capture":{"source":"amazon","external_id":"B0AUDIT001","name":"Celular Samsung Galaxy S25 256GB 8GB RAM Azul","brand":"Samsung","category":"celulares"}}`},
		{"offer_missing_product", "catalog-match", `{"purpose":"offer","target_product_id":"not-found","capture":{"source":"amazon","external_id":"B0MISS0001","name":"Produto","brand":"Marca"}}`},
		{"reviews_pagination", "catalog-match-reviews", `{}`},
		{"reviews_empty_page", "catalog-match-reviews", `{"page":2}`},
	} {
		t.Run(test.name, func(t *testing.T) {
			var payload any
			_ = documents.DecodeJSON([]byte(test.payload), &payload)
			compare(t, test.action, payload, true)
		})
	}
	t.Run("matching_form_authorization", func(t *testing.T) { compare(t, "catalog-match", map[string]any{}, false) })
}
