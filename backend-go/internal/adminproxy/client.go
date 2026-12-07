// Package adminproxy preserves the existing Laravel-to-TypeScript integration
// boundary. It does not reimplement the importers or contact affiliate sources.
package adminproxy

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

var allowed = regexp.MustCompile(`^/api/admin/(?:products(?:/[a-z0-9-]+(?:/(?:status|price))?)?|categories|references|dashboard|users|extension|upload|catalog-search|awin(?:/feed)?|stories(?:/(?:generate|poster))?|blog(?:/(?:generate|image|products))?|seo(?:/(?:page|generate|audit|optimize|oauth(?:/callback)?))?|import|specs-ai)$`)

func Allowed(path string) bool { return allowed.MatchString(path) }

// Permission mirrors ServiceController. Product mutations receive additional
// authorization in the existing TypeScript service, using /auth/identity.
func Permission(path string) (string, bool) {
	if !Allowed("/api/admin/"+path) || path == "seo/oauth/callback" {
		return "", false
	}
	permissions := map[string]string{"products": "products.view", "categories": "categories.manage", "references": "", "dashboard": "", "users": "users.manage", "extension": "import.manage", "upload": "products.edit", "catalog-search": "products.view", "awin": "import.manage", "blog": "blog.manage", "stories": "blog.manage", "seo": "seo.manage", "import": "import.manage", "specs-ai": "products.edit"}
	permission, ok := permissions[strings.Split(path, "/")[0]]
	return permission, ok
}

type Client struct {
	origin, token, cookie string
	http                  *http.Client
}

func New(origin, token, cookie string) (*Client, error) {
	u, e := url.Parse(origin)
	if e != nil || u.Scheme != "http" || u.Hostname() != "127.0.0.1" || u.User != nil || u.Path != "" && u.Path != "/" || u.RawQuery != "" || u.Fragment != "" || len(token) < 40 || strings.ContainsAny(token, "\r\n") {
		return nil, errors.New("invalid administrative service configuration")
	}
	transport := &http.Transport{Proxy: nil, DialContext: (&net.Dialer{Timeout: 5 * time.Second, KeepAlive: 30 * time.Second}).DialContext, MaxIdleConns: 20, MaxIdleConnsPerHost: 10, IdleConnTimeout: 90 * time.Second, ResponseHeaderTimeout: 220 * time.Second}
	return &Client{origin: strings.TrimRight(origin, "/"), token: token, cookie: cookie, http: &http.Client{Transport: transport, Timeout: 220 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}, nil
}

// Do forwards neither browser authorization nor arbitrary cookies or headers.
// Body validation and the staff/CSRF checks happen before this method is called.
func (c *Client) Do(ctx context.Context, in *http.Request, path, query, contentType string, body io.Reader) (*http.Response, error) {
	if !Allowed(path) {
		return nil, errors.New("administrative path is not allowed")
	}
	target := c.origin + path
	if query != "" {
		values, e := url.ParseQuery(query)
		if e != nil {
			return nil, e
		}
		target += "?" + values.Encode()
	}
	request, e := http.NewRequestWithContext(ctx, in.Method, target, body)
	if e != nil {
		return nil, e
	}
	request.Header.Set("Accept", "application/json")
	request.Header.Set("X-Admin-Service", "Bearer "+c.token)
	if contentType != "" {
		request.Header.Set("Content-Type", contentType)
	}
	for _, cookie := range in.Cookies() {
		if cookie.Name == c.cookie || cookie.Name == "comparacel_search_oauth" {
			request.AddCookie(cookie)
		}
	}
	return c.http.Do(request)
}
