//go:build integration

package testsupport

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"comparacel/backend/internal/database"
	"comparacel/backend/migrations"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Database only creates/drops a unique schema in an explicit loopback *_test DB.
func Database(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	parsed, e := url.Parse(dsn)
	if e != nil || !(parsed.Hostname() == "127.0.0.1" || parsed.Hostname() == "localhost") || !strings.HasSuffix(parsed.Path, "_test") {
		t.Fatal("explicit loopback *_test PostgreSQL required")
	}
	ctx := context.Background()
	base, e := pgxpool.New(ctx, dsn)
	if e != nil {
		t.Fatal(e)
	}
	defer base.Close()
	if _, e = base.Exec(ctx, "CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public"); e != nil {
		t.Fatal(e)
	}
	schema := fmt.Sprintf("test_%d_%d", os.Getpid(), time.Now().UnixNano())
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, e = base.Exec(ctx, "CREATE SCHEMA "+quoted); e != nil {
		t.Fatal(e)
	}
	options, e := pgxpool.ParseConfig(dsn)
	if e != nil {
		t.Fatal(e)
	}
	options.MaxConns = 20
	options.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	pool, e := pgxpool.NewWithConfig(ctx, options)
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() {
		pool.Close()
		cleanup, e := pgxpool.New(context.Background(), dsn)
		if e == nil {
			defer cleanup.Close()
			_, _ = cleanup.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE")
		}
	})
	if e = database.Migrate(ctx, pool, migrations.Files); e != nil {
		t.Fatal(e)
	}
	if _, e = pool.Exec(ctx, `INSERT INTO firebase_imports(id,checksum,source_project,manifest,created_at) VALUES('11111111-1111-1111-1111-111111111111','fixture','test','{}',now())`); e != nil {
		t.Fatal(e)
	}
	return pool
}
