package adminproducts

import (
	"encoding/json"
	"math"
	"time"

	"comparacel/backend/internal/documents"
)

func date(value any) (string, bool) {
	if m, ok := value.(map[string]any); ok {
		if stamp, exists := m[documents.Timestamp]; exists {
			return date(stamp)
		}
		seconds := m["seconds"]
		if seconds == nil {
			seconds = m["_seconds"]
		}
		if seconds != nil {
			if _, ok := seconds.(json.Number); !ok {
				if _, ok := seconds.(float64); !ok {
					return "", false
				}
			}
			n := jsNumber(seconds)
			if !math.IsNaN(n) && !math.IsInf(n, 0) {
				return time.UnixMilli(int64(n * 1000)).UTC().Format("2006-01-02T15:04:05.000Z"), true
			}
		}
	}
	if s, ok := value.(string); ok {
		for _, format := range []string{time.RFC3339Nano, "2006-01-02"} {
			if t, e := time.Parse(format, s); e == nil {
				return t.UTC().Truncate(time.Millisecond).Format("2006-01-02T15:04:05.000Z"), true
			}
		}
	}
	return "", false
}
func numberOrZero(value any) float64 {
	n := jsNumber(value)
	if n == 0 || math.IsNaN(n) {
		return 0
	}
	return n
}
func outputNumber(n float64) any {
	if math.IsNaN(n) || math.IsInf(n, 0) {
		return nil
	}
	return num(n)
}

// DTO is the service contract; the legacy MVC Editable DTO deliberately differs.
func DTO(id string, data map[string]any) map[string]any {
	specs, offers, highlights := []any{}, []any{}, []any{}
	for i, value := range array(data["specs"]) {
		spec, ok := value.(map[string]any)
		if !ok {
			spec = nil
		}
		kind := str(spec["type"])
		if kind != "number" && kind != "bool" {
			kind = "text"
		}
		raw := ""
		switch kind {
		case "number":
			if spec["value_number"] != nil {
				raw = jsString(spec["value_number"])
			}
		case "bool":
			if spec["value_bool"] != nil {
				raw = jsString(spec["value_bool"])
			}
		default:
			raw = str(spec["value_text"])
			if raw == "" {
				raw = str(spec["display"])
			}
		}
		group := str(spec["group"])
		if group == "" {
			group = "Especificações"
		}
		var higher any
		if b, ok := spec["higherIsBetter"].(bool); ok {
			higher = b
		}
		order := numberOrZero(spec["order"])
		if order == 0 {
			order = float64(i)
		}
		specs = append(specs, map[string]any{"slug": str(spec["keySlug"]), "name": str(spec["name"]), "group": group, "type": kind, "value": raw, "unit": str(spec["unit"]), "higherIsBetter": higher, "order": outputNumber(order)})
	}
	for _, value := range array(data["offers"]) {
		o, ok := value.(map[string]any)
		if !ok {
			o = nil
		}
		var price any
		if o["priceCents"] != nil {
			price = outputNumber(jsNumber(o["priceCents"]) / 100)
		}
		id := "undefined"
		if value, exists := o["id"]; exists {
			id = jsString(value)
		}
		item := map[string]any{"variantName": str(o["variantName"]), "id": id, "storeId": jsString(coalesce(o["storeId"], coalesce(o["store"], ""))), "price": price, "externalId": str(o["external_id"]), "url": str(o["url"]), "available": o["is_available"] == true}
		if d, ok := date(o["priceCheckedAt"]); ok {
			item["priceUpdatedAt"] = d
		}
		offers = append(offers, item)
	}
	for _, value := range array(data["highlights"]) {
		h, ok := value.(map[string]any)
		if ok && (h["kind"] == "pro" || h["kind"] == "con") {
			highlights = append(highlights, map[string]any{"kind": h["kind"], "text": str(h["text"])})
		}
	}
	result := map[string]any{"id": id, "revision": outputNumber(numberOrZero(data["adminRevision"])), "name": str(data["name"]), "description": str(data["description"]), "brandId": jsString(coalesce(data["brandId"], coalesce(data["brand"], ""))), "category": str(data["categorySlug"]), "imageUrl": str(data["imageUrl"]), "isActive": data["isActive"] == true, "overallScore": outputNumber(numberOrZero(data["overallScore"])), "metaTitle": str(data["meta_title"]), "metaDescription": str(data["meta_description"]), "specs": specs, "offers": offers, "highlights": highlights}
	if d, ok := date(coalesce(data["updatedAt"], data["updated_at"])); ok {
		result["updatedAt"] = d
	}
	return result
}
