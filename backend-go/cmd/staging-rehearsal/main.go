// staging-rehearsal creates only named synthetic fixtures in a dedicated copy
// of the staging database, drains their cache jobs and exports a return candidate.
package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"flag"
	"image"
	"image/png"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"time"

	"comparacel/backend/internal/database"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"comparacel/backend/internal/jobs"
	"comparacel/backend/internal/media"
	"comparacel/backend/internal/snapshot"
)

func main() {
	baseline := flag.String("baseline", "", "Verified original snapshot ID")
	output := flag.String("directory", "", "New private return snapshot directory")
	sourceMedia := flag.String("source-media", "", "Original verified media root")
	targetMedia := flag.String("media-root", "", "New separate media directory, already existing")
	apply := flag.Bool("apply", false, "Create synthetic fixtures only in comparacel_return_test")
	flag.Parse()
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Hour)
	defer cancel()
	parsed, e := url.Parse(os.Getenv("DATABASE_URL"))
	if e != nil || parsed.Hostname() != "127.0.0.1" || parsed.Path != "/comparacel_return_test" || *baseline == "" || *output == "" {
		log.Error("dedicated loopback comparacel_return_test and baseline/output required")
		os.Exit(1)
	}
	pool, e := database.Open(ctx, os.Getenv("DATABASE_URL"), 2)
	if e != nil {
		log.Error("clone connection failed")
		os.Exit(1)
	}
	defer pool.Close()
	var actual string
	if e = pool.QueryRow(ctx, "SELECT current_database()").Scan(&actual); e != nil || actual != "comparacel_return_test" {
		log.Error("clone confirmation failed")
		os.Exit(1)
	}
	if !*apply {
		log.Info("dry run; no fixtures or files created")
		return
	}
	fail := func(stage string, e error) {
		if e != nil {
			log.Error("rehearsal failed; details redacted", "stage", stage)
			os.Exit(1)
		}
	}
	stats, e := media.SyncFiles(ctx, pool, *sourceMedia, *targetMedia, true, true)
	fail("media copy", e)
	store := documents.New(pool, "staging-rehearsal")
	fail("create", store.Commit(ctx, []documents.Write{
		{Path: "products/staging-rollback-fixture", Operation: "create", Data: map[string]any{"name": "Synthetic staging fixture", "categorySlug": "celulares", "isActive": false}},
		{Path: "migrationRehearsal/deleted", Operation: "create", Data: map[string]any{"fixture": true}},
	}, nil))
	fail("update/delete", store.Commit(ctx, []documents.Write{
		{Path: "products/staging-rollback-fixture", Operation: "update", Data: map[string]any{"description": "Created and updated only in the return clone", "integer": json.Number("9007199254740993")}},
		{Path: "migrationRehearsal/deleted", Operation: "delete"},
	}, nil))
	users := &identity.Service{Pool: pool}
	_, e = users.Resolve(ctx, identity.GoogleIdentity{UID: "go-staging-rehearsal", Subject: "go-staging-rehearsal", Email: "go-staging-rehearsal@example.test"}, false, time.Now())
	fail("fixture identity", e)
	var imageBytes bytes.Buffer
	fail("fixture image", png.Encode(&imageBytes, image.NewRGBA(image.Rect(0, 0, 2, 2))))
	images := &media.Service{Pool: pool, Root: *targetMedia, Origin: "https://api.example.test"}
	_, e = images.Upload(ctx, media.Upload{Name: "products/admin/staging-rollback-fixture.png", Bytes: base64.StdEncoding.EncodeToString(imageBytes.Bytes()), ContentType: "image/png"})
	fail("fixture upload", e)
	cache := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" {
			w.WriteHeader(405)
			return
		}
		w.WriteHeader(200)
	}))
	defer cache.Close()
	worker := &jobs.Worker{Pool: pool, Concurrency: 1, Lease: 10 * time.Second, Log: slog.New(slog.NewTextHandler(io.Discard, nil)), Handlers: map[string]jobs.Handler{"cache.invalidate": func(ctx context.Context, _ []byte) error {
		r, e := http.NewRequestWithContext(ctx, "POST", cache.URL, nil)
		if e != nil {
			return e
		}
		response, e := http.DefaultClient.Do(r)
		if e == nil {
			response.Body.Close()
		}
		return e
	}}}
	workerCtx, stop := context.WithTimeout(ctx, 30*time.Second)
	done := make(chan error, 1)
	go func() { done <- worker.Run(workerCtx) }()
	for workerCtx.Err() == nil {
		var pending int
		fail("queue count", pool.QueryRow(ctx, "SELECT count(*) FROM worker_jobs WHERE status<>'done'").Scan(&pending))
		if pending == 0 {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	stop()
	fail("queue worker", <-done)
	var pending int
	fail("queue gate", pool.QueryRow(ctx, "SELECT count(*) FROM worker_jobs WHERE status<>'done'").Scan(&pending))
	if pending != 0 {
		log.Error("queue not drained")
		os.Exit(1)
	}
	manifest, e := snapshot.ExportPostgres(ctx, pool, *output, *baseline, "UTC")
	fail("return export", e)
	log.Info("current-data return candidate created", "tables", len(manifest.Tables), "originalMediaCopied", stats.Objects, "syntheticProduct", "staging-rollback-fixture", "pendingJobs", pending)
}
