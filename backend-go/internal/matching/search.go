package matching

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"comparacel/backend/internal/config"
	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/productidentity"
)

type retrieval struct {
	IDs                         []string
	Scores                      map[string]any
	Configured, Available, Used bool
}

var slug = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
var indexName = regexp.MustCompile(`^[a-z][a-z0-9-]{2,100}$`)

func search(ctx context.Context, q *dbgen.Queries, options config.CatalogMatching, capture map[string]any, identity productidentity.Identity) (retrieval, error) {
	configured := options.SearchEnabled && options.SearchURL != ""
	out := retrieval{IDs: []string{}, Scores: map[string]any{}, Configured: configured, Available: !configured, Used: true}
	if configured {
		base, e := url.Parse(options.SearchURL)
		valid := e == nil && base.Host != "" && base.User == nil && base.RawQuery == "" && base.Fragment == "" && (base.Path == "" || base.Path == "/") && (base.Scheme == "https" || base.Scheme == "http" && (base.Hostname() == "localhost" || base.Hostname() == "127.0.0.1" || base.Hostname() == "::1")) && indexName.MatchString(options.SearchIndex)
		if valid {
			title := []rune(productidentity.String(capture["name"]))
			if len(title) > 300 {
				title = title[:300]
			}
			payload := documents.JSON(map[string]any{"size": max(1, min(100, options.CandidateLimit)), "_source": false, "track_total_hits": false, "timeout": "1500ms", "query": map[string]any{"multi_match": map[string]any{"query": string(title), "fields": []string{"name^5", "features"}, "minimum_should_match": "35%"}}})
			request, e := http.NewRequestWithContext(ctx, "POST", strings.TrimRight(options.SearchURL, "/")+"/"+options.SearchIndex+"/_search", bytes.NewReader(payload))
			if e == nil {
				request.Header.Set("Content-Type", "application/json")
				request.Header.Set("Accept", "application/json")
				if options.SearchUsername != "" && options.SearchPassword != "" {
					request.SetBasicAuth(options.SearchUsername, options.SearchPassword)
				}
				client := &http.Client{Timeout: options.SearchTimeout, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
				response, e := client.Do(request)
				if e == nil {
					raw, readErr := io.ReadAll(io.LimitReader(response.Body, 2*1024*1024+1))
					response.Body.Close()
					var result struct {
						TimedOut bool `json:"timed_out"`
						Shards   struct {
							Failed int `json:"failed"`
						} `json:"_shards"`
						Hits struct {
							Hits []struct {
								ID    string `json:"_id"`
								Score any    `json:"_score"`
							} `json:"hits"`
						} `json:"hits"`
					}
					if readErr == nil && len(raw) <= 2*1024*1024 && response.StatusCode >= 200 && response.StatusCode < 300 && documents.DecodeJSON(raw, &result) == nil && !result.TimedOut && result.Shards.Failed == 0 {
						for _, hit := range result.Hits.Hits {
							if slug.MatchString(hit.ID) && len(hit.ID) <= 400 {
								if _, known := out.Scores[hit.ID]; !known {
									out.IDs = append(out.IDs, hit.ID)
								}
								var score any
								if value, e := strconv.ParseFloat(productidentity.String(hit.Score), 64); e == nil {
									score = value
								}
								out.Scores[hit.ID] = score
							}
						}
						out.Available = true
					}
				}
			}
		}
	}
	words := []string{}
	for _, word := range strings.Split(identity.Title, " ") {
		if len(word) >= 4 {
			words = append(words, word)
		}
	}
	sort.SliceStable(words, func(i, j int) bool { return len(words[i]) > len(words[j]) })
	if len(words) > 4 {
		words = words[:4]
	}
	ids, e := q.MatchingLocalCandidates(ctx, dbgen.MatchingLocalCandidatesParams{Column1: identity.Category, Column2: words, Column3: identity.Brand, Limit: int32(max(1, min(100, options.CandidateLimit)))})
	if e != nil {
		return out, e
	}
	out.IDs = unique(append(out.IDs, ids...))
	return out, nil
}
func unique(values []string) []string {
	out := []string{}
	seen := map[string]bool{}
	for _, value := range values {
		if !seen[value] {
			seen[value] = true
			out = append(out, value)
		}
	}
	return out
}
