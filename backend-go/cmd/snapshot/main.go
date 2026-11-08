package main

import (
	"comparacel/backend/internal/database"
	"comparacel/backend/internal/snapshot"
	"context"
	"flag"
	"log/slog"
	"os"
	"time"
)

func main() {
	mode := flag.String("mode", "verify", "verify, export, export-archive, extract-archive, export-media-archive, extract-media-archive, import, export-postgres, prepare-mysql-clone, load-mysql-clone or restore-mysql")
	archive := flag.String("archive", "", "Private streamed snapshot ZIP to extract")
	mediaMetadata := flag.String("media-metadata", "", "Private firebase_storage_objects NDJSON for streaming")
	sourceSnapshot := flag.String("source-snapshot", "", "Verified SQL snapshot for media extraction")
	diagnostic := flag.String("diagnostic-file", "", "Optional private error detail file; never use a public path")
	baseline := flag.String("baseline", "", "Verified source snapshot ID for PostgreSQL export")
	directory := flag.String("directory", "", "Private snapshot directory")
	apply := flag.Bool("apply", false, "Write to the confirmed destination")
	expected := flag.String("database", "", "Exact destination database name")
	mediaRoot := flag.String("media-root", "", "Restored media root for MySQL clone verification")
	timezone := flag.String("source-timezone", "", "Confirmed timezone of source SQL timestamps")
	flag.Parse()
	logOutput := os.Stdout
	if *mode == "export-archive" || *mode == "export-media-archive" {
		logOutput = os.Stderr
	}
	logger := slog.New(slog.NewJSONHandler(logOutput, nil))
	if *directory == "" && *mode != "export-archive" && *mode != "export-media-archive" {
		logger.Error("directory required")
		os.Exit(1)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Hour)
	defer cancel()
	switch *mode {
	case "prepare-mysql-clone":
		if e := snapshot.PrepareMySQLClone(ctx, os.Getenv("MYSQL_RESTORE_DSN"), *directory, *expected, *apply); e != nil {
			logger.Error("empty clone schema preparation failed; details redacted")
			os.Exit(1)
		}
		logger.Info("empty clone schema checked", "applied", *apply)
	case "load-mysql-clone":
		counts, e := snapshot.LoadMySQLClone(ctx, os.Getenv("MYSQL_RESTORE_DSN"), *directory, *expected, *timezone, *mediaRoot, *apply)
		if e != nil {
			if *diagnostic != "" {
				detail := []byte(e.Error())
				if len(detail) > 4000 {
					detail = detail[:4000]
				}
				_ = os.WriteFile(*diagnostic, detail, 0600)
			}
			logger.Error("original snapshot clone load failed; transaction rolled back; details redacted")
			os.Exit(1)
		}
		logger.Info("original snapshot SQL clone checked", "applied", *apply, "counts", counts, "media_verified", *mediaRoot != "")
	case "export-media-archive":
		if *apply {
			logger.Error("media export is read-only")
			os.Exit(1)
		}
		if e := snapshot.ExportMediaArchive(ctx, *mediaMetadata, *mediaRoot, os.Stdout); e != nil {
			logger.Error("media stream failed; discard partial archive; details redacted")
			os.Exit(1)
		}
		logger.Info("media streamed and source checksums verified")
	case "extract-media-archive":
		stats, e := snapshot.ExtractMediaArchive(ctx, *archive, *directory, *sourceSnapshot)
		if e != nil {
			logger.Error("media extraction/verification failed; details redacted")
			os.Exit(1)
		}
		logger.Info("private media extracted and verified", "objects", stats.Objects, "bytes", stats.Bytes)
	case "export-archive":
		if *apply {
			logger.Error("stream export is read-only")
			os.Exit(1)
		}
		result, e := snapshot.ExportArchive(ctx, os.Getenv("MYSQL_SOURCE_DSN"), os.Stdout)
		if e != nil {
			logger.Error("stream export failed; discard partial archive; details redacted")
			os.Exit(1)
		}
		logger.Info("read-only snapshot streamed", "tables", len(result.Tables))
	case "extract-archive":
		result, id, e := snapshot.ExtractArchive(*archive, *directory)
		if e != nil {
			logger.Error("archive extraction/verification failed", "error", e)
			os.Exit(1)
		}
		logger.Info("private archive extracted and verified", "snapshot", id, "tables", len(result.Tables))
	case "restore-mysql":
		counts, e := snapshot.RestoreMySQL(ctx, os.Getenv("MYSQL_RESTORE_DSN"), *directory, *expected, *timezone, *mediaRoot, *apply)
		if e != nil {
			logger.Error("MySQL clone restore failed; transaction rolled back; details redacted")
			os.Exit(1)
		}
		logger.Info("empty MySQL clone checked", "applied", *apply, "counts", counts, "production_rollback_certified", false)
	case "export-postgres":
		if *apply {
			logger.Error("PostgreSQL export is read-only; --apply is not supported")
			os.Exit(1)
		}
		pool, e := database.Open(ctx, os.Getenv("DATABASE_URL"), 2)
		if e != nil {
			logger.Error("PostgreSQL source connection failed")
			os.Exit(1)
		}
		defer pool.Close()
		result, e := snapshot.ExportPostgres(ctx, pool, *directory, *baseline, *timezone)
		if e != nil {
			logger.Error("read-only PostgreSQL export failed; details redacted")
			os.Exit(1)
		}
		logger.Info("rollback candidate exported; restore not certified", "tables", len(result.Tables), "rollback_ready", false)
	case "export":
		result, e := snapshot.Export(ctx, os.Getenv("MYSQL_SOURCE_DSN"), *directory)
		if e != nil {
			logger.Error("read-only snapshot export failed; no source writes; details redacted")
			os.Exit(1)
		}
		logger.Info("snapshot exported", "tables", len(result.Tables))
	case "verify":
		result, id, e := snapshot.Read(*directory)
		if e != nil {
			logger.Error("snapshot verification failed", "error", e)
			os.Exit(1)
		}
		logger.Info("snapshot files verified", "snapshot", id, "tables", len(result.Tables))
	case "import":
		if !*apply {
			manifest, id, e := snapshot.Read(*directory)
			if e != nil {
				logger.Error("snapshot verification failed", "error", e)
				os.Exit(1)
			}
			logger.Info("dry run; no database writes", "snapshot", id, "tables", len(manifest.Tables))
			return
		}
		pool, e := database.Open(ctx, os.Getenv("DATABASE_URL"), 2)
		if e != nil {
			logger.Error("destination connection failed")
			os.Exit(1)
		}
		defer pool.Close()
		counts, e := snapshot.ImportWithProgress(ctx, pool, *directory, *expected, *timezone, true, func(phase, table string, rows int64) {
			logger.Info("snapshot load progress; not committed", "phase", phase, "table", table, "rows", rows)
		})
		if e != nil {
			logger.Error("snapshot import failed and transaction rolled back", "error", e)
			os.Exit(1)
		}
		logger.Info("snapshot imported and archive verified", "counts", counts)
	default:
		logger.Error("unknown mode")
		os.Exit(1)
	}
}
