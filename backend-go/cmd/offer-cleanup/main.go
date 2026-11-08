package main

import (
	"context"
	"flag"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"comparacel/backend/internal/database"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/offercleanup"
)

func main() {
	apply := flag.Bool("apply", false, "Apply product/audit updates; default is read-only")
	expected := flag.String("database", "", "Exact database name required for apply")
	pageSize := flag.Int("page-size", 100, "Products per page, 1..200")
	enqueue := flag.Bool("enqueue", false, "Enqueue a bounded resumable run instead of executing directly; requires apply")
	runKey := flag.String("run-key", "", "Stable run key for enqueue; default is UTC date")
	flag.Parse()
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if *pageSize < 1 || *pageSize > 200 || *apply && (*expected == "" || os.Getenv("WRITES_ENABLED") != "true") {
		log.Error("apply requires WRITES_ENABLED=true and exact --database; page size must be 1..200")
		os.Exit(1)
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, 2*time.Hour)
	defer cancel()
	pool, e := database.Open(ctx, os.Getenv("DATABASE_URL"), 2)
	if e != nil {
		log.Error("cleanup database unavailable")
		os.Exit(1)
	}
	defer pool.Close()
	if *apply {
		var actual string
		if e = pool.QueryRow(ctx, "SELECT current_database()").Scan(&actual); e != nil || actual != *expected {
			log.Error("cleanup database confirmation failed")
			os.Exit(1)
		}
	}
	if *enqueue {
		if *pageSize > 100 {
			log.Error("queued cleanup page size must be 1..100")
			os.Exit(1)
		}
		if !*apply {
			log.Info("queue dry run; no jobs created")
			return
		}
		now := time.Now().UTC()
		if *runKey == "" {
			*runKey = now.Format("2006-01-02")
		}
		id, e := offercleanup.Enqueue(ctx, pool, *runKey, now, *pageSize)
		if e != nil {
			log.Error("cleanup enqueue failed; details redacted")
			os.Exit(1)
		}
		log.Info("cleanup queued", "job_id", id)
		return
	}
	result, e := offercleanup.Run(ctx, documents.New(pool, "offer-cleanup"), time.Now(), *pageSize, *apply)
	if e != nil {
		log.Error("cleanup stopped; details redacted; completed product transactions retained", "result", result)
		os.Exit(1)
	}
	log.Info("unavailable offer cleanup completed", "result", result)
}
