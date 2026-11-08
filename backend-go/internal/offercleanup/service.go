package offercleanup

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"time"

	"comparacel/backend/internal/documents"
)

type Store interface {
	Query(context.Context, documents.Query) (documents.Result, error)
	Get(context.Context, []string, []string) ([]documents.Document, error)
	Commit(context.Context, []documents.Write, []documents.Check) error
}
type Stats struct {
	Scanned         int  `json:"scanned"`
	ProductsChanged int  `json:"productsChanged"`
	Removed         int  `json:"removed"`
	DryRun          bool `json:"dryRun"`
}

// Run uses bounded pages and an optimistic version check for each atomic
// product/audit commit. Replays are no-ops; conflicts re-read live data.
func Run(ctx context.Context, store Store, now time.Time, pageSize int, apply bool) (Stats, error) {
	stats := Stats{DryRun: !apply}
	if pageSize < 1 || pageSize > 200 || now.IsZero() {
		return stats, errors.New("invalid cleanup configuration")
	}
	now = now.UTC().Truncate(time.Millisecond)
	var after *string
	for {
		batch, next, e := RunPage(ctx, store, now, pageSize, after, apply)
		stats.Scanned += batch.Scanned
		stats.ProductsChanged += batch.ProductsChanged
		stats.Removed += batch.Removed
		if e != nil {
			return stats, e
		}
		if next == nil {
			return stats, nil
		}
		after = next
	}
}

// RunPage is the bounded unit used by leased queue jobs. Replaying a page is safe.
func RunPage(ctx context.Context, store Store, now time.Time, pageSize int, after *string, apply bool) (Stats, *string, error) {
	stats := Stats{DryRun: !apply}
	if pageSize < 1 || pageSize > 200 || now.IsZero() {
		return stats, nil, errors.New("invalid cleanup configuration")
	}
	now = now.UTC().Truncate(time.Millisecond)
	page, e := store.Query(ctx, documents.Query{Collection: "products", Order: []documents.Order{{Field: "__name__", Direction: "asc"}}, Limit: &pageSize, After: after, Fields: []string{"offers", "isActive", "is_active", "bestPriceCents", "mergedInto"}})
	if e != nil {
		return stats, nil, e
	}
	for _, doc := range page.Documents {
		if e = ctx.Err(); e != nil {
			return stats, nil, e
		}
		stats.Scanned++
		if truthy(doc.Data["mergedInto"]) {
			continue
		}
		plan, e := Reconcile(doc.Data, now)
		if e != nil {
			return stats, nil, e
		}
		if !plan.Changed {
			continue
		}
		if apply {
			plan, e = update(ctx, store, doc.Path, now)
			if e != nil {
				return stats, nil, e
			}
		}
		if plan.Changed {
			stats.ProductsChanged++
			stats.Removed += plan.Removed
		}
	}
	if len(page.Documents) < pageSize {
		return stats, nil, nil
	}
	last := strings.TrimPrefix(page.Documents[len(page.Documents)-1].Path, "products/")
	return stats, &last, nil
}

func update(ctx context.Context, store Store, path string, now time.Time) (Result, error) {
	for attempt := 0; attempt < 5; attempt++ {
		rows, e := store.Get(ctx, []string{path}, nil)
		if e != nil {
			return Result{}, e
		}
		if len(rows) != 1 {
			return Result{}, errors.New("invalid cleanup document read")
		}
		doc := rows[0]
		if doc.Version == nil || truthy(doc.Data["mergedInto"]) {
			return Result{}, nil
		}
		plan, e := Reconcile(doc.Data, now)
		if e != nil || !plan.Changed {
			return plan, e
		}
		rev, e := revision(doc.Data["adminRevision"])
		if e != nil {
			return Result{}, e
		}
		var random [20]byte
		if _, e = rand.Read(random[:]); e != nil {
			return Result{}, e
		}
		id := strings.TrimPrefix(path, "products/")
		name := doc.Data["name"]
		if name == nil {
			name = id
		}
		// Catalog names must be strings; do not silently change malformed data.
		if _, ok := name.(string); !ok {
			return Result{}, errors.New("non-string product name; product unchanged")
		}
		e = store.Commit(ctx, []documents.Write{
			{Path: path, Operation: "update", Data: map[string]any{"offers": plan.Offers, "isActive": plan.Active, "is_active": plan.Alias, "bestPriceCents": plan.Best, "adminRevision": json.Number(strconv.FormatFloat(rev, 'f', -1, 64)), "updatedAt": stamp(now), "updated_at": now.Format("2006-01-02T15:04:05.000Z")}},
			{Path: "adminAudit/" + hex.EncodeToString(random[:]), Operation: "create", Data: map[string]any{"action": "offer.unavailable-cleanup", "productId": id, "name": name, "removedOffers": json.Number(strconv.Itoa(plan.Removed)), "beforeActive": doc.Data["isActive"] == true, "afterActive": plan.Active, "createdAt": stamp(now)}},
		}, []documents.Check{{Path: path, Version: doc.Version}})
		var conflict *documents.Error
		if !errors.As(e, &conflict) || conflict.Status != 409 {
			return plan, e
		}
	}
	return Result{}, errors.New("cleanup conflict retry limit reached")
}
