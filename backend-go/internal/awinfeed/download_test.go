package awinfeed

import (
	"bytes"
	"compress/gzip"
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
)

type transportFunc func(*http.Request) (*http.Response, error)

func (f transportFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestDownloaderRejectsPartialAndUnsafeFeeds(t *testing.T) {
	var compressed bytes.Buffer
	gz := gzip.NewWriter(&compressed)
	_, _ = gz.Write([]byte("a,b\n1,2"))
	_ = gz.Close()
	bomb := new(bytes.Buffer)
	gz = gzip.NewWriter(bomb)
	_, _ = io.Copy(gz, io.LimitReader(zeroReader{}, 32*1024*1024+1))
	_ = gz.Close()
	for _, tc := range []struct {
		name, body string
		status     int
		maximum    int64
		want       string
		bad        bool
	}{
		{"plain", "a,b\n1,2", 200, 100, "a,b\n1,2", false},
		{"gzip", compressed.String(), 200, 100, "a,b\n1,2", false},
		{"redirect", "", 302, 100, "", true},
		{"upstream failure", "", 503, 100, "", true},
		{"wire bound", strings.Repeat("x", 101), 200, 100, "", true},
		{"invalid gzip", string([]byte{31, 139, 1}), 200, 100, "", true},
		{"truncated gzip", compressed.String()[:compressed.Len()-3], 200, 100, "", true},
		{"expanded bound", bomb.String(), 200, 1024 * 1024, "", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			d := Downloader{Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
				calls++
				if r.URL.Host != "productdata.awin.com" || r.Header.Get("Authorization") != "" {
					t.Fatal("unexpected request")
				}
				return &http.Response{StatusCode: tc.status, Header: http.Header{"Location": []string{"https://evil.example/private"}}, Body: io.NopCloser(strings.NewReader(tc.body)), Request: r}, nil
			})}
			got, e := d.Download(context.Background(), "https://productdata.awin.com/datafeed/private", tc.maximum)
			if (e != nil) != tc.bad || got != tc.want || calls != 1 {
				t.Fatalf("got %q %v calls=%d", got, e, calls)
			}
			if e != nil && e.Error() != ErrDownload.Error() {
				t.Fatal("error exposed upstream details")
			}
		})
	}
	d := Downloader{Transport: transportFunc(func(*http.Request) (*http.Response, error) { t.Fatal("unsafe URL made request"); return nil, nil })}
	if _, e := d.Download(context.Background(), "https://evil.example/datafeed/private", 100); !errors.Is(e, ErrDownload) {
		t.Fatal(e)
	}
}

type zeroReader struct{}

func (zeroReader) Read(p []byte) (int, error) { clear(p); return len(p), nil }
func TestInvalidCatalogueCannotHideOffers(t *testing.T) {
	feed, p, _ := fixture()
	feed.DownloadURL = "https://productdata.awin.com/datafeed/private"
	for _, csv := range []string{"merchant_id,data_feed_id,aw_product_id\n7,42,p-1", "merchant_id\n\"unterminated", "merchant_id\n"} {
		d := Downloader{Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(csv)), Request: r}, nil
		})}
		if products, e := d.ReadProducts(context.Background(), feed, p, "123"); e == nil || products != nil {
			t.Fatal("invalid catalogue accepted", products, e)
		}
	}
}
