package jobs

import (
	"comparacel/backend/internal/database/dbgen"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"log/slog"
	"math"
	mathrand "math/rand/v2"
	"sync"
	"time"
)

type Handler func(context.Context, []byte) error
type Worker struct {
	Pool        *pgxpool.Pool
	Handlers    map[string]Handler
	Concurrency int
	Lease       time.Duration
	Log         *slog.Logger
}

func token() string {
	var value [24]byte
	if _, e := rand.Read(value[:]); e != nil {
		panic(e)
	}
	return hex.EncodeToString(value[:])
}
func (w *Worker) Run(ctx context.Context) error {
	if w.Concurrency < 1 || w.Concurrency > 32 || w.Lease < time.Second || len(w.Handlers) == 0 {
		return errors.New("invalid worker configuration or no migrated handlers")
	}
	var wg sync.WaitGroup
	for i := 0; i < w.Concurrency; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); w.loop(ctx) }()
	}
	wg.Wait()
	return nil
}
func (w *Worker) loop(ctx context.Context) {
	q := dbgen.New(w.Pool)
	kinds := []string{}
	for kind := range w.Handlers {
		kinds = append(kinds, kind)
	}
	for ctx.Err() == nil {
		if e := q.ReapExhaustedJobs(ctx); e != nil {
			w.Log.Error("job lease maintenance failed")
		}
		job, e := q.ClaimJob(ctx, dbgen.ClaimJobParams{Column1: kinds, LeaseToken: pgtype.Text{String: token(), Valid: true}, Column3: int32(w.Lease / time.Second)})
		if errors.Is(e, pgx.ErrNoRows) || e != nil {
			if e != nil && !errors.Is(e, pgx.ErrNoRows) && ctx.Err() == nil {
				w.Log.Error("job claim failed")
			}
			timer := time.NewTimer(300 * time.Millisecond)
			select {
			case <-ctx.Done():
				timer.Stop()
				return
			case <-timer.C:
			}
			continue
		}
		// Handler deadline is shorter than the lease. Each external side effect must
		// also use its idempotency key: leases alone cannot guarantee exactly-once.
		jobCtx, cancel := context.WithTimeout(ctx, w.Lease*3/4)
		e = run(jobCtx, w.Handlers[job.Kind], job.Payload)
		cancel()
		finishCtx, finishCancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		if e == nil {
			n, finishErr := q.FinishJob(finishCtx, dbgen.FinishJobParams{ID: job.ID, LeaseToken: job.LeaseToken})
			if finishErr != nil || n != 1 {
				w.Log.Warn("job completion lost lease", "job_id", job.ID)
			}
		} else {
			delay := int32(math.Min(3600, math.Pow(2, float64(job.Attempts)))) + int32(mathrand.IntN(5))
			_, _ = q.RetryJob(finishCtx, dbgen.RetryJobParams{ID: job.ID, LeaseToken: job.LeaseToken, Column3: delay, LastError: pgtype.Text{String: "handler failed; details redacted", Valid: true}})
			w.Log.Warn("job scheduled for retry", "job_id", job.ID, "attempt", job.Attempts)
		}
		finishCancel()
	}
}
func run(ctx context.Context, handler Handler, payload []byte) (err error) {
	defer func() {
		if recover() != nil {
			err = errors.New("handler panic")
		}
	}()
	return handler(ctx, payload)
}
