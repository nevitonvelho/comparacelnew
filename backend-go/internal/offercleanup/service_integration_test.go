//go:build integration

package offercleanup

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/testsupport"
)

func input(t *testing.T, text string) map[string]any {
	t.Helper()
	var data map[string]any
	if e := documents.DecodeJSON([]byte(text), &data); e != nil {
		t.Fatal(e)
	}
	return data
}

func TestCleanupAtomicAuditedPagedAndIdempotent(t *testing.T) {
	ctx := context.Background()
	pool := testsupport.Database(t)
	store := documents.New(pool, "test")
	now := time.Date(2026, 10, 31, 12, 0, 0, 0, time.UTC)
	active := input(t, `{"name":"Fixture","adminRevision":7,"isActive":true,"is_active":true,"bestPriceCents":100,"unknown":{"keep":true},"offers":[{"id":"expired","is_available":false,"unavailableSince":0},{"id":"good","is_available":true,"url":"https://example.test/p","priceCents":100},{"id":"invalid","is_available":true,"url":"","priceCents":50}]}`)
	if e := store.Commit(ctx, []documents.Write{
		{Path: "products/a", Operation: "create", Data: active},
		{Path: "products/b", Operation: "create", Data: input(t, `{"name":"Empty","offers":[],"isActive":true}`)},
		{Path: "products/c", Operation: "create", Data: input(t, `{"name":"Draft","offers":[{"is_available":true,"url":"https://example.test/p","priceCents":100}],"isActive":false,"is_active":false,"bestPriceCents":100}`)},
		{Path: "products/d", Operation: "create", Data: input(t, `{"mergedInto":"a","offers":[],"isActive":true}`)},
	}, nil); e != nil {
		t.Fatal(e)
	}
	before, _ := store.Get(ctx, []string{"products/a"}, nil)
	dry, e := Run(ctx, store, now, 1, false)
	if e != nil || dry.Scanned != 4 || dry.ProductsChanged != 2 || dry.Removed != 1 {
		t.Fatalf("dry run %+v %v", dry, e)
	}
	unchanged, _ := store.Get(ctx, []string{"products/a"}, nil)
	if *before[0].Version != *unchanged[0].Version {
		t.Fatal("dry run wrote data")
	}
	stats, e := Run(ctx, store, now, 1, true)
	if e != nil || stats.ProductsChanged != 2 || stats.Removed != 1 {
		t.Fatalf("apply %+v %v", stats, e)
	}
	rows, e := store.Get(ctx, []string{"products/a", "products/b", "products/c", "products/d"}, nil)
	if e != nil {
		t.Fatal(e)
	}
	if rows[0].Data["adminRevision"] != json.Number("8") || rows[0].Data["unknown"] == nil || rows[0].Data["isActive"] != true || len(rows[0].Data["offers"].([]any)) != 2 {
		t.Fatal("product patch lost fields or changed active state")
	}
	if rows[1].Data["isActive"] != false || rows[2].Data["isActive"] != false || rows[3].Data["isActive"] != true {
		t.Fatal("draft/merged/empty rule differs")
	}
	count, e := store.Count(ctx, documents.Query{Collection: "adminAudit"})
	if e != nil || count != 2 {
		t.Fatalf("audit %d %v", count, e)
	}
	var pending int
	if e = pool.QueryRow(ctx, "SELECT count(*) FROM worker_jobs WHERE kind='cache.invalidate' AND status='pending'").Scan(&pending); e != nil || pending < 2 {
		t.Fatalf("cache outbox %d %v", pending, e)
	}
	replay, e := Run(ctx, store, now.Add(24*time.Hour), 2, true)
	if e != nil || replay.ProductsChanged != 0 {
		t.Fatalf("replay %+v %v", replay, e)
	}
	count, _ = store.Count(ctx, documents.Query{Collection: "adminAudit"})
	if count != 2 {
		t.Fatal("duplicate audit on replay")
	}
	var projected bool
	if e = pool.QueryRow(ctx, "SELECT is_active FROM products WHERE firebase_id='b'").Scan(&projected); e != nil || projected {
		t.Fatal("projection stale", e)
	}
}

type concurrentStore struct {
	*documents.Store
	once bool
	t    *testing.T
}

func (s *concurrentStore) Commit(ctx context.Context, writes []documents.Write, checks []documents.Check) error {
	if !s.once {
		s.once = true
		if e := s.Store.Commit(ctx, []documents.Write{{Path: "products/a", Operation: "update", Data: input(s.t, `{"name":"Edited concurrently","isActive":true,"is_active":true,"bestPriceCents":120,"offers":[{"id":"recovered","is_available":true,"url":"https://example.test/recovered","priceCents":120}]}`)}}, nil); e != nil {
			return e
		}
	}
	return s.Store.Commit(ctx, writes, checks)
}
func TestConcurrentRecoveryPreventsExpiredOfferDeletion(t *testing.T) {
	ctx := context.Background()
	store := documents.New(testsupport.Database(t), "test")
	if e := store.Commit(ctx, []documents.Write{{Path: "products/a", Operation: "create", Data: input(t, `{"name":"Old","isActive":true,"offers":[{"id":"recovered","is_available":false,"unavailableSince":0}]}`)}}, nil); e != nil {
		t.Fatal(e)
	}
	stats, e := Run(ctx, &concurrentStore{Store: store, t: t}, time.Now(), 100, true)
	if e != nil || stats.ProductsChanged != 0 || stats.Removed != 0 {
		t.Fatalf("recovery overwritten: %+v %v", stats, e)
	}
	rows, _ := store.Get(ctx, []string{"products/a"}, nil)
	if rows[0].Data["name"] != "Edited concurrently" || len(rows[0].Data["offers"].([]any)) != 1 {
		t.Fatal("concurrent edit lost")
	}
	count, _ := store.Count(ctx, documents.Query{Collection: "adminAudit"})
	if count != 0 {
		t.Fatal("audit survived failed transaction")
	}
}
