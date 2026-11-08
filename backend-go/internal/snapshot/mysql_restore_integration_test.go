//go:build integration

package snapshot

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"comparacel/backend/internal/adminproducts"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"comparacel/backend/internal/jobs"
	"comparacel/backend/internal/matching"
	"comparacel/backend/internal/media"
	"comparacel/backend/internal/offercleanup"
	"comparacel/backend/internal/testsupport"
	"github.com/go-sql-driver/mysql"
)

func TestMySQLCloneRollbackAfterGoWrites(t *testing.T) {
	dsn := os.Getenv("TEST_MYSQL_ADMIN_DSN")
	if dsn == "" {
		t.Skip("explicit isolated MySQL contract fixture required")
	}
	cfg, e := mysql.ParseDSN(dsn)
	if e != nil || cfg.Net != "tcp" || cfg.Addr != "127.0.0.1:13306" || cfg.DBName != "comparacel_local_test" {
		t.Fatal("only the loopback MySQL contract fixture is supported")
	}
	cfg.ParseTime, cfg.MultiStatements = false, false
	connector, e := mysql.NewConnector(cfg)
	if e != nil {
		t.Fatal(e)
	}
	admin := sql.OpenDB(connector)
	t.Cleanup(func() { _ = admin.Close() })
	ctx := context.Background()
	rows, e := admin.QueryContext(ctx, "SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE' ORDER BY table_name")
	if e != nil {
		t.Fatal(e)
	}
	names := []string{}
	for rows.Next() {
		var name string
		if e = rows.Scan(&name); e != nil || !identifier.MatchString(name) {
			t.Fatal("invalid isolated source table", e)
		}
		names = append(names, name)
	}
	e = rows.Err()
	rows.Close()
	if e != nil || len(names) != 35 {
		t.Fatal("expected full Laravel fixture schema with 35 tables", len(names), e)
	}
	ddl := []string{}
	for _, name := range names {
		var ignored, definition string
		if e = admin.QueryRowContext(ctx, "SHOW CREATE TABLE `"+name+"`").Scan(&ignored, &definition); e != nil {
			t.Fatal(e)
		}
		ddl = append(ddl, definition)
	}
	suffix := fmt.Sprintf("%d_%d_test", os.Getpid(), time.Now().UnixNano())
	sourceName, targetName := "rollback_src_"+suffix, "rollback_dst_"+suffix
	clone := func(name string) (*sql.DB, string) {
		t.Helper()
		if _, e := admin.ExecContext(ctx, "CREATE DATABASE `"+name+"` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"); e != nil {
			t.Fatal(e)
		}
		t.Cleanup(func() { _, _ = admin.ExecContext(context.Background(), "DROP DATABASE `"+name+"`") })
		options := *cfg
		options.DBName = name
		conn, e := mysql.NewConnector(&options)
		if e != nil {
			t.Fatal(e)
		}
		db := sql.OpenDB(conn)
		t.Cleanup(func() { _ = db.Close() })
		for _, definition := range ddl {
			if _, e = db.ExecContext(ctx, definition); e != nil {
				t.Fatal("isolated schema setup failed", e)
			}
		}
		return db, options.FormatDSN()
	}
	source, sourceDSN := clone(sourceName)
	target, targetDSN := clone(targetName)
	if _, e = source.ExecContext(ctx, "INSERT INTO firebase_imports(id,checksum,source_project,manifest,counts,created_at) VALUES('11111111-1111-1111-1111-111111111111',?,'rollback-fixture','{}','{}','2026-10-31 12:00:00')", strings.Repeat("d", 64)); e != nil {
		t.Fatal(e)
	}
	path := "rollbackFixtures/deleted"
	if _, e = source.ExecContext(ctx, "INSERT INTO jobs(queue,payload,attempts,available_at,created_at) VALUES('default','legacy-job-payload',0,1793448000,1793448000)"); e != nil {
		t.Fatal(e)
	}
	if _, e = source.ExecContext(ctx, "INSERT INTO firebase_documents(path_hash,document_path,collection_path,collection_hash,root_collection,document_id,payload,import_id) VALUES(?,?,'rollbackFixtures',?,'rollbackFixtures','deleted',?,'11111111-1111-1111-1111-111111111111')", documents.Hash(path), path, documents.Hash("rollbackFixtures"), `{"fields":{"name":{"stringValue":"Original"}}}`); e != nil {
		t.Fatal(e)
	}
	directory := t.TempDir()
	baselineDir := filepath.Join(directory, "baseline")
	if _, e = Export(ctx, sourceDSN, baselineDir); e != nil {
		t.Fatal(e)
	}
	var archive bytes.Buffer
	streamed, e := ExportArchive(ctx, sourceDSN, &archive)
	if e != nil {
		t.Fatal(e)
	}
	archivePath := filepath.Join(directory, "source.zip")
	if e = os.WriteFile(archivePath, archive.Bytes(), 0600); e != nil {
		t.Fatal(e)
	}
	extracted, _, e := ExtractArchive(archivePath, filepath.Join(directory, "streamed"))
	if e != nil || len(extracted.Tables) != len(streamed.Tables) {
		t.Fatal("stream archive verification", e)
	}
	for i, table := range extracted.Tables {
		if table.Rows != streamed.Tables[i].Rows || table.SHA256 != streamed.Tables[i].SHA256 {
			t.Fatal("stream archive changed SQL bytes")
		}
	}
	_, baseline, e := Read(baselineDir)
	if e != nil {
		t.Fatal(e)
	}
	sourceCloneName := "rollback_src_copy_" + suffix
	if _, e = admin.ExecContext(ctx, "CREATE DATABASE `"+sourceCloneName+"` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"); e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() { _, _ = admin.ExecContext(context.Background(), "DROP DATABASE `"+sourceCloneName+"`") })
	sourceCloneConfig := *cfg
	sourceCloneConfig.DBName = sourceCloneName
	sourceCloneDSN := sourceCloneConfig.FormatDSN()
	if e = PrepareMySQLClone(ctx, sourceCloneDSN, baselineDir, sourceCloneName, false); e != nil {
		t.Fatal(e)
	}
	if e = PrepareMySQLClone(ctx, sourceCloneDSN, baselineDir, sourceCloneName, true); e != nil {
		t.Fatal(e)
	}
	if _, e = LoadMySQLClone(ctx, sourceCloneDSN, baselineDir, sourceCloneName, "UTC", "", true); e != nil {
		t.Fatal("original snapshot staging clone", e)
	}
	pool := testsupport.Database(t)
	if _, e = pool.Exec(ctx, "DELETE FROM firebase_imports"); e != nil {
		t.Fatal(e)
	}
	var pgDatabase string
	if e = pool.QueryRow(ctx, "SELECT current_database()").Scan(&pgDatabase); e != nil {
		t.Fatal(e)
	}
	if _, e = pool.Exec(ctx, "SET statement_timeout='15s'"); e != nil {
		t.Fatal(e)
	}
	if _, e = Import(ctx, pool, baselineDir, pgDatabase, "UTC", true); e != nil {
		t.Fatal(e)
	}
	var queryBudget string
	if e = pool.QueryRow(ctx, "SHOW statement_timeout").Scan(&queryBudget); e != nil || queryBudget != "15s" {
		t.Fatal("bulk-load timeout leaked into API session", queryBudget, e)
	}
	now := time.Date(2026, 10, 31, 12, 30, 0, 123456000, time.UTC)
	store := documents.New(pool, "rollback-fixture")
	store.Now = func() time.Time { return now }
	for _, writes := range [][]documents.Write{
		{{Path: "products/phone", Operation: "create", Data: map[string]any{"name": "Celular Samsung Galaxy S25 128GB Preto", "brandName": "Samsung", "categorySlug": "celulares", "isActive": true, "price": json.Number("1234.56")}}},
		{{Path: "products/phone", Operation: "set", Merge: true, Data: map[string]any{"description": "Alterado no Go", "empty": map[string]any{}, "integer": json.Number("9007199254740993")}}, {Path: path, Operation: "delete"}},
	} {
		if e = store.Commit(ctx, writes, nil); e != nil {
			t.Fatal(e)
		}
	}
	users := &identity.Service{Pool: pool}
	user, e := users.Resolve(ctx, identity.GoogleIdentity{UID: "rollback-user", Subject: "rollback-google", Email: "rollback@example.test"}, false, now)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = pool.Exec(ctx, "UPDATE users SET disabled=true,firebase_claims=$2 WHERE id=$1", user.ID, `{"employee":true}`); e != nil {
		t.Fatal(e)
	}
	if _, e = pool.Exec(ctx, "INSERT INTO sessions(id,user_id,payload,last_activity) VALUES('rollback-session',$1,'fixture-session',1234)", user.ID); e != nil {
		t.Fatal(e)
	}
	capture := map[string]any{"name": "Celular Samsung Galaxy S25 128GB Preto", "brand": "Samsung", "source": "amazon", "external_id": "B010203040"}
	decision := map[string]any{"candidates": []any{map[string]any{"product_id": "phone"}}}
	if _, e = pool.Exec(ctx, "INSERT INTO catalog_match_reviews(listing_hash,decision_id,status,capture,decision,created_at,updated_at) VALUES($1,'11111111-1111-4111-8111-111111111111','pending',$2,$3,$4,$4)", strings.Repeat("b", 64), documents.JSON(capture), documents.JSON(decision), now.Truncate(time.Second)); e != nil {
		t.Fatal(e)
	}
	if e = matching.New(store, nil).Approve(ctx, strings.Repeat("b", 64), "phone", "rollback-user"); e != nil {
		t.Fatal(e)
	}
	// Exercise a newly migrated business command before the return export.
	if e = store.Commit(ctx, []documents.Write{{Path: "products/cleanup", Operation: "create", Data: map[string]any{
		"name": "Cleanup rollback fixture", "isActive": true,
		"offers": []any{map[string]any{"id": "expired-cleanup-fixture", "is_available": false, "unavailableSince": json.Number("0")}},
	}}}, nil); e != nil {
		t.Fatal(e)
	}
	cleanup, e := offercleanup.Run(ctx, store, now, 1, true)
	if e != nil || cleanup.Removed != 1 {
		t.Fatal("native cleanup before return", cleanup, e)
	}
	if e = store.Commit(ctx, []documents.Write{
		{Path: "categories/celulares", Operation: "create", Data: map[string]any{"slug": "celulares", "name": "Celulares"}},
		{Path: "brands/native-brand", Operation: "create", Data: map[string]any{"name": "Marca"}},
		{Path: "stores/native-store", Operation: "create", Data: map[string]any{"name": "Loja"}},
	}, nil); e != nil {
		t.Fatal(e)
	}
	nativeProducts := adminproducts.Service{Documents: store, Now: func() time.Time { return now }}
	if _, e = nativeProducts.Save(ctx, map[string]any{
		"id": "native-product", "revision": json.Number("0"), "name": "Celular nativo rollback", "description": "Created by native Go product service", "brandId": "native-brand", "category": "celulares", "imageUrl": "", "isActive": true, "overallScore": json.Number("8.5"), "metaTitle": "", "metaDescription": "",
		"specs":  []any{map[string]any{"slug": "large-number", "name": "Large numeric fixture", "group": "Ficha", "type": "number", "value": "1e20", "unit": "GB", "higherIsBetter": true, "order": json.Number("0")}},
		"offers": []any{map[string]any{"id": "native-offer", "storeId": "native-store", "price": json.Number("99.99"), "url": "https://example.test/native", "available": true}}, "highlights": []any{},
	}, true, adminproducts.Actor{UID: "rollback-user", Email: "rollback@example.test"}, nil); e != nil {
		t.Fatal("native product service before return", e)
	}
	pgMedia, restoredMedia := t.TempDir(), t.TempDir()
	var pngBytes bytes.Buffer
	if e = png.Encode(&pngBytes, image.NewRGBA(image.Rect(0, 0, 2, 2))); e != nil {
		t.Fatal(e)
	}
	mediaService := &media.Service{Pool: pool, Root: pgMedia, Origin: "https://api.example.test"}
	mediaURL, e := mediaService.Upload(ctx, media.Upload{Name: "products/admin/rollback.png", Bytes: base64.StdEncoding.EncodeToString(pngBytes.Bytes()), ContentType: "image/png"})
	if e != nil {
		t.Fatal(e)
	}
	if _, e = media.SyncFiles(ctx, pool, pgMedia, restoredMedia, true, true); e != nil {
		t.Fatal(e)
	}
	busy := filepath.Join(directory, "busy-queue")
	if _, e = ExportPostgres(ctx, pool, busy, baseline, "UTC"); e != nil {
		t.Fatal(e)
	}
	var mediaArchive bytes.Buffer
	if e = ExportMediaArchive(ctx, filepath.Join(busy, "firebase_storage_objects.ndjson"), pgMedia, &mediaArchive); e != nil {
		t.Fatal(e)
	}
	mediaArchivePath := filepath.Join(directory, "media.zip")
	if e = os.WriteFile(mediaArchivePath, mediaArchive.Bytes(), 0600); e != nil {
		t.Fatal(e)
	}
	mediaStats, e := ExtractMediaArchive(ctx, mediaArchivePath, filepath.Join(directory, "streamed-media"), busy)
	if e != nil || mediaStats.Objects != 1 || mediaStats.Bytes != int64(pngBytes.Len()) {
		t.Fatal("streamed media changed", mediaStats, e)
	}
	if _, e = RestoreMySQL(ctx, targetDSN, busy, targetName, "UTC", restoredMedia, true); e == nil || !strings.Contains(e.Error(), "queue") {
		t.Fatal("restore discarded unresolved Go jobs", e)
	}
	var handled atomic.Int64
	cache := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { handled.Add(1); w.WriteHeader(200) }))
	defer cache.Close()
	worker := &jobs.Worker{Pool: pool, Handlers: map[string]jobs.Handler{"cache.invalidate": func(ctx context.Context, _ []byte) error {
		r, _ := http.NewRequestWithContext(ctx, "POST", cache.URL, nil)
		response, e := http.DefaultClient.Do(r)
		if e == nil {
			response.Body.Close()
		}
		return e
	}}, Concurrency: 1, Lease: 5 * time.Second, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	workerCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	done := make(chan error, 1)
	go func() { done <- worker.Run(workerCtx) }()
	for workerCtx.Err() == nil {
		var pending int
		if e = pool.QueryRow(ctx, "SELECT count(*) FROM worker_jobs WHERE status<>'done'").Scan(&pending); e != nil {
			cancel()
			t.Fatal(e)
		}
		if pending == 0 {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	cancel()
	if e = <-done; e != nil || handled.Load() == 0 {
		t.Fatal("worker did not drain invalidation jobs", e)
	}
	// Nonrepresentable timestamps fail atomically, rather than losing precision.
	if _, e = pool.Exec(ctx, "UPDATE users SET updated_at=updated_at+interval '0.5 second'"); e != nil {
		t.Fatal(e)
	}
	lossy := filepath.Join(directory, "lossy")
	if _, e = ExportPostgres(ctx, pool, lossy, baseline, "UTC"); e != nil {
		t.Fatal(e)
	}
	if _, e = RestoreMySQL(ctx, targetDSN, lossy, targetName, "UTC", restoredMedia, true); e == nil || !strings.Contains(e.Error(), "precision") {
		t.Fatal("lossy SQL timestamp accepted", e)
	}
	var count int
	if e = target.QueryRowContext(ctx, "SELECT count(*) FROM firebase_documents").Scan(&count); e != nil || count != 0 {
		t.Fatal("failed restore left partial rows", count, e)
	}
	if _, e = pool.Exec(ctx, "UPDATE users SET updated_at=date_trunc('second',updated_at)"); e != nil {
		t.Fatal(e)
	}
	candidate := filepath.Join(directory, "candidate")
	if _, e = ExportPostgres(ctx, pool, candidate, baseline, "UTC"); e != nil {
		t.Fatal(e)
	}
	if _, e = RestoreMySQL(ctx, targetDSN, candidate, targetName, "UTC", "", true); e == nil {
		t.Fatal("restore ignored missing media")
	}
	if _, e = RestoreMySQL(ctx, strings.Replace(targetDSN, "127.0.0.1:13306", "example.test:3306", 1), candidate, targetName, "UTC", restoredMedia, true); e == nil || !strings.Contains(e.Error(), "loopback") {
		t.Fatal("remote destination was accepted", e)
	}
	if _, e = target.ExecContext(ctx, "ALTER TABLE users ADD COLUMN clone_mismatch int NULL"); e != nil {
		t.Fatal(e)
	}
	if _, e = RestoreMySQL(ctx, targetDSN, candidate, targetName, "UTC", restoredMedia, true); e == nil || !strings.Contains(e.Error(), "columns differ") {
		t.Fatal("clone schema mismatch ignored", e)
	}
	if _, e = target.ExecContext(ctx, "ALTER TABLE users DROP COLUMN clone_mismatch"); e != nil {
		t.Fatal(e)
	}
	if _, e = RestoreMySQL(ctx, targetDSN, candidate, targetName, "UTC", restoredMedia, false); e != nil {
		t.Fatal("dry run", e)
	}
	if e = target.QueryRowContext(ctx, "SELECT count(*) FROM firebase_documents").Scan(&count); e != nil || count != 0 {
		t.Fatal("dry run wrote clone", e)
	}
	counts, e := RestoreMySQL(ctx, targetDSN, candidate, targetName, "UTC", restoredMedia, true)
	if e != nil || len(counts) != 35 {
		t.Fatal("clone restore failed", e)
	}
	if _, e = RestoreMySQL(ctx, targetDSN, candidate, targetName, "UTC", restoredMedia, true); e == nil {
		t.Fatal("restore overwrote occupied clone")
	}
	var rawPayload, version string
	if e = target.QueryRowContext(ctx, "SELECT payload,SHA2(payload,256) FROM firebase_documents WHERE document_path='products/phone'").Scan(&rawPayload, &version); e != nil {
		t.Fatal(e)
	}
	current, e := store.Get(ctx, []string{"products/phone"}, nil)
	if e != nil || current[0].Version == nil || *current[0].Version != version {
		t.Fatal("MySQL changed the document version", e)
	}
	if e = target.QueryRowContext(ctx, "SELECT payload FROM firebase_documents WHERE document_path='products/cleanup'").Scan(&rawPayload); e != nil || strings.Contains(rawPayload, "expired-cleanup-fixture") {
		t.Fatal("expired offer returned after MySQL restore", e)
	}
	if e = target.QueryRowContext(ctx, "SELECT count(*) FROM firebase_documents WHERE collection_path='adminAudit' AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.fields.action.stringValue'))='offer.unavailable-cleanup'").Scan(&count); e != nil || count != cleanup.ProductsChanged {
		t.Fatal("cleanup audit missing after return", count, e)
	}
	if e = target.QueryRowContext(ctx, "SELECT count(*) FROM firebase_documents WHERE document_path=?", path).Scan(&count); e != nil || count != 0 {
		t.Fatal("deleted document returned", e)
	}
	var reviewStatus string
	if e = target.QueryRowContext(ctx, "SELECT status FROM catalog_match_reviews WHERE listing_hash=?", strings.Repeat("b", 64)).Scan(&reviewStatus); e != nil || reviewStatus != "approved" {
		t.Fatal("review approval changed", e)
	}
	var subject, uid string
	var legacyPayload string
	if e = target.QueryRowContext(ctx, "SELECT payload FROM jobs").Scan(&legacyPayload); e != nil || legacyPayload != "legacy-job-payload" {
		t.Fatal("legacy queue payload lost", e)
	}
	var disabled bool
	if e = target.QueryRowContext(ctx, "SELECT google_subject,firebase_uid,disabled FROM users WHERE id=?", user.ID).Scan(&subject, &uid, &disabled); e != nil || subject != "rollback-google" || uid != "rollback-user" || !disabled {
		t.Fatal("identity state changed", e)
	}
	var mediaPath, checksum string
	if e = target.QueryRowContext(ctx, "SELECT local_path,sha256 FROM firebase_storage_objects WHERE object_hash=?", filepath.Base(mediaURL)).Scan(&mediaPath, &checksum); e != nil {
		t.Fatal(e)
	}
	got, e := os.ReadFile(filepath.Join(restoredMedia, mediaPath))
	if e != nil || !bytes.Equal(got, pngBytes.Bytes()) || documents.Hash(string(got)) != checksum {
		t.Fatal("restored media differs", e)
	}
	if base := os.Getenv("ROLLBACK_LARAVEL_REFERENCE_DIR"); base != "" {
		referenceRequest := func(mode string, payload any) []byte {
			t.Helper()
			args := []string{"../../tests/reference.php"}
			if mode != "" {
				args = append(args, mode)
			}
			command := exec.CommandContext(ctx, "php", args...)
			command.Env = append(os.Environ(), "LARAVEL_REFERENCE_DIR="+base, "DB_DATABASE="+targetName, "ROLLBACK_MEDIA_ROOT="+restoredMedia)
			command.Stdin = bytes.NewReader(documents.JSON(payload))
			output, e := command.CombinedOutput()
			if e != nil {
				t.Fatal("Laravel clone reference failed", string(output))
			}
			return output
		}
		output := referenceRequest("", map[string]any{"action": "get", "authenticated": true, "payload": map[string]any{"paths": []string{"products/phone", path, "products/cleanup", "products/native-product"}}})
		var reference struct {
			Status int `json:"status"`
			Body   struct {
				Documents []documents.Document `json:"documents"`
			} `json:"body"`
		}
		if documents.DecodeJSON(output, &reference) != nil || reference.Status != 200 || len(reference.Body.Documents) != 4 || reference.Body.Documents[0].Version == nil || *reference.Body.Documents[0].Version != version || reference.Body.Documents[0].Data["integer"] != json.Number("9007199254740993") || reference.Body.Documents[1].Data != nil || reference.Body.Documents[2].Data["isActive"] != false || reference.Body.Documents[3].Data["bestPriceCents"] != json.Number("9999") {
			t.Fatal("Laravel did not preserve restored document contract", string(output))
		}
		if offers, ok := reference.Body.Documents[2].Data["offers"].([]any); !ok || len(offers) != 0 {
			t.Fatal("Laravel returned expired cleanup offer")
		}
		nativeCurrent, e := store.Get(ctx, []string{"products/native-product"}, nil)
		if e != nil || nativeCurrent[0].Version == nil || reference.Body.Documents[3].Version == nil || *nativeCurrent[0].Version != *reference.Body.Documents[3].Version {
			t.Fatal("native product version changed after Laravel return", e)
		}
		output = referenceRequest("media", map[string]any{"action": "media", "method": "GET", "path": "/api/v1/media/" + filepath.Base(mediaURL), "authenticated": false})
		var fileResponse struct {
			Status       int    `json:"status"`
			ContentType  string `json:"contentType"`
			CacheControl string `json:"cacheControl"`
			SHA256       string `json:"sha256"`
		}
		if json.Unmarshal(output, &fileResponse) != nil || fileResponse.Status != 200 || fileResponse.ContentType != "image/png" || fileResponse.SHA256 != checksum || !strings.Contains(fileResponse.CacheControl, "immutable") {
			t.Fatal("Laravel media response differs", string(output))
		}
		output = referenceRequest("", map[string]any{"action": "auth-users", "authenticated": true, "payload": map[string]any{}})
		var accounts struct {
			Status int `json:"status"`
			Body   struct {
				Users []struct {
					UID      string `json:"uid"`
					Disabled bool   `json:"disabled"`
				} `json:"users"`
			} `json:"body"`
		}
		if json.Unmarshal(output, &accounts) != nil || accounts.Status != 200 || len(accounts.Body.Users) != 1 || accounts.Body.Users[0].UID != "rollback-user" || !accounts.Body.Users[0].Disabled {
			t.Fatal("Laravel restored identity differs", string(output))
		}
	}
	got[0] ^= 1
	if e = os.WriteFile(filepath.Join(restoredMedia, mediaPath), got, 0600); e != nil {
		t.Fatal(e)
	}
	if _, e = VerifyMedia(ctx, candidate, restoredMedia); e == nil || !strings.Contains(e.Error(), "checksum") {
		t.Fatal("corrupt restored media accepted", e)
	}
}
