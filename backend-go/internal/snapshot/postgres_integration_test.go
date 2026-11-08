//go:build integration

package snapshot

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/testsupport"
)

func TestPostgresRollbackCandidatePreservesPayloadAndCurrentRows(t *testing.T) {
	ctx := context.Background()
	pool := testsupport.Database(t)
	store := documents.New(pool, "fixture")
	// Derive fixture column lists from the actual compatibility schema, excluding
	// PG-only document fields. The baseline normally comes from the MySQL export.
	manifest := Manifest{Format: 1, Database: "source_local_test", Tables: []Table{}}
	for _, name := range []string{"firebase_imports", "firebase_documents", "users"} {
		table := Table{Name: name, Columns: []Column{}, PrimaryKey: []string{"id"}}
		if name == "firebase_documents" {
			table.PrimaryKey = []string{"path_hash"}
		}
		rows, e := pool.Query(ctx, "SELECT column_name,udt_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1 ORDER BY ordinal_position", name)
		if e != nil {
			t.Fatal(e)
		}
		for rows.Next() {
			var column, kind string
			if e = rows.Scan(&column, &kind); e != nil {
				t.Fatal(e)
			}
			if name == "firebase_documents" && (column == "payload_raw" || column == "data" || column == "version") {
				continue
			}
			table.Columns = append(table.Columns, Column{Name: column, Type: kind, Nullable: true})
		}
		if e = rows.Err(); e != nil {
			t.Fatal(e)
		}
		rows.Close()
		manifest.Tables = append(manifest.Tables, table)
	}
	if _, e := pool.Exec(ctx, "INSERT INTO migration_runs(id,manifest,status) VALUES('baseline',$1,'verified')", documents.JSON(manifest)); e != nil {
		t.Fatal(e)
	}
	if e := store.Commit(ctx, []documents.Write{{Path: "rollbackExamples/deleted", Operation: "create", Data: map[string]any{"name": "deleted"}}, {Path: "rollbackExamples/kept", Operation: "create", Data: map[string]any{"name": "old"}}}, nil); e != nil {
		t.Fatal(e)
	}
	if e := store.Commit(ctx, []documents.Write{{Path: "rollbackExamples/deleted", Operation: "delete"}, {Path: "rollbackExamples/kept", Operation: "set", Data: map[string]any{"name": "Nova descrição", "number": json.Number("9007199254740993"), "empty": map[string]any{}}}, {Path: "rollbackExamples/new", Operation: "create", Data: map[string]any{"name": "new"}}}, nil); e != nil {
		t.Fatal(e)
	}
	if _, e := pool.Exec(ctx, "INSERT INTO users(id,name,email,disabled,created_at) VALUES(123,'Usuário',NULL,true,'2026-10-31 12:34:56.123456+00')"); e != nil {
		t.Fatal(e)
	}
	directory := filepath.Join(t.TempDir(), "candidate")
	if _, e := ExportPostgres(ctx, pool, directory, "baseline", "UTC"); e != nil {
		t.Fatal(e)
	}
	verified, _, e := Read(directory)
	if e != nil {
		t.Fatal(e)
	}
	for _, table := range verified.Tables {
		_, _, e := walk(directory, table, func(record Record) error {
			if table.Name == "firebase_documents" {
				path, e := text(record, "document_path")
				if e != nil || path == nil || *path == "rollbackExamples/deleted" {
					t.Fatal("deleted row returned in full snapshot", e)
				}
				payload, e := text(record, "payload")
				var current string
				if e != nil || pool.QueryRow(ctx, "SELECT payload_raw FROM firebase_documents WHERE document_path=$1", *path).Scan(&current) != nil || payload == nil || *payload != current {
					t.Fatal("typed payload bytes changed")
				}
			}
			if table.Name == "users" {
				disabled, _ := text(record, "disabled")
				created, _ := text(record, "created_at")
				if disabled == nil || *disabled != "1" || created == nil || *created != "2026-10-31 12:34:56.123456" || record.Cells["email"] != nil {
					t.Fatal("SQL boolean, timestamp or null conversion differs")
				}
			}
			return nil
		})
		if e != nil {
			t.Fatal(e)
		}
		if table.Name == "firebase_documents" && table.Rows != 2 {
			t.Fatal("current insert/update/delete set not exported")
		}
	}
	if info, e := os.Stat(directory); e != nil || info.Mode().Perm() != 0700 {
		t.Fatal("candidate directory must be private")
	}
	for _, name := range []string{"manifest.json", "rollback-export.json", "users.ndjson", "firebase_documents.ndjson"} {
		if info, e := os.Stat(filepath.Join(directory, name)); e != nil || info.Mode().Perm() != 0600 {
			t.Fatal("candidate file must be private", name)
		}
	}
	if _, e := ExportPostgres(ctx, pool, directory, "baseline", "UTC"); e == nil {
		t.Fatal("candidate overwrote an existing directory")
	}
	if _, e := pool.Exec(ctx, "UPDATE firebase_documents SET version=repeat('0',64) WHERE document_path='rollbackExamples/kept'"); e != nil {
		t.Fatal(e)
	}
	corrupt := filepath.Join(t.TempDir(), "corrupt")
	if _, e := ExportPostgres(ctx, pool, corrupt, "baseline", "UTC"); e == nil || !strings.Contains(e.Error(), "integrity") {
		t.Fatal("export accepted a corrupted document version", e)
	}
	if _, e := os.Stat(corrupt); !os.IsNotExist(e) {
		t.Fatal("corrupt candidate created its output directory")
	}
	if _, e := pool.Exec(ctx, "UPDATE firebase_documents SET version=encode(sha256(convert_to(payload_raw,'UTF8')),'hex')"); e != nil {
		t.Fatal(e)
	}
	if _, e := pool.Exec(ctx, "INSERT INTO sessions(id,payload,last_activity) VALUES('session','private',1)"); e != nil {
		t.Fatal(e)
	}
	blocked := filepath.Join(t.TempDir(), "blocked")
	if _, e := ExportPostgres(ctx, pool, blocked, "baseline", "UTC"); e == nil || !strings.Contains(e.Error(), "sessions absent") {
		t.Fatal("missing baseline table was silently dropped", e)
	}
	if _, e := os.Stat(blocked); !os.IsNotExist(e) {
		t.Fatal("blocked candidate must not create its directory")
	}
}
