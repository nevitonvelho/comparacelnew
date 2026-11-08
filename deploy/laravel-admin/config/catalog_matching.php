<?php

return [
    'visual_threshold' => (float) env('CATALOG_MATCH_VISUAL_THRESHOLD', 0.97),
    'offer_title_threshold' => (float) env('CATALOG_MATCH_OFFER_TITLE_THRESHOLD', 0.78),
    'safe_score' => (int) env('CATALOG_MATCH_SAFE_SCORE', 80),
    'review_score' => (int) env('CATALOG_MATCH_REVIEW_SCORE', 40),
    'minimum_margin' => (int) env('CATALOG_MATCH_MINIMUM_MARGIN', 12),
    'candidate_limit' => (int) env('CATALOG_MATCH_CANDIDATE_LIMIT', 50),
    'opensearch' => [
        'enabled' => filter_var(env('OPENSEARCH_ENABLED', false), FILTER_VALIDATE_BOOLEAN),
        'url' => env('OPENSEARCH_URL'),
        'index' => env('OPENSEARCH_INDEX', 'comparacel-products'),
        'username' => env('OPENSEARCH_USERNAME'),
        'password' => env('OPENSEARCH_PASSWORD'),
        'timeout' => (int) env('CATALOG_MATCH_SEARCH_TIMEOUT', 3),
    ],
];
