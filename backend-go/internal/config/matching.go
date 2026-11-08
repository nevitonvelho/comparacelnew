package config

import (
	"errors"
	"os"
	"strconv"
	"time"
)

type CatalogMatching struct {
	Safe, Review, Margin, CandidateLimit                   int
	TitleThreshold, VisualThreshold                        float64
	SearchEnabled                                          bool
	SearchURL, SearchIndex, SearchUsername, SearchPassword string
	SearchTimeout                                          time.Duration
	PythonBinary, PythonScript                             string
	PythonConcurrency                                      int
}

func DefaultMatching() CatalogMatching {
	return CatalogMatching{Safe: 80, Review: 40, Margin: 12, CandidateLimit: 50, TitleThreshold: .78, VisualThreshold: .97, SearchIndex: "comparacel-products", SearchTimeout: 3 * time.Second, PythonBinary: "/usr/bin/python3", PythonScript: "./services/product-matching/compare_images.py", PythonConcurrency: 2}
}
func loadMatching() (CatalogMatching, error) {
	matching := DefaultMatching()
	for _, setting := range []struct {
		key              string
		target           *int
		minimum, maximum int
	}{{"CATALOG_MATCH_SAFE_SCORE", &matching.Safe, 1, 100}, {"CATALOG_MATCH_REVIEW_SCORE", &matching.Review, 0, 100}, {"CATALOG_MATCH_MINIMUM_MARGIN", &matching.Margin, 0, 100}, {"CATALOG_MATCH_CANDIDATE_LIMIT", &matching.CandidateLimit, 1, 100}, {"MATCHER_CONCURRENCY", &matching.PythonConcurrency, 1, 8}} {
		if value := os.Getenv(setting.key); value != "" {
			n, e := strconv.Atoi(value)
			if e != nil || n < setting.minimum || n > setting.maximum {
				return matching, errors.New("invalid " + setting.key)
			}
			*setting.target = n
		}
	}
	for _, setting := range []struct {
		key    string
		target *float64
	}{{"CATALOG_MATCH_OFFER_TITLE_THRESHOLD", &matching.TitleThreshold}, {"CATALOG_MATCH_VISUAL_THRESHOLD", &matching.VisualThreshold}} {
		if value := os.Getenv(setting.key); value != "" {
			n, e := strconv.ParseFloat(value, 64)
			if e != nil || n < 0 || n > 1 {
				return matching, errors.New("invalid " + setting.key)
			}
			*setting.target = n
		}
	}
	matching.SearchEnabled = os.Getenv("OPENSEARCH_ENABLED") == "true"
	matching.SearchURL = os.Getenv("OPENSEARCH_URL")
	matching.SearchIndex = env("OPENSEARCH_INDEX", matching.SearchIndex)
	matching.SearchUsername = os.Getenv("OPENSEARCH_USERNAME")
	matching.SearchPassword = os.Getenv("OPENSEARCH_PASSWORD")
	matching.PythonBinary = env("PYTHON_BINARY", matching.PythonBinary)
	matching.PythonScript = env("MATCHER_SCRIPT", matching.PythonScript)
	return matching, nil
}
