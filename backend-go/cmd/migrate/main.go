package main

import (
	"comparacel/backend/internal/database"
	"comparacel/backend/migrations"
	"context"
	"flag"
	"log/slog"
	"os"
	"time"
)

func main() {
	apply := flag.Bool("apply", false, "Apply versioned migrations")
	expected := flag.String("database", "", "Exact destination database name")
	flag.Parse()
	if !*apply {
		slog.Info("dry run: no changes; pass --apply --database=EXACT_NAME")
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	pool, e := database.Open(ctx, os.Getenv("DATABASE_URL"), 2)
	if e != nil {
		slog.Error("database connection failed")
		os.Exit(1)
	}
	defer pool.Close()
	var name string
	e = pool.QueryRow(ctx, "SELECT current_database()").Scan(&name)
	if e != nil || name != *expected || *expected == "" {
		slog.Error("destination database confirmation failed")
		os.Exit(1)
	}
	if e = database.Migrate(ctx, pool, migrations.Files); e != nil {
		slog.Error("migration failed", "error", e)
		os.Exit(1)
	}
	slog.Info("migrations applied", "database", name)
}
