// Package offercleanup ports the 60-day unavailable-offer retention rule.
package offercleanup

import (
	"encoding/json"
	"errors"
	"math"
	"strconv"
	"strings"
	"time"

	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/jscompat"
)

const retentionMillis = float64(60 * 24 * 60 * 60 * 1000)

type Result struct {
	Changed bool  `json:"changed"`
	Removed int   `json:"removed"`
	Offers  []any `json:"offers"`
	Active  bool  `json:"isActive"`
	Alias   bool  `json:"is_active"`
	Best    any   `json:"bestPriceCents"`
}

func number(value any) (float64, bool) {
	switch v := value.(type) {
	case json.Number:
		n, e := v.Float64()
		return n, e == nil && !math.IsNaN(n) && !math.IsInf(n, 0)
	case float64:
		return v, !math.IsNaN(v) && !math.IsInf(v, 0)
	case int:
		return float64(v), true
	case int64:
		return float64(v), true
	}
	return 0, false
}

func truthy(value any) bool {
	if value == nil {
		return false
	}
	if b, ok := value.(bool); ok {
		return b
	}
	if s, ok := value.(string); ok {
		return s != ""
	}
	if n, ok := number(value); ok {
		return n != 0
	}
	return true
}

// Numeric dates are milliseconds; legacy seconds objects deliberately ignore
// nanoseconds, matching the original millis helper. Wire timestamp strings use
// the millisecond resolution of the TypeScript database adapter.
func millis(value any) (float64, bool, error) {
	if n, ok := number(value); ok {
		return n, true, nil
	}
	if object, ok := value.(map[string]any); ok {
		if stamp, exists := object[documents.Timestamp]; exists {
			return millis(stamp)
		}
		seconds := object["seconds"]
		if seconds == nil {
			seconds = object["_seconds"]
		}
		if n, ok := number(seconds); ok {
			return n * 1000, true, nil
		}
		return 0, false, nil
	}
	if text, ok := value.(string); ok {
		// Locale-dependent/nonstandard Date.parse strings are not safe to guess.
		// Refuse them before writing this product, rather than expiring it early.
		for _, format := range []string{time.RFC3339Nano, "2006-01-02", time.RFC1123Z} {
			if parsed, e := time.Parse(format, text); e == nil {
				return float64(parsed.UnixMilli()), true, nil
			}
		}
		return 0, false, errors.New("unsupported unavailableSince date string; product unchanged")
	}
	return 0, false, nil
}

func trimJS(text string) string {
	return jscompat.Trim(text)
}

func stamp(now time.Time) map[string]any {
	return map[string]any{documents.Timestamp: now.UTC().Format("2006-01-02T15:04:05.000Z")}
}

func Reconcile(data map[string]any, now time.Time) (Result, error) {
	result := Result{Offers: []any{}}
	offers, _ := data["offers"].([]any)
	var best float64
	hasPrice := false
	for _, value := range offers {
		offer, ok := value.(map[string]any)
		if !ok {
			return Result{}, errors.New("malformed offer; product unchanged")
		}
		url, _ := offer["url"].(string)
		price, numeric := number(offer["priceCents"])
		valid := offer["is_available"] == true && trimJS(url) != "" && numeric && price > 0
		retained := value
		if !valid {
			since, known, e := millis(offer["unavailableSince"])
			if e != nil {
				return Result{}, e
			}
			if known && since <= float64(now.UnixMilli())-retentionMillis {
				result.Changed, result.Removed = true, result.Removed+1
				continue
			}
			if offer["is_available"] != false || !known {
				copy := make(map[string]any, len(offer)+2)
				for key, field := range offer {
					copy[key] = field
				}
				copy["is_available"], copy["unavailableSince"] = false, stamp(now)
				retained, result.Changed = copy, true
			}
		} else {
			if !hasPrice || price < best {
				best = price
			}
			hasPrice = true
		}
		result.Offers = append(result.Offers, retained)
	}
	// Without offers the page stays online with its spec sheet.
	result.Active = data["isActive"] == true
	result.Alias = result.Active
	if hasPrice {
		result.Best = json.Number(strconv.FormatFloat(best, 'f', -1, 64))
	}
	oldBest, exists := data["bestPriceCents"]
	sameBest := exists && oldBest == nil && !hasPrice
	if old, numeric := number(oldBest); numeric && hasPrice {
		sameBest = old == best
	}
	result.Changed = result.Changed || data["isActive"] != result.Active || data["is_active"] != result.Active || !sameBest
	return result, nil
}

func revision(value any) (float64, error) {
	n, ok := number(value)
	if !ok {
		switch v := value.(type) {
		case bool:
			if v {
				n = 1
			}
		case string:
			text := trimJS(v)
			if strings.HasPrefix(text, "0x") || strings.HasPrefix(text, "0X") || strings.HasPrefix(text, "0b") || strings.HasPrefix(text, "0B") || strings.HasPrefix(text, "0o") || strings.HasPrefix(text, "0O") {
				integer, e := strconv.ParseUint(text, 0, 64)
				if e == nil {
					n = float64(integer)
				}
			} else {
				n, _ = strconv.ParseFloat(text, 64)
			}
		case nil:
		default:
			return 0, errors.New("unsupported admin revision; product unchanged")
		}
	}
	if math.IsNaN(n) {
		n = 0
	}
	if math.IsInf(n, 0) {
		return 0, errors.New("non-finite admin revision")
	}
	return n + 1, nil
}
