package main

import (
	"context"
	"flag"
	"log/slog"
	"os"
	"time"

	"comparacel/backend/internal/database"
	"comparacel/backend/internal/firebasearchive"
)

func main() {
	mode := flag.String("mode", "verify-files", "verify-files, import or verify-database")
	directory := flag.String("directory", "", "Original private Firebase export")
	media := flag.String("media-root", "", "Existing private destination media root")
	expected := flag.String("database", "", "Exact loopback *_test database")
	apply := flag.Bool("apply", false, "Apply only to an empty local test database")
	importTime := flag.String("import-time", "", "Optional RFC3339 import clock for deterministic local rehearsals")
	flag.Parse()
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Hour)
	defer cancel()
	if *directory == "" || (*mode != "verify-files" && *mode != "import" && *mode != "verify-database") || *apply && *mode != "import" {
		log.Error("invalid Firebase archive command")
		os.Exit(1)
	}
	a, e := firebasearchive.Open(ctx, *directory)
	if e != nil {
		log.Error("Firebase archive validation failed; details redacted")
		os.Exit(1)
	}
	defer a.Close()
	if *mode == "verify-files" || *mode == "import" && !*apply {
		log.Info("Firebase archive files verified; no changes", "files", a.Manifest.Files)
		return
	}
	if e = firebasearchive.GuardDestination(os.Getenv("DATABASE_URL"), *expected); e != nil || *media == "" || *apply && os.Getenv("WRITES_ENABLED") != "true" {
		log.Error("requires loopback *_test database, media root and WRITES_ENABLED=true for apply")
		os.Exit(1)
	}
	pool, e := database.Open(ctx, os.Getenv("DATABASE_URL"), 2)
	if e != nil {
		log.Error("Firebase archive database unavailable")
		os.Exit(1)
	}
	defer pool.Close()
	var actual string
	if e = pool.QueryRow(ctx, "SELECT current_database()").Scan(&actual); e != nil || actual != *expected {
		log.Error("Firebase archive database confirmation failed")
		os.Exit(1)
	}
	var counts firebasearchive.Counts
	if *mode == "import" {
		now := time.Now()
		if *importTime != "" {
			now, e = time.Parse(time.RFC3339Nano, *importTime)
			if e != nil {
				log.Error("invalid import clock")
				os.Exit(1)
			}
		}
		counts, e = firebasearchive.Import(ctx, pool, a, *media, now)
	} else {
		counts, e = firebasearchive.Verify(ctx, pool, a, *media)
	}
	if e != nil {
		log.Error("Firebase archive operation failed; details redacted; SQL changes rolled back if import was incomplete")
		os.Exit(1)
	}
	log.Info("Firebase archive operation completed", "mode", *mode, "counts", counts)
}
