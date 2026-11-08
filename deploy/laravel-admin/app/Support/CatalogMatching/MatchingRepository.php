<?php

namespace App\Support\CatalogMatching;

use App\Support\DocumentStore;
use Illuminate\Support\Facades\DB;

class MatchingRepository
{
    private array $brands = [];

    public function __construct(private ProductIdentity $identities) {}

    public function product(string $id): ?array
    {
        $row = DB::table('products')->where('source_hash', hash('sha256', 'products/'.$id))->first(['firebase_id', 'data']);
        if (! $row) {
            return null;
        }
        $data = json_decode($row->data, true, 512, JSON_THROW_ON_ERROR);
        if (! empty($data['mergedInto'])) {
            return null;
        }
        if (empty($data['brandName']) && ! empty($data['brandId'] ?? $data['brand'] ?? null)) {
            $brandId = (string) ($data['brandId'] ?? $data['brand']);
            if (! array_key_exists($brandId, $this->brands)) {
                $brand = DB::table('brands')->where('source_hash', hash('sha256', 'brands/'.$brandId))->value('data');
                $this->brands[$brandId] = $brand ? (json_decode($brand, true)['name'] ?? '') : '';
            }
            if ($this->brands[$brandId] !== '') {
                $data['brandName'] = $this->brands[$brandId];
            }
        }

        return ['id' => $row->firebase_id, 'data' => $data, 'identity' => $this->identities->make($data)];
    }

    public function source(string $value): ?string
    {
        $value = $this->identities->text($value);

        return match (true) {
            str_contains($value, 'amazon') => 'amazon',
            str_contains($value, 'kabum') => 'kabum',
            str_contains(str_replace(' ', '', $value), 'mercadolivre') || str_contains($value, 'meli la') => 'mercadolivre',
            str_contains($value, 'magalu'), str_contains($value, 'magazine') => 'magalu',
            str_contains($value, 'shopee'), str_contains($value, 'shope ee'), str_contains($value, 'shp ee') => 'shopee',
            default => null,
        };
    }

    public function external(string $source, string $id): string
    {
        $id = trim($id);
        if ($source === 'mercadolivre') {
            $item = str_starts_with(strtolower($id), 'item-');

            return ($item ? 'item-' : '').strtoupper(str_replace('-', '', preg_replace('/^item-/i', '', $id)));
        }

        return strtoupper($id);
    }

    public function externalProducts(string $source, string $external): array
    {
        $ids = $this->lookup('external', $source.'|'.$external);
        $mapping = app(DocumentStore::class)->documents(['adminImportSources/'.$source.'-'.$external])[0]['data'];
        if ($mapping && is_string($mapping->productId ?? null)) {
            $ids[] = $mapping->productId;
        }

        return array_values(array_unique($ids));
    }

    public function lookupHash(string $kind, string $value): string
    {
        return hash('sha256', $kind."\0".$value);
    }

    public function lookup(string $kind, string $value): array
    {
        return DB::table('catalog_match_keys as keys')->join('catalog_match_products as products', 'products.product_hash', '=', 'keys.product_hash')
            ->where('keys.lookup_hash', $this->lookupHash($kind, $value))->pluck('products.product_id')->all();
    }

    public function sync(string $id): void
    {
        DB::transaction(fn () => $this->syncProjection($id));
    }

    private function syncProjection(string $id): void
    {
        $hash = hash('sha256', 'products/'.$id);
        $product = $this->product($id);
        DB::table('catalog_match_keys')->where('product_hash', $hash)->delete();
        if (! $product) {
            DB::table('catalog_match_products')->where('product_hash', $hash)->delete();

            return;
        }
        $identity = $product['identity'];
        DB::table('catalog_match_products')->updateOrInsert(['product_hash' => $hash], [
            'product_id' => $id, 'title' => $product['data']['name'] ?? '', 'category' => $identity['category'] ?: null,
            'brand' => $identity['brand'] ?: null, 'identity' => json_encode($identity, JSON_THROW_ON_ERROR), 'updated_at' => now(),
        ]);
        $keys = [];
        foreach ($identity['gtins'] as $gtin) {
            $keys[] = ['gtin', $gtin];
        }
        foreach (array_merge($identity['mpns'], $identity['models']) as $model) {
            if ($identity['brand'] !== '') {
                $keys[] = ['model', $identity['brand'].'|'.$this->identities->modelKey($model)];
            }
        }
        foreach ($product['data']['offers'] ?? [] as $offer) {
            $source = $this->source((string) ($offer['storeName'] ?? '').' '.(string) ($offer['storeId'] ?? '').' '.(string) ($offer['url'] ?? ''));
            $external = (string) ($offer['external_id'] ?? '');
            if ($external === '' && $source === 'amazon' && preg_match('~/dp/([A-Z0-9]{10})~i', $offer['url'] ?? '', $match)) {
                $external = $match[1];
            }
            if ($source && $external !== '') {
                $keys[] = ['external', $source.'|'.$this->external($source, $external)];
            }
        }
        foreach ($keys as [$kind, $value]) {
            $lookup = $this->lookupHash($kind, $value);
            DB::table('catalog_match_keys')->updateOrInsert(['id' => hash('sha256', $hash.$lookup)], ['lookup_hash' => $lookup, 'product_hash' => $hash, 'kind' => $kind]);
        }
    }
}
