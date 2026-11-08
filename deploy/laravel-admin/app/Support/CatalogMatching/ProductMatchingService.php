<?php

namespace App\Support\CatalogMatching;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ProductMatchingService
{
    public function __construct(private ProductIdentity $identities, private ProductComparator $comparator, private MatchingRepository $repository, private CandidateSearch $search) {}

    public function decide(array $capture, ?string $targetId = null, string $purpose = 'product'): array
    {
        $source = $capture['source'];
        $external = $this->repository->external($source, $capture['external_id']);
        $capture['external_id'] = $external;
        $identity = $this->identities->make($capture);
        $ids = $this->repository->externalProducts($source, $external);
        $exactListing = $ids !== [];
        if (in_array($purpose, ['offer', 'audit'], true) && $targetId) {
            return $this->decideOffer($capture, $identity, $targetId, $ids, $purpose === 'offer');
        }
        $gtinCandidates = false;
        $retrieval = ['configured' => (bool) config('catalog_matching.opensearch.enabled') && (bool) config('catalog_matching.opensearch.url'), 'available' => true, 'used' => false, 'search_scores' => []];
        if (! $exactListing) {
            foreach ($identity['gtins'] as $gtin) {
                $barcodeIds = $this->repository->lookup('gtin', $gtin);
                $gtinCandidates = $gtinCandidates || $barcodeIds !== [];
                $ids = array_merge($ids, $barcodeIds);
            }
            foreach (array_merge($identity['mpns'], $identity['models']) as $model) {
                if ($identity['brand'] !== '') {
                    $ids = array_merge($ids, $this->repository->lookup('model', $identity['brand'].'|'.$this->identities->modelKey($model)));
                }
            }
            if ($ids === [] || ! $this->hasSafeIdentity($ids, $identity)) {
                $retrieval = $this->search->search($capture, $identity);
                $ids = array_merge($ids, $retrieval['ids']);
            }
        }
        if ($targetId && ! $exactListing) {
            $ids[] = $targetId;
        }
        $candidates = [];
        foreach (array_unique($ids) as $id) {
            $product = $this->repository->product($id);
            if (! $product) {
                continue;
            }
            $comparison = $this->comparator->compare($product['identity'], $identity);
            if ($exactListing && $comparison['conflicts'] === []) {
                $comparison = [...$comparison, 'score' => 100, 'proof' => true, 'method' => 'external_id', 'reasons' => ['Identificador externo e origem já vinculados', ...$comparison['reasons']]];
            }
            $candidates[] = ['product_id' => $id, 'name' => (string) ($product['data']['name'] ?? ''), ...$comparison, 'opensearch_score' => $retrieval['search_scores'][$id] ?? null];
        }
        usort($candidates, static fn ($left, $right): int => $right['score'] <=> $left['score'] ?: strcmp($left['product_id'], $right['product_id']));
        $best = $candidates[0] ?? null;
        $safe = max(1, min(100, (int) config('catalog_matching.safe_score', 80)));
        $review = max(0, min($safe, (int) config('catalog_matching.review_score', 40)));
        $margin = max(0, (int) config('catalog_matching.minimum_margin', 12));
        $second = $candidates[1] ?? null;
        $ambiguous = $best && $second && $second['conflicts'] === [] && ($best['score'] === $second['score'] || $margin > $best['score'] - $second['score']);
        $status = $best && $best['proof'] && $best['score'] >= $safe && ! $ambiguous ? 'matched' : 'new';
        $reasons = $best['reasons'] ?? [];
        if ($status !== 'matched' && ($exactListing || $gtinCandidates || ($best && ($best['score'] >= $review || $best['title_overlap'] >= 0.8)) || ! $retrieval['available'])) {
            $status = 'pending';
        }
        if ($ambiguous) {
            $reasons[] = 'Candidatos ambíguos: diferença de pontuação menor que o limiar';
        }
        if (! $retrieval['available']) {
            $reasons[] = 'OpenSearch indisponível; criação automática suspensa para evitar duplicação';
        }
        if ($targetId && ($status !== 'matched' || $best['product_id'] !== $targetId)) {
            $status = 'pending';
            $reasons[] = 'A oferta não foi confirmada para o produto solicitado';
        }
        $productId = $status === 'matched' ? $best['product_id'] : null;
        $canonical = $this->creationId($identity, $source, $external);
        $decision = ['status' => $status, 'product_id' => $productId, 'creation_id' => $status === 'new' ? $canonical : null,
            'score' => $best['score'] ?? 0, 'score_type' => 'evidence_points', 'reasons' => array_values(array_unique($reasons)),
            'conflicts' => $best['conflicts'] ?? [], 'unknown' => $best['unknown'] ?? [], 'method' => $best['method'] ?? 'none',
            'candidates' => array_slice($candidates, 0, 10), 'search' => ['configured' => $retrieval['configured'], 'available' => $retrieval['available'], 'used' => $retrieval['used'] ?? true],
            'thresholds' => ['safe' => $safe, 'review' => $review, 'minimum_margin' => $margin]];
        $this->record($capture, $decision);

        return $decision;
    }

    private function decideOffer(array $capture, array $identity, string $targetId, array $owners, bool $trustExternal = true): array
    {
        $product = $this->repository->product($targetId);
        $comparison = $product ? $this->comparator->compareOffer($product['identity'], $identity, $capture['visual'] ?? null) : ['score' => 0, 'proof' => false, 'reasons' => [], 'conflicts' => ['Ficha de destino não encontrada'], 'unknown' => [], 'method' => 'none'];
        if (array_diff($owners, [$targetId]) !== []) {
            $comparison['conflicts'][] = 'Anúncio já vinculado a outra ficha';
            $comparison['proof'] = false;
            $comparison['score'] = 0;
        }
        if ($trustExternal && $owners === [$targetId] && $comparison['conflicts'] === []) {
            $comparison = [...$comparison, 'proof' => true, 'score' => 100, 'method' => 'external_id', 'reasons' => ['Identificador externo e loja já vinculados à ficha', ...$comparison['reasons']]];
        }
        $matched = $comparison['proof'] && $comparison['score'] >= max(1, min(100, (int) config('catalog_matching.safe_score', 80)));
        $decision = ['status' => $matched ? 'matched' : 'pending', 'product_id' => $matched ? $targetId : null, 'creation_id' => null,
            'purpose' => $trustExternal ? 'offer' : 'audit', 'target_product_id' => $targetId, 'score' => $comparison['score'], 'score_type' => 'evidence_points',
            'reasons' => $comparison['reasons'], 'conflicts' => array_values(array_unique($comparison['conflicts'])), 'unknown' => $comparison['unknown'], 'method' => $comparison['method'],
            'candidates' => [['product_id' => $targetId, 'name' => $product['data']['name'] ?? '', ...$comparison, 'opensearch_score' => null]],
            'search' => ['configured' => (bool) config('catalog_matching.opensearch.enabled'), 'available' => true, 'used' => false],
            'thresholds' => ['safe' => (int) config('catalog_matching.safe_score', 80), 'offer_title' => (float) config('catalog_matching.offer_title_threshold', 0.78)]];
        $this->record($capture, $decision);

        return $decision;
    }

    private function hasSafeIdentity(array $ids, array $identity): bool
    {
        $safe = max(1, min(100, (int) config('catalog_matching.safe_score', 80)));
        $matches = 0;
        foreach (array_unique($ids) as $id) {
            $product = $this->repository->product($id);
            if ($product) {
                $comparison = $this->comparator->compare($product['identity'], $identity);
                if ($comparison['proof'] && $comparison['score'] >= $safe) {
                    $matches++;
                }
            }
        }

        return $matches === 1;
    }

    private function creationId(array $identity, string $source, string $external): string
    {
        if (count($identity['gtins']) === 1) {
            $key = 'gtin|'.$identity['gtins'][0];
        } elseif ($identity['brand'] !== '' && ($identity['mpns'] !== [] || $identity['models'] !== [])) {
            $attributes = $identity['attributes'];
            ksort($attributes);
            $models = array_map($this->identities->modelKey(...), $identity['mpns'] ?: $identity['explicit_models'] ?: $identity['models']);
            sort($models);
            $key = json_encode([$identity['brand'], $identity['category'], $models, $attributes], JSON_THROW_ON_ERROR);
        } else {
            $key = $source.'|'.$external;
        }

        return 'catalog-'.substr(hash('sha256', $key), 0, 32);
    }

    private function record(array $capture, array &$decision): void
    {
        $listing = hash('sha256', $capture['source']."\0".$capture['external_id']);
        $id = (string) Str::uuid();
        $decision['decision_id'] = $id;
        DB::transaction(function () use ($capture, $listing, $id, $decision): void {
            DB::table('catalog_match_decisions')->insert(['id' => $id, 'listing_hash' => $listing, 'source' => $capture['source'], 'external_id' => $capture['external_id'], 'status' => $decision['status'], 'product_id' => $decision['product_id'], 'score' => $decision['score'], 'details' => json_encode($decision, JSON_THROW_ON_ERROR), 'created_at' => now()]);
            if ($decision['status'] === 'pending') {
                $created = DB::table('catalog_match_reviews')->where('listing_hash', $listing)->value('created_at');
                DB::table('catalog_match_reviews')->updateOrInsert(['listing_hash' => $listing], ['decision_id' => $id, 'status' => 'pending', 'capture' => json_encode($capture, JSON_THROW_ON_ERROR), 'decision' => json_encode($decision, JSON_THROW_ON_ERROR), 'created_at' => $created ?: now(), 'updated_at' => now()]);
            } else {
                DB::table('catalog_match_reviews')->where('listing_hash', $listing)->update(['status' => 'resolved', 'decision_id' => $id, 'decision' => json_encode($decision, JSON_THROW_ON_ERROR), 'updated_at' => now()]);
            }
        });
    }
}
