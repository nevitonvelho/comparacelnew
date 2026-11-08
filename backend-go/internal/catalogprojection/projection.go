package catalogprojection

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"regexp"
	"strings"
	"time"

	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/productidentity"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

func Hash(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}
func LookupHash(kind, value string) string { return Hash(kind + "\x00" + value) }
func Source(value string) string {
	value = productidentity.Text(value)
	switch {
	case strings.Contains(value, "amazon"):
		return "amazon"
	case strings.Contains(value, "kabum"):
		return "kabum"
	case strings.Contains(strings.ReplaceAll(value, " ", ""), "mercadolivre") || strings.Contains(value, "meli la"):
		return "mercadolivre"
	case strings.Contains(value, "magalu") || strings.Contains(value, "magazine"):
		return "magalu"
	case strings.Contains(value, "shopee") || strings.Contains(value, "shope ee") || strings.Contains(value, "shp ee"):
		return "shopee"
	}
	return ""
}
func External(source, id string) string {
	id = strings.TrimSpace(id)
	if source == "mercadolivre" {
		prefix := ""
		if strings.HasPrefix(strings.ToLower(id), "item-") {
			prefix = "item-"
			id = id[5:]
		}
		return prefix + strings.ToUpper(strings.ReplaceAll(id, "-", ""))
	}
	return strings.ToUpper(id)
}

type Product struct {
	ID       string
	Data     map[string]any
	Identity productidentity.Identity
}

func Products(ctx context.Context, q *dbgen.Queries, ids []string) (map[string]Product, error) {
	hashes := make([]string, len(ids))
	for i, id := range ids {
		hashes[i] = Hash("products/" + id)
	}
	rows, e := q.MatchingProducts(ctx, hashes)
	if e != nil {
		return nil, e
	}
	out := map[string]Product{}
	for _, row := range rows {
		var data map[string]any
		decoder := json.NewDecoder(bytes.NewReader(row.Data))
		decoder.UseNumber()
		if e = decoder.Decode(&data); e != nil {
			return nil, e
		}
		if productidentity.Truthy(data["mergedInto"]) {
			continue
		}
		if !productidentity.Truthy(data["brandName"]) && row.BrandName != "" {
			data["brandName"] = row.BrandName
		}
		out[row.FirebaseID] = Product{ID: row.FirebaseID, Data: data, Identity: productidentity.Make(data)}
	}
	return out, nil
}

var amazonASIN = regexp.MustCompile(`(?i)/dp/([A-Z0-9]{10})`)

func Sync(ctx context.Context, tx pgx.Tx, id string, now time.Time) error {
	// This is a SQL projection timestamp; document timestamps retain fractions.
	now = now.UTC().Truncate(time.Second)
	q := dbgen.New(tx)
	hash := Hash("products/" + id)
	products, e := Products(ctx, q, []string{id})
	if e != nil {
		return e
	}
	if e = q.DeleteMatchingKeys(ctx, hash); e != nil {
		return e
	}
	product, ok := products[id]
	if !ok {
		return q.DeleteMatchingProduct(ctx, hash)
	}
	identity := product.Identity
	raw, e := json.Marshal(identity)
	if e != nil {
		return e
	}
	text := func(value string) pgtype.Text { return pgtype.Text{String: value, Valid: value != ""} }
	if e = q.UpsertMatchingProduct(ctx, dbgen.UpsertMatchingProductParams{ProductHash: hash, ProductID: id, Title: productidentity.String(product.Data["name"]), Category: text(identity.Category), Brand: text(identity.Brand), Identity: raw, UpdatedAt: pgtype.Timestamptz{Time: now, Valid: true}}); e != nil {
		return e
	}
	type key struct{ kind, value string }
	all := []key{}
	for _, gtin := range identity.GTINs {
		all = append(all, key{"gtin", gtin})
	}
	for _, model := range append(append([]string{}, identity.MPNs...), identity.Models...) {
		if identity.Brand != "" {
			all = append(all, key{"model", identity.Brand + "|" + productidentity.ModelKey(model)})
		}
	}
	offers, _ := product.Data["offers"].([]any)
	for _, entry := range offers {
		offer, ok := entry.(map[string]any)
		if !ok {
			continue
		}
		source := Source(productidentity.String(offer["storeName"]) + " " + productidentity.String(offer["storeId"]) + " " + productidentity.String(offer["url"]))
		external := productidentity.String(offer["external_id"])
		if external == "" && source == "amazon" {
			if match := amazonASIN.FindStringSubmatch(productidentity.String(offer["url"])); match != nil {
				external = match[1]
			}
		}
		if source != "" && external != "" {
			all = append(all, key{"external", source + "|" + External(source, external)})
		}
	}
	for _, key := range all {
		lookup := LookupHash(key.kind, key.value)
		if e = q.UpsertMatchingKey(ctx, dbgen.UpsertMatchingKeyParams{ID: Hash(hash + lookup), LookupHash: lookup, ProductHash: hash, Kind: key.kind}); e != nil {
			return e
		}
	}
	return nil
}
