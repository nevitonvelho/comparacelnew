//go:build integration

package httpapi

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"testing"
	"time"

	"comparacel/backend/internal/documents"
)

// Uses the existing service through its real Go gateway, not direct writes to
// editorial collections. Browser fixtures later publish the draft documents.
func seedEditorial(t *testing.T, request func(string, string, string) *httptest.ResponseRecorder) {
	t.Helper()
	post := map[string]any{
		"slug": "guia-de-fixture", "title": "Guia editorial de teste", "description": "Conteúdo preparado para verificar a publicação.",
		"introduction": "Introdução revisada para o guia.", "category": "Guias de compra", "author": "Equipe de teste", "authorBio": "", "revision": 0,
		"sections": []any{map[string]any{"heading": "Como escolher", "body": "Confira a capacidade e o modelo antes da compra."}, map[string]any{"heading": "Como comparar", "body": "Compare ofertas da mesma variante antes de escolher."}},
		"sources":  []any{map[string]any{"label": "Fonte de teste", "url": "https://example.test/fonte"}}, "productIds": []any{},
		"coverUrl": "", "coverAlt": "", "status": "draft", "reviewed": false, "publishAt": "",
	}
	if out := request("POST", "blog", string(documents.JSON(post))); out.Code != 200 {
		t.Fatalf("editorial draft failed: %d %s", out.Code, out.Body.String())
	}
	// Revision zero must not overwrite an existing article, even for an owner.
	if out := request("POST", "blog", string(documents.JSON(post))); out.Code != 409 {
		t.Fatalf("stale editorial revision accepted: %d", out.Code)
	}
	// A scheduled article remains future-dated; withdrawal and revision checks
	// use the same transactional endpoint as publication.
	post["slug"] = "guia-agendado"
	post["status"] = "scheduled"
	post["reviewed"] = true
	post["publishAt"] = time.Now().Add(24 * time.Hour).UTC().Format(time.RFC3339)
	if out := request("POST", "blog", string(documents.JSON(post))); out.Code != 200 {
		t.Fatalf("article scheduling failed: %d %s", out.Code, out.Body.String())
	}
	post["revision"] = 1
	post["status"] = "published"
	if out := request("POST", "blog", string(documents.JSON(post))); out.Code != 400 {
		t.Fatalf("published article accepted future date: %d", out.Code)
	}
	post["status"] = "draft"
	post["reviewed"] = false
	post["publishAt"] = ""
	if out := request("POST", "blog", string(documents.JSON(post))); out.Code != 200 {
		t.Fatalf("article withdrawal failed: %d %s", out.Code, out.Body.String())
	}
	slides := []any{}
	for range 4 {
		slides = append(slides, map[string]any{"heading": "Confira o modelo", "body": "Compare as ofertas da mesma capacidade e cor.", "imageUrl": "https://api.comparacel.com.br/api/v1/media/" + repeatFixtureHash(), "imageAlt": "Imagem vertical de teste", "productId": "", "fit": "cover"})
	}
	story := map[string]any{"slug": "story-de-fixture", "articleSlug": "guia-de-fixture", "title": "Story editorial de teste", "description": "Dicas revisadas de comparação.", "author": "Equipe de teste", "posterUrl": "https://api.comparacel.com.br/api/v1/media/" + repeatFixtureHash(), "slides": slides, "status": "draft", "reviewed": false, "revision": 0}
	if out := request("POST", "stories", string(documents.JSON(story))); out.Code != 200 {
		t.Fatalf("story draft failed: %d %s", out.Code, out.Body.String())
	}
}

func repeatFixtureHash() string {
	return "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"
}

func exerciseCaptureImport(t *testing.T, request func(string, string, string) *httptest.ResponseRecorder, store *documents.Store) {
	t.Helper()
	ctx := context.Background()
	input := map[string]any{"source": "amazon", "line": "https://www.amazon.com.br/dp/B000123456?tag=fixture-20", "category": "celulares", "downloadImages": false,
		"capture": map[string]any{"version": 1, "source": "amazon", "pageUrl": "https://www.amazon.com.br/dp/B000123456", "capturedAt": time.Now().UTC().Format(time.RFC3339Nano), "name": "Celular Motorola Edge 60 256GB Verde", "brand": "Motorola", "description": "Captura local de teste", "imageUrl": "", "price": 1899.99, "condition": "standard", "specs": []any{map[string]any{"name": "Armazenamento", "value": "256 GB"}}}}
	out := request("POST", "import", string(documents.JSON(input)))
	if out.Code != 200 {
		t.Fatalf("capture import failed: %d %s", out.Code, out.Body.String())
	}
	var result struct {
		Product struct {
			ID string `json:"id"`
		} `json:"product"`
	}
	if json.Unmarshal(out.Body.Bytes(), &result) != nil || result.Product.ID == "" {
		t.Fatal("capture import did not return a product")
	}
	id := result.Product.ID
	docs, e := store.Get(ctx, []string{"products/" + id, "adminImportSources/amazon-B000123456"}, nil)
	if e != nil || docs[0].Data["isActive"] != false || docs[1].Data["productId"] != id {
		t.Fatal("capture must create a draft and preserve its source mapping", e)
	}
	// The same browser cannot immediately bypass the import budget/lease.
	if out := request("POST", "import", string(documents.JSON(input))); out.Code != 429 {
		t.Fatalf("capture import throttle bypassed: %d", out.Code)
	}
	// Release only the fixture's time budget, then replay the identical capture.
	if e = store.Commit(ctx, []documents.Write{{Path: "adminImportBudgets/owner", Operation: "set", Merge: true, Data: map[string]any{"lastAt": json.Number("0")}}}, nil); e != nil {
		t.Fatal(e)
	}
	out = request("POST", "import", string(documents.JSON(input)))
	if out.Code != 200 || json.Unmarshal(out.Body.Bytes(), &result) != nil || result.Product.ID != id {
		t.Fatalf("capture replay changed its product: %d %s", out.Code, out.Body.String())
	}
	var histories int
	if e = store.Pool.QueryRow(ctx, "SELECT count(*) FROM price_history WHERE data->>'productSlug'=$1", id).Scan(&histories); e != nil || histories != 1 {
		t.Fatal("identical capture duplicated price history", histories, e)
	}
	for _, invalid := range []struct{ field, value string }{{"capturedAt", time.Now().Add(-25 * time.Hour).UTC().Format(time.RFC3339)}, {"pageUrl", "https://www.amazon.com.br/dp/B000123457"}} {
		if e = store.Commit(ctx, []documents.Write{{Path: "adminImportBudgets/owner", Operation: "set", Merge: true, Data: map[string]any{"lastAt": json.Number("0")}}}, nil); e != nil {
			t.Fatal(e)
		}
		capture := input["capture"].(map[string]any)
		old := capture[invalid.field]
		capture[invalid.field] = invalid.value
		out = request("POST", "import", string(documents.JSON(input)))
		capture[invalid.field] = old
		if out.Code != 400 {
			t.Fatalf("invalid capture %s accepted: %d %s", invalid.field, out.Code, out.Body.String())
		}
	}
}
