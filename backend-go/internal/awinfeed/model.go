// Package awinfeed implements the catalogue boundary shared by Awin imports and
// mapped-offer refreshes. Parsing never writes products or contacts a provider.
package awinfeed

import (
	"errors"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"

	"comparacel/backend/internal/jscompat"
	whatwg "github.com/nlnwa/whatwg-url/url"
)

var ErrCSV = errors.New("invalid or incomplete Awin catalogue")
var ErrURL = errors.New("Awin URL does not match the selected account or store")

type Programme struct {
	ID       int64    `json:"id"`
	Name     string   `json:"name"`
	Website  string   `json:"website"`
	Domains  []string `json:"domains"`
	Currency string   `json:"currency"`
}
type Feed struct {
	ID           string  `json:"id"`
	AdvertiserID int64   `json:"advertiserId"`
	Name         string  `json:"name"`
	ProductCount float64 `json:"productCount"`
	UpdatedAt    string  `json:"updatedAt"`
	Fresh        bool    `json:"fresh"`
	// DownloadURL can contain credentials. It must never appear in public DTOs or logs.
	DownloadURL string `json:"-"`
}
type Product struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	Brand        string   `json:"brand"`
	Description  string   `json:"description"`
	Category     string   `json:"category"`
	ProductURL   string   `json:"productUrl"`
	AffiliateURL string   `json:"affiliateUrl"`
	ImageURL     string   `json:"imageUrl"`
	Price        *float64 `json:"price"`
	InStock      *bool    `json:"inStock"`
	EAN          string   `json:"ean"`
	MPN          string   `json:"mpn"`
	Model        string   `json:"model"`
}

// ParseCSV follows the existing JavaScript grammar, including its quote and
// empty-row handling. A partial feed is rejected before callers receive rows.
func ParseCSV(text string, maximumRows int) ([]map[string]string, error) {
	if maximumRows < 0 {
		return nil, ErrCSV
	}
	input := utf16.Encode([]rune(text))
	if len(input) > 32*1024*1024 {
		return nil, ErrCSV
	}
	if len(input) > 0 && input[0] == 0xfeff {
		input = input[1:]
	}
	var records [][]string
	var row []string
	var cell []uint16
	quoted := false
	finish := func() bool {
		row = append(row, string(utf16.Decode(cell)))
		cell = nil
		nonempty := false
		for _, s := range row {
			if s != "" {
				nonempty = true
				break
			}
		}
		if nonempty {
			records = append(records, row)
		}
		row = nil
		return len(records) <= maximumRows+1
	}
	for i := 0; i < len(input); i++ {
		c := input[i]
		switch {
		case c == '"':
			if quoted && i+1 < len(input) && input[i+1] == '"' {
				cell = append(cell, '"')
				i++
			} else if quoted || len(cell) == 0 {
				quoted = !quoted
			} else {
				return nil, ErrCSV
			}
		case c == ',' && !quoted:
			row = append(row, string(utf16.Decode(cell)))
			cell = nil
		case (c == '\n' || c == '\r') && !quoted:
			if c == '\r' && i+1 < len(input) && input[i+1] == '\n' {
				i++
			}
			if !finish() {
				return nil, ErrCSV
			}
		default:
			cell = append(cell, c)
		}
		if len(cell) > 100000 || len(row) > 200 {
			return nil, ErrCSV
		}
	}
	if quoted {
		return nil, ErrCSV
	}
	if len(row) > 0 || len(cell) > 0 {
		if !finish() {
			return nil, ErrCSV
		}
	}
	if len(records) == 0 {
		return nil, ErrCSV
	}
	headers := records[0]
	seen := map[string]bool{}
	for _, h := range headers {
		if seen[h] {
			return nil, ErrCSV
		}
		seen[h] = true
	}
	out := make([]map[string]string, 0, len(records)-1)
	for _, values := range records[1:] {
		if len(values) != len(headers) {
			return nil, ErrCSV
		}
		r := make(map[string]string, len(headers))
		for i, h := range headers {
			r[h] = values[i]
		}
		out = append(out, r)
	}
	return out, nil
}

func Destination(value string, p Programme) (string, error) {
	if len(utf16.Encode([]rune(value))) > 1600 {
		return "", ErrURL
	}
	u, e := whatwg.Parse(jscompat.Trim(value))
	if e != nil || u.Scheme() != "https" || u.Username() != "" || u.Password() != "" || u.Port() != "" {
		return "", ErrURL
	}
	for _, d := range p.Domains {
		if (!strings.HasPrefix(d, "*.") && u.Hostname() == d) || (strings.HasPrefix(d, "*.") && strings.HasSuffix(u.Hostname(), d[1:]) && u.Hostname() != d[2:]) {
			return u.Href(false), nil
		}
	}
	return "", ErrURL
}

func FeedLink(value string, p Programme, publisher, productID string) (string, error) {
	return affiliate(value, "/pclick.php", map[string]string{"p": productID, "a": publisher, "m": strconv.FormatInt(p.ID, 10)})
}
func TrackingURL(value string, p Programme, publisher, destination string) (string, error) {
	if len(utf16.Encode([]rune(value))) > 2000 {
		return "", ErrURL
	}
	u, e := whatwg.Parse(value)
	if e != nil {
		return "", ErrURL
	}
	destinations := u.SearchParams().GetAll("ued")
	if len(destinations) != 1 {
		return "", ErrURL
	}
	canonical, e := Destination(destinations[0], p)
	if e != nil || canonical != destination {
		return "", ErrURL
	}
	return affiliate(value, "/cread.php", map[string]string{"awinmid": strconv.FormatInt(p.ID, 10), "awinaffid": publisher, "ued": destinations[0]})
}
func affiliate(value, path string, params map[string]string) (string, error) {
	u, e := whatwg.Parse(value)
	if e != nil || u.Scheme() != "https" || u.Username() != "" || u.Password() != "" || u.Port() != "" || (u.Hostname() != "awin1.com" && u.Hostname() != "www.awin1.com") || u.Pathname() != path {
		return "", ErrURL
	}
	for k, want := range params {
		got := u.SearchParams().GetAll(k)
		if len(got) != 1 || got[0] != want {
			return "", ErrURL
		}
	}
	return u.Href(false), nil
}
func AllowedDownloadURL(value string) (string, error) {
	u, e := whatwg.Parse(value)
	if e != nil || u.Scheme() != "https" || u.Username() != "" || u.Password() != "" || u.Port() != "" || (u.Hostname() != "productdata.awin.com" && u.Hostname() != "datafeed.api.productserve.com") || !strings.HasPrefix(u.Pathname(), "/datafeed/") {
		return "", ErrURL
	}
	return u.Href(false), nil
}

// Fresh uses the canonical timestamp returned by the feed-list adapter.
func Fresh(updatedAt string, now time.Time) bool {
	stamp, e := time.Parse(time.RFC3339Nano, updatedAt)
	// Date.parse normalizes ISO dates such as February 30 and 24:00:00.
	// The feed-list adapter emits this exact UTC shape; retain that behavior.
	if e != nil && canonicalTime.MatchString(updatedAt) {
		part := func(start, end int) int { n, _ := strconv.Atoi(updatedAt[start:end]); return n }
		year, month, day, hour, minute, second := part(0, 4), part(5, 7), part(8, 10), part(11, 13), part(14, 16), part(17, 19)
		if month >= 1 && month <= 12 && day >= 1 && day <= 31 && hour <= 24 && minute <= 59 && second <= 59 && (hour < 24 || minute == 0 && second == 0) {
			stamp = time.Date(year, time.Month(month), day, hour, minute, second, 0, time.UTC)
			e = nil
		}
	}
	return e == nil && !stamp.After(now.Add(time.Hour)) && !stamp.Before(now.Add(-48*time.Hour))
}

var canonicalTime = regexp.MustCompile(`^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$`)

var productID = regexp.MustCompile(`^[A-Za-z0-9_-]{1,100}$`)
var pricePattern = regexp.MustCompile(`^\d+(?:[.,]\d{1,4})?$`)

func FeedProduct(row map[string]string, feed Feed, p Programme, publisher string) *Product {
	if row["merchant_id"] != strconv.FormatInt(p.ID, 10) || row["data_feed_id"] != feed.ID || !productID.MatchString(row["aw_product_id"]) || jscompat.Trim(row["product_name"]) == "" {
		return nil
	}
	currency := row["currency"]
	if currency == "" {
		currency = p.Currency
	}
	if currency != "BRL" {
		return nil
	}
	destination, e := Destination(row["merchant_deep_link"], p)
	if e != nil {
		return nil
	}
	link, e := FeedLink(row["aw_deep_link"], p, publisher, row["aw_product_id"])
	if e != nil {
		return nil
	}
	out := &Product{ID: row["aw_product_id"], Name: clean(row["product_name"], 300), Brand: clean(row["brand_name"], 120), Description: clean(row["description"], 40000), Category: clean(first(row["merchant_category"], row["category_name"]), 2000), ProductURL: destination, AffiliateURL: link, ImageURL: row["merchant_image_url"], EAN: clean(first(row["ean"], row["product_GTIN"]), 50), MPN: clean(row["mpn"], 100), Model: clean(row["model_number"], 100)}
	raw := jscompat.Trim(row["search_price"])
	if pricePattern.MatchString(raw) {
		n, e := strconv.ParseFloat(strings.Replace(raw, ",", ".", 1), 64)
		if e == nil && n > 0 && n <= 100000000 {
			n = math.Floor(n*100+0.5) / 100
			out.Price = &n
		}
	}
	stock := strings.ToLower(jscompat.Trim(first(row["in_stock"], row["stock_status"])))
	switch stock {
	case "1", "true", "yes", "in stock", "em estoque":
		v := true
		out.InStock = &v
	case "0", "false", "no", "out of stock", "sem estoque":
		v := false
		out.InStock = &v
	}
	return out
}
func first(a, b string) string {
	if a != "" {
		return a
	}
	return b
}
func clean(value string, maximum int) string {
	var b strings.Builder
	tag, space := false, false
	for _, c := range value {
		if c == '<' {
			tag = true
			continue
		}
		if c == '>' {
			tag = false
			c = ' '
		} else if tag {
			continue
		}
		if jscompat.Trim(string(c)) == "" {
			if b.Len() > 0 {
				space = true
			}
			continue
		}
		if space {
			b.WriteByte(' ')
			space = false
		}
		b.WriteRune(c)
	}
	units := utf16.Encode([]rune(b.String()))
	if len(units) > maximum {
		units = units[:maximum]
	}
	return string(utf16.Decode(units))
}
