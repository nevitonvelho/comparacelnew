//go:build integration

package catalogprojection_test

import (
	"context"
	"reflect"
	"testing"
	"time"

	"comparacel/backend/internal/catalogprojection"
	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/testsupport"
)

func TestReindexRestoresDerivedKeysWithoutChangingDocuments(t *testing.T) {
	pool := testsupport.Database(t)
	ctx := context.Background()
	store := documents.New(pool, "fixture")
	for _, id := range []string{"a", "b", "c"} {
		if e := store.Commit(ctx, []documents.Write{{Path: "products/" + id, Operation: "create", Data: map[string]any{"name": "Samsung Galaxy S25 128GB Preto", "brandName": "Samsung", "ean": "4006381333931"}}}, nil); e != nil {
			t.Fatal(e)
		}
	}
	before, e := store.Get(ctx, []string{"products/a", "products/b", "products/c"}, nil)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = pool.Exec(ctx, "DELETE FROM catalog_match_keys; DELETE FROM catalog_match_products"); e != nil {
		t.Fatal(e)
	}
	for attempt := 0; attempt < 2; attempt++ {
		count, e := catalogprojection.Reindex(ctx, pool, 2, time.Now)
		if e != nil || count != 3 {
			t.Fatal("reindex failed", count, e)
		}
	}
	after, e := store.Get(ctx, []string{"products/a", "products/b", "products/c"}, nil)
	if e != nil || !reflect.DeepEqual(before, after) {
		t.Fatal("reindex changed product or version", e)
	}
	ids, e := dbgen.New(pool).LookupMatchingProducts(ctx, catalogprojection.LookupHash("gtin", "04006381333931"))
	if e != nil || !reflect.DeepEqual(ids, []string{"a", "b", "c"}) {
		t.Fatal("derived keys differ", ids, e)
	}
	var outbox int
	if e = pool.QueryRow(ctx, "SELECT count(*) FROM worker_jobs").Scan(&outbox); e != nil || outbox != 3 {
		t.Fatal("reindex published unnecessary invalidations", outbox, e)
	}
}
