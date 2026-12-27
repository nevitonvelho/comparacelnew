package adminproducts

import (
	"context"
	"encoding/json"
	"fmt"
	"reflect"
	"sort"
	"strings"
	"testing"
	"time"

	"comparacel/backend/internal/documents"
)

type fakeStore struct {
	data   map[string]any
	writes []documents.Write
}

func (s *fakeStore) Get(_ context.Context, paths []string, _ []string) ([]documents.Document, error) {
	out := []documents.Document{}
	for _, path := range paths {
		doc := documents.Document{Path: path}
		if value, ok := s.data[path]; ok {
			doc.Data = value.(map[string]any)
			v := documents.Hash(string(documents.JSON(value)))
			doc.Version = &v
		}
		out = append(out, doc)
	}
	return out, nil
}
func (s *fakeStore) Query(_ context.Context, q documents.Query) (documents.Result, error) {
	keys := []string{}
	for path, value := range s.data {
		if !strings.HasPrefix(path, q.Collection+"/") || strings.Count(path, "/") != 1 {
			continue
		}
		m := value.(map[string]any)
		match := true
		for _, f := range q.Filters {
			if m[f.Field] != f.Value {
				match = false
			}
		}
		if match {
			keys = append(keys, path)
		}
	}
	sort.Strings(keys)
	if q.Limit != nil && len(keys) > *q.Limit {
		keys = keys[:*q.Limit]
	}
	docs, _ := s.Get(context.Background(), keys, nil)
	return documents.Result{Documents: docs, Version: documents.Hash(string(documents.JSON(docs)))}, nil
}
func (s *fakeStore) Commit(_ context.Context, writes []documents.Write, _ []documents.Check) error {
	s.writes = writes
	return nil
}
func references() map[string]any {
	return map[string]any{"brands/brand": map[string]any{"name": "Marca", "legacyId": json.Number("3")}, "categories/cat": map[string]any{"slug": "celulares", "legacyId": json.Number("4")}, "stores/store": map[string]any{"name": "Loja", "legacyId": json.Number("5")}}
}
func TestProductWritesMatchCurrentTypeScript(t *testing.T) {
	now := time.Date(2026, 10, 31, 12, 34, 56, 123000000, time.UTC)
	actor := map[string]any{"uid": "fixture-owner", "email": "owner@example.test"}
	var cases []map[string]any
	for _, creating := range []bool{true, false} {
		for _, price := range []any{json.Number("100"), json.Number("125.123"), nil} {
			for _, specValue := range []string{"8", "12345.67890012345", "0.0000000000005", "-0.0000000000005", "-0", "-1.25", "0x10", "1e20", ""} {
				p := sample()
				p["offers"].([]any)[0].(map[string]any)["price"] = price
				p["specs"].([]any)[0].(map[string]any)["value"] = specValue
				docs := references()
				if !creating {
					p["revision"] = json.Number("7")
					docs["products/fixture-phone"] = map[string]any{"name": "Old name", "meta_title": map[bool]any{true: p["metaTitle"], false: "Título antigo"}[specValue == "8"], "isActive": true, "adminRevision": json.Number("7"), "preserved": map[string]any{"keep": true}, "offers": []any{map[string]any{"id": "offer-1", "storeId": "store", "url": "https://example.test/p?q=a%C3%A7%C3%A3o", "priceCents": json.Number("10000"), "is_available": true, "priceCondition": "pix", "priceFrom": true, "unavailableBy": "shopee-sync", "privateField": "preserved", "unavailableSince": nil}}, "specs": []any{map[string]any{"keySlug": "ram", "group": "Ficha", "evidence": "keep"}}, "highlights": []any{map[string]any{"kind": "pro", "text": "Destaque", "extra": "keep"}}}
				}
				cases = append(cases, map[string]any{"action": "save", "value": p, "documents": docs, "creating": creating, "actor": actor, "now": now.UnixMilli()})
			}
		}
	}
	for _, mode := range []string{"new", "preserve-evidence", "clear-evidence", "wrong-owner", "draft"} {
		p := sample()
		docs := references()
		source := &ImportSource{Key: "awin-fixture", ExternalID: "AWIN12-0123456789abcdef01234567", StoreID: "store", OfferID: "offer-1", PriceCondition: "pix", MatchDecisionID: "match-fixture", Awin: &AwinFeed{AdvertiserID: json.Number("12"), FeedID: "34", ProductID: "56", DestinationURL: "https://example.test/p", UpdatedAt: "2026-10-31T11:00:00Z"}}
		if mode != "new" {
			docs["adminImportSources/awin-fixture"] = map[string]any{"productId": "fixture-phone", "awinSpecEvidence": []any{map[string]any{"slug": "ram", "text": "8 GB", "field": "description", "sourceUrl": "https://example.test/p"}}, "legacyField": "old"}
		}
		if mode == "clear-evidence" {
			source.Awin.SpecEvidence = []any{}
		}
		if mode == "wrong-owner" {
			docs["adminImportSources/awin-fixture"].(map[string]any)["productId"] = "another-phone"
		}
		if mode == "draft" {
			p["isActive"] = false
			p["name"] = "Capa para celular"
		}
		cases = append(cases, map[string]any{"action": "save", "value": p, "documents": docs, "creating": true, "actor": actor, "now": now.UnixMilli(), "source": source})
	}
	expected := oracle(t, cases)
	for i, row := range cases {
		store := &fakeStore{data: row["documents"].(map[string]any)}
		counter := 0
		service := Service{Documents: store, Now: func() time.Time { return now }, NewID: func() (string, error) { counter++; return fmt.Sprintf("generated-%d", counter), nil }}
		source, _ := row["source"].(*ImportSource)
		product, e := service.Save(context.Background(), row["value"], row["creating"].(bool), Actor{UID: "fixture-owner", Email: "owner@example.test"}, source)
		actual := map[string]any{}
		if e != nil {
			err, ok := e.(*documents.Error)
			if !ok {
				t.Fatal(e)
			}
			actual["error"], actual["status"] = err.Message, err.Status
		} else {
			writes := []map[string]any{}
			for _, w := range store.writes {
				writes = append(writes, map[string]any{"path": w.Path, "operation": w.Operation, "data": w.Data})
			}
			actual["value"], actual["writes"] = product, writes
		}
		var normalized any
		_ = json.Unmarshal(documents.JSON(actual), &normalized)
		if !reflect.DeepEqual(normalized, expected[i]) {
			t.Fatalf("save case %d\ngot %s\nwant %s", i, documents.JSON(normalized), documents.JSON(expected[i]))
		}
	}
	t.Logf("%d save/price/spec/audit cases matched TypeScript", len(cases))
}

func TestStatusDeleteAndReferenceWritesMatchTypeScript(t *testing.T) {
	now := time.Date(2026, 10, 31, 12, 34, 56, 123000000, time.UTC)
	actor := Actor{UID: "fixture-owner", Email: "owner@example.test"}
	var cases []map[string]any
	for _, action := range []string{"status", "delete"} {
		for _, mode := range []string{"ok", "stale", "missing", "merged", "ineligible"} {
			docs := references()
			old := map[string]any{"name": "Celular fixture", "categorySlug": "celulares", "adminRevision": json.Number("7"), "isActive": false, "offers": []any{}, "specs": []any{}, "highlights": []any{}}
			if mode != "missing" {
				docs["products/fixture-phone"] = old
			}
			if mode == "merged" {
				old["mergedInto"] = "target"
			}
			if mode == "ineligible" {
				old["name"] = "Capa para celular"
			}
			revision := json.Number("7")
			if mode == "stale" {
				revision = json.Number("6")
			}
			if action == "delete" {
				docs["adminImportSources/source"] = map[string]any{"productId": "fixture-phone"}
			}
			cases = append(cases, map[string]any{"action": action, "id": "fixture-phone", "revision": revision, "value": map[string]any{"revision": revision, "isActive": true}, "documents": docs, "actor": actor, "now": now.UnixMilli()})
		}
	}
	for _, kind := range []string{"brands", "stores"} {
		for _, duplicate := range []bool{false, true} {
			docs := references()
			if duplicate {
				docs[kind+"/duplicate"] = map[string]any{"slug": "new-reference"}
			}
			cases = append(cases, map[string]any{"action": "reference", "value": map[string]any{"kind": kind, "name": "Nova referência", "slug": "new-reference", "website": "https://EXAMPLE.test:443"}, "documents": docs, "actor": actor, "now": now.UnixMilli()})
		}
	}
	expected := oracle(t, cases)
	for i, row := range cases {
		store := &fakeStore{data: row["documents"].(map[string]any)}
		counter := 0
		service := Service{Documents: store, Now: func() time.Time { return now }, NewID: func() (string, error) { counter++; return fmt.Sprintf("generated-%d", counter), nil }}
		var result map[string]any
		var e error
		switch row["action"] {
		case "status":
			result, e = service.SetActive(context.Background(), row["id"].(string), row["value"], actor)
		case "delete":
			result, e = service.Delete(context.Background(), row["id"].(string), row["revision"], actor)
		case "reference":
			result, e = service.CreateReference(context.Background(), row["value"], actor)
		}
		actual := map[string]any{}
		if e != nil {
			err, ok := e.(*documents.Error)
			if !ok {
				t.Fatal(e)
			}
			actual["error"], actual["status"] = err.Message, err.Status
		} else {
			writes := []map[string]any{}
			for _, w := range store.writes {
				data := w.Data
				if data == nil {
					data = map[string]any{}
				}
				writes = append(writes, map[string]any{"path": w.Path, "operation": w.Operation, "data": data})
			}
			actual["value"], actual["writes"] = result, writes
		}
		var normalized any
		_ = json.Unmarshal(documents.JSON(actual), &normalized)
		if !reflect.DeepEqual(normalized, expected[i]) {
			t.Fatalf("lifecycle case %d\ngot %s\nwant %s", i, documents.JSON(normalized), documents.JSON(expected[i]))
		}
	}
	t.Logf("%d status/delete/reference cases matched", len(cases))
}
