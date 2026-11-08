//go:build integration

package adminproducts

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/testsupport"
)

func seed(t *testing.T, store *documents.Store) {
	t.Helper()
	writes := []documents.Write{}
	for path, value := range references() {
		writes = append(writes, documents.Write{Path: path, Operation: "create", Data: value.(map[string]any)})
	}
	if e := store.Commit(context.Background(), writes, nil); e != nil {
		t.Fatal(e)
	}
}
func TestNativeProductLifecycleHistoryAuditAndRollback(t *testing.T) {
	ctx := context.Background()
	pool := testsupport.Database(t)
	store := documents.New(pool, "test")
	seed(t, store)
	service := Service{Documents: store, Now: func() time.Time { return time.Date(2026, 10, 31, 12, 34, 56, 123000000, time.UTC) }}
	actor := Actor{UID: "owner", Email: "owner@example.test"}
	input := sample()
	input["specs"].([]any)[0].(map[string]any)["value"] = "1e20"
	result, e := service.Save(ctx, input, true, actor, nil)
	if e != nil || result["revision"] != json.Number("1") {
		t.Fatal("create", e)
	}
	docs, e := store.Get(ctx, []string{"products/fixture-phone"}, nil)
	if e != nil {
		t.Fatal(e)
	}
	if docs[0].Data["bestPriceCents"] != json.Number("10013") || docs[0].Data["isActive"] != true {
		t.Fatal("price/activity projection differs")
	}
	if _, e = service.Save(ctx, input, true, actor, nil); e == nil {
		t.Fatal("duplicate create accepted")
	}
	input["revision"] = json.Number("1")
	input["description"] = "Edited"
	if _, e = service.Save(ctx, input, false, actor, nil); e != nil {
		t.Fatal(e)
	}
	if _, e = service.Save(ctx, input, false, actor, nil); e == nil {
		t.Fatal("stale revision accepted")
	}
	history, e := store.Count(ctx, documents.Query{Collection: "priceHistory"})
	if e != nil || history != 1 {
		t.Fatal("unchanged price duplicated history", history, e)
	}
	input["revision"] = json.Number("2")
	input["offers"].([]any)[0].(map[string]any)["price"] = json.Number("90")
	if _, e = service.Save(ctx, input, false, actor, nil); e != nil {
		t.Fatal(e)
	}
	history, _ = store.Count(ctx, documents.Query{Collection: "priceHistory"})
	if history != 2 {
		t.Fatal("price change not recorded")
	}
	if _, e = service.SetActive(ctx, "fixture-phone", map[string]any{"revision": json.Number("3"), "isActive": false}, actor); e != nil {
		t.Fatal(e)
	}
	if e = store.Commit(ctx, []documents.Write{{Path: "adminImportSources/source", Operation: "create", Data: map[string]any{"productId": "fixture-phone"}}}, nil); e != nil {
		t.Fatal(e)
	}
	if _, e = service.Delete(ctx, "fixture-phone", json.Number("4"), actor); e != nil {
		t.Fatal(e)
	}
	docs, _ = store.Get(ctx, []string{"products/fixture-phone", "adminImportSources/source"}, nil)
	if docs[0].Version != nil || docs[1].Version != nil {
		t.Fatal("delete left product/import source")
	}
	audits, e := store.Count(ctx, documents.Query{Collection: "adminAudit"})
	if e != nil || audits != 5 {
		t.Fatal("audit count", audits, e)
	}
	var projected int
	if e = pool.QueryRow(ctx, "SELECT count(*) FROM products").Scan(&projected); e != nil || projected != 0 {
		t.Fatal("delete left projection", e)
	}
	// A missing reference must not leave a product/history/audit behind.
	input = sample()
	input["brandId"] = "missing"
	if _, e = service.Save(ctx, input, true, actor, nil); e == nil {
		t.Fatal("missing brand accepted")
	}
	count, _ := store.Count(ctx, documents.Query{Collection: "adminAudit"})
	if count != audits {
		t.Fatal("failed save left audit")
	}
}

type racingStore struct {
	*documents.Store
	once bool
}

func (s *racingStore) Commit(ctx context.Context, writes []documents.Write, checks []documents.Check) error {
	if !s.once {
		s.once = true
		if e := s.Store.Commit(ctx, []documents.Write{{Path: "products/fixture-phone", Operation: "update", Data: map[string]any{"adminRevision": json.Number("2"), "description": "Concurrent editor"}}}, nil); e != nil {
			return e
		}
	}
	return s.Store.Commit(ctx, writes, checks)
}
func TestNativeProductEditNeverOverwritesConcurrentRevision(t *testing.T) {
	ctx := context.Background()
	store := documents.New(testsupport.Database(t), "test")
	seed(t, store)
	service := Service{Documents: store}
	actor := Actor{UID: "owner"}
	input := sample()
	if _, e := service.Save(ctx, input, true, actor, nil); e != nil {
		t.Fatal(e)
	}
	input["revision"] = json.Number("1")
	input["description"] = "Stale editor"
	service.Documents = &racingStore{Store: store}
	if _, e := service.Save(ctx, input, false, actor, nil); e == nil {
		t.Fatal("concurrent revision overwritten")
	}
	docs, _ := store.Get(ctx, []string{"products/fixture-phone"}, nil)
	if docs[0].Data["description"] != "Concurrent editor" {
		t.Fatal("concurrent edit lost")
	}
	audits, _ := store.Count(ctx, documents.Query{Collection: "adminAudit"})
	if audits != 1 {
		t.Fatal("failed transaction wrote audit")
	}
}
