package database

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"github.com/jackc/pgx/v5/pgxpool"
	"io/fs"
	"sort"
)

// VerifyMigrations is read-only. A listening process with an older schema must
// not be marked ready merely because firebase_documents happens to exist.
func VerifyMigrations(ctx context.Context, pool *pgxpool.Pool, files fs.FS) error {
	names, e := fs.Glob(files, "*.up.sql")
	if e != nil {
		return e
	}
	rows, e := pool.Query(ctx, "SELECT version,checksum FROM schema_migrations")
	if e != nil {
		return e
	}
	defer rows.Close()
	applied := map[string]string{}
	for rows.Next() {
		var name, checksum string
		if e = rows.Scan(&name, &checksum); e != nil {
			return e
		}
		applied[name] = checksum
	}
	if e = rows.Err(); e != nil {
		return e
	}
	if len(applied) != len(names) {
		return fmt.Errorf("migration set differs")
	}
	for _, name := range names {
		raw, e := fs.ReadFile(files, name)
		if e != nil {
			return e
		}
		digest := sha256.Sum256(raw)
		if applied[name] != hex.EncodeToString(digest[:]) {
			return fmt.Errorf("migration differs: %s", name)
		}
	}
	return nil
}

func Migrate(ctx context.Context, pool *pgxpool.Pool, files fs.FS) error {
	tx, e := pool.Begin(ctx)
	if e != nil {
		return e
	}
	defer tx.Rollback(ctx)
	if _, e = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(5724839201)"); e != nil {
		return e
	}
	if _, e = tx.Exec(ctx, "CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())"); e != nil {
		return e
	}
	names, e := fs.Glob(files, "*.up.sql")
	if e != nil {
		return e
	}
	sort.Strings(names)
	for _, name := range names {
		data, e := fs.ReadFile(files, name)
		if e != nil {
			return e
		}
		digest := sha256.Sum256(data)
		checksum := hex.EncodeToString(digest[:])
		var existing string
		e = tx.QueryRow(ctx, "SELECT checksum FROM schema_migrations WHERE version=$1", name).Scan(&existing)
		if e == nil {
			if existing != checksum {
				return fmt.Errorf("migration checksum changed: %s", name)
			}
			continue
		}
		// QueryRow errors other than no rows must not be mistaken for new migrations.
		if !isNoRows(e) {
			return e
		}
		if _, e = tx.Exec(ctx, string(data)); e != nil {
			return fmt.Errorf("migration %s: %w", name, e)
		}
		if _, e = tx.Exec(ctx, "INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)", name, checksum); e != nil {
			return e
		}
	}
	return tx.Commit(ctx)
}
