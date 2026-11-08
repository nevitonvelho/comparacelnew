package main

import (
	"context"
	"flag"
	"log/slog"
	"os"
	"time"

	"comparacel/backend/internal/database"
	"comparacel/backend/internal/identity"
)

func main() {
	apply := flag.Bool("apply", false, "Commit audited email conflict keys")
	expected := flag.String("database", "", "Exact destination name")
	flag.Parse()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	pool, e := database.Open(ctx, os.Getenv("DATABASE_URL"), 2)
	if e != nil {
		slog.Error("identity audit connection failed")
		os.Exit(1)
	}
	defer pool.Close()
	var name string
	if e = pool.QueryRow(ctx, "SELECT current_database()").Scan(&name); e != nil || *expected == "" || name != *expected {
		slog.Error("exact destination required even for dry run")
		os.Exit(1)
	}
	tx, e := pool.Begin(ctx)
	if e != nil {
		slog.Error("identity audit transaction failed")
		os.Exit(1)
	}
	defer tx.Rollback(ctx)
	if _, e = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended('comparacel:identity',0))"); e != nil {
		slog.Error("identity audit lock failed")
		os.Exit(1)
	}
	if e = identity.RebuildEmailKeys(ctx, tx); e != nil {
		slog.Error("identity audit failed; no accounts merged or changes committed")
		os.Exit(1)
	}
	if !*apply {
		slog.Info("identity audit passed; dry run rolled back")
		return
	}
	if e = tx.Commit(ctx); e != nil {
		slog.Error("identity audit commit failed")
		os.Exit(1)
	}
	slog.Info("identity conflict keys audited; account data unchanged")
}
