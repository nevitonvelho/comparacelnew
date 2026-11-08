package main

import (
	"context"
	"flag"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"comparacel/backend/internal/adminproducts"
	"comparacel/backend/internal/awinfeed"
	"comparacel/backend/internal/awinsync"
	"comparacel/backend/internal/database"
	"comparacel/backend/internal/documents"
)

func main() {
	apply := flag.Bool("apply", false, "Refresh existing mapped Awin offers; default performs no network requests or writes")
	expected := flag.String("database", "", "Exact database name required for apply")
	enqueue := flag.Bool("enqueue", false, "Enqueue refresh instead of running directly; requires apply")
	runKey := flag.String("run-key", "", "Stable enqueue key; default is UTC 15-minute bucket")
	flag.Parse()
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if !*apply {
		log.Info("Awin refresh dry run; no provider requests, database access or jobs")
		return
	}
	if os.Getenv("WRITES_ENABLED") != "true" || *expected == "" {
		log.Error("apply requires WRITES_ENABLED=true and exact --database")
		os.Exit(1)
	}
	reader := &awinfeed.Client{Publisher: os.Getenv("AWIN_PUBLISHER_ID"), Token: os.Getenv("AWIN_API_TOKEN"), FeedKey: os.Getenv("AWIN_FEED_KEY")}
	if !reader.Configured() {
		log.Error("Awin credentials are not configured")
		os.Exit(1)
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, 247*time.Second)
	defer cancel()
	pool, e := database.Open(ctx, os.Getenv("DATABASE_URL"), 2)
	if e != nil {
		log.Error("Awin refresh database unavailable")
		os.Exit(1)
	}
	defer pool.Close()
	var actual string
	if e = pool.QueryRow(ctx, "SELECT current_database()").Scan(&actual); e != nil || actual != *expected {
		log.Error("Awin refresh database confirmation failed")
		os.Exit(1)
	}
	if *enqueue {
		if *runKey == "" {
			*runKey = time.Now().UTC().Truncate(15 * time.Minute).Format("20060102T1504Z")
		}
		id, e := awinsync.Enqueue(ctx, pool, *runKey)
		if e != nil {
			log.Error("Awin refresh enqueue failed; details redacted")
			os.Exit(1)
		}
		log.Info("Awin refresh queued", "job_id", id)
		return
	}
	store := documents.New(pool, "awin-sync")
	service := awinsync.Service{Documents: store, Products: &adminproducts.Service{Documents: store}, Reader: reader}
	result, e := service.Run(ctx)
	if e != nil {
		log.Error("Awin refresh stopped; details redacted; completed product transactions retained", "result", result)
		os.Exit(1)
	}
	log.Info("Awin mapped offer refresh completed", "result", result)
}
