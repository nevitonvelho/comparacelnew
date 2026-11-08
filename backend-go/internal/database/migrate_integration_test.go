//go:build integration

package database_test

import (
	"context"
	"testing"

	"comparacel/backend/internal/database"
	"comparacel/backend/internal/testsupport"
	"comparacel/backend/migrations"
)

func TestReadinessRequiresExactMigrationSetAndChecksums(t *testing.T) {
	pool := testsupport.Database(t)
	ctx := context.Background()
	if e := database.VerifyMigrations(ctx, pool, migrations.Files); e != nil {
		t.Fatal(e)
	}
	if _, e := pool.Exec(ctx, "UPDATE schema_migrations SET checksum='changed' WHERE version=(SELECT min(version) FROM schema_migrations)"); e != nil {
		t.Fatal(e)
	}
	if e := database.VerifyMigrations(ctx, pool, migrations.Files); e == nil {
		t.Fatal("modified migration accepted")
	}
	if _, e := pool.Exec(ctx, "DELETE FROM schema_migrations"); e != nil {
		t.Fatal(e)
	}
	if e := database.VerifyMigrations(ctx, pool, migrations.Files); e == nil {
		t.Fatal("unmigrated schema accepted")
	}
}
