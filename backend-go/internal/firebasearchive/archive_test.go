package firebasearchive

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"comparacel/backend/internal/documents"
)

func fixture(t *testing.T) string {
	t.Helper()
	directory := t.TempDir()
	var blob bytes.Buffer
	if e := png.Encode(&blob, image.NewRGBA(image.Rect(0, 0, 2, 2))); e != nil {
		t.Fatal(e)
	}
	digest := documents.Hash(blob.String())
	relative := "blobs/" + digest + ".bin"
	if e := os.Mkdir(filepath.Join(directory, "blobs"), 0700); e != nil {
		t.Fatal(e)
	}
	if e := os.WriteFile(filepath.Join(directory, relative), blob.Bytes(), 0600); e != nil {
		t.Fatal(e)
	}
	files := map[string][]map[string]any{
		"firestore.ndjson": {
			{"name": "projects/test/databases/(default)/documents/products/a", "fields": map[string]any{"name": map[string]any{"stringValue": "Celular fixture"}, "isActive": map[string]any{"booleanValue": true}, "bestPriceCents": map[string]any{"integerValue": "12345"}, "large": map[string]any{"integerValue": "9007199254740993"}, "nested": map[string]any{"mapValue": map[string]any{"fields": map[string]any{"keep": map[string]any{"stringValue": "😀 ação"}}}}}},
			{"name": "projects/test/databases/(default)/documents/users/u1/likedProducts/a", "fields": map[string]any{"productId": map[string]any{"stringValue": "a"}}},
			{"name": "projects/test/databases/(default)/documents/futureRecords/a", "fields": map[string]any{"time": map[string]any{"timestampValue": "2026-10-31T12:34:56.123456Z"}, "empty": map[string]any{"mapValue": map[string]any{"fields": map[string]any{}}}}},
		},
		"auth.ndjson":    {{"uid": "u1", "displayName": "Fixture", "email": "fixture@example.test", "emailVerified": true, "disabled": false, "metadata": map[string]any{"creationTime": "Thu, 01 Jan 2026 00:00:00 GMT"}, "customClaims": map[string]any{"employee": true}, "providerData": []any{map[string]any{"providerId": "google.com", "uid": "1234567890"}}, "passwordHash": "synthetic-archive-only"}},
		"storage.ndjson": {{"bucket": "fixture-bucket", "name": "products/fixture.png", "generation": "123", "relativePath": relative, "sha256": digest, "metadata": map[string]any{"size": fmt.Sprint(blob.Len()), "contentType": "image/png", "customMetadata": map[string]any{"keep": "yes"}}}},
	}
	m := Manifest{Format: "comparacel-firebase-v1", CompletedAt: "2026-10-31T12:00:00Z", ProjectID: "test", DatabaseID: "(default)", Counts: map[string]int64{"products": 1, "likedProducts": 1, "futureRecords": 1}, Files: map[string]File{}}
	for name, records := range files {
		var raw bytes.Buffer
		for _, record := range records {
			raw.Write(documents.JSON(record))
			raw.WriteByte('\n')
		}
		if e := os.WriteFile(filepath.Join(directory, name), raw.Bytes(), 0600); e != nil {
			t.Fatal(e)
		}
		m.Files[name] = File{SHA256: documents.Hash(raw.String()), Records: int64(len(records))}
	}
	if e := os.WriteFile(filepath.Join(directory, "manifest.json"), documents.JSON(m), 0600); e != nil {
		t.Fatal(e)
	}
	return directory
}
func changeManifest(t *testing.T, dir string, modify func(*Manifest)) {
	t.Helper()
	raw, e := os.ReadFile(filepath.Join(dir, "manifest.json"))
	if e != nil {
		t.Fatal(e)
	}
	var m Manifest
	if e = json.Unmarshal(raw, &m); e != nil {
		t.Fatal(e)
	}
	modify(&m)
	if e = os.WriteFile(filepath.Join(dir, "manifest.json"), documents.JSON(m), 0600); e != nil {
		t.Fatal(e)
	}
}
func TestArchiveIntegrityAndPathGuards(t *testing.T) {
	t.Run("valid", func(t *testing.T) {
		a, e := Open(context.Background(), fixture(t))
		if e != nil {
			t.Fatal(e)
		}
		a.Close()
	})
	for _, scenario := range []string{"modified-record", "record-count", "blob-content", "outside-symlink", "incomplete"} {
		t.Run(scenario, func(t *testing.T) {
			dir := fixture(t)
			switch scenario {
			case "modified-record":
				if e := os.WriteFile(filepath.Join(dir, "auth.ndjson"), []byte("{}\n"), 0600); e != nil {
					t.Fatal(e)
				}
			case "record-count":
				changeManifest(t, dir, func(m *Manifest) { f := m.Files["auth.ndjson"]; f.Records++; m.Files["auth.ndjson"] = f })
			case "incomplete":
				changeManifest(t, dir, func(m *Manifest) { m.CompletedAt = "" })
			default:
				entries, e := os.ReadDir(filepath.Join(dir, "blobs"))
				if e != nil {
					t.Fatal(e)
				}
				blob := filepath.Join(dir, "blobs", entries[0].Name())
				if scenario == "blob-content" {
					if e = os.WriteFile(blob, []byte("corrupt"), 0600); e != nil {
						t.Fatal(e)
					}
				} else {
					outside := filepath.Join(t.TempDir(), "outside.bin")
					raw, e := os.ReadFile(blob)
					if e != nil {
						t.Fatal(e)
					}
					if e = os.WriteFile(outside, raw, 0600); e != nil {
						t.Fatal(e)
					}
					if e = os.Remove(blob); e != nil {
						t.Fatal(e)
					}
					if e = os.Symlink(outside, blob); e != nil {
						t.Fatal(e)
					}
				}
			}
			if a, e := Open(context.Background(), dir); e == nil {
				a.Close()
				t.Fatal("invalid archive accepted")
			}
		})
	}
}
func TestDestinationGuardAndNumericPreservation(t *testing.T) {
	if e := GuardDestination("postgres://fixture@127.0.0.1:5432/archive_test", "archive_test"); e != nil {
		t.Fatal(e)
	}
	for _, dsn := range []string{"postgres://fixture@remote/archive_test", "postgres://fixture@127.0.0.1/production", "postgres://fixture@127.0.0.1/archive_test?host=remote"} {
		if GuardDestination(dsn, "archive_test") == nil {
			t.Fatal("unsafe destination accepted")
		}
	}
	if !sameJSON([]byte(`{"n":9007199254740993,"o":{}}`), []byte(`{"o":{},"n":9007199254740993.0}`)) {
		t.Fatal("exact numeric JSON comparison failed")
	}
	if sameJSON([]byte(`{"n":9007199254740993}`), []byte(`{"n":9007199254740992}`)) || sameJSON([]byte(`{}`), []byte(`[]`)) {
		t.Fatal("numeric/object data loss hidden")
	}
}
