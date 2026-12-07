package admincatalog

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
)

type Catalog struct{ Documents *documents.Store }
type Product struct {
	ID      string
	Data    map[string]any
	Version *string
}

var slug = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

func ImageURL(frontend, raw string) string {
	raw = strings.TrimSpace(raw)
	if strings.HasPrefix(raw, "/") && !strings.HasPrefix(raw, "//") {
		return strings.TrimRight(frontend, "/") + raw
	}
	u, e := url.Parse(raw)
	if e == nil && u.Scheme == "https" && u.Host != "" {
		return raw
	}
	return ""
}

func (c *Catalog) Dashboard(ctx context.Context, frontend string, includeUsers bool) (map[string]any, error) {
	q := dbgen.New(c.Documents.Pool)
	stats, e := q.AdminProductStatistics(ctx)
	if e != nil {
		return nil, e
	}
	views, e := q.AdminViewStatistics(ctx)
	if e != nil {
		return nil, e
	}
	popular, e := q.AdminPopularProducts(ctx)
	if e != nil {
		return nil, e
	}
	ranking := []any{}
	for _, product := range popular {
		ranking = append(ranking, map[string]any{"id": product.FirebaseID, "name": product.Name, "image": ImageURL(frontend, product.ImageUrl.String), "views": product.Views, "active": product.IsActive})
	}
	out := map[string]any{"total": stats.Total, "active": stats.Active, "draft": stats.Total - stats.Active, "noImage": stats.NoImage, "noPrice": stats.NoPrice, "offers": stats.Offers, "productViews": views.Products, "comparisonViews": views.Comparisons, "ranking": ranking, "users": nil, "enabledUsers": nil, "maxViews": int64(1)}
	if len(popular) > 0 {
		out["maxViews"] = max(int64(1), popular[0].Views)
	}
	if includeUsers {
		users, e := q.AdminUserStatistics(ctx)
		if e != nil {
			return nil, e
		}
		out["users"] = users.Total
		out["enabledUsers"] = users.Enabled
	}
	return out, nil
}

func (c *Catalog) Find(ctx context.Context, id string) (Product, error) {
	if len(id) > 400 || !slug.MatchString(id) {
		return Product{}, &documents.Error{Status: 404, Message: "Not Found"}
	}
	docs, e := c.Documents.Get(ctx, []string{"products/" + id}, nil)
	if e != nil {
		return Product{}, e
	}
	if len(docs[0].Data) == 0 {
		return Product{}, &documents.Error{Status: 404, Message: "Not Found"}
	}
	return Product{ID: id, Data: docs[0].Data, Version: docs[0].Version}, nil
}

func (c *Catalog) References(ctx context.Context, collection string) ([]map[string]any, error) {
	if collection != "categories" && collection != "brands" && collection != "stores" {
		return nil, &documents.Error{Status: 422, Message: "Invalid reference collection"}
	}
	limit := 10000
	result, e := c.Documents.Query(ctx, documents.Query{Collection: collection, Limit: &limit})
	if e != nil {
		return nil, e
	}
	out := []map[string]any{}
	for _, doc := range result.Documents {
		parts := strings.Split(doc.Path, "/")
		row := map[string]any{"id": parts[len(parts)-1]}
		for k, v := range doc.Data {
			row[k] = v
		}
		out = append(out, row)
	}
	return out, nil
}

func text(value any) string { out, _ := value.(string); return out }
func scalar(value any) string {
	switch v := value.(type) {
	case nil:
		return ""
	case string:
		return v
	case json.Number:
		return string(v)
	case bool:
		if v {
			return "1"
		}
		return ""
	}
	return "Array"
}
func number(value any) float64 {
	switch v := value.(type) {
	case json.Number:
		f, _ := v.Float64()
		return f
	case float64:
		return v
	case int:
		return float64(v)
	case bool:
		if v {
			return 1
		}
	case string:
		f, _ := strconv.ParseFloat(strings.TrimSpace(v), 64)
		return f
	}
	return 0
}
func coalesce(values ...any) any {
	for _, v := range values {
		if v != nil {
			return v
		}
	}
	return nil
}
func array(value any) []any { out, _ := value.([]any); return out }

// Editable mirrors the legacy MVC endpoint. The TypeScript service deliberately
// retains its richer internal DTO; do not silently change this wire contract.
func Editable(product Product) map[string]any {
	data := product.Data
	specs, offers, highlights := []any{}, []any{}, []any{}
	for i, value := range array(data["specs"]) {
		spec, ok := value.(map[string]any)
		if !ok {
			continue
		}
		kind := text(spec["type"])
		if kind != "number" && kind != "bool" {
			kind = "text"
		}
		raw := ""
		switch kind {
		case "number":
			if spec["value_number"] != nil {
				raw = scalar(spec["value_number"])
			}
		case "bool":
			if spec["value_bool"] != nil {
				raw = "false"
				if number(spec["value_bool"]) != 0 {
					raw = "true"
				}
			}
		default:
			raw = text(spec["value_text"])
			if raw == "" {
				raw = text(spec["display"])
			}
		}
		group := text(spec["group"])
		if group == "" {
			group = "Especificações"
		}
		var higher any
		if v, ok := spec["higherIsBetter"].(bool); ok {
			higher = v
		}
		order := i
		if spec["order"] != nil {
			order = int(number(spec["order"]))
		}
		specs = append(specs, map[string]any{"slug": text(spec["keySlug"]), "name": text(spec["name"]), "group": group, "type": kind, "value": raw, "unit": text(spec["unit"]), "higherIsBetter": higher, "order": order})
	}
	for _, value := range array(data["offers"]) {
		offer, ok := value.(map[string]any)
		if !ok {
			continue
		}
		var price any
		if offer["priceCents"] != nil {
			price = number(offer["priceCents"]) / 100
		}
		offers = append(offers, map[string]any{"id": scalar(offer["id"]), "storeId": scalar(coalesce(offer["storeId"], offer["store"])), "price": price, "externalId": text(offer["external_id"]), "url": text(offer["url"]), "available": offer["is_available"] == true})
	}
	for _, value := range array(data["highlights"]) {
		entry, ok := value.(map[string]any)
		if !ok || entry["kind"] != "pro" && entry["kind"] != "con" {
			continue
		}
		highlights = append(highlights, map[string]any{"kind": entry["kind"], "text": text(entry["text"])})
	}
	return map[string]any{"id": product.ID, "revision": int(number(data["adminRevision"])), "name": text(data["name"]), "description": text(data["description"]), "brandId": scalar(coalesce(data["brandId"], data["brand"])), "category": text(data["categorySlug"]), "imageUrl": text(data["imageUrl"]), "isActive": data["isActive"] == true, "overallScore": number(data["overallScore"]), "metaTitle": text(data["meta_title"]), "metaDescription": text(data["meta_description"]), "specs": specs, "offers": offers, "highlights": highlights}
}

func SearchPattern(query string) string {
	if query == "" {
		return ""
	}
	return "%" + strings.NewReplacer("\\", "\\\\", "%", "\\%", "_", "\\_").Replace(query) + "%"
}

// maxSpecs keeps products with at most that many filled specs; negative disables it.
func (c *Catalog) List(ctx context.Context, query, status, category string, maxSpecs, page, size int, byName bool) ([]dbgen.ListAdminProductsRow, int64, error) {
	if page < 1 || page > math.MaxInt32 || size < 1 || size > 100 || maxSpecs > 1000 {
		return nil, 0, &documents.Error{Status: 422, Message: "Invalid pagination"}
	}
	q := dbgen.New(c.Documents.Pool)
	pattern := SearchPattern(query)
	count, e := q.CountAdminProducts(ctx, dbgen.CountAdminProductsParams{Column1: pattern, Column2: status, Column3: category, Column4: int32(min(maxSpecs, 1000))})
	if e != nil {
		return nil, 0, e
	}
	rows, e := q.ListAdminProducts(ctx, dbgen.ListAdminProductsParams{Column1: pattern, Column2: status, Column3: category, Column4: byName, Column5: int32(size), Column6: int64(page-1) * int64(size), Column7: int32(min(maxSpecs, 1000))})
	return rows, count, e
}

func (c *Catalog) Prices(ctx context.Context) ([]any, error) {
	rows, e := dbgen.New(c.Documents.Pool).AdminPriceProducts(ctx)
	if e != nil {
		return nil, e
	}
	out := []any{}
	for _, row := range rows {
		var data map[string]any
		if e = documents.DecodeJSON(row.Data, &data); e != nil {
			return nil, e
		}
		offers := []any{}
		for _, value := range array(data["offers"]) {
			offer, ok := value.(map[string]any)
			if !ok {
				return nil, errors.New("invalid legacy offer")
			}
			var price any
			if offer["priceCents"] != nil {
				price = number(offer["priceCents"]) / 100
			}
			offers = append(offers, map[string]any{"id": scalar(offer["id"]), "storeName": coalesce(offer["storeName"], offer["storeId"], "Loja"), "url": coalesce(offer["url"], ""), "price": price, "priceUpdatedAt": offer["priceCheckedAt"], "available": offer["is_available"] == true})
		}
		var updated any
		if value, ok := data["updated_at"]; ok {
			if s, ok := value.(string); ok {
				updated = s
			} else {
				updated = string(documents.StoredJSON(value))
			}
		}
		out = append(out, map[string]any{"id": row.FirebaseID, "name": row.Name, "updatedAt": updated, "offers": offers})
	}
	return out, nil
}
