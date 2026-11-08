package httpapi

import (
	"net/url"
	"strconv"
	"strings"
)

// Laravel LengthAwarePaginator's default 25-item page and three-link window.
func paginate(data []any, total, page int, path string) map[string]any {
	return paginateSized(data, total, page, 25, path)
}
func paginateSized(data []any, total, page, size int, path string) map[string]any {
	last := max(1, (total+size-1)/size)
	target, _ := url.Parse(path)
	base := *target
	base.RawQuery = ""
	base.Fragment = ""
	path = base.String()
	url := func(number int) string {
		copy := *target
		values := copy.Query()
		seen := map[string]bool{}
		parts := []string{}
		encode := func(value string) string { return strings.ReplaceAll(url.QueryEscape(value), "+", "%20") }
		for _, part := range strings.Split(target.RawQuery, "&") {
			key, _, _ := strings.Cut(part, "=")
			key, e := url.QueryUnescape(key)
			if e != nil || key == "page" || seen[key] {
				continue
			}
			seen[key] = true
			for _, value := range values[key] {
				parts = append(parts, encode(key)+"="+encode(value))
			}
		}
		parts = append(parts, "page="+strconv.Itoa(number))
		copy.RawQuery = strings.Join(parts, "&")
		return copy.String()
	}

	var previous, next any
	if page > 1 {
		previous = url(page - 1)
	}
	if page < last {
		next = url(page + 1)
	}
	var previousPage, nextPage any
	if page > 1 {
		previousPage = page - 1
	}
	if page < last {
		nextPage = page + 1
	}
	links := []any{map[string]any{"url": previous, "label": "&laquo; Previous", "page": previousPage, "active": false}}
	add := func(start, end int) {
		for n := start; n <= end; n++ {
			links = append(links, map[string]any{"url": url(n), "label": strconv.Itoa(n), "page": n, "active": n == page})
		}
	}
	dots := func() { links = append(links, map[string]any{"url": nil, "label": "...", "active": false}) }
	switch {
	case last < 14:
		add(1, last)
	case page <= 7:
		add(1, 10)
		dots()
		add(last-1, last)
	case page > last-7:
		add(1, 2)
		dots()
		add(last-9, last)
	default:
		add(1, 2)
		dots()
		add(page-3, page+3)
		dots()
		add(last-1, last)
	}
	links = append(links, map[string]any{"url": next, "label": "Next &raquo;", "page": nextPage, "active": false})
	var from, to any
	if len(data) > 0 {
		from = (page-1)*size + 1
		to = (page-1)*size + len(data)
	}
	return map[string]any{"current_page": page, "data": data, "first_page_url": url(1), "from": from, "last_page": last, "last_page_url": url(last), "links": links, "next_page_url": next, "path": path, "per_page": size, "prev_page_url": previous, "to": to, "total": total}
}
