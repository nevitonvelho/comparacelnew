package main

import (
	"comparacel/backend/internal/database"
	"comparacel/backend/internal/media"
	"context"
	"flag"
	"log/slog"
	"os"
	"time"
)

func main() {
	mode := flag.String("mode", "verify", "verify destination or copy verified source files")
	source := flag.String("source-root", "", "Existing Laravel private media root")
	target := flag.String("target-root", "", "Existing Go media root")
	apply := flag.Bool("apply", false, "Install copies without overwriting destination")
	expected := flag.String("database", "", "Exact PostgreSQL metadata database")
	flag.Parse()
	if (*mode != "verify" && *mode != "copy") || *target == "" || *mode == "copy" && *source == "" {
		slog.Error("explicit mode and media roots required")
		os.Exit(1)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Hour)
	defer cancel()
	pool, e := database.Open(ctx, os.Getenv("DATABASE_URL"), 2)
	if e != nil {
		slog.Error("media metadata connection failed")
		os.Exit(1)
	}
	defer pool.Close()
	var name string
	if e = pool.QueryRow(ctx, "SELECT current_database()").Scan(&name); e != nil || name != *expected || *expected == "" {
		slog.Error("exact metadata database confirmation required")
		os.Exit(1)
	}
	stats, e := media.SyncFiles(ctx, pool, *source, *target, *mode == "copy", *apply)
	if e != nil {
		slog.Error("media sync failed; no existing file overwritten; private details redacted", "objects_verified", stats.Objects)
		os.Exit(1)
	}
	slog.Info("media verification complete", "objects", stats.Objects, "bytes", stats.Bytes, "copied", stats.Copied, "existing", stats.Existing, "dry_run", *mode == "copy" && !*apply)
}
