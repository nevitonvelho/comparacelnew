package awinfeed

import (
	"bytes"
	"compress/gzip"
	"context"
	"errors"
	"io"
	"net/http"
	"time"
	"unicode/utf8"
)

var ErrDownload = errors.New("could not download the Awin catalogue")

// Downloader's transport can be replaced for offline fixtures. URLs remain
// restricted even with a custom transport, and redirects are always rejected.
type Downloader struct{ Transport http.RoundTripper }

func (d Downloader) Download(ctx context.Context, value string, maximum int64) (string, error) {
	canonical, e := AllowedDownloadURL(value)
	if e != nil {
		return "", ErrDownload
	}
	if maximum <= 0 || maximum > 32*1024*1024 {
		return "", ErrDownload
	}
	ctx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	req, e := http.NewRequestWithContext(ctx, http.MethodGet, canonical, nil)
	if e != nil {
		return "", ErrDownload
	}
	client := http.Client{Transport: d.Transport, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	response, e := client.Do(req)
	if e != nil {
		return "", ErrDownload
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return "", ErrDownload
	}
	raw, e := io.ReadAll(io.LimitReader(response.Body, maximum+1))
	if e != nil || int64(len(raw)) > maximum {
		return "", ErrDownload
	}
	if len(raw) > 1 && raw[0] == 31 && raw[1] == 139 {
		reader, e := gzip.NewReader(bytes.NewReader(raw))
		if e != nil {
			return "", ErrDownload
		}
		raw, e = io.ReadAll(io.LimitReader(reader, 32*1024*1024+1))
		closeErr := reader.Close()
		if e != nil || closeErr != nil || len(raw) > 32*1024*1024 {
			return "", ErrDownload
		}
	}
	// Reject malformed encoding before reconciliation: replacement could alter
	// a product identity and turn a damaged row into a missing offer.
	if !utf8.Valid(raw) {
		return "", ErrDownload
	}
	return string(raw), nil
}

// ReadProducts rejects empty/invalid catalogues as a whole: a failed download
// must never be interpreted as all previously mapped offers becoming unavailable.
func (d Downloader) ReadProducts(ctx context.Context, feed Feed, p Programme, publisher string) ([]Product, error) {
	text, e := d.Download(ctx, feed.DownloadURL, 32*1024*1024)
	if e != nil {
		return nil, e
	}
	rows, e := ParseCSV(text, 30000)
	if e != nil {
		return nil, e
	}
	out := make([]Product, 0, len(rows))
	for _, r := range rows {
		if product := FeedProduct(r, feed, p, publisher); product != nil {
			out = append(out, *product)
		}
	}
	if len(out) == 0 {
		return nil, ErrCSV
	}
	return out, nil
}
