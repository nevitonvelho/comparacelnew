//go:build integration

package firebasearchive

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/testsupport"
)

func TestHistoricalImportVerifyReplayAndOverlayProtection(t *testing.T) {
	ctx := context.Background()
	pool := testsupport.Database(t)
	if _, e := pool.Exec(ctx, "DELETE FROM firebase_imports"); e != nil {
		t.Fatal(e)
	}
	a, e := Open(ctx, fixture(t))
	if e != nil {
		t.Fatal(e)
	}
	defer a.Close()
	media := t.TempDir()
	now := time.Date(2026, 10, 31, 12, 34, 56, 0, time.UTC)
	counts, e := Import(ctx, pool, a, media, now)
	if e != nil || counts.Documents != 3 || counts.Accounts != 1 || counts.Objects != 1 || counts.Products != 1 || counts.LibraryEntries != 1 {
		t.Fatal("import", counts, e)
	}
	verified, e := Verify(ctx, pool, a, media)
	if e != nil || verified != counts {
		t.Fatal("verify", verified, e)
	}
	if replay, e := Import(ctx, pool, a, media, now); e != nil || replay != counts {
		t.Fatal("replay", replay, e)
	}
	store := documents.New(pool, "test")
	docs, e := store.Get(ctx, []string{"products/a", "futureRecords/a"}, nil)
	if e != nil || docs[0].Data["large"] != json.Number("9007199254740993") || docs[1].Data["empty"] == nil {
		t.Fatal("typed fields lost", e)
	}
	var password *string
	var subject *string
	var emails int
	if e = pool.QueryRow(ctx, "SELECT password,google_subject FROM users WHERE firebase_uid='u1'").Scan(&password, &subject); e != nil || password != nil || subject != nil {
		t.Fatal("password hash/subject assigned unsafely", e)
	}
	if e = pool.QueryRow(ctx, "SELECT count(*) FROM identity_email_keys").Scan(&emails); e != nil || emails != 1 {
		t.Fatal("email keys missing", e)
	}
	var jobs int
	if e = pool.QueryRow(ctx, "SELECT count(*) FROM worker_jobs").Scan(&jobs); e != nil || jobs != 0 {
		t.Fatal("historical import queued live side effects", e)
	}
	if e = store.Commit(ctx, []documents.Write{{Path: "products/a", Operation: "update", Data: map[string]any{"name": "Edited after import"}}}, nil); e != nil {
		t.Fatal(e)
	}
	if _, e = Verify(ctx, pool, a, media); e == nil {
		t.Fatal("edited state verified as original")
	}
	if _, e = Import(ctx, pool, a, media, now); e == nil {
		t.Fatal("replay ignored overlay")
	}
	docs, _ = store.Get(ctx, []string{"products/a"}, nil)
	if docs[0].Data["name"] != "Edited after import" {
		t.Fatal("replay overwrote overlay")
	}
}
func TestHistoricalImportRollsBackOnDuplicateAndCollectionMismatch(t *testing.T) {
	for _, scenario := range []string{"duplicate", "counts", "email-conflict"} {
		t.Run(scenario, func(t *testing.T) {
			ctx := context.Background()
			pool := testsupport.Database(t)
			if _, e := pool.Exec(ctx, "DELETE FROM firebase_imports"); e != nil {
				t.Fatal(e)
			}
			dir := fixture(t)
			if scenario == "counts" {
				changeManifest(t, dir, func(m *Manifest) { m.Counts["products"]++ })
			} else {
				file := "firestore.ndjson"
				if scenario == "email-conflict" {
					file = "auth.ndjson"
				}
				raw, e := os.ReadFile(filepath.Join(dir, file))
				if e != nil {
					t.Fatal(e)
				}
				var first map[string]any
				line := raw
				for i, b := range raw {
					if b == '\n' {
						line = raw[:i]
						break
					}
				}
				if e = documents.DecodeJSON(line, &first); e != nil {
					t.Fatal(e)
				}
				if scenario == "email-conflict" {
					first["uid"] = "u2"
					first["email"] = "FIXTURE@example.test"
				}
				raw = append(raw, documents.JSON(first)...)
				raw = append(raw, '\n')
				if e = os.WriteFile(filepath.Join(dir, file), raw, 0600); e != nil {
					t.Fatal(e)
				}
				changeManifest(t, dir, func(m *Manifest) {
					f := m.Files[file]
					f.Records++
					f.SHA256 = documents.Hash(string(raw))
					m.Files[file] = f
					if scenario == "duplicate" {
						m.Counts["products"]++
					}
				})
			}
			a, e := Open(ctx, dir)
			if e != nil {
				t.Fatal(e)
			}
			defer a.Close()
			if _, e = Import(ctx, pool, a, t.TempDir(), time.Now()); e == nil {
				t.Fatal("invalid import committed")
			}
			for _, table := range []string{"firebase_imports", "firebase_documents", "firebase_accounts", "users", "products"} {
				var count int
				if e = pool.QueryRow(ctx, "SELECT count(*) FROM "+table).Scan(&count); e != nil || count != 0 {
					t.Fatal("partial rows after failure", table, count, e)
				}
			}
		})
	}
}
func TestHistoricalVerificationRejectsCorruptRestoredMedia(t *testing.T) {
	ctx := context.Background()
	pool := testsupport.Database(t)
	if _, e := pool.Exec(ctx, "DELETE FROM firebase_imports"); e != nil {
		t.Fatal(e)
	}
	a, e := Open(ctx, fixture(t))
	if e != nil {
		t.Fatal(e)
	}
	defer a.Close()
	media := t.TempDir()
	if _, e = Import(ctx, pool, a, media, time.Now()); e != nil {
		t.Fatal(e)
	}
	var local string
	if e = pool.QueryRow(ctx, "SELECT local_path FROM firebase_storage_objects").Scan(&local); e != nil {
		t.Fatal(e)
	}
	if e = os.WriteFile(filepath.Join(media, local), []byte("corrupt"), 0600); e != nil {
		t.Fatal(e)
	}
	if _, e = Verify(ctx, pool, a, media); e == nil {
		t.Fatal("corrupt media verified")
	}
}

func TestHistoricalVerificationDetectsQueryAndIdentityCorruption(t *testing.T) {
	for _, statement := range []string{
		`UPDATE firebase_documents SET data='{}' WHERE document_path='products/a'`,
		`UPDATE firebase_documents SET document_id='changed' WHERE document_path='products/a'`,
		`UPDATE products SET is_active=false`,
		`UPDATE users SET disabled=true`,
		`UPDATE firebase_storage_objects SET content_type='image/gif'`,
	} {
		t.Run(statement, func(t *testing.T) {
			ctx := context.Background()
			pool := testsupport.Database(t)
			if _, e := pool.Exec(ctx, "DELETE FROM firebase_imports"); e != nil {
				t.Fatal(e)
			}
			a, e := Open(ctx, fixture(t))
			if e != nil {
				t.Fatal(e)
			}
			defer a.Close()
			media := t.TempDir()
			if _, e = Import(ctx, pool, a, media, time.Now()); e != nil {
				t.Fatal(e)
			}
			if _, e = pool.Exec(ctx, statement); e != nil {
				t.Fatal(e)
			}
			if _, e = Verify(ctx, pool, a, media); e == nil {
				t.Fatal("corruption verified")
			}
		})
	}
}
