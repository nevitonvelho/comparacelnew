package awinsync

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"os/exec"
	"reflect"
	"sort"
	"strings"
	"testing"
	"time"

	"comparacel/backend/internal/adminproducts"
	"comparacel/backend/internal/awinfeed"
	"comparacel/backend/internal/documents"
)

type fixtureReader struct {
	enabled, feedError bool
	programmes         []awinfeed.Programme
	feeds              []awinfeed.Feed
	products           []awinfeed.Product
}

func (f fixtureReader) Configured() bool { return f.enabled }
func (f fixtureReader) Programmes(context.Context) ([]awinfeed.Programme, error) {
	return f.programmes, nil
}
func (f fixtureReader) Feeds(context.Context, []awinfeed.Programme) ([]awinfeed.Feed, error) {
	return f.feeds, nil
}
func (f fixtureReader) Products(context.Context, awinfeed.Feed, awinfeed.Programme) ([]awinfeed.Product, error) {
	if f.feedError {
		return nil, errors.New("fixture feed error")
	}
	return f.products, nil
}

type memoryStore struct{ data map[string]map[string]any }

func (m *memoryStore) Get(_ context.Context, paths []string, _ []string) ([]documents.Document, error) {
	out := []documents.Document{}
	for _, path := range paths {
		v := m.data[path]
		var version *string
		if v != nil {
			s := "v"
			version = &s
		}
		out = append(out, documents.Document{Path: path, Data: v, Version: version})
	}
	return out, nil
}
func (m *memoryStore) Query(_ context.Context, q documents.Query) (documents.Result, error) {
	out := documents.Result{Documents: []documents.Document{}}
	for path, v := range m.data {
		if !strings.HasPrefix(path, q.Collection+"/") {
			continue
		}
		matches := true
		for _, f := range q.Filters {
			if !same(v[f.Field], f.Value) {
				matches = false
			}
		}
		if q.After != nil && docID(documents.Document{Path: path}) <= *q.After {
			matches = false
		}
		if matches {
			s := "v"
			out.Documents = append(out.Documents, documents.Document{Path: path, Data: v, Version: &s})
		}
	}
	sort.Slice(out.Documents, func(i, j int) bool { return out.Documents[i].Path < out.Documents[j].Path })
	if q.Limit != nil && len(out.Documents) > *q.Limit {
		out.Documents = out.Documents[:*q.Limit]
	}
	return out, nil
}
func (m *memoryStore) Commit(_ context.Context, writes []documents.Write, _ []documents.Check) error {
	for _, w := range writes {
		m.data[w.Path] = w.Data
	}
	return nil
}

type captureWriter struct {
	saves []any
	fail  bool
}

func (w *captureWriter) Save(_ context.Context, value any, _ bool, actor adminproducts.Actor, source *adminproducts.ImportSource) (map[string]any, error) {
	if w.fail {
		return nil, errors.New("fixture")
	}
	var src map[string]any
	_ = documents.DecodeJSON(documents.JSON(source), &src)
	if feed, ok := src["awinFeed"].(map[string]any); ok {
		delete(feed, "specEvidence")
	}
	w.saves = append(w.saves, map[string]any{"actor": actor, "value": value, "source": src})
	return nil, nil
}
func sampleDocuments() map[string]map[string]any {
	return map[string]map[string]any{
		"products/phone":            {"name": "Celular fixture", "categorySlug": "celulares", "brandId": "brand", "adminRevision": json.Number("7"), "isActive": true, "specs": []any{}, "highlights": []any{}, "offers": []any{map[string]any{"id": "offer", "storeId": "store", "external_id": "AWIN7-0123456789abcdef01234567", "priceCents": json.Number("10000"), "is_available": true, "url": "https://awin1.com/pclick.php?p=p-1&a=123&m=7"}}},
		"adminImportSources/source": {"productId": "phone", "externalId": "AWIN7-0123456789abcdef01234567", "awinAdvertiserId": json.Number("7"), "awinFeedId": "42", "awinProductId": "p-1", "awinOfferId": "offer", "awinStoreId": "store", "awinDestinationUrl": "https://shop.example/product", "awinFeedUpdatedAt": "old"},
	}
}
func copyDocs(input map[string]map[string]any) map[string]map[string]any {
	var out map[string]map[string]any
	_ = documents.DecodeJSON(documents.JSON(input), &out)
	return out
}
func TestRefreshMatchesOriginalTypeScript(t *testing.T) {
	now := time.Date(2026, 10, 31, 12, 34, 56, 0, time.UTC)
	price := 79.99
	stock := true
	programme := awinfeed.Programme{ID: 7, Currency: "BRL", Domains: []string{"shop.example"}}
	feed := awinfeed.Feed{ID: "42", AdvertiserID: 7, Fresh: true, UpdatedAt: now.Format(time.RFC3339)}
	type fixture struct {
		reader    fixtureReader
		docs      map[string]map[string]any
		saveError bool
	}
	var fixtures []fixture
	for _, mode := range []string{"available", "hidden-unknown-stock", "reactivate-explicit-stock", "hidden-explicit-no-stock", "unavailable", "missing-row", "null-price", "disabled", "stale-feed", "already-current", "other-feed", "missing-product", "invalid-slug", "missing-offer", "wrong-store", "wrong-external-type", "save-conflict", "feed-error", "cursor-rotation"} {
		f := fixture{reader: fixtureReader{enabled: true, programmes: []awinfeed.Programme{programme}, feeds: []awinfeed.Feed{feed}, products: []awinfeed.Product{{ID: "p-1", Price: &price, InStock: &stock}}}, docs: sampleDocuments()}
		source := f.docs["adminImportSources/source"]
		offer := f.docs["products/phone"]["offers"].([]any)[0].(map[string]any)
		switch mode {
		case "hidden-unknown-stock":
			offer["is_available"] = false
			f.reader.products[0].InStock = nil
		case "reactivate-explicit-stock":
			offer["is_available"] = false
		case "hidden-explicit-no-stock":
			offer["is_available"] = false
			v := false
			f.reader.products[0].InStock = &v
		case "unavailable":
			v := false
			f.reader.products[0].InStock = &v
		case "missing-row":
			f.reader.products[0].ID = "unmapped"
		case "null-price":
			f.reader.products[0].Price = nil
		case "disabled":
			f.reader.enabled = false
		case "stale-feed":
			f.reader.feeds[0].Fresh = false
		case "already-current":
			source["awinFeedUpdatedAt"] = feed.UpdatedAt
		case "other-feed":
			source["awinFeedId"] = "other"
		case "missing-product":
			delete(f.docs, "products/phone")
		case "invalid-slug":
			source["productId"] = "Invalid ID"
		case "missing-offer":
			source["awinOfferId"] = "missing"
		case "wrong-store":
			source["awinStoreId"] = "other"
		case "wrong-external-type":
			source["externalId"] = json.Number("123")
		case "save-conflict":
			f.saveError = true
		case "feed-error":
			f.reader.feedError = true
		case "cursor-rotation":
			f.docs["adminImportSources/aaa"] = clone(source)
			f.docs[statePath] = map[string]any{"cursors": map[string]any{"42": "aaa"}}
		}
		fixtures = append(fixtures, f)
	}
	rows := []any{}
	for _, f := range fixtures {
		rows = append(rows, map[string]any{"enabled": f.reader.enabled, "programmes": f.reader.programmes, "feeds": f.reader.feeds, "products": f.reader.products, "feedError": f.reader.feedError, "documents": f.docs, "saveError": f.saveError, "now": now.UnixMilli()})
	}
	cmd := exec.Command("node", "../../tests/awin-sync-reference.mjs")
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
	for i, f := range fixtures {
		store := &memoryStore{data: copyDocs(f.docs)}
		writer := &captureWriter{saves: []any{}, fail: f.saveError}
		service := Service{Documents: store, Products: writer, Reader: f.reader, Now: func() time.Time { return now }}
		result, e := service.Run(context.Background())
		cursors := store.data[statePath]["cursors"]
		if cursors == nil {
			cursors = map[string]any{}
		}
		actual := map[string]any{"value": result, "saves": writer.saves, "cursors": cursors}
		if e != nil {
			delete(actual, "value")
			actual["error"] = true
		}
		var normalized any
		_ = json.Unmarshal(documents.JSON(actual), &normalized)
		if !reflect.DeepEqual(normalized, expected[i]) {
			t.Fatalf("case %d actual %s expected %s", i, documents.JSON(normalized), documents.JSON(expected[i]))
		}
	}
	t.Logf("%d mapped-offer refresh cases matched TypeScript", len(fixtures))
}
