package catalogprojection

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Reindex is resumable by rerunning it. Each batch uses the same products
// collection lock as DocumentStore, so a stale read cannot replace a newer key.
// It changes only derived matching indexes, never product JSON, offers or slugs.
func Reindex(ctx context.Context, pool *pgxpool.Pool, batch int, now func() time.Time) (int, error) {
	if batch < 1 || batch > 1000 {
		return 0, errors.New("invalid matching index batch size")
	}
	after := ""
	total := 0
	digest := sha256.Sum256([]byte("collection:products"))
	lock := int64(binary.BigEndian.Uint64(digest[:8]))
	for {
		tx, e := pool.Begin(ctx)
		if e != nil {
			return total, e
		}
		fail := func(e error) (int, error) { _ = tx.Rollback(ctx); return total, e }
		if _, e = tx.Exec(ctx, "SELECT pg_advisory_xact_lock($1)", lock); e != nil {
			return fail(e)
		}
		rows, e := tx.Query(ctx, `SELECT firebase_id FROM products WHERE firebase_id COLLATE "C">$1 ORDER BY firebase_id COLLATE "C" LIMIT $2`, after, batch)
		if e != nil {
			return fail(e)
		}
		ids := []string{}
		for rows.Next() {
			var id string
			if e = rows.Scan(&id); e != nil {
				rows.Close()
				return fail(e)
			}
			ids = append(ids, id)
		}
		e = rows.Err()
		rows.Close()
		if e != nil {
			return fail(e)
		}
		for _, id := range ids {
			if e = Sync(ctx, tx, id, now()); e != nil {
				return fail(e)
			}
		}
		if len(ids) == 0 {
			// Remove only orphaned projections left by historical imports. Normal writes
			// already remove their keys and projections within the document transaction.
			if _, e = tx.Exec(ctx, `DELETE FROM catalog_match_keys WHERE product_hash IN (SELECT m.product_hash FROM catalog_match_products m LEFT JOIN products p ON p.source_hash=m.product_hash WHERE p.source_hash IS NULL)`); e != nil {
				return fail(e)
			}
			if _, e = tx.Exec(ctx, `DELETE FROM catalog_match_products m WHERE NOT EXISTS(SELECT 1 FROM products p WHERE p.source_hash=m.product_hash)`); e != nil {
				return fail(e)
			}
		}
		if e = tx.Commit(ctx); e != nil {
			return total, e
		}
		total += len(ids)
		if len(ids) == 0 {
			return total, nil
		}
		after = ids[len(ids)-1]
	}
}
