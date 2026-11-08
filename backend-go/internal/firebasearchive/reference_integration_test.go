//go:build integration

package firebasearchive

import (
	"bytes"
	"context"
	"database/sql"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/snapshot"
	"comparacel/backend/internal/testsupport"
	"github.com/go-sql-driver/mysql"
)

func TestHistoricalImportMatchesOriginalLaravel(t *testing.T) {
	dsn := os.Getenv("TEST_MYSQL_ADMIN_DSN")
	base := os.Getenv("ROLLBACK_LARAVEL_REFERENCE_DIR")
	if dsn == "" || base == "" {
		t.Skip("use scripts/test-rollback.mjs --all for isolated Laravel/MySQL oracle")
	}
	cfg, e := mysql.ParseDSN(dsn)
	if e != nil || cfg.Net != "tcp" || cfg.Addr != "127.0.0.1:13306" || cfg.DBName != "comparacel_local_test" {
		t.Fatal("explicit contract MySQL required")
	}
	ctx := context.Background()
	admin, e := sql.Open("mysql", dsn)
	if e != nil {
		t.Fatal(e)
	}
	defer admin.Close()
	clone := fmt.Sprintf("rollback_dst_%d_%d_test", os.Getpid(), time.Now().UnixNano())
	if _, e = admin.ExecContext(ctx, "CREATE DATABASE `"+clone+"` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"); e != nil {
		t.Fatal(e)
	}
	defer admin.ExecContext(ctx, "DROP DATABASE `"+clone+"`")
	template := filepath.Join(t.TempDir(), "schema")
	if _, e = snapshot.Export(ctx, dsn, template); e != nil {
		t.Fatal(e)
	}
	cloneConfig := *cfg
	cloneConfig.DBName = clone
	if e = snapshot.PrepareMySQLClone(ctx, cloneConfig.FormatDSN(), template, clone, true); e != nil {
		t.Fatal(e)
	}
	dir := fixture(t)
	now := time.Date(2026, 10, 31, 12, 34, 56, 0, time.UTC)
	command := exec.CommandContext(ctx, "php", "../../tests/firebase-archive-reference.php")
	command.Env = append(os.Environ(), "DB_DATABASE="+clone)
	command.Stdin = bytes.NewReader(documents.JSON(map[string]any{"directory": dir, "now": now.Format(time.RFC3339)}))
	var stderr bytes.Buffer
	command.Stderr = &stderr
	output, e := command.Output()
	if e != nil {
		t.Fatal("isolated Laravel archive import failed; private details redacted")
	}
	var expected Counts
	if e = documents.DecodeJSON(output, &expected); e != nil {
		t.Fatal("invalid reference result")
	}
	pool := testsupport.Database(t)
	if _, e = pool.Exec(ctx, "DELETE FROM firebase_imports"); e != nil {
		t.Fatal(e)
	}
	a, e := Open(ctx, dir)
	if e != nil {
		t.Fatal(e)
	}
	defer a.Close()
	media := t.TempDir()
	actual, e := Import(ctx, pool, a, media, now)
	if e != nil || actual != expected {
		t.Fatal("historical import counts differ", actual, expected, e)
	}
	legacy, e := sql.Open("mysql", cloneConfig.FormatDSN())
	if e != nil {
		t.Fatal(e)
	}
	defer legacy.Close()
	rows, e := legacy.QueryContext(ctx, "SELECT document_path,payload FROM firebase_documents ORDER BY document_path")
	if e != nil {
		t.Fatal(e)
	}
	defer rows.Close()
	store := documents.New(pool, "test")
	var compared int
	for rows.Next() {
		var path, payload string
		if e = rows.Scan(&path, &payload); e != nil {
			t.Fatal(e)
		}
		docs, e := store.Get(ctx, []string{path}, nil)
		if e != nil || docs[0].Version == nil || *docs[0].Version != documents.Hash(payload) {
			t.Fatal("historical typed payload/version differs; values redacted", e)
		}
		compared++
	}
	if e = rows.Err(); e != nil || compared != int(expected.Documents) {
		t.Fatal("incomplete document comparison", e)
	}
	var mysqlPath, mysqlSHA, pgPath, pgSHA string
	if e = legacy.QueryRowContext(ctx, "SELECT local_path,sha256 FROM firebase_storage_objects").Scan(&mysqlPath, &mysqlSHA); e != nil {
		t.Fatal(e)
	}
	if e = pool.QueryRow(ctx, "SELECT local_path,sha256 FROM firebase_storage_objects").Scan(&pgPath, &pgSHA); e != nil || pgPath != mysqlPath || pgSHA != mysqlSHA {
		t.Fatal("Storage identity/path differs", e)
	}
	if _, e = Verify(ctx, pool, a, media); e != nil {
		t.Fatal("native media verification", e)
	}
	legacyBytes, e := os.ReadFile(filepath.Join(base, "storage/app/private", mysqlPath))
	if e != nil || documents.Hash(string(legacyBytes)) != pgSHA {
		t.Fatal("Laravel media copy differs", e)
	}
}
