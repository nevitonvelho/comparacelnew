package main

import (
	"comparacel/backend/internal/awinfeed"
	"comparacel/backend/internal/awinsync"
	"comparacel/backend/internal/database"
	"comparacel/backend/internal/jobs"
	"comparacel/backend/internal/offercleanup"
	"context"
	"log/slog"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cleanupEnabled := os.Getenv("OFFER_CLEANUP_ENABLED") == "true"
	awinEnabled := os.Getenv("AWIN_SYNC_ENABLED") == "true"
	if (cleanupEnabled || awinEnabled) && os.Getenv("WRITES_ENABLED") != "true" {
		logger.Error("cleanup and Awin handlers require WRITES_ENABLED=true")
		os.Exit(1)
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	pool, e := database.Open(ctx, os.Getenv("DATABASE_URL"), 4)
	if e != nil {
		logger.Error("worker PostgreSQL unavailable")
		os.Exit(1)
	}
	defer pool.Close()
	var awinReader *awinfeed.Client
	if awinEnabled {
		awinReader = &awinfeed.Client{Publisher: os.Getenv("AWIN_PUBLISHER_ID"), Token: os.Getenv("AWIN_API_TOKEN"), FeedKey: os.Getenv("AWIN_FEED_KEY")}
		if !awinReader.Configured() {
			logger.Error("Awin refresh handler requires provider credentials")
			os.Exit(1)
		}
	}
	endpoint := os.Getenv("CACHE_INVALIDATION_URL")
	token := os.Getenv("CACHE_INVALIDATION_TOKEN")
	handler, e := jobs.CacheInvalidationHandler(endpoint, token)
	if e != nil {
		logger.Error("worker requires an explicitly configured cache invalidation destination and token")
		os.Exit(1)
	}
	handlers := map[string]jobs.Handler{"cache.invalidate": handler}
	if cleanupEnabled {
		handlers[offercleanup.JobKind] = offercleanup.Handler(pool)
	}
	worker := jobs.Worker{Pool: pool, Handlers: handlers, Concurrency: 2, Lease: 30 * time.Second, Log: logger}
	var awinWG sync.WaitGroup
	if awinReader != nil {
		awinWG.Add(1)
		go func() {
			defer awinWG.Done()
			awinWorker := jobs.Worker{Pool: pool, Handlers: map[string]jobs.Handler{awinsync.JobKind: awinsync.Handler(pool, awinReader)}, Concurrency: 1, Lease: 330 * time.Second, Log: logger}
			if awinWorker.Run(ctx) != nil {
				logger.Error("Awin worker configuration invalid")
				stop()
			}
		}()
	}
	if e = worker.Run(ctx); e != nil {
		stop()
		awinWG.Wait()
		logger.Error("worker configuration invalid")
		os.Exit(1)
	}
	awinWG.Wait()
}
