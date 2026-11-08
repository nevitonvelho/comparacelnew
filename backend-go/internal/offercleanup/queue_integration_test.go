//go:build integration

package offercleanup

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/jobs"
	"comparacel/backend/internal/testsupport"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestQueuedCleanupConcurrentEnqueueReplayAndLeaseRecovery(t *testing.T) {
	ctx := context.Background()
	pool := testsupport.Database(t)
	store := documents.New(pool, "test")
	for i := 0; i < 3; i++ {
		if e := store.Commit(ctx, []documents.Write{{Path: fmt.Sprintf("products/%d", i), Operation: "create", Data: input(t, `{"name":"Queue fixture","isActive":true,"offers":[{"is_available":false,"unavailableSince":0}]}`)}}, nil); e != nil {
			t.Fatal(e)
		}
	}
	now := time.Date(2026, 10, 31, 12, 0, 0, 0, time.UTC)
	var wg sync.WaitGroup
	ids := make(chan int64, 8)
	errs := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			id, e := Enqueue(ctx, pool, "daily-20261031", now.Add(time.Duration(i)*time.Second), 1)
			ids <- id
			errs <- e
		}(i)
	}
	wg.Wait()
	close(ids)
	close(errs)
	for e := range errs {
		if e != nil {
			t.Fatal(e)
		}
	}
	var rootID int64
	for id := range ids {
		if rootID != 0 && rootID != id {
			t.Fatal("duplicate run roots")
		}
		rootID = id
	}
	q := dbgen.New(pool)
	root, e := q.JobByIdempotencyKey(ctx, (pageJob{RunKey: "daily-20261031"}).key())
	if e != nil {
		t.Fatal(e)
	}
	if _, e = Enqueue(ctx, pool, "daily-20261031", now, 2); e == nil {
		t.Fatal("different page size reused run key")
	}
	if _, e = Enqueue(ctx, pool, "daily-20261031", now.Add(24*time.Hour), 1); e == nil {
		t.Fatal("different day reused run key")
	}
	handler := Handler(pool)
	// Model a crash after committing the product and scheduling its continuation,
	// but before acknowledging the parent. Both replays must be harmless.
	if e = handler(ctx, root.Payload); e != nil {
		t.Fatal(e)
	}
	if e = handler(ctx, root.Payload); e != nil {
		t.Fatal(e)
	}
	claimed, e := q.ClaimJob(ctx, dbgen.ClaimJobParams{Column1: []string{JobKind}, LeaseToken: pgtype.Text{String: "lost-worker", Valid: true}, Column3: 1})
	if e != nil || claimed.ID != rootID {
		t.Fatal("root claim", e)
	}
	if _, e = pool.Exec(ctx, "UPDATE worker_jobs SET lease_until=now()-interval '1 second' WHERE id=$1", rootID); e != nil {
		t.Fatal(e)
	}
	var posts atomic.Int64
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { posts.Add(1); w.WriteHeader(200) }))
	defer server.Close()
	workerCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	worker := jobs.Worker{Pool: pool, Concurrency: 2, Lease: 3 * time.Second, Log: slog.New(slog.NewTextHandler(io.Discard, nil)), Handlers: map[string]jobs.Handler{
		JobKind: handler, "cache.invalidate": func(ctx context.Context, _ []byte) error {
			request, _ := http.NewRequestWithContext(ctx, "POST", server.URL, nil)
			response, e := http.DefaultClient.Do(request)
			if e == nil {
				response.Body.Close()
			}
			return e
		},
	}}
	done := make(chan error, 1)
	go func() { done <- worker.Run(workerCtx) }()
	drained := false
	for workerCtx.Err() == nil {
		var pending int
		if e = pool.QueryRow(ctx, "SELECT count(*) FROM worker_jobs WHERE status<>'done'").Scan(&pending); e != nil {
			t.Fatal(e)
		}
		if pending == 0 {
			drained = true
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	cancel()
	if e = <-done; e != nil || !drained {
		t.Fatal("queue not drained", e)
	}
	audits, e := store.Count(ctx, documents.Query{Collection: "adminAudit"})
	if e != nil || audits != 3 {
		t.Fatal("duplicate/missing audits", audits, e)
	}
	var pageCount, attempts int
	if e = pool.QueryRow(ctx, "SELECT count(*) FROM worker_jobs WHERE kind=$1", JobKind).Scan(&pageCount); e != nil || pageCount != 4 {
		t.Fatal("missing/duplicated continuation", pageCount, e)
	}
	if e = pool.QueryRow(ctx, "SELECT attempts FROM worker_jobs WHERE id=$1", rootID).Scan(&attempts); e != nil || attempts != 2 {
		t.Fatal("expired lease not recovered", attempts, e)
	}
	if posts.Load() == 0 {
		t.Fatal("cache not invalidated")
	}
	rows, e := pool.Query(ctx, "SELECT payload FROM worker_jobs WHERE kind=$1", JobKind)
	if e != nil {
		t.Fatal(e)
	}
	defer rows.Close()
	var clock time.Time
	for rows.Next() {
		var raw []byte
		var p pageJob
		if e = rows.Scan(&raw); e != nil {
			t.Fatal(e)
		}
		if e = json.Unmarshal(raw, &p); e != nil {
			t.Fatal(e)
		}
		if clock.IsZero() {
			clock = p.At
		}
		if !clock.Equal(p.At) {
			t.Fatal("cutoff clock changed across pages")
		}
	}
	if e = rows.Err(); e != nil {
		t.Fatal(e)
	}
}

func TestCleanupQueueRefusesMalformedPayload(t *testing.T) {
	pool := testsupport.Database(t)
	for _, raw := range []string{`{}`, `{"format":1,"runKey":"bad/key","at":"2026-10-31T00:00:00Z","pageSize":1}`, `{"format":1,"runKey":"valid","at":"2026-10-31T00:00:00Z","pageSize":1,"after":"a/b/c"}`, `{"format":1,"runKey":"valid","at":"2026-10-31T00:00:00Z","pageSize":1,"extra":true}`} {
		if e := Handler(pool)(context.Background(), []byte(raw)); e == nil {
			t.Fatal("invalid payload accepted")
		}
	}
}
