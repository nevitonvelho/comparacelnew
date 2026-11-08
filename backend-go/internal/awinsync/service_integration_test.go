//go:build integration

package awinsync

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"comparacel/backend/internal/adminproducts"
	"comparacel/backend/internal/awinfeed"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/jobs"
	"comparacel/backend/internal/testsupport"
)

func seedStore(t *testing.T, store *documents.Store) {
	t.Helper()
	data := sampleDocuments()
	data["brands/brand"] = map[string]any{"name": "Marca"}
	data["stores/store"] = map[string]any{"name": "Loja"}
	data["categories/category"] = map[string]any{"slug": "celulares"}
	writes := []documents.Write{}
	for path, value := range data {
		writes = append(writes, documents.Write{Path: path, Operation: "create", Data: value})
	}
	if e := store.Commit(context.Background(), writes, nil); e != nil {
		t.Fatal(e)
	}
}
func reader(now time.Time) fixtureReader {
	price, stock := 79.99, true
	return fixtureReader{enabled: true, programmes: []awinfeed.Programme{{ID: 7, Currency: "BRL", Domains: []string{"shop.example"}}}, feeds: []awinfeed.Feed{{ID: "42", AdvertiserID: 7, Fresh: true, UpdatedAt: now.Format(time.RFC3339)}}, products: []awinfeed.Product{{ID: "p-1", Price: &price, InStock: &stock}}}
}
func TestNativeRefreshIsAtomicAndReplayDoesNotDuplicateHistory(t *testing.T) {
	ctx := context.Background()
	store := documents.New(testsupport.Database(t), "test")
	seedStore(t, store)
	now := time.Date(2026, 10, 31, 12, 34, 56, 0, time.UTC)
	service := Service{Documents: store, Products: &adminproducts.Service{Documents: store, Now: func() time.Time { return now }}, Reader: reader(now), Now: func() time.Time { return now }}
	initial, _ := store.Get(ctx, []string{"products/phone", "adminImportSources/source"}, nil)
	if _, err := adminproducts.Validate(adminproducts.DTO("phone", initial[0].Data), false); err != nil {
		t.Fatal("fixture validation", err)
	}
	result, e := service.Run(ctx)
	if e != nil || result.Updated != 1 || result.Failed != 0 {
		t.Fatal(result, e)
	}
	docs, e := store.Get(ctx, []string{"products/phone", "adminImportSources/source", statePath}, nil)
	if e != nil {
		t.Fatal(e)
	}
	offers := docs[0].Data["offers"].([]any)
	if offers[0].(map[string]any)["priceCents"] != json.Number("7999") || docs[0].Data["adminRevision"] != json.Number("8") {
		t.Fatal("product price/revision differs", docs[0].Data)
	}
	if docs[1].Data["awinFeedUpdatedAt"] != now.Format(time.RFC3339) || number(docs[2].Data["lockUntil"]) != 0 {
		t.Fatal("source or lease not committed")
	}
	for _, collection := range []string{"priceHistory", "adminAudit"} {
		count, e := store.Count(ctx, documents.Query{Collection: collection})
		if e != nil || count != 1 {
			t.Fatal(collection, count, e)
		}
	}
	result, e = service.Run(ctx)
	if e != nil || result.Updated != 0 || result.Hidden != 0 {
		t.Fatal("replay", result, e)
	}
	for _, collection := range []string{"priceHistory", "adminAudit"} {
		count, _ := store.Count(ctx, documents.Query{Collection: collection})
		if count != 1 {
			t.Fatal("replay duplicated", collection, count)
		}
	}
	// A broken download releases the lease without hiding a previously valid offer.
	bad := reader(now.Add(time.Hour))
	bad.feedError = true
	service.Reader = bad
	if _, e = service.Run(ctx); e == nil {
		t.Fatal("broken feed accepted")
	}
	docs, _ = store.Get(ctx, []string{"products/phone", statePath}, nil)
	if docs[0].Data["adminRevision"] != json.Number("8") || number(docs[1].Data["lockUntil"]) != 0 {
		t.Fatal("broken feed changed product or retained lease")
	}
}

type blockingReader struct {
	fixtureReader
	entered, release chan struct{}
}

func (r blockingReader) Programmes(ctx context.Context) ([]awinfeed.Programme, error) {
	close(r.entered)
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-r.release:
		return r.programmes, nil
	}
}
func TestConcurrentRefreshAndCancelledLeaseRecovery(t *testing.T) {
	ctx := context.Background()
	store := documents.New(testsupport.Database(t), "test")
	seedStore(t, store)
	now := time.Now().UTC().Truncate(time.Millisecond)
	block := blockingReader{fixtureReader: reader(now), entered: make(chan struct{}), release: make(chan struct{})}
	service := Service{Documents: store, Products: &adminproducts.Service{Documents: store}, Reader: block, Now: func() time.Time { return now }}
	first, cancel := context.WithCancel(ctx)
	done := make(chan error, 1)
	go func() { _, e := service.Run(first); done <- e }()
	select {
	case <-block.entered:
	case <-time.After(5 * time.Second):
		t.Fatal("first refresh did not claim lease")
	}
	second := Service{Documents: store, Products: service.Products, Reader: reader(now), Now: service.Now}
	if _, e := second.Run(ctx); !errors.Is(e, ErrBusy) {
		t.Fatal("concurrent refresh allowed", e)
	}
	cancel()
	if e := <-done; !errors.Is(e, context.Canceled) {
		t.Fatal("cancel", e)
	}
	if result, e := second.Run(ctx); e != nil || result.Updated != 1 {
		t.Fatal("cancelled refresh did not release lease", result, e)
	}
	// Simulate a crashed owner, then recover once its recorded lease has expired.
	docs, _ := store.Get(ctx, []string{statePath}, nil)
	state := clone(docs[0].Data)
	state["lease"] = "crashed"
	state["lockUntil"] = json.Number("1")
	if e := store.Commit(ctx, []documents.Write{{Path: statePath, Operation: "set", Data: state}}, nil); e != nil {
		t.Fatal(e)
	}
	if _, e := second.Run(ctx); e != nil {
		t.Fatal("expired lease not recovered", e)
	}
}
func TestQueuedRefreshDeduplicatesAndRealWorkerProcesses(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	pool := testsupport.Database(t)
	store := documents.New(pool, "test")
	seedStore(t, store)
	var wg sync.WaitGroup
	ids := make(chan int64, 8)
	errs := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); id, e := Enqueue(ctx, pool, "fixture_20261031"); ids <- id; errs <- e }()
	}
	wg.Wait()
	close(ids)
	close(errs)
	for e := range errs {
		if e != nil {
			t.Fatal(e)
		}
	}
	var id int64
	for got := range ids {
		if id != 0 && got != id {
			t.Fatal("duplicate job")
		}
		id = got
	}
	worker := jobs.Worker{Pool: pool, Handlers: map[string]jobs.Handler{JobKind: Handler(pool, reader(time.Now().UTC()))}, Lease: 330 * time.Second, Concurrency: 1, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	done := make(chan error, 1)
	go func() { done <- worker.Run(ctx) }()
	deadline := time.Now().Add(10 * time.Second)
	var status string
	for time.Now().Before(deadline) {
		if e := pool.QueryRow(ctx, "SELECT status FROM worker_jobs WHERE id=$1", id).Scan(&status); e != nil {
			t.Fatal(e)
		}
		if status == "done" {
			break
		}
		time.Sleep(30 * time.Millisecond)
	}
	cancel()
	if e := <-done; e != nil {
		t.Fatal(e)
	}
	if status != "done" {
		t.Fatal("worker did not complete", status)
	}
	docs, _ := store.Get(context.Background(), []string{"products/phone"}, nil)
	if docs[0].Data["adminRevision"] != json.Number("8") {
		t.Fatal("worker did not save product")
	}
}
func TestBoundedRefreshResumesCursorWithoutRepeatingWrites(t *testing.T) {
	ctx := context.Background()
	store := documents.New(testsupport.Database(t), "test")
	seedStore(t, store)
	now := time.Now().UTC().Truncate(time.Millisecond)
	data := sampleDocuments()
	product := data["products/phone"]
	source := data["adminImportSources/source"]
	source["productId"] = "phone-2"
	if e := store.Commit(ctx, []documents.Write{{Path: "products/phone-2", Operation: "create", Data: product}, {Path: "adminImportSources/aaa", Operation: "create", Data: source}}, nil); e != nil {
		t.Fatal(e)
	}
	service := Service{Documents: store, Products: &adminproducts.Service{Documents: store}, Reader: reader(now), MaxProcessed: 1}
	first, e := service.Run(ctx)
	if e != nil || first.Updated != 1 || !first.Deferred {
		t.Fatal("first bounded run", first, e)
	}
	state, _ := store.Get(ctx, []string{statePath}, nil)
	if state[0].Data["cursors"].(map[string]any)["42"] != "aaa" {
		t.Fatal("first cursor", state[0].Data)
	}
	second, e := service.Run(ctx)
	if e != nil || second.Updated != 1 {
		t.Fatal("continuation", second, e)
	}
	third, e := service.Run(ctx)
	if e != nil || third.Updated != 0 || third.Hidden != 0 {
		t.Fatal("replay", third, e)
	}
	for _, collection := range []string{"priceHistory", "adminAudit"} {
		count, e := store.Count(ctx, documents.Query{Collection: collection})
		if e != nil || count != 2 {
			t.Fatal("cursor duplicated writes", collection, count, e)
		}
	}
}

type providerTransport func(*http.Request) (*http.Response, error)

func (f providerTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestOfflineProviderClientThroughNativeRefresh(t *testing.T) {
	ctx := context.Background()
	store := documents.New(testsupport.Database(t), "test")
	seedStore(t, store)
	calls := map[string]int{}
	client := &awinfeed.Client{Publisher: "123", Token: "fixture-private-token", FeedKey: "fixture_private_key", Transport: providerTransport(func(r *http.Request) (*http.Response, error) {
		calls[r.URL.Host+r.URL.Path]++
		var body string
		switch {
		case r.URL.Host == "api.awin.com" && r.URL.Path == "/publishers/123/programmes":
			if r.Header.Get("Authorization") != "Bearer fixture-private-token" {
				t.Error("provider authentication differs")
			}
			body = `[{"id":7,"status":"Active","name":"Loja BR","validDomains":[{"domain":"shop.example"}],"displayUrl":"https://shop.example","currencyCode":"BRL"}]`
		case r.URL.Host == "productdata.awin.com" && r.URL.Path == "/datafeed/list/apikey/fixture_private_key":
			if r.Header.Get("Authorization") != "" {
				t.Error("API credential leaked to feed server")
			}
			body = "Feed ID,Advertiser ID,Membership Status,Primary Region,URL,Last Imported,Feed Name,No of products\n42,7,active,BR,https://productdata.awin.com/datafeed/fixture," + time.Now().UTC().Format("2006-01-02 15:04:05") + ",Local,1"
		case r.URL.Host == "productdata.awin.com" && r.URL.Path == "/datafeed/fixture":
			body = "merchant_id,data_feed_id,aw_product_id,product_name,merchant_deep_link,aw_deep_link,search_price,in_stock\n7,42,p-1,Celular,https://shop.example/product,https://awin1.com/pclick.php?p=p-1&a=123&m=7,79.99,yes"
		default:
			t.Errorf("unexpected external request %s", r.URL.Host)
			return nil, errors.New("unexpected request")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
	})}
	service := Service{Documents: store, Products: &adminproducts.Service{Documents: store}, Reader: client}
	if result, e := service.Run(ctx); e != nil || result.Updated != 1 || result.Failed != 0 {
		t.Fatal(result, e)
	}
	if result, e := service.Run(ctx); e != nil || result.Updated != 0 {
		t.Fatal("replay", result, e)
	}
	if len(calls) != 3 {
		t.Fatal("provider request set", calls)
	}
	for _, n := range calls {
		if n != 1 {
			t.Fatal("unnecessary provider request", calls)
		}
	}
}
