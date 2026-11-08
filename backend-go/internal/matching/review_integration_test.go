//go:build integration

package matching

import (
	"context"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/testsupport"
)

func TestManualReviewChecksVariantsAndHasOneConcurrentWinner(t *testing.T) {
	pool := testsupport.Database(t)
	ctx := context.Background()
	store := documents.New(pool, "fixture")
	service := New(store, nil)
	for _, id := range []string{"same", "different"} {
		name := "Celular Samsung Galaxy S25 128GB Preto"
		if id == "different" {
			name = "Celular Samsung Galaxy S25 256GB Azul"
		}
		if e := store.Commit(ctx, []documents.Write{{Path: "products/" + id, Operation: "create", Data: map[string]any{"name": name, "brandName": "Samsung", "ean": "4006381333931"}}}, nil); e != nil {
			t.Fatal(e)
		}
	}
	capture := map[string]any{"name": "Celular Samsung Galaxy S25 128GB Preto", "brand": "Samsung", "ean": "4006381333931", "source": "amazon", "external_id": "B012345678"}
	id := strings.Repeat("a", 64)
	decision := map[string]any{"candidates": []any{map[string]any{"product_id": "same"}, map[string]any{"product_id": "different"}}}
	if _, e := pool.Exec(ctx, `INSERT INTO catalog_match_reviews(listing_hash,decision_id,status,capture,decision,created_at,updated_at) VALUES($1,'11111111-1111-4111-8111-111111111111','pending',$2,$3,$4,$4)`, id, documents.JSON(capture), documents.JSON(decision), time.Now()); e != nil {
		t.Fatal(e)
	}
	if e := service.Approve(ctx, id, "different", "actor"); e == nil {
		t.Fatal("manual review bypassed variant conflicts")
	}
	paths := []string{"adminImportSources/amazon-B012345678"}
	before, e := store.Get(ctx, paths, nil)
	if e != nil || before[0].Data != nil {
		t.Fatal("rejected review left a mapping")
	}
	var winners atomic.Int32
	var wg sync.WaitGroup
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if service.Approve(ctx, id, "same", "actor") == nil {
				winners.Add(1)
			}
		}()
	}
	wg.Wait()
	if winners.Load() != 1 {
		t.Fatal("concurrent review had more than one winner", winners.Load())
	}
	after, e := store.Get(ctx, paths, nil)
	if e != nil || after[0].Data["productId"] != "same" {
		t.Fatal("confirmed mapping differs", e)
	}
	var status string
	if e = pool.QueryRow(ctx, "SELECT status FROM catalog_match_reviews WHERE listing_hash=$1", id).Scan(&status); e != nil || status != "approved" {
		t.Fatal("review status not committed", status, e)
	}
	var journal int
	if e = pool.QueryRow(ctx, "SELECT count(*) FROM change_journal WHERE document_path=$1", paths[0]).Scan(&journal); e != nil || journal != 1 {
		t.Fatal("mapping was not committed exactly once", journal, e)
	}
}
