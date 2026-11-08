//go:build integration

package media

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/testsupport"
)

func TestMediaCopyDryRunResumeChecksumsAndNoOverwrite(t *testing.T) {
	pool := testsupport.Database(t)
	ctx := context.Background()
	source, target := t.TempDir(), t.TempDir()
	data := []byte("fixture binary bytes")
	relative := "nested/object.bin"
	digest := documents.Hash(string(data))
	hash := documents.Hash("fixture-object")
	if e := os.MkdirAll(filepath.Join(source, "nested"), 0700); e != nil {
		t.Fatal(e)
	}
	if e := os.WriteFile(filepath.Join(source, relative), data, 0600); e != nil {
		t.Fatal(e)
	}
	if _, e := pool.Exec(ctx, `INSERT INTO firebase_storage_objects(object_hash,bucket,object_name,generation,local_path,sha256,size_bytes,content_type,payload,import_id) VALUES($1,'fixture','products/fixture.bin','1',$2,$3,$4,NULL,'{}','11111111-1111-1111-1111-111111111111')`, hash, relative, digest, len(data)); e != nil {
		t.Fatal(e)
	}
	stats, e := SyncFiles(ctx, pool, source, target, true, false)
	if e != nil || stats.Objects != 1 || stats.Copied != 0 {
		t.Fatal(stats, e)
	}
	if _, e = os.Stat(filepath.Join(target, relative)); !os.IsNotExist(e) {
		t.Fatal("dry run wrote destination")
	}
	stats, e = SyncFiles(ctx, pool, source, target, true, true)
	if e != nil || stats.Copied != 1 {
		t.Fatal(stats, e)
	}
	if stats, e = SyncFiles(ctx, pool, source, target, true, true); e != nil || stats.Existing != 1 || stats.Copied != 0 {
		t.Fatal("copy replay", stats, e)
	}
	if stats, e = SyncFiles(ctx, pool, "", target, false, false); e != nil || stats.Objects != 1 {
		t.Fatal("destination verification", stats, e)
	}
	if e = os.WriteFile(filepath.Join(target, relative), []byte("do not overwrite"), 0600); e != nil {
		t.Fatal(e)
	}
	if _, e = SyncFiles(ctx, pool, source, target, true, true); e == nil {
		t.Fatal("overwrote different target")
	}
	actual, e := os.ReadFile(filepath.Join(target, relative))
	if e != nil || string(actual) != "do not overwrite" {
		t.Fatal("existing target changed")
	}
	if e = os.WriteFile(filepath.Join(source, relative), []byte("corrupt source data!"), 0600); e != nil {
		t.Fatal(e)
	}
	empty := t.TempDir()
	if _, e = SyncFiles(ctx, pool, source, empty, true, true); e == nil {
		t.Fatal("corrupt source accepted")
	}
	if _, e = os.Stat(filepath.Join(empty, relative)); !os.IsNotExist(e) {
		t.Fatal("failed checksum exposed partial destination")
	}
	if _, e = pool.Exec(ctx, "UPDATE firebase_storage_objects SET local_path='../escape' WHERE object_hash=$1", hash); e != nil {
		t.Fatal(e)
	}
	if _, e = SyncFiles(ctx, pool, source, empty, true, true); e == nil {
		t.Fatal("path traversal accepted")
	}
}
