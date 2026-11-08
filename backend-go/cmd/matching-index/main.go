package main

import (
	"context"
	"flag"
	"log/slog"
	"os"
	"time"

	"comparacel/backend/internal/catalogprojection"
	"comparacel/backend/internal/database"
)

func main() {
	expected := flag.String("database", "", "Exact PostgreSQL destination name")
	apply := flag.Bool("apply", false, "Rebuild derived matching indexes")
	batch := flag.Int("chunk", 200, "Products per transaction (1..1000)")
	flag.Parse()
	if !*apply || *expected == "" || *batch < 1 || *batch > 1000 {
		slog.Error("explicit --apply, --database and valid --chunk required; product documents are never changed")
		os.Exit(1)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Hour)
	defer cancel()
	pool, e := database.Open(ctx, os.Getenv("DATABASE_URL"), 2)
	if e != nil {
		slog.Error("matching index connection failed")
		os.Exit(1)
	}
	defer pool.Close()
	var databaseName string
	if e = pool.QueryRow(ctx, "SELECT current_database()").Scan(&databaseName); e != nil || databaseName != *expected {
		slog.Error("destination database differs")
		os.Exit(1)
	}
	count, e := catalogprojection.Reindex(ctx, pool, *batch, time.Now)
	if e != nil {
		slog.Error("matching index interrupted; rerun is safe; private details redacted", "processed", count)
		os.Exit(1)
	}
	slog.Info("matching index complete; product documents unchanged", "processed", count)
}
