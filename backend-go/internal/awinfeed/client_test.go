package awinfeed

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os/exec"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestProgrammeParsingMatchesTypeScript(t *testing.T) {
	base := map[string]any{"id": json.Number("7"), "status": "Active", "name": "Loja BR", "validDomains": []any{map[string]any{"domain": "SHOP.EXAMPLE"}, map[string]any{"domain": "*.shops.example"}}, "displayUrl": "https://SHOP.example:443/a/../", "currencyCode": "BRL"}
	rows := []map[string]any{}
	inputs := []map[string]any{}
	add := func(field string, value any) {
		m := map[string]any{}
		for k, v := range base {
			m[k] = v
		}
		if field != "" {
			m[field] = value
		}
		inputs = append(inputs, m)
		rows = append(rows, map[string]any{"action": "programme", "value": m})
	}
	add("", nil)
	for field, values := range map[string][]any{"id": {nil, "7", json.Number("0"), json.Number("-1"), json.Number("1.5"), json.Number("9007199254740992")}, "status": {"Pending", "active", nil}, "name": {"Loja br", "Loja\ufeffBR", "Loja\u0085BR", strings.Repeat("a", 125), nil}, "validDomains": {nil, []any{}, []any{nil, map[string]any{"domain": "bad"}, map[string]any{"domain": "shop.example"}}}, "displayUrl": {"http://shop.example", "https://evil.example", "https://user@shop.example", "https://shop.example:444", "https://a.shops.example/path"}, "currencyCode": {nil, "", json.Number("123"), true}} {
		for _, v := range values {
			add(field, v)
		}
	}
	cmd := exec.Command("node", "../../tests/awin-feed-reference.mjs")
	cmd.Stdin = bytes.NewReader(mustJSON(rows))
	out, e := cmd.Output()
	if e != nil {
		t.Fatal(e)
	}
	var expected []any
	if e = json.Unmarshal(out, &expected); e != nil {
		t.Fatal(e)
	}
	for i, input := range inputs {
		actual := map[string]any{"value": ParseProgramme(input)}
		var normalized any
		_ = json.Unmarshal(mustJSON(actual), &normalized)
		if !reflect.DeepEqual(normalized, expected[i]) {
			t.Errorf("case %d actual %s expected %s", i, mustJSON(normalized), mustJSON(expected[i]))
		}
	}
	t.Logf("%d programme cases matched TypeScript", len(inputs))
}
func mustJSON(value any) []byte {
	raw, e := json.Marshal(value)
	if e != nil {
		panic(e)
	}
	return raw
}
func TestClientCoalescesCachesAndProtectsCredentials(t *testing.T) {
	var programmeCalls, feedCalls atomic.Int32
	updated := time.Now().UTC().Format("2006-01-02 15:04:05")
	csv := "Feed ID,Advertiser ID,Membership Status,Primary Region,URL,Last Imported,Feed Name,No of products\n42,7,active,BR,https://productdata.awin.com/datafeed/private," + updated + ",Local,1\n43,8,active,BR,https://evil.example/private," + updated + ",Bad,1"
	client := &Client{Publisher: "123", Token: "fixture-private-token", FeedKey: "fixture_private_key", Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
		body := ""
		switch r.URL.Host {
		case "api.awin.com":
			programmeCalls.Add(1)
			if r.URL.Path != "/publishers/123/programmes" || r.URL.RawQuery != "relationship=joined" || r.Header.Get("Authorization") != "Bearer fixture-private-token" {
				t.Error("programme request not bound")
			}
			body = `[{"id":7,"status":"Active","name":"Local BR","validDomains":[{"domain":"shop.example"}],"displayUrl":"https://shop.example","currencyCode":"BRL"},null,42]`
		case "productdata.awin.com":
			feedCalls.Add(1)
			if r.Header.Get("Authorization") != "" || r.URL.Path != "/datafeed/list/apikey/fixture_private_key" {
				t.Error("credential destination mismatch")
			}
			body = csv
		default:
			t.Errorf("unexpected host %s", r.URL.Host)
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
	})}
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			programmes, e := client.Programmes(context.Background())
			if e != nil || len(programmes) != 1 {
				t.Error("programmes", e)
				return
			}
			feeds, e := client.Feeds(context.Background(), programmes)
			if e != nil || len(feeds) != 1 || !feeds[0].Fresh {
				t.Error("feeds", e)
			}
			programmes[0].Domains[0] = "mutated.example"
		}()
	}
	wg.Wait()
	if programmeCalls.Load() != 1 || feedCalls.Load() != 1 {
		t.Fatal("cache/coalescing", programmeCalls.Load(), feedCalls.Load())
	}
	programmes, _ := client.Programmes(context.Background())
	if programmes[0].Domains[0] != "shop.example" {
		t.Fatal("caller mutated cache")
	}
	raw := string(mustJSON(client.feeds))
	if strings.Contains(raw, "private") {
		t.Fatal("private download URL exposed in DTO")
	}
}
func TestClientRejectsRedirectsOversizeAndRateLimits(t *testing.T) {
	for _, tc := range []struct {
		status int
		body   string
		want   error
	}{{302, "", ErrProvider}, {401, "secret-provider-body", ErrProvider}, {403, "secret-provider-body", ErrProvider}, {429, "", ErrRateLimit}, {200, "not JSON", ErrProvider}, {200, `{} `, ErrProvider}, {200, `[] {}`, ErrProvider}, {200, strings.Repeat("x", 4*1024*1024+1), ErrProvider}} {
		client := &Client{Publisher: "123", Token: "private", FeedKey: "fixture_private_key", Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
			return &http.Response{StatusCode: tc.status, Header: http.Header{"Location": []string{"https://evil.example/private"}}, Body: io.NopCloser(strings.NewReader(tc.body)), Request: r}, nil
		})}
		if _, e := client.Programmes(context.Background()); !errors.Is(e, tc.want) {
			t.Fatalf("status %d: %v", tc.status, e)
		}
	}
	client := &Client{Publisher: "123", Token: "private", FeedKey: "fixture_private_key", next: time.Now().Add(13 * time.Second), Transport: transportFunc(func(*http.Request) (*http.Response, error) {
		t.Fatal("rate-limited request contacted provider")
		return nil, nil
	})}
	if _, e := client.Programmes(context.Background()); !errors.Is(e, ErrRateLimit) {
		t.Fatal(e)
	}
}
func TestProductCacheIsBoundedAndReturnsIndependentValues(t *testing.T) {
	var calls atomic.Int32
	client := &Client{Publisher: "123", Token: "fixture", FeedKey: "fixture_private_key", Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
		calls.Add(1)
		id := strings.TrimPrefix(r.URL.Path, "/datafeed/")
		csv := "merchant_id,data_feed_id,aw_product_id,product_name,merchant_deep_link,aw_deep_link,search_price,in_stock\n7," + id + ",p-1,Celular,https://shop.example/product,https://awin1.com/pclick.php?p=p-1&a=123&m=7,79.99,yes"
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(csv)), Request: r}, nil
	})}
	feed, p, _ := fixture()
	feed.DownloadURL = "https://productdata.awin.com/datafeed/42"
	feed.UpdatedAt = "v1"
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			values, e := client.Products(context.Background(), feed, p)
			if e != nil || len(values) != 1 {
				t.Error(e)
				return
			}
			*values[0].Price = 0
			*values[0].InStock = false
		}()
	}
	wg.Wait()
	values, e := client.Products(context.Background(), feed, p)
	if e != nil || *values[0].Price != 79.99 || !*values[0].InStock || calls.Load() != 1 {
		t.Fatal("cache alias or duplicate download", calls.Load(), e)
	}
	feed.UpdatedAt = "v2"
	if _, e = client.Products(context.Background(), feed, p); e != nil {
		t.Fatal(e)
	}
	if len(client.products) != 1 || calls.Load() != 2 {
		t.Fatal("old feed version retained")
	}
	for _, id := range []string{"43", "44", "45", "46", "47"} {
		feed.ID = id
		feed.DownloadURL = "https://productdata.awin.com/datafeed/" + id
		if _, e = client.Products(context.Background(), feed, p); e != nil {
			t.Fatal(e)
		}
	}
	if len(client.products) != 5 {
		t.Fatal("product cache unbounded", len(client.products))
	}
	if _, ok := client.products["123:42:v2"]; ok {
		t.Fatal("oldest cache entry not evicted")
	}
}
