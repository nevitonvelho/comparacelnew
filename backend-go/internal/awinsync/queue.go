package awinsync

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"regexp"

	"comparacel/backend/internal/adminproducts"
	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/jobs"
	"github.com/jackc/pgx/v5/pgxpool"
)

const JobKind = "awin.mapped-offers-refresh"

var runKeyPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,80}$`)

type job struct {
	Format int    `json:"format"`
	RunKey string `json:"runKey"`
}

func decodeJob(raw []byte) (job, error) {
	var value job
	if len(raw) > 4096 {
		return value, errors.New("invalid Awin job")
	}
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if d.Decode(&value) != nil || d.Decode(new(any)) != io.EOF || value.Format != 1 || !runKeyPattern.MatchString(value.RunKey) {
		return value, errors.New("invalid Awin job")
	}
	return value, nil
}
func Enqueue(ctx context.Context, pool *pgxpool.Pool, runKey string) (int64, error) {
	p := job{Format: 1, RunKey: runKey}
	raw := documents.JSON(p)
	if _, e := decodeJob(raw); e != nil {
		return 0, e
	}
	return dbgen.New(pool).EnqueueJob(ctx, dbgen.EnqueueJobParams{Kind: JobKind, IdempotencyKey: JobKind + ":v1:" + runKey, Payload: raw, MaxAttempts: 8})
}

// Handler needs a dedicated 330-second worker lease. The refresh's own document
// lease protects concurrent runs, and source feed versions make replay safe.
func Handler(pool *pgxpool.Pool, reader Reader) jobs.Handler {
	store := documents.New(pool, "awin-sync")
	writer := &adminproducts.Service{Documents: store}
	return func(ctx context.Context, raw []byte) error {
		if _, e := decodeJob(raw); e != nil {
			return e
		}
		if reader == nil || !reader.Configured() {
			return errors.New("Awin refresh is not configured")
		}
		service := Service{Documents: store, Products: writer, Reader: reader}
		_, e := service.Run(ctx)
		return e
	}
}
