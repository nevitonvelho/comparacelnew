//go:build integration

package adminproducts

import (
	"context"
	"encoding/json"
	"testing"

	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/testsupport"
)

func TestNativeCategoryLifecycleAndSettingsOutbox(t *testing.T) {
	ctx := context.Background()
	pool := testsupport.Database(t)
	store := documents.New(pool, "test")
	service := Service{Documents: store}
	actor := Actor{UID: "owner"}
	if e := service.SaveCategories(ctx, map[string]any{"name": "Celulares"}, actor); e != nil {
		t.Fatal(e)
	}
	if e := store.Commit(ctx, []documents.Write{{Path: "products/phone", Operation: "create", Data: map[string]any{"categorySlug": "celulares", "isActive": true, "imageUrl": "https://example.test/image"}}}, nil); e != nil {
		t.Fatal(e)
	}
	settings := map[string]any{"homeLimit": json.Number("1"), "categories": []any{map[string]any{"id": "celulares", "showOnHome": false, "order": json.Number("7"), "representativeProductId": "phone"}}}
	if e := service.SaveCategories(ctx, settings, actor); e != nil {
		t.Fatal(e)
	}
	docs, _ := store.Get(ctx, []string{"categories/celulares", "siteSettings/categories"}, nil)
	if docs[0].Data["representativeProductId"] != "phone" || docs[0].Data["homeOrder"] != json.Number("7") || docs[0].Data["showOnHome"] != false || docs[1].Data["homeLimit"] != json.Number("1") {
		t.Fatal("settings not persisted", docs)
	}
	before, e := store.Count(ctx, documents.Query{Collection: "adminAudit"})
	if e != nil || before != 2 {
		t.Fatal("audit", before, e)
	}
	if e := store.Commit(ctx, []documents.Write{{Path: "products/phone", Operation: "update", Data: map[string]any{"isActive": false}}}, nil); e != nil {
		t.Fatal(e)
	}
	if e := service.SaveCategories(ctx, settings, actor); e == nil {
		t.Fatal("inactive representative accepted")
	}
	after, _ := store.Count(ctx, documents.Query{Collection: "adminAudit"})
	if before != after {
		t.Fatal("failed save left audit")
	}
	var jobsBefore, jobsAfter int
	_ = pool.QueryRow(ctx, "SELECT count(*) FROM worker_jobs WHERE kind='cache.invalidate'").Scan(&jobsBefore)
	if e := service.SaveCategories(ctx, map[string]any{"homeLimit": json.Number("0"), "categories": []any{}}, actor); e != nil {
		t.Fatal(e)
	}
	_ = pool.QueryRow(ctx, "SELECT count(*) FROM worker_jobs WHERE kind='cache.invalidate'").Scan(&jobsAfter)
	if jobsAfter != jobsBefore+1 {
		t.Fatal("settings-only mutation failed to invalidate cache", jobsBefore, jobsAfter)
	}
}

type categoryRaceStore struct {
	*documents.Store
	changed bool
}

func (s *categoryRaceStore) Commit(ctx context.Context, writes []documents.Write, checks []documents.Check) error {
	if !s.changed {
		s.changed = true
		if e := s.Store.Commit(ctx, []documents.Write{{Path: "products/phone", Operation: "update", Data: map[string]any{"isActive": false}}}, nil); e != nil {
			return e
		}
	}
	return s.Store.Commit(ctx, writes, checks)
}
func TestConcurrentRepresentativeChangeRejectsWholeCategorySave(t *testing.T) {
	ctx := context.Background()
	store := documents.New(testsupport.Database(t), "test")
	if e := store.Commit(ctx, []documents.Write{{Path: "categories/legacy", Operation: "create", Data: map[string]any{"slug": "celulares", "showOnHome": true, "homeOrder": json.Number("0")}}, {Path: "products/phone", Operation: "create", Data: map[string]any{"categorySlug": "celulares", "isActive": true, "imageUrl": "https://example.test/image"}}}, nil); e != nil {
		t.Fatal(e)
	}
	service := Service{Documents: &categoryRaceStore{Store: store}}
	e := service.SaveCategories(ctx, map[string]any{"homeLimit": json.Number("1"), "categories": []any{map[string]any{"id": "celulares", "showOnHome": false, "order": json.Number("1"), "representativeProductId": "phone"}}}, Actor{UID: "owner"})
	if e == nil {
		t.Fatal("concurrent product change overwritten")
	}
	docs, _ := store.Get(ctx, []string{"categories/legacy", "siteSettings/categories"}, nil)
	if docs[0].Data["showOnHome"] != true || docs[1].Version != nil {
		t.Fatal("conflict left partial settings")
	}
	audits, _ := store.Count(ctx, documents.Query{Collection: "adminAudit"})
	if audits != 0 {
		t.Fatal("conflict left audit")
	}
}
