<?php

namespace App\Support\CatalogMatching;

class AwinIdentity
{
    public function __construct(private ProductIdentity $identities, private ProductComparator $comparator) {}

    public function compare(array $product, array $capture, int $minimumScore = 80): array
    {
        // Merchant category names are not catalogue slugs. The selected product
        // supplies the category; model, manufacturer and variants still need proof.
        $capture['category'] = $product['categorySlug'] ?? '';
        $expected = $this->identities->make($product);
        $actual = $this->identities->make($capture);
        $comparison = $this->comparator->compare($expected, $actual);
        if (($expected['condition'] === 'used') !== ($actual['condition'] === 'used')) {
            $comparison['conflicts'][] = 'Condições diferentes';
        }
        // A reused barcode cannot override an explicitly different generation.
        $namedModels = static function (string $title): array {
            preg_match_all('/\b(?:iphone\s*\d{1,2}e?|galaxy\s*[asz]\s*\d{1,2}|apple watch\s+(?:series\s*)?\d{1,2})\b/', $title, $matches);

            return array_values(array_unique(array_map(static fn (string $value): string => str_replace(' ', '', $value), $matches[0])));
        };
        $leftModels = $namedModels($expected['title']);
        $rightModels = $namedModels($actual['title']);
        if ($leftModels !== [] && $rightModels !== [] && $leftModels !== $rightModels) {
            $comparison['conflicts'][] = 'Geração ou linha explicitamente diferente';
        }
        $unknown = array_values(array_intersect($comparison['unknown'], [
            'category', 'color', 'storage', 'ram', 'voltage', 'size', 'capacity', 'version', 'cooling_btu', 'manufacturer_model', 'ambiguous_identifiers',
        ]));
        // Sparse imported titles must not evade category-specific requirements.
        $required = match ($product['categorySlug'] ?? '') {
            'celulares', 'notebooks', 'tablets' => ['color', 'storage'],
            'televisoes', 'monitores' => ['size'],
            'cafeteiras', 'geladeiras', 'maquinas-de-lavar', 'micro-ondas', 'ar-condicionado' => ['color', 'voltage'],
            default => [],
        };
        foreach ($required as $attribute) {
            if (empty($expected['attributes'][$attribute]) || empty($actual['attributes'][$attribute])) {
                $unknown[] = $attribute;
            }
        }
        if ($expected['brand'] === '' || $actual['brand'] === '') {
            $unknown[] = 'brand';
        }
        if ($expected['models'] !== [] && $actual['models'] !== []
            && array_intersect(array_map($this->identities->modelKey(...), $expected['models']), array_map($this->identities->modelKey(...), $actual['models'])) === []) {
            $unknown[] = 'model';
        }
        if (! empty($product['familyGrouped'])) {
            $unknown[] = 'grouped_variants';
        }
        foreach (['ean', 'gtin', 'upc'] as $field) {
            if (! empty($capture[$field]) && ! $this->identities->validGtin($capture[$field])) {
                $unknown[] = 'invalid_gtin';
            }
        }
        if (! $comparison['proof']) {
            $unknown[] = 'identity';
        }
        if ($comparison['score'] < max(1, min(100, $minimumScore))) {
            $unknown[] = 'evidence_threshold';
        }
        $unknown = array_values(array_unique($unknown));

        return ['exact' => $comparison['proof'] && $comparison['conflicts'] === [] && $unknown === [],
            'reasons' => $comparison['reasons'], 'conflicts' => $comparison['conflicts'], 'unknown' => $unknown];
    }
}
