package snapshot

import (
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"comparacel/backend/internal/documents"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ExportPostgres produces a candidate full MySQL-shaped snapshot from one
// read-only PG transaction. It never connects to MySQL or claims rollback is
// ready: restoring media, draining jobs and replay validation are separate gates.
// Missing rows represent deletions; consumers must restore into an EMPTY clone,
// not upsert this snapshot over a destination containing stale rows.
func ExportPostgres(ctx context.Context, pool *pgxpool.Pool, directory, baselineID, timezone string) (Manifest, error) {
	var manifest Manifest
	if baselineID == "" || timezone == "" {
		return manifest, errors.New("verified baseline and confirmed source timezone required")
	}
	if _, e := time.LoadLocation(timezone); e != nil {
		return manifest, errors.New("invalid source timezone")
	}
	tx, e := pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if e != nil {
		return manifest, e
	}
	defer tx.Rollback(ctx)
	var raw []byte
	if e = tx.QueryRow(ctx, "SELECT manifest FROM migration_runs WHERE id=$1 AND status='verified'", baselineID).Scan(&raw); e != nil {
		return manifest, errors.New("verified source baseline not found")
	}
	if e = json.Unmarshal(raw, &manifest); e != nil || manifest.Format != 1 {
		return manifest, errors.New("invalid baseline manifest")
	}
	// These source tables carry data beyond the document journal. Never silently
	// omit a populated table just because an older manifest did not contain it.
	applicationTables := []string{"firebase_imports", "firebase_documents", "firebase_accounts", "firebase_storage_objects", "products", "brands", "categories", "stores", "price_history", "comparisons", "profiles", "social_posts", "page_stats", "reaction_stats", "admin_user_access", "admin_audit", "site_settings", "spec_keys", "spec_groups", "score_criteria", "user_library_entries", "user_reactions", "users", "password_reset_tokens", "sessions", "cache", "cache_locks", "jobs", "job_batches", "failed_jobs", "catalog_match_products", "catalog_match_keys", "catalog_match_decisions", "catalog_match_reviews", "legacy_migrations"}
	allowed := map[string]bool{}
	for _, name := range applicationTables {
		allowed[name] = true
	}
	names := map[string]bool{}
	for _, table := range manifest.Tables {
		target := table.Name
		if target == "migrations" {
			target = "legacy_migrations"
		}
		if !identifier.MatchString(table.Name) || !allowed[target] || names[target] || len(table.Columns) == 0 || len(table.PrimaryKey) == 0 {
			return manifest, errors.New("invalid baseline table or missing primary key")
		}
		names[target] = true
	}
	for _, table := range applicationTables {
		if !names[table] {
			var populated bool
			if e = tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM "+pgx.Identifier{table}.Sanitize()+")").Scan(&populated); e != nil {
				return manifest, e
			}
			if populated {
				return manifest, fmt.Errorf("populated table %s absent from baseline; export blocked", table)
			}
		}
	}
	var corrupt bool
	if e = tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM firebase_documents WHERE version<>encode(sha256(convert_to(payload_raw,'UTF8')),'hex') OR payload_raw::jsonb<>payload)").Scan(&corrupt); e != nil {
		return manifest, e
	}
	if corrupt {
		return manifest, errors.New("document payload/version integrity failure; export blocked")
	}
	var pendingJobs int64
	if e = tx.QueryRow(ctx, "SELECT count(*) FROM worker_jobs WHERE status<>'done'").Scan(&pendingJobs); e != nil {
		return manifest, e
	}
	if e = os.Mkdir(directory, 0700); e != nil {
		return manifest, e
	}
	manifest.ExportedAt = time.Now().UTC().Format(time.RFC3339Nano)
	manifest.SessionTimezone = timezone
	for i := range manifest.Tables {
		if e = exportPostgresTable(ctx, tx, directory, &manifest.Tables[i], timezone); e != nil {
			return manifest, e
		}
	}
	if e = tx.Commit(ctx); e != nil {
		return manifest, e
	}
	bytes, e := json.MarshalIndent(manifest, "", "  ")
	if e != nil {
		return manifest, e
	}
	bytes = append(bytes, '\n')
	note := map[string]any{"purpose": "postgres-to-mysql-candidate", "baseline": baselineID, "candidate": documents.Hash(string(bytes)), "rollback_ready": false, "media_bytes_included": false, "restore_requires_empty_clone": true, "pending_go_jobs": pendingJobs, "queues_drained": pendingJobs == 0}
	if e = os.WriteFile(filepath.Join(directory, "rollback-export.json"), append(documents.JSON(note), '\n'), 0600); e != nil {
		return manifest, e
	}
	if e = os.WriteFile(filepath.Join(directory, "manifest.json"), bytes, 0600); e != nil {
		return manifest, e
	}
	_, _, e = Read(directory)
	return manifest, e
}

func exportPostgresTable(ctx context.Context, tx pgx.Tx, directory string, table *Table, timezone string) error {
	target := table.Name
	if target == "migrations" {
		target = "legacy_migrations"
	}
	selections, order := []string{}, []string{}
	columns := map[string]bool{}
	for _, column := range table.Columns {
		if !identifier.MatchString(column.Name) || columns[column.Name] {
			return errors.New("invalid or repeated source column")
		}
		columns[column.Name] = true
		name := column.Name
		if target == "firebase_documents" && name == "payload" {
			name = "payload_raw" // Never export the JSONB-reordered typed payload.
		}
		var kind string
		if e := tx.QueryRow(ctx, "SELECT udt_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1 AND column_name=$2", target, name).Scan(&kind); e != nil {
			return fmt.Errorf("unmapped rollback column %s.%s", table.Name, column.Name)
		}
		quoted := pgx.Identifier{name}.Sanitize()
		switch kind {
		case "text", "varchar", "uuid", "jsonb", "int8", "int4", "int2":
			selections = append(selections, quoted+"::text")
		case "bool":
			selections = append(selections, "CASE WHEN "+quoted+" IS NULL THEN NULL WHEN "+quoted+" THEN '1' ELSE '0' END")
		case "timestamptz":
			selections = append(selections, "to_char(timezone($1,"+quoted+"),'YYYY-MM-DD HH24:MI:SS.US')")
		default:
			return fmt.Errorf("unsupported rollback column type %s.%s", table.Name, column.Name)
		}
	}
	for _, key := range table.PrimaryKey {
		if !columns[key] {
			return errors.New("baseline primary key column missing")
		}
		order = append(order, pgx.Identifier{key}.Sanitize())
	}
	// An older MySQL schema may not be able to represent new linked identities.
	// Refuse rather than silently dropping their Google subjects.
	if target == "users" && !columns["google_subject"] {
		var linked bool
		if e := tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM users WHERE google_subject IS NOT NULL)").Scan(&linked); e != nil {
			return e
		}
		if linked {
			return errors.New("source schema cannot represent linked Google subjects")
		}
	}
	// Always bind the timezone, including tables without temporal columns.
	statement := "SELECT " + strings.Join(selections, ",") + " FROM " + pgx.Identifier{target}.Sanitize() + " WHERE $1::text<>'' ORDER BY " + strings.Join(order, ",")
	rows, e := tx.Query(ctx, statement, timezone)
	if e != nil {
		return e
	}
	defer rows.Close()
	file, e := os.OpenFile(filepath.Join(directory, table.Name+".ndjson"), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if e != nil {
		return e
	}
	defer file.Close()
	digest := sha256.New()
	writer := bufio.NewWriter(io.MultiWriter(file, digest))
	table.Rows = 0
	for rows.Next() {
		cells := make([]*string, len(table.Columns))
		pointers := make([]any, len(cells))
		for i := range cells {
			pointers[i] = &cells[i]
		}
		if e = rows.Scan(pointers...); e != nil {
			return e
		}
		record := Record{Cells: map[string]*string{}}
		for i, column := range table.Columns {
			var encoded *string
			if cells[i] != nil {
				value := base64.StdEncoding.EncodeToString([]byte(*cells[i]))
				encoded = &value
			}
			record.Cells[column.Name] = encoded
		}
		keys := []*string{}
		for _, key := range table.PrimaryKey {
			if record.Cells[key] == nil {
				return errors.New("null primary key in rollback export")
			}
			keys = append(keys, record.Cells[key])
		}
		record.Key = documents.Hash(string(documents.JSON(keys)))
		if _, e = writer.Write(append(documents.JSON(record), '\n')); e != nil {
			return e
		}
		table.Rows++
	}
	if e = rows.Err(); e != nil {
		return e
	}
	if e = writer.Flush(); e != nil {
		return e
	}
	if e = file.Sync(); e != nil {
		return e
	}
	table.SHA256 = hex.EncodeToString(digest.Sum(nil))
	return file.Close()
}
