//go:build integration

package documents

import (
	"comparacel/backend/internal/database"
	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/migrations"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func testStore(t *testing.T) *Store {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Fatal("TEST_DATABASE_URL required for integration tests")
	}
	ctx := context.Background()
	base, e := pgxpool.New(ctx, dsn)
	if e != nil {
		t.Fatal(e)
	}
	defer base.Close()
	var name string
	if e = base.QueryRow(ctx, "SELECT current_database()").Scan(&name); e != nil || !strings.HasSuffix(name, "_test") {
		t.Fatal("integration tests require a dedicated *_test database")
	}
	if _, e = base.Exec(ctx, "CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public"); e != nil {
		t.Fatal(e)
	}
	schema := fmt.Sprintf("test_%d_%d", os.Getpid(), time.Now().UnixNano())
	identifier := pgx.Identifier{schema}.Sanitize()
	if _, e = base.Exec(ctx, "CREATE SCHEMA "+identifier); e != nil {
		t.Fatal(e)
	}
	c, e := pgxpool.ParseConfig(dsn)
	if e != nil {
		t.Fatal(e)
	}
	c.MaxConns = 20
	c.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	p, e := pgxpool.NewWithConfig(ctx, c)
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() {
		p.Close()
		cleanup, e := pgxpool.New(context.Background(), dsn)
		if e == nil {
			defer cleanup.Close()
			_, _ = cleanup.Exec(context.Background(), "DROP SCHEMA "+identifier+" CASCADE")
		}
	})
	if e = database.Migrate(ctx, p, migrations.Files); e != nil {
		t.Fatal(e)
	}
	if _, e = p.Exec(ctx, `INSERT INTO firebase_imports(id,checksum,source_project,manifest,created_at) VALUES('11111111-1111-1111-1111-111111111111','fixture','test','{}',now())`); e != nil {
		t.Fatal(e)
	}
	return New(p, "test")
}

func TestJobIdempotencyClaimsAndStaleLease(t *testing.T) {
	s := testStore(t)
	ctx := context.Background()
	q := dbgen.New(s.Pool)
	input := dbgen.EnqueueJobParams{Kind: "fixture", IdempotencyKey: "fixture:1", Payload: []byte(`{"id":1}`), MaxAttempts: 3}
	id, err := q.EnqueueJob(ctx, input)
	if err != nil {
		t.Fatal(err)
	}
	other, err := q.EnqueueJob(ctx, input)
	if err != nil || id != other {
		t.Fatal("idempotency failed", err)
	}
	input.Payload = []byte(`{"id":2}`)
	if _, err = q.EnqueueJob(ctx, input); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatal("same key accepted different payload", err)
	}
	var claims atomic.Int32
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			_, e := q.ClaimJob(ctx, dbgen.ClaimJobParams{Column1: []string{"fixture"}, LeaseToken: pgtype.Text{String: fmt.Sprint(i), Valid: true}, Column3: 60})
			if e == nil {
				claims.Add(1)
			} else if !errors.Is(e, pgx.ErrNoRows) {
				t.Error(e)
			}
		}(i)
	}
	wg.Wait()
	if claims.Load() != 1 {
		t.Fatal("job claimed more than once", claims.Load())
	}
	if _, err = s.Pool.Exec(ctx, "UPDATE worker_jobs SET lease_until=now()-interval '1 second' WHERE id=$1", id); err != nil {
		t.Fatal(err)
	}
	job, err := q.ClaimJob(ctx, dbgen.ClaimJobParams{Column1: []string{"fixture"}, LeaseToken: pgtype.Text{String: "new-owner", Valid: true}, Column3: 60})
	if err != nil || job.Attempts != 2 {
		t.Fatal(job, err)
	}
	n, err := q.FinishJob(ctx, dbgen.FinishJobParams{ID: id, LeaseToken: pgtype.Text{String: "old-owner", Valid: true}})
	if err != nil || n != 0 {
		t.Fatal("stale worker acknowledged job", err)
	}
	n, err = q.FinishJob(ctx, dbgen.FinishJobParams{ID: id, LeaseToken: job.LeaseToken})
	if err != nil || n != 1 {
		t.Fatal("current lease failed", err)
	}
}
func TestCommitReadCursorGroupsAndAtomicRollback(t *testing.T) {
	s := testStore(t)
	ctx := context.Background()
	writes := []Write{{Path: "products/b", Operation: "create", Data: map[string]any{"name": "Modelo B", "isActive": true, "categorySlug": "celulares"}}, {Path: "products/a", Operation: "create", Data: map[string]any{"name": "Modelo A", "isActive": false, "categorySlug": "celulares"}}}
	if e := s.Commit(ctx, writes, nil); e != nil {
		t.Fatal(e)
	}
	docs, e := s.Get(ctx, []string{"products/b", "products/missing", "products/a"}, []string{"name"})
	if e != nil {
		t.Fatal(e)
	}
	if docs[1].Data != nil || docs[0].Data["name"] != "Modelo B" || len(docs[0].Data) != 1 {
		t.Fatal(docs)
	}
	result, e := s.Query(ctx, Query{Collection: "products", Order: []Order{{Field: "__name__", Direction: "asc"}}})
	if e != nil || len(result.Documents) != 2 || result.Documents[0].Path != "products/a" {
		t.Fatal(result, e)
	}
	after := "a"
	limit := 1
	result, e = s.Query(ctx, Query{Collection: "products", After: &after, Limit: &limit, Order: []Order{{Field: "__name__", Direction: "asc"}}})
	if e != nil || len(result.Documents) != 1 || result.Documents[0].Path != "products/b" {
		t.Fatal(result, e)
	}
	count, e := s.Count(ctx, Query{Collection: "products", Filters: []Filter{{Field: "isActive", Operator: "==", Value: true}}})
	if e != nil || count != 1 {
		t.Fatal(count, e)
	}
	if e = s.Commit(ctx, []Write{{Path: "products/c", Operation: "create", Data: map[string]any{"name": "C"}}, {Path: "products/b", Operation: "create"}}, nil); e == nil {
		t.Fatal("expected conflict")
	}
	missing, _ := s.Get(ctx, []string{"products/c"}, nil)
	if missing[0].Data != nil {
		t.Fatal("partial transaction persisted")
	}
	if e = s.Commit(ctx, []Write{{Path: "users/uid/likedProducts/b", Operation: "create", Data: map[string]any{"productId": "b"}}}, nil); e != nil {
		t.Fatal(e)
	}
	group, e := s.Query(ctx, Query{Collection: "likedProducts", Group: true})
	if e != nil || len(group.Documents) != 1 {
		t.Fatal(group, e)
	}
	if e = s.Commit(ctx, []Write{{Path: "products/a", Operation: "delete"}}, nil); e != nil {
		t.Fatal(e)
	}
	var remaining int
	if e = s.Pool.QueryRow(ctx, "SELECT count(*) FROM products WHERE firebase_id='a'").Scan(&remaining); e != nil || remaining != 0 {
		t.Fatal("projection deletion failed", e)
	}
}
func TestConcurrentCreateAndVersionCheckHaveOneWinner(t *testing.T) {
	s := testStore(t)
	ctx := context.Background()
	var winners atomic.Int32
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			e := s.Commit(ctx, []Write{{Path: "products/unique", Operation: "create", Data: map[string]any{"name": "Unique"}}}, nil)
			if e == nil {
				winners.Add(1)
			} else {
				var conflict *Error
				if !errors.As(e, &conflict) || conflict.Status != 409 {
					t.Error(e)
				}
			}
		}()
	}
	wg.Wait()
	if winners.Load() != 1 {
		t.Fatal("duplicate creation", winners.Load())
	}
	docs, e := s.Get(ctx, []string{"products/unique"}, nil)
	if e != nil {
		t.Fatal(e)
	}
	winners.Store(0)
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			if s.Commit(ctx, []Write{{Path: "products/unique", Operation: "update", Data: map[string]any{"name": fmt.Sprint(i)}}}, []Check{{Path: "products/unique", Version: docs[0].Version}}) == nil {
				winners.Add(1)
			}
		}(i)
	}
	wg.Wait()
	if winners.Load() != 1 {
		t.Fatal("optimistic update lost atomicity", winners.Load())
	}
}
func TestQueryVersionDetectsConcurrentPhantom(t *testing.T) {
	s := testStore(t)
	ctx := context.Background()
	q := Query{Collection: "products"}
	before, e := s.Query(ctx, q)
	if e != nil {
		t.Fatal(e)
	}
	if e = s.Commit(ctx, []Write{{Path: "products/new", Operation: "create", Data: map[string]any{"name": "New"}}}, nil); e != nil {
		t.Fatal(e)
	}
	if e = s.Commit(ctx, []Write{{Path: "products/other", Operation: "create"}}, []Check{{Query: &q, Version: &before.Version}}); e == nil {
		t.Fatal("phantom not detected")
	}
}

func TestCollectionLocksAllowIndependentWrites(t *testing.T) {
	s := testStore(t)
	ctx := context.Background()
	tx, e := s.Pool.Begin(ctx)
	if e != nil {
		t.Fatal(e)
	}
	defer tx.Rollback(ctx)
	digest := sha256.Sum256([]byte("collection:products"))
	if _, e = tx.Exec(ctx, "SELECT pg_advisory_xact_lock($1)", int64(binary.BigEndian.Uint64(digest[:8]))); e != nil {
		t.Fatal(e)
	}
	independent, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	if e = s.Commit(independent, []Write{{Path: "brands/independent", Operation: "create", Data: map[string]any{"name": "Marca"}}}, nil); e != nil {
		t.Fatal("independent collection blocked", e)
	}
	blocked, stop := context.WithTimeout(ctx, 100*time.Millisecond)
	defer stop()
	if e = s.Commit(blocked, []Write{{Path: "products/blocked", Operation: "create"}}, nil); e == nil {
		t.Fatal("writer bypassed collection lock")
	}
	docs, e := s.Get(ctx, []string{"products/blocked"}, nil)
	if e != nil || docs[0].Data != nil {
		t.Fatal("cancelled transaction wrote data", e)
	}
}

func TestMatchingProjectionAndCacheOutboxRollbackTogether(t *testing.T) {
	s := testStore(t)
	ctx := context.Background()
	q := dbgen.New(s.Pool)
	initial := map[string]any{"name": "Celular Samsung Galaxy S25 128GB Preto", "brandName": "Samsung", "gtin": "4006381333931"}
	if e := s.Commit(ctx, []Write{{Path: "products/indexed", Operation: "create", Data: initial}}, nil); e != nil {
		t.Fatal(e)
	}
	lookup := func(gtin string) []string {
		ids, e := q.LookupMatchingProducts(ctx, Hash("gtin\x00"+gtin))
		if e != nil {
			t.Fatal(e)
		}
		return ids
	}
	if ids := lookup("04006381333931"); len(ids) != 1 || ids[0] != "indexed" {
		t.Fatal("matching index missing", ids)
	}
	var before int
	if e := s.Pool.QueryRow(ctx, "SELECT count(*) FROM worker_jobs WHERE kind='cache.invalidate'").Scan(&before); e != nil || before != 1 {
		t.Fatal("outbox not published", before, e)
	}
	if e := s.Commit(ctx, []Write{{Path: "products/indexed", Operation: "update", Data: map[string]any{"gtin": "7894900011517"}}, {Path: "products/indexed", Operation: "create"}}, nil); e == nil {
		t.Fatal("expected conflict")
	}
	var after int
	if e := s.Pool.QueryRow(ctx, "SELECT count(*) FROM worker_jobs WHERE kind='cache.invalidate'").Scan(&after); e != nil || after != before {
		t.Fatal("rollback left cache jobs", after, e)
	}
	if len(lookup("04006381333931")) != 1 || len(lookup("07894900011517")) != 0 {
		t.Fatal("rollback left different identity keys")
	}
	if e := s.Commit(ctx, []Write{{Path: "products/indexed", Operation: "delete"}}, nil); e != nil {
		t.Fatal(e)
	}
	if len(lookup("04006381333931")) != 0 {
		t.Fatal("deleted product retained matching key")
	}
	if e := s.Pool.QueryRow(ctx, "SELECT count(*) FROM catalog_match_products").Scan(&after); e != nil || after != 0 {
		t.Fatal("deleted product retained projection", e)
	}
}
