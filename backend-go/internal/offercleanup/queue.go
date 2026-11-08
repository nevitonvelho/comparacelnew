package offercleanup

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"regexp"
	"time"

	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/jobs"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const JobKind = "offers.unavailable-cleanup"

var runKeyPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,80}$`)

type pageJob struct {
	Format   int       `json:"format"`
	RunKey   string    `json:"runKey"`
	At       time.Time `json:"at"`
	PageSize int       `json:"pageSize"`
	After    string    `json:"after,omitempty"`
}

func (p pageJob) key() string { return JobKind + ":v1:" + p.RunKey + ":" + documents.Hash(p.After) }
func decodeJob(raw []byte) (pageJob, error) {
	var p pageJob
	if len(raw) > 4096 {
		return p, errors.New("cleanup job too large")
	}
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if e := d.Decode(&p); e != nil {
		return p, errors.New("invalid cleanup job")
	}
	if e := d.Decode(new(any)); !errors.Is(e, io.EOF) {
		return p, errors.New("trailing cleanup job data")
	}
	if p.Format != 1 || !runKeyPattern.MatchString(p.RunKey) || p.At.IsZero() || p.PageSize < 1 || p.PageSize > 100 {
		return p, errors.New("invalid cleanup job configuration")
	}
	if p.After != "" {
		if parts, e := documents.Path("products/"+p.After, false); e != nil || len(parts) != 2 {
			return p, errors.New("invalid cleanup cursor")
		}
	}
	p.At = p.At.UTC().Truncate(time.Millisecond)
	return p, nil
}

// Enqueue fixes the clock at the first request for a run key. Concurrent and
// repeated enqueues return that same job; incompatible reuse is rejected.
func Enqueue(ctx context.Context, pool *pgxpool.Pool, runKey string, at time.Time, pageSize int) (int64, error) {
	p := pageJob{Format: 1, RunKey: runKey, At: at.UTC().Truncate(time.Millisecond), PageSize: pageSize}
	if _, e := decodeJob(documents.JSON(p)); e != nil {
		return 0, e
	}
	tx, e := pool.Begin(ctx)
	if e != nil {
		return 0, e
	}
	defer tx.Rollback(ctx)
	q := dbgen.New(tx)
	if e = q.LockJobKey(ctx, p.key()); e != nil {
		return 0, e
	}
	old, e := q.JobByIdempotencyKey(ctx, p.key())
	if e == nil {
		stored, err := decodeJob(old.Payload)
		if err != nil || old.Kind != JobKind || old.MaxAttempts != 8 || stored.After != "" || stored.RunKey != runKey || stored.PageSize != pageSize || stored.At.Format("2006-01-02") != p.At.Format("2006-01-02") {
			return 0, errors.New("incompatible cleanup run key reuse")
		}
		return old.ID, tx.Commit(ctx)
	}
	if !errors.Is(e, pgx.ErrNoRows) {
		return 0, e
	}
	id, e := q.EnqueueJob(ctx, dbgen.EnqueueJobParams{Kind: JobKind, IdempotencyKey: p.key(), Payload: documents.JSON(p), MaxAttempts: 8})
	if e != nil {
		return 0, e
	}
	return id, tx.Commit(ctx)
}

// Handler processes at most one page under the worker lease. Scheduling the next
// page is idempotent, so interruption before/after scheduling safely replays.
func Handler(pool *pgxpool.Pool) jobs.Handler {
	return func(ctx context.Context, raw []byte) error {
		p, e := decodeJob(raw)
		if e != nil {
			return e
		}
		var after *string
		if p.After != "" {
			after = &p.After
		}
		_, next, e := RunPage(ctx, documents.New(pool, "offer-cleanup"), p.At, p.PageSize, after, true)
		if e != nil || next == nil {
			return e
		}
		p.After = *next
		_, e = dbgen.New(pool).EnqueueJob(ctx, dbgen.EnqueueJobParams{Kind: JobKind, IdempotencyKey: p.key(), Payload: documents.JSON(p), MaxAttempts: 8})
		return e
	}
}
