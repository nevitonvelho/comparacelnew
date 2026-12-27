package adminproducts

import (
	"bytes"
	"context"
	"encoding/json"
	"os/exec"
	"reflect"
	"strings"
	"testing"
	"time"

	"comparacel/backend/internal/documents"
)

func TestCategoryMutationsMatchTypeScriptRoute(t *testing.T) {
	now := time.Date(2026, 10, 31, 12, 34, 56, 0, time.UTC)
	actor := Actor{UID: "owner", Email: "owner@example.test"}
	docs := map[string]any{"categories/legacy": map[string]any{"slug": "celulares", "name": "Celulares", "unknown": "preserve"}, "products/phone": map[string]any{"categorySlug": "celulares", "isActive": true, "imageUrl": "https://example.test/image"}}
	rows := []map[string]any{}
	add := func(input any, data map[string]any) {
		rows = append(rows, map[string]any{"input": input, "documents": data, "actor": actor, "now": now.UnixMilli()})
	}
	for _, name := range []string{" Áudio e Vídeo ", "Celulares", "api", "", " \ufeff ", strings.Repeat("a", 121), "你好", "Acessórios BR"} {
		add(map[string]any{"name": name}, docs)
	}
	for _, id := range []any{"api", "produto", "marca", "perfil", "minha-conta", "novos", "bad_id", "", strings.Repeat("a", 141), nil, json.Number("3")} {
		add(map[string]any{"name": "Nova categoria", "slug": id}, docs)
	}
	entry := func() map[string]any {
		return map[string]any{"id": "celulares", "showOnHome": true, "order": json.Number("1"), "representativeProductId": "phone"}
	}
	for _, limit := range []any{nil, true, "1", json.Number("-1"), json.Number("0"), json.Number("1.5"), json.Number("100"), json.Number("101")} {
		add(map[string]any{"homeLimit": limit, "categories": []any{entry()}}, docs)
	}
	for field, values := range map[string][]any{"id": {nil, "missing", json.Number("1")}, "showOnHome": {nil, "true", false}, "order": {nil, "1", json.Number("-1"), json.Number("1.5"), json.Number("999"), json.Number("1000")}, "representativeProductId": {nil, true, "", "missing", "bad_id", strings.Repeat("a", 401)}, "seoTitle": {nil, true, "", " Celulares: compare preços ", strings.Repeat("ç", 70), strings.Repeat("a", 71)}, "seoDescription": {nil, "", "Compare celulares.", strings.Repeat("a", 161)}} {
		for _, value := range values {
			m := entry()
			m[field] = value
			add(map[string]any{"homeLimit": json.Number("1"), "categories": []any{m}}, docs)
		}
	}
	for _, entries := range []any{nil, []any{}, []any{nil}, []any{entry(), entry()}} {
		add(map[string]any{"homeLimit": json.Number("0"), "categories": entries}, docs)
	}
	for field, values := range map[string][]any{"categorySlug": {"other", nil}, "isActive": {false, nil, "true"}, "imageUrl": {"", nil, false}} {
		for _, value := range values {
			copy := copyMap(docs)
			product := copyMap(docs["products/phone"])
			product[field] = value
			copy["products/phone"] = product
			add(map[string]any{"homeLimit": json.Number("1"), "categories": []any{entry()}}, copy)
		}
	}
	missing := entry()
	delete(missing, "representativeProductId")
	add(map[string]any{"homeLimit": json.Number("1"), "categories": []any{missing}}, docs)
	cmd := exec.Command("node", "../../tests/admin-categories-reference.mjs")
	cmd.Stdin = bytes.NewReader(documents.JSON(rows))
	raw, e := cmd.Output()
	if e != nil {
		if exit, ok := e.(*exec.ExitError); ok {
			t.Fatalf("oracle %s", exit.Stderr)
		}
		t.Fatal(e)
	}
	var expected []any
	if e = json.Unmarshal(raw, &expected); e != nil {
		t.Fatal(e)
	}
	for i, row := range rows {
		store := &fakeStore{data: row["documents"].(map[string]any)}
		service := Service{Documents: store, Now: func() time.Time { return now }, NewID: func() (string, error) { return "generated-1", nil }}
		e := service.SaveCategories(context.Background(), row["input"], actor)
		actual := map[string]any{"saved": true, "writes": store.writes}
		if e != nil {
			err, ok := e.(*documents.Error)
			if !ok {
				t.Fatal(e)
			}
			actual = map[string]any{"error": err.Message, "status": err.Status, "writes": []any{}}
		}
		// Write DTOs have optional merge=false; compare the route's actual operations.
		if e == nil {
			writes := []any{}
			for _, w := range store.writes {
				writes = append(writes, map[string]any{"path": w.Path, "operation": w.Operation, "data": w.Data})
			}
			actual["writes"] = writes
		}
		var normalized any
		_ = json.Unmarshal(documents.JSON(actual), &normalized)
		if !reflect.DeepEqual(normalized, expected[i]) {
			t.Fatalf("case %d got %s expected %s", i, documents.JSON(normalized), documents.JSON(expected[i]))
		}
	}
	t.Logf("%d category mutation cases matched original Next route", len(rows))
}
