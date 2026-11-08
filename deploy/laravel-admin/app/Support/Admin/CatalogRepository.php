<?php

namespace App\Support\Admin;

use App\Support\DocumentStore;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

class CatalogRepository
{
    public function __construct(private DocumentStore $documents) {}

    public function query(): Builder
    {
        return DB::table('products')->whereRaw("(JSON_EXTRACT(data, '$.mergedInto') IS NULL OR JSON_TYPE(JSON_EXTRACT(data, '$.mergedInto')) = 'NULL' OR JSON_UNQUOTE(JSON_EXTRACT(data, '$.mergedInto')) = '')");
    }

    public function paginate(string $search = '', string $status = '', string $category = ''): LengthAwarePaginator
    {
        $query = $this->query()->select(['firebase_id', 'name', 'category_slug', 'is_active', 'best_price_cents', 'image_url']);
        if ($search !== '') {
            $query->where('name', 'like', '%'.addcslashes($search, '%_\\').'%');
        }
        if (in_array($status, ['active', 'draft'], true)) {
            $query->where('is_active', $status === 'active');
        }
        if ($category !== '') {
            $query->where('category_slug', $category);
        }

        return $query->orderBy('name')->orderBy('source_hash')->paginate(25)->withQueryString();
    }

    public function find(string $id): array
    {
        abort_unless(preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $id) && strlen($id) <= 400, 404);
        $document = $this->documents->documents(['products/'.$id])[0];
        abort_unless($document['data'], 404);
        $data = json_decode(json_encode($document['data'], JSON_THROW_ON_ERROR), true, 512, JSON_THROW_ON_ERROR);

        return ['id' => $id, 'version' => $document['version'], 'data' => $data];
    }

    public function references(string $collection): array
    {
        abort_unless(in_array($collection, ['categories', 'brands', 'stores'], true), 422);
        $result = $this->documents->query(['collection' => $collection, 'limit' => 10000]);

        return array_map(function (array $document): array {
            $data = json_decode(json_encode($document['data'], JSON_THROW_ON_ERROR), true, 512, JSON_THROW_ON_ERROR);

            return ['id' => basename($document['path']), ...$data];
        }, $result['documents']);
    }

    public function editable(array $document): array
    {
        $data = $document['data'];
        $text = static fn (mixed $value): string => is_string($value) ? $value : '';
        $specs = [];
        foreach ($data['specs'] ?? [] as $index => $spec) {
            $type = in_array($spec['type'] ?? '', ['number', 'bool'], true) ? $spec['type'] : 'text';
            $value = match ($type) {
                'number' => isset($spec['value_number']) ? (string) $spec['value_number'] : '',
                'bool' => isset($spec['value_bool']) ? ($spec['value_bool'] ? 'true' : 'false') : '',
                default => $text($spec['value_text'] ?? '') ?: $text($spec['display'] ?? ''),
            };
            $specs[] = ['slug' => $text($spec['keySlug'] ?? ''), 'name' => $text($spec['name'] ?? ''), 'group' => $text($spec['group'] ?? '') ?: 'Especificações', 'type' => $type, 'value' => $value, 'unit' => $text($spec['unit'] ?? ''), 'higherIsBetter' => is_bool($spec['higherIsBetter'] ?? null) ? $spec['higherIsBetter'] : null, 'order' => (int) ($spec['order'] ?? $index)];
        }

        return [
            'id' => $document['id'], 'revision' => (int) ($data['adminRevision'] ?? 0),
            'name' => $text($data['name'] ?? ''), 'description' => $text($data['description'] ?? ''),
            'brandId' => (string) ($data['brandId'] ?? $data['brand'] ?? ''), 'category' => $text($data['categorySlug'] ?? ''),
            'imageUrl' => $text($data['imageUrl'] ?? ''), 'isActive' => ($data['isActive'] ?? false) === true,
            'overallScore' => (float) ($data['overallScore'] ?? 0), 'metaTitle' => $text($data['meta_title'] ?? ''), 'metaDescription' => $text($data['meta_description'] ?? ''),
            'specs' => $specs,
            'offers' => array_map(static fn (array $offer): array => [
                'id' => (string) ($offer['id'] ?? ''), 'storeId' => (string) ($offer['storeId'] ?? $offer['store'] ?? ''),
                'price' => isset($offer['priceCents']) ? $offer['priceCents'] / 100 : null,
                'externalId' => $text($offer['external_id'] ?? ''), 'url' => $text($offer['url'] ?? ''), 'available' => ($offer['is_available'] ?? false) === true,
            ], $data['offers'] ?? []),
            'highlights' => array_values(array_map(static fn (array $item): array => ['kind' => $item['kind'], 'text' => $text($item['text'] ?? '')], array_filter($data['highlights'] ?? [], static fn (array $item): bool => in_array($item['kind'] ?? '', ['pro', 'con'], true)))),
        ];
    }

    public function imageUrl(?string $url): string
    {
        $url = trim($url ?? '');
        if (str_starts_with($url, '/') && ! str_starts_with($url, '//')) {
            return rtrim(config('admin.frontend_url'), '/').$url;
        }

        return filter_var($url, FILTER_VALIDATE_URL) && parse_url($url, PHP_URL_SCHEME) === 'https' ? $url : '';
    }

    public function dashboard(bool $includeUsers = false): array
    {
        $stats = $this->statistics();
        $quality = $this->query()->selectRaw("SUM(CASE WHEN image_url IS NULL OR image_url = '' THEN 1 ELSE 0 END) AS no_image, SUM(CASE WHEN best_price_cents IS NULL OR best_price_cents <= 0 THEN 1 ELSE 0 END) AS no_price, COALESCE(SUM(JSON_LENGTH(JSON_EXTRACT(data, '$.offers'))), 0) AS offers")->first();
        $views = DB::table('page_stats')->selectRaw("COALESCE(SUM(CASE WHEN firebase_id LIKE 'product:%' THEN CAST(JSON_UNQUOTE(JSON_EXTRACT(data, '$.views')) AS UNSIGNED) ELSE 0 END), 0) AS products, COALESCE(SUM(CASE WHEN firebase_id LIKE 'comparison:%' THEN CAST(JSON_UNQUOTE(JSON_EXTRACT(data, '$.views')) AS UNSIGNED) ELSE 0 END), 0) AS comparisons")->first();
        $popular = DB::table('page_stats')->where('firebase_id', 'like', 'product:%')->select('firebase_id')->selectRaw("CAST(JSON_UNQUOTE(JSON_EXTRACT(data, '$.views')) AS UNSIGNED) AS views")->orderByDesc('views')->orderBy('source_hash')->limit(100)->get();
        $ids = $popular->map(fn (object $row): string => substr($row->firebase_id, 8))->all();
        $products = $this->query()->whereIn('firebase_id', $ids)->select('firebase_id', 'name', 'image_url', 'is_active', 'best_price_cents')->get()->keyBy('firebase_id');
        $ranking = [];
        foreach ($popular as $row) {
            $product = $products->get(substr($row->firebase_id, 8));
            if (! $product || (int) $row->views <= 0) {
                continue;
            }
            $ranking[] = ['id' => $product->firebase_id, 'name' => $product->name, 'image' => $this->imageUrl($product->image_url), 'views' => (int) $row->views, 'active' => (bool) $product->is_active];
            if (count($ranking) === 10) {
                break;
            }
        }

        return [...$stats, 'noImage' => (int) $quality->no_image, 'noPrice' => (int) $quality->no_price, 'offers' => (int) $quality->offers, 'productViews' => (int) $views->products, 'comparisonViews' => (int) $views->comparisons, 'users' => $includeUsers ? DB::table('users')->count() : null, 'enabledUsers' => $includeUsers ? DB::table('users')->where('disabled', false)->count() : null, 'ranking' => $ranking];
    }

    public function statistics(): array
    {
        $total = $this->query()->count();
        $active = $this->query()->where('is_active', true)->count();

        return ['total' => $total, 'active' => $active, 'draft' => $total - $active];
    }
}
