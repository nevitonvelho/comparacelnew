package jobs

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

func CacheInvalidationHandler(endpoint, token string) (Handler, error) {
	u, e := url.Parse(endpoint)
	if e != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || len(token) < 40 || strings.ContainsAny(token, "\r\n") || !(u.Scheme == "https" || u.Scheme == "http" && (u.Hostname() == "127.0.0.1" || u.Hostname() == "localhost")) {
		return nil, errors.New("explicit cache invalidation URL and private token required")
	}
	client := &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return func(ctx context.Context, _ []byte) error {
		request, e := http.NewRequestWithContext(ctx, "POST", endpoint, bytes.NewReader([]byte(`{}`)))
		if e != nil {
			return e
		}
		request.Header.Set("Authorization", "Bearer "+token)
		request.Header.Set("Content-Type", "application/json")
		response, e := client.Do(request)
		if e != nil {
			return e
		}
		defer response.Body.Close()
		if response.StatusCode != 200 {
			return errors.New("cache invalidation failed")
		}
		raw, e := io.ReadAll(io.LimitReader(response.Body, 4097))
		if e != nil || len(raw) > 4096 {
			return errors.New("invalid cache acknowledgement")
		}
		var body struct {
			Updated bool `json:"updated"`
		}
		if json.Unmarshal(raw, &body) != nil || !body.Updated {
			return errors.New("cache invalidation was not acknowledged")
		}
		return nil
	}, nil
}
