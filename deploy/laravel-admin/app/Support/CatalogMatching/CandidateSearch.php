<?php

namespace App\Support\CatalogMatching;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Throwable;

class CandidateSearch
{
    public function search(array $capture, array $identity): array
    {
        $limit = max(1, min(100, (int) config('catalog_matching.candidate_limit', 50)));
        $configured = (bool) config('catalog_matching.opensearch.enabled') && (bool) config('catalog_matching.opensearch.url');
        $hits = [];
        $available = ! $configured;
        if ($configured) {
            try {
                $base = rtrim((string) config('catalog_matching.opensearch.url'), '/');
                $parts = parse_url($base);
                $index = (string) config('catalog_matching.opensearch.index');
                if (! $parts || isset($parts['user']) || isset($parts['pass']) || isset($parts['query']) || isset($parts['fragment']) || ! in_array($parts['path'] ?? '', ['', '/'], true) || ! preg_match('/^[a-z][a-z0-9-]{2,100}$/D', $index)
                    || (($parts['scheme'] ?? '') !== 'https' && ! (($parts['scheme'] ?? '') === 'http' && in_array($parts['host'] ?? '', ['localhost', '127.0.0.1', '::1', '[::1]'], true)))) {
                    throw new \RuntimeException('OpenSearch configuration is invalid.');
                }
                $client = Http::acceptJson()->connectTimeout(2)->timeout(max(1, min(10, (int) config('catalog_matching.opensearch.timeout', 3))))->withoutRedirecting();
                if (config('catalog_matching.opensearch.username') && config('catalog_matching.opensearch.password')) {
                    $client = $client->withBasicAuth(config('catalog_matching.opensearch.username'), config('catalog_matching.opensearch.password'));
                }
                $query = PythonMatcher::run(['action' => 'search_query', 'title' => $capture['name'], 'limit' => $limit]);
                $response = $client->post($base.'/'.$index.'/_search', $query);
                if (! $response->successful() || $response->json('timed_out') || $response->json('_shards.failed', 0)) {
                    throw new \RuntimeException('OpenSearch did not return a complete response.');
                }
                foreach ($response->json('hits.hits', []) as $hit) {
                    if (is_string($hit['_id'] ?? null) && preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/D', $hit['_id']) && strlen($hit['_id']) <= 400) {
                        $hits[$hit['_id']] = is_numeric($hit['_score'] ?? null) ? (float) $hit['_score'] : null;
                    }
                }
                $available = true;
            } catch (Throwable) {
                $available = false;
            }
        }
        $words = array_values(array_filter(explode(' ', $identity['title']), static fn (string $word): bool => strlen($word) >= 4));
        usort($words, static fn ($left, $right): int => strlen($right) <=> strlen($left));
        $query = DB::table('catalog_match_products');
        if ($identity['category'] !== '') {
            $query->where('category', $identity['category']);
        }
        if ($words !== []) {
            $query->where(function ($builder) use ($words): void {
                foreach (array_slice($words, 0, 4) as $word) {
                    $builder->orWhere('title', 'like', '%'.addcslashes($word, '%_\\').'%');
                }
            });
        } elseif ($identity['brand'] !== '') {
            $query->where('brand', $identity['brand']);
        } else {
            $query->whereRaw('1 = 0');
        }
        $local = $query->orderBy('product_id')->limit($limit)->pluck('product_id')->all();

        return ['ids' => array_values(array_unique(array_merge(array_keys($hits), $local))), 'search_scores' => $hits, 'configured' => $configured, 'available' => $available];
    }
}
