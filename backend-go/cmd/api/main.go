package main

import (
	"comparacel/backend/internal/config"
	"comparacel/backend/internal/database"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/httpapi"
	"context"
	"errors"
	"github.com/redis/go-redis/v9"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	c, e := config.Load()
	if e != nil {
		logger.Error("invalid configuration", "error", e)
		os.Exit(1)
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	connect, cancel := context.WithTimeout(ctx, 10*time.Second)
	pool, e := database.Open(connect, c.DatabaseURL, c.MaxConnections)
	cancel()
	if e != nil {
		logger.Error("PostgreSQL unavailable")
		os.Exit(1)
	}
	defer pool.Close()
	options, e := redis.ParseURL(c.RedisURL)
	if e != nil {
		logger.Error("invalid Redis URL")
		os.Exit(1)
	}
	cache := redis.NewClient(options)
	defer cache.Close()
	api := httpapi.New(c, documents.New(pool, c.FirebaseProject), cache, logger)
	server := &http.Server{Addr: c.Address, Handler: api.Router(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 20 * time.Second, WriteTimeout: c.HTTPWriteTimeout(), IdleTimeout: 60 * time.Second, MaxHeaderBytes: 1 << 20}
	done := make(chan error, 1)
	go func() { done <- server.ListenAndServe() }()
	select {
	case e = <-done:
		if !errors.Is(e, http.ErrServerClosed) {
			logger.Error("HTTP listener failed")
			os.Exit(1)
		}
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), c.ShutdownTimeout())
		defer cancel()
		if e = server.Shutdown(shutdown); e != nil {
			logger.Error("graceful shutdown exceeded timeout")
		}
	}
}
