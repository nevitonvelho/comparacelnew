package awinfeed

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"math"
	"math/big"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf16"

	"comparacel/backend/internal/jscompat"
	whatwg "github.com/nlnwa/whatwg-url/url"
)

var ErrProvider = errors.New("Awin provider request failed")
var ErrRateLimit = errors.New("Awin request rate limit reached")
var domainPattern = regexp.MustCompile(`^(?:\*\.)?[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$`)
var publisherPattern = regexp.MustCompile(`^\d{1,15}$`)
var feedKeyPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{16,128}$`)
var feedIDPattern = regexp.MustCompile(`^\d{1,20}$`)
var importedPattern = regexp.MustCompile(`^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$`)
var decimalNumber = regexp.MustCompile(`^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$`)
var radixNumber = regexp.MustCompile(`^0(?:[xX][0-9a-fA-F]+|[bB][01]+|[oO][0-7]+)$`)

func numericString(value string) float64 {
	value = jscompat.Trim(value)
	if value == "" {
		return 0
	}
	if radixNumber.MatchString(value) {
		base := 16
		if value[1] == 'b' || value[1] == 'B' {
			base = 2
		}
		if value[1] == 'o' || value[1] == 'O' {
			base = 8
		}
		integer, ok := new(big.Int).SetString(value[2:], base)
		if !ok {
			return math.NaN()
		}
		n, _ := integer.Float64()
		return n
	}
	if value == "Infinity" || value == "+Infinity" {
		return math.Inf(1)
	}
	if value == "-Infinity" {
		return math.Inf(-1)
	}
	if !decimalNumber.MatchString(value) {
		return math.NaN()
	}
	n, e := strconv.ParseFloat(value, 64)
	if e != nil && !errors.Is(e, strconv.ErrRange) {
		return math.NaN()
	}
	return n
}

// Client is bound to one immutable publisher credential set. Reuse it across
// jobs so the request spacing and five-minute programme cache are shared.
type Client struct {
	Publisher        string
	Token            string
	FeedKey          string
	Transport        http.RoundTripper
	mu               sync.Mutex
	next             time.Time
	programmes       []Programme
	programmesUntil  time.Time
	programmePending chan struct{}
	feeds            []Feed
	feedsUntil       time.Time
	feedPending      chan struct{}
	products         map[string]productCache
	productPending   map[string]chan struct{}
	productSequence  uint64
}
type productCache struct {
	values   []Product
	expires  time.Time
	feedID   string
	sequence uint64
}

func (c *Client) Configured() bool {
	return c.Token != "" && publisherPattern.MatchString(c.Publisher) && feedKeyPattern.MatchString(c.FeedKey)
}
func ParseProgramme(data map[string]any) *Programme {
	number, ok := data["id"].(json.Number)
	if !ok {
		return nil
	}
	id, e := strconv.ParseFloat(string(number), 64)
	name, hasName := data["name"].(string)
	domains, hasDomains := data["validDomains"].([]any)
	if e != nil || id <= 0 || id > 9007199254740991 || math.Trunc(id) != id || data["status"] != "Active" || !hasName || !hasDomains {
		return nil
	}
	result := &Programme{ID: int64(id), Name: name, Domains: []string{}}
	for _, v := range domains {
		entry, _ := v.(map[string]any)
		domain, _ := entry["domain"].(string)
		domain = strings.ToLower(domain)
		if domainPattern.MatchString(domain) {
			result.Domains = append(result.Domains, domain)
		}
	}
	if len(name) >= 3 && strings.EqualFold(name[len(name)-2:], "BR") {
		prefix := name[:len(name)-2]
		trimmed := strings.TrimRightFunc(prefix, func(r rune) bool { return jscompat.Trim(string(r)) == "" })
		if len(prefix) != len(trimmed) {
			result.Name = trimmed
		}
	}
	result.Name = truncate(result.Name, 120)
	if currency := data["currencyCode"]; currency != nil {
		result.Currency = jsString(currency)
	}
	website, e := whatwg.Parse(jsString(data["displayUrl"]))
	if e != nil {
		return nil
	}
	result.Website = website.Href(false)
	if _, e = Destination(result.Website, *result); e != nil {
		return nil
	}
	return result
}
func truncate(s string, max int) string {
	u := utf16.Encode([]rune(s))
	if len(u) > max {
		u = u[:max]
	}
	return string(utf16.Decode(u))
}
func jsString(value any) string {
	switch x := value.(type) {
	case nil:
		return "null"
	case string:
		return x
	case json.Number:
		return string(x)
	case bool:
		if x {
			return "true"
		}
		return "false"
	default:
		return "[object Object]"
	}
}
func (c *Client) request(ctx context.Context) ([]Programme, error) {
	c.mu.Lock()
	now := time.Now()
	start := c.next
	if start.Before(now) {
		start = now
	}
	if start.Sub(now) > 12*time.Second {
		c.mu.Unlock()
		return nil, ErrRateLimit
	}
	c.next = start.Add(3100 * time.Millisecond)
	c.mu.Unlock()
	timer := time.NewTimer(time.Until(start))
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-timer.C:
	}
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	req, e := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.awin.com/publishers/"+c.Publisher+"/programmes?relationship=joined", nil)
	if e != nil {
		return nil, ErrProvider
	}
	req.Header.Set("Authorization", "Bearer "+c.Token)
	req.Header.Set("Accept", "application/json")
	client := http.Client{Transport: c.Transport, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	response, e := client.Do(req)
	if e != nil {
		return nil, ErrProvider
	}
	defer response.Body.Close()
	if response.StatusCode == 429 {
		return nil, ErrRateLimit
	}
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return nil, ErrProvider
	}
	raw, e := io.ReadAll(io.LimitReader(response.Body, 4*1024*1024+1))
	if e != nil || len(raw) > 4*1024*1024 {
		return nil, ErrProvider
	}
	var data []any
	decoder := json.NewDecoder(strings.NewReader(string(raw)))
	decoder.UseNumber()
	if e = decoder.Decode(&data); e != nil || data == nil {
		return nil, ErrProvider
	}
	if decoder.Decode(new(any)) != io.EOF {
		return nil, ErrProvider
	}
	out := make([]Programme, 0, len(data))
	for _, entry := range data {
		object, _ := entry.(map[string]any)
		if p := ParseProgramme(object); p != nil {
			out = append(out, *p)
		}
	}
	return out, nil
}
func (c *Client) Programmes(ctx context.Context) ([]Programme, error) {
	if !c.Configured() {
		return nil, ErrProvider
	}
	for {
		c.mu.Lock()
		if time.Now().Before(c.programmesUntil) {
			out := cloneProgrammes(c.programmes)
			c.mu.Unlock()
			return out, nil
		}
		if pending := c.programmePending; pending != nil {
			c.mu.Unlock()
			select {
			case <-ctx.Done():
				return nil, ctx.Err()
			case <-pending:
			}
			continue
		}
		pending := make(chan struct{})
		c.programmePending = pending
		c.mu.Unlock()
		values, e := c.request(ctx)
		c.mu.Lock()
		if e == nil {
			c.programmes = cloneProgrammes(values)
			c.programmesUntil = time.Now().Add(5 * time.Minute)
		}
		c.programmePending = nil
		close(pending)
		c.mu.Unlock()
		return values, e
	}
}
func cloneProgrammes(input []Programme) []Programme {
	out := append([]Programme{}, input...)
	for i := range out {
		out[i].Domains = append([]string{}, out[i].Domains...)
	}
	return out
}
func (c *Client) Feeds(ctx context.Context, programmes []Programme) ([]Feed, error) {
	if !c.Configured() {
		return nil, ErrProvider
	}
	for {
		c.mu.Lock()
		if time.Now().Before(c.feedsUntil) {
			out := filterFeeds(c.feeds, programmes)
			c.mu.Unlock()
			return out, nil
		}
		if pending := c.feedPending; pending != nil {
			c.mu.Unlock()
			select {
			case <-ctx.Done():
				return nil, ctx.Err()
			case <-pending:
			}
			continue
		}
		pending := make(chan struct{})
		c.feedPending = pending
		c.mu.Unlock()
		text, e := (Downloader{Transport: c.Transport}).Download(ctx, "https://productdata.awin.com/datafeed/list/apikey/"+c.FeedKey, 8*1024*1024)
		var values []Feed
		if e == nil {
			values, e = ParseFeedList(text, time.Now())
		}
		c.mu.Lock()
		if e == nil {
			c.feeds = append([]Feed{}, values...)
			c.feedsUntil = time.Now().Add(15 * time.Minute)
		}
		c.feedPending = nil
		close(pending)
		c.mu.Unlock()
		return filterFeeds(values, programmes), e
	}
}
func filterFeeds(input []Feed, programmes []Programme) []Feed {
	out := make([]Feed, 0, len(input))
	for _, feed := range input {
		for _, p := range programmes {
			if p.ID == feed.AdvertiserID {
				feed.Fresh = Fresh(feed.UpdatedAt, time.Now())
				out = append(out, feed)
				break
			}
		}
	}
	return out
}
func ParseFeedList(text string, now time.Time) ([]Feed, error) {
	rows, e := ParseCSV(text, 30000)
	if e != nil {
		return nil, e
	}
	out := make([]Feed, 0, len(rows))
	for _, row := range rows {
		id := row["Feed ID"]
		advertiser := numericString(row["Advertiser ID"])
		if !feedIDPattern.MatchString(id) || math.IsNaN(advertiser) || math.IsInf(advertiser, 0) || math.Trunc(advertiser) != advertiser || math.Abs(advertiser) > 9007199254740991 || strings.ToLower(row["Membership Status"]) != "active" || row["Primary Region"] != "BR" {
			continue
		}
		if _, e = AllowedDownloadURL(row["URL"]); e != nil {
			continue
		}
		updated := ""
		if importedPattern.MatchString(row["Last Imported"]) {
			updated = strings.Replace(row["Last Imported"], " ", "T", 1) + "Z"
		}
		count := numericString(row["No of products"])
		if math.IsNaN(count) || count < 0 {
			count = 0
		}
		out = append(out, Feed{ID: id, AdvertiserID: int64(advertiser), Name: truncate(row["Feed Name"], 150), ProductCount: count, UpdatedAt: updated, Fresh: Fresh(updated, now), DownloadURL: row["URL"]})
	}
	return out, nil
}
func (c *Client) Products(ctx context.Context, feed Feed, p Programme) ([]Product, error) {
	if !c.Configured() {
		return nil, ErrProvider
	}
	key := c.Publisher + ":" + feed.ID + ":" + feed.UpdatedAt
	for {
		c.mu.Lock()
		if cached, ok := c.products[key]; ok && time.Now().Before(cached.expires) {
			out := cloneProducts(cached.values)
			c.mu.Unlock()
			return out, nil
		}
		if pending := c.productPending[key]; pending != nil {
			c.mu.Unlock()
			select {
			case <-ctx.Done():
				return nil, ctx.Err()
			case <-pending:
			}
			continue
		}
		if c.productPending == nil {
			c.productPending = map[string]chan struct{}{}
		}
		pending := make(chan struct{})
		c.productPending[key] = pending
		c.mu.Unlock()
		values, e := (Downloader{Transport: c.Transport}).ReadProducts(ctx, feed, p, c.Publisher)
		c.mu.Lock()
		if e == nil {
			if c.products == nil {
				c.products = map[string]productCache{}
			}
			for old, cached := range c.products {
				if !time.Now().Before(cached.expires) || cached.feedID == feed.ID {
					delete(c.products, old)
				}
			}
			if len(c.products) >= 5 {
				oldest := ""
				var seq uint64
				for old, cached := range c.products {
					if oldest == "" || cached.sequence < seq {
						oldest, seq = old, cached.sequence
					}
				}
				delete(c.products, oldest)
			}
			c.productSequence++
			c.products[key] = productCache{values: cloneProducts(values), expires: time.Now().Add(15 * time.Minute), feedID: feed.ID, sequence: c.productSequence}
		}
		delete(c.productPending, key)
		close(pending)
		c.mu.Unlock()
		return values, e
	}
}
func cloneProducts(input []Product) []Product {
	out := append([]Product{}, input...)
	for i := range out {
		if out[i].Price != nil {
			value := *out[i].Price
			out[i].Price = &value
		}
		if out[i].InStock != nil {
			value := *out[i].InStock
			out[i].InStock = &value
		}
	}
	return out
}
