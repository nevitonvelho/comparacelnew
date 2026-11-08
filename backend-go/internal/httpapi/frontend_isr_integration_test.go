//go:build integration

package httpapi

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"comparacel/backend/internal/config"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"comparacel/backend/internal/jobs"
	"comparacel/backend/internal/testsupport"
)

func TestFrontendISRWithNativeWritesAndRealWorker(t *testing.T) {
	build := os.Getenv("TEST_FRONTEND_BUILD")
	if build == "" {
		t.Skip("explicit standalone build required; see staging README")
	}
	wait, e := strconv.Atoi(os.Getenv("TEST_FRONTEND_ISR_WAIT_SECONDS"))
	if e != nil || wait < 0 || wait > 2400 {
		t.Fatal("explicit ISR wait seconds 0..2400 required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 40*time.Minute)
	defer cancel()
	pool := testsupport.Database(t)
	store := documents.New(pool, "test")
	users := &identity.Service{Pool: pool}
	user, e := users.Resolve(ctx, identity.GoogleIdentity{UID: "isr-owner", Subject: "isr-google", Email: "owner@example.test"}, false, time.Now())
	if e != nil {
		t.Fatal(e)
	}
	if e = store.Commit(ctx, []documents.Write{{Path: "categories/celulares", Operation: "create", Data: map[string]any{"slug": "celulares", "name": "Celulares"}}, {Path: "brands/brand", Operation: "create", Data: map[string]any{"slug": "marca", "name": "Marca"}}, {Path: "stores/store", Operation: "create", Data: map[string]any{"name": "Loja fixture", "website": "https://example.test"}}}, nil); e != nil {
		t.Fatal(e)
	}
	var random [32]byte
	if _, e = rand.Read(random[:]); e != nil {
		t.Fatal(e)
	}
	token := hex.EncodeToString(random[:])
	const key = "base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
	cipher, _ := identity.NewCookieCipher(key)
	sessions := &identity.Sessions{Users: users, Cipher: cipher, CookieName: "session", Lifetime: time.Hour, Now: store.Now}
	login := httptest.NewRecorder()
	if e = sessions.Save(ctx, login, httptest.NewRequest("GET", "http://127.0.0.1/", nil), &identity.Session{User: &user, Data: map[string]any{"_token": "isr-csrf"}}, true); e != nil {
		t.Fatal(e)
	}
	cookie := login.Result().Cookies()[0]
	settings := config.Config{ServiceToken: token, WritesEnabled: true, OperationTimeout: 15 * time.Second, PublicOrigin: "https://api.comparacel.com.br", FrontendOrigin: "https://comparacel.com.br", LaravelKey: key, SessionCookie: "session", SessionLifetime: time.Hour, AdminEnabled: true, AdminNativeProducts: true, AdminOwnerEmails: []string{"owner@example.test"}, AdminManagementOrigin: "https://gerencia.comparacel.com.br"}
	api := httptest.NewServer(New(settings, store, nil, slog.New(slog.NewTextHandler(io.Discard, nil))).Router())
	defer api.Close()
	const frontend = "http://127.0.0.1:29320"
	handler, e := jobs.CacheInvalidationHandler(frontend+"/api/internal/catalog-cache", token)
	if e != nil {
		t.Fatal(e)
	}
	var mu sync.Mutex
	var stop context.CancelFunc
	var done chan error
	pause := func() {
		mu.Lock()
		current, finished := stop, done
		stop = nil
		done = nil
		mu.Unlock()
		if current != nil {
			current()
			<-finished
		}
	}
	defer pause()
	start := func() {
		mu.Lock()
		defer mu.Unlock()
		if stop != nil {
			return
		}
		workerCtx, workerCancel := context.WithCancel(ctx)
		stop = workerCancel
		done = make(chan error, 1)
		finished := done
		worker := jobs.Worker{Pool: pool, Handlers: map[string]jobs.Handler{"cache.invalidate": handler}, Concurrency: 1, Lease: 30 * time.Second, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
		go func() { finished <- worker.Run(workerCtx) }()
	}
	control := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+token || r.Method != "POST" {
			w.WriteHeader(401)
			return
		}
		if r.URL.Path == "/pause" {
			pause()
			io.WriteString(w, `{"paused":true}`)
			return
		}
		if r.URL.Path != "/drain" {
			w.WriteHeader(404)
			return
		}
		start()
		deadline := time.Now().Add(30 * time.Second)
		for time.Now().Before(deadline) {
			var count int
			if e := pool.QueryRow(r.Context(), "SELECT count(*) FROM worker_jobs WHERE status<>'done'").Scan(&count); e != nil {
				w.WriteHeader(500)
				return
			}
			if count == 0 {
				io.WriteString(w, `{"drained":true}`)
				return
			}
			time.Sleep(20 * time.Millisecond)
		}
		w.WriteHeader(504)
	}))
	defer control.Close()
	root, e := filepath.Abs("../../..")
	if e != nil {
		t.Fatal(e)
	}
	workspace := filepath.Join(root, "data/migration-private", fmtISRDirectory())
	if e = os.MkdirAll(workspace, 0700); e != nil {
		t.Fatal(e)
	}
	report := os.Getenv("TEST_FRONTEND_REPORT")
	if report == "" {
		report = filepath.Join(workspace, "report.json")
	}
	configPath := filepath.Join(workspace, "fixture.json")
	data := map[string]any{"backend": api.URL, "frontend": frontend, "control": control.URL, "token": token, "cookie": cookie.Name + "=" + cookie.Value, "csrf": "isr-csrf", "build": build, "workspace": workspace, "report": report, "waitSeconds": wait}
	if e = os.WriteFile(configPath, documents.JSON(data), 0600); e != nil {
		t.Fatal(e)
	}
	command := exec.CommandContext(ctx, "node", "../../tests/frontend-isr.mjs", configPath)
	command.Stdout = os.Stdout
	command.Stderr = os.Stderr
	if e = command.Run(); e != nil {
		t.Fatal("private frontend ISR rehearsal failed; inspect its private log")
	}
	t.Log("native write → outbox worker → Next cache verified; report retained")
}
func fmtISRDirectory() string {
	return "frontend-isr-" + strings.ReplaceAll(time.Now().UTC().Format("20060102T150405.000000000"), ".", "-")
}
