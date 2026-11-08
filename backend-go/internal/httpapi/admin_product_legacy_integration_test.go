//go:build integration

package httpapi

import (
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/testsupport"
	"context"
	"testing"
)

func TestLegacyVersionPreconditionProtectsConcurrentRawEdit(t *testing.T) {
	ctx := context.Background()
	store := documents.New(testsupport.Database(t), "test")
	path := "products/fixture"
	if e := store.Commit(ctx, []documents.Write{{Path: path, Operation: "create", Data: map[string]any{"name": "Original"}}}, nil); e != nil {
		t.Fatal(e)
	}
	docs, _ := store.Get(ctx, []string{path}, nil)
	expected := docs[0].Version
	if e := store.Commit(ctx, []documents.Write{{Path: path, Operation: "update", Data: map[string]any{"name": "Concurrent edit"}}}, nil); e != nil {
		t.Fatal(e)
	}
	guarded := fixedProductVersion{Store: store, path: path, version: expected}
	if e := guarded.Commit(ctx, []documents.Write{{Path: path, Operation: "update", Data: map[string]any{"name": "Would overwrite"}}}, nil); e == nil {
		t.Fatal("legacy document version ignored")
	}
	docs, _ = store.Get(ctx, []string{path}, nil)
	if docs[0].Data["name"] != "Concurrent edit" {
		t.Fatal("concurrent raw edit overwritten")
	}
}
