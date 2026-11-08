<?php

namespace App\Support\CatalogMatching;

class ProductComparator
{
    /** Scores are evidence points, never probabilities or OpenSearch scores. */
    public function compare(array $expected, array $actual): array
    {
        if ($actual['brand'] === '' && $expected['brand'] !== '' && str_contains(' '.$actual['title'].' ', ' '.$expected['brand'].' ')) {
            $actual['brand'] = $expected['brand'];
        }
        $conflicts = [];
        $unknown = [];
        $reasons = [];
        $score = 0;
        if ($expected['accessory'] !== $actual['accessory']) {
            $conflicts[] = 'Acessório não corresponde ao produto principal';
        }
        if ($actual['condition'] === 'used' && $expected['condition'] !== 'used') {
            $conflicts[] = 'Anúncio usado não corresponde ao produto novo';
        }
        foreach (['brand', 'category'] as $field) {
            if ($expected[$field] !== '' && $actual[$field] !== '' && $expected[$field] !== $actual[$field]) {
                $conflicts[] = 'Divergência de '.$field;
            } elseif ($expected[$field] !== '' && $actual[$field] !== '') {
                $score += $field === 'brand' ? 15 : 5;
                $reasons[] = $field === 'brand' ? 'Fabricante coincide' : 'Categoria coincide';
            } else {
                $unknown[] = $field;
            }
        }
        foreach (['storage', 'ram', 'color', 'voltage', 'size', 'capacity', 'version', 'cooling_btu'] as $attribute) {
            $left = $expected['attributes'][$attribute] ?? [];
            $right = $actual['attributes'][$attribute] ?? [];
            if ($left !== [] && $right !== [] && $left !== $right) {
                $conflicts[] = 'Variante divergente: '.$attribute;
            } elseif ($left !== [] && $right !== []) {
                $score += 5;
                $reasons[] = 'Atributo coincide: '.$attribute;
            } elseif ($left !== [] || $right !== []) {
                $unknown[] = $attribute;
            }
        }
        foreach (['gtins', 'mpns'] as $key) {
            if ($expected[$key] !== [] && $actual[$key] !== [] && array_intersect($expected[$key], $actual[$key]) === []) {
                $conflicts[] = 'Identificador divergente: '.$key;
            }
        }
        $sameGtin = count($expected['gtins']) === 1 && count($actual['gtins']) === 1 && $expected['gtins'] === $actual['gtins'];
        $sameMpn = array_intersect($expected['mpns'], $actual['mpns']) !== [] && $expected['brand'] !== '' && $expected['brand'] === $actual['brand'];
        $modelKey = static fn (string $model): string => str_replace(' ', '', $model);
        $explicitLeft = array_map($modelKey, $expected['explicit_models']);
        $explicitRight = array_map($modelKey, $actual['explicit_models']);
        $expectedModels = array_map($modelKey, $expected['models']);
        $actualModels = array_map($modelKey, $actual['models']);
        $titleHasModel = static function (string $title, string $model): bool {
            $words = explode(' ', $title);
            foreach (array_keys($words) as $offset) {
                for ($length = 1; $length <= 6; $length++) {
                    if (implode('', array_slice($words, $offset, $length)) === $model) {
                        return true;
                    }
                }
            }

            return false;
        };
        if ($explicitLeft !== [] && $explicitRight !== [] && array_intersect($explicitLeft, $explicitRight) === []) {
            $conflicts[] = 'Modelo informado pelo fabricante é diferente';
        }
        $sharedModels = array_intersect($expectedModels, $actualModels);
        foreach ($explicitLeft as $model) {
            if ($explicitRight === [] && $titleHasModel($actual['title'], $model)) {
                $sharedModels[] = $model;
            }
        }
        foreach ($explicitRight as $model) {
            if ($explicitLeft === [] && $titleHasModel($expected['title'], $model)) {
                $sharedModels[] = $model;
            }
        }
        $sameModel = $sharedModels !== [] && $expected['brand'] !== '' && $expected['brand'] === $actual['brand'];
        $explicitProven = $explicitLeft === [] || array_intersect($explicitLeft, $actualModels) !== [] || array_any($explicitLeft, static fn (string $model): bool => $titleHasModel($actual['title'], $model));
        if ($sameGtin) {
            $score += 90;
            $reasons[] = 'EAN/GTIN válido idêntico';
        } elseif ($sameMpn) {
            $score += 60;
            $reasons[] = 'Fabricante e código do fabricante coincidem';
        } elseif ($sameModel) {
            $score += 60;
            $reasons[] = 'Fabricante e modelo coincidem: '.implode(', ', array_unique($sharedModels));
        } else {
            $unknown[] = 'model';
        }
        $leftWords = array_unique(explode(' ', $expected['title']));
        $rightWords = array_unique(explode(' ', $actual['title']));
        $overlap = count(array_intersect($leftWords, $rightWords)) / max(1, count(array_unique(array_merge($leftWords, $rightWords))));
        $score += (int) round(15 * $overlap);
        $required = [];
        if (preg_match('/cafeteira|geladeira|refrigerador|freezer|lavadora|lava loucas|microondas|micro ondas|secadora|ar condicionado|fritadeira|forno/', $expected['title'])) {
            $required = ['color', 'voltage'];
        } elseif (preg_match('/iphone|galaxy|smartphone|celular|notebook|tablet/', $expected['title'])) {
            $required = ['color', 'storage'];
        } elseif (preg_match('/\btv\b|televisor|monitor/', $expected['title'])) {
            $required = ['size'];
        }
        if (str_contains($expected['title'], 'notebook') && ! empty($expected['attributes']['ram'])) {
            $required[] = 'ram';
        }
        $criticalUnknown = $explicitProven ? [] : ['manufacturer_model'];
        foreach ($required as $attribute) {
            if (empty($expected['attributes'][$attribute]) || empty($actual['attributes'][$attribute])) {
                $criticalUnknown[] = $attribute;
            }
        }
        $ambiguousIdentifiers = count($expected['gtins']) > 1 || count($actual['gtins']) > 1 || count($expected['mpns']) > 1 || count($actual['mpns']) > 1;
        if ($ambiguousIdentifiers) {
            $unknown[] = 'ambiguous_identifiers';
        }
        $proof = ! $ambiguousIdentifiers && ($sameGtin || (($sameMpn || $sameModel) && $criticalUnknown === []));
        $score = $conflicts === [] ? min(100, $score) : 0;

        return ['score' => $score, 'proof' => $proof && $conflicts === [], 'reasons' => $reasons,
            'conflicts' => array_values(array_unique($conflicts)), 'unknown' => array_values(array_unique(array_merge($unknown, $criticalUnknown))),
            'title_overlap' => round($overlap, 4), 'method' => $sameGtin ? 'gtin' : ($sameMpn ? 'manufacturer_code' : ($sameModel ? 'manufacturer_model' : 'candidate'))];
    }

    public function compareOffer(array $expected, array $actual, ?array $visual = null): array
    {
        if ((new ProductFamily)->same($expected, $actual) && !$actual['accessory'] && $actual['condition'] !== 'used') {
            return ['score' => 90, 'proof' => true, 'reasons' => ['Marca e linha coincidem; versões identificadas individualmente nas ofertas'],
                'conflicts' => [], 'unknown' => [], 'method' => 'offer_brand_family', 'family' => true];
        }
        // Offer variants follow the catalogue title. Hidden or partial technical
        // fields must not add constraints that the original title never declared.
        $identity = new ProductIdentity;
        $titleAttributes = static fn (array $value): array => $identity->make([
            'name' => $value['raw_title'] ?? $value['title'], 'brand' => $value['brand'], 'category' => $value['category'],
            'specs' => [['name' => 'Capacidade', 'value' => $value['raw_title'] ?? $value['title']]],
        ])['attributes'];
        $expected['attributes'] = $titleAttributes($expected);
        $actual['attributes'] = array_replace($actual['attributes'], $titleAttributes($actual));
        try {
            return PythonMatcher::run(['action' => 'offer', 'expected' => $expected, 'actual' => $actual,
                'baseline' => $this->compare($expected, $actual), 'visual' => $visual,
                'title_threshold' => (float) config('catalog_matching.offer_title_threshold', 0.78),
                'visual_threshold' => (float) config('catalog_matching.visual_threshold', 0.97)]);
        } catch (\Throwable) {
            $result = $this->compareOfferFallback($expected, $actual, $visual);
            $result['engine'] = 'php_fallback';

            return $result;
        }
    }

    private function compareOfferFallback(array $expected, array $actual, ?array $visual = null): array
    {
        if ($actual['brand'] === '' && $expected['brand'] !== '' && str_contains(' '.$actual['title'].' ', ' '.$expected['brand'].' ')) {
            $actual['brand'] = $expected['brand'];
        }
        $comparison = $this->compare($expected, $actual);
        $sameBrand = $expected['brand'] !== '' && $expected['brand'] === $actual['brand'];
        $stop = ['a', 'o', 'de', 'da', 'do', 'das', 'dos', 'e', 'com', 'para', 'sem', 'novo', 'nova', 'produto', 'original', 'promocao', 'melhor', 'smart', 'inverter', 'split', 'hi', 'wall', 'ar', 'condicionado', 'tv', 'wi', 'fi', 'wifi', 'hdr10', 'usb', 'hdmi', 'so', 'btu', 'btus', 'volts', 'branco', 'branca', 'preto', 'preta'];
        $words = static function (string $title) use ($stop): array {
            return array_values(array_unique(array_filter(explode(' ', $title), static fn (string $word): bool => strlen($word) > 1 && ! preg_match('/^\d+(?:gb|tb|mb|mbps|ghz|hz|w|v|kg|l|btu|btus)?$/', $word) && ! in_array($word, $stop, true))));
        };
        $left = $words($expected['title']);
        $right = $words($actual['title']);
        $shared = array_intersect($left, $right);
        $coverage = count($shared) / max(1, min(count($left), count($right)));
        $overlap = count($shared) / max(1, count(array_unique(array_merge($left, $right))));
        $key = static fn (string $value): string => str_replace(' ', '', $value);
        $leftModels = array_map($key, $expected['models']);
        $rightModels = array_map($key, $actual['models']);
        $sameModel = array_intersect($leftModels, $rightModels) !== [];
        if ($leftModels !== [] && $rightModels !== [] && ! $sameModel) {
            $comparison['conflicts'][] = 'Códigos/modelos informados no anúncio são diferentes';
        }
        $threshold = max(0.6, min(0.95, (float) config('catalog_matching.offer_title_threshold', 0.78)));
        $titleCompatible = count($shared) >= 3 && $coverage >= $threshold && $overlap >= 0.4;
        $proof = $comparison['conflicts'] === [] && $sameBrand && ($sameModel || $titleCompatible || $comparison['proof']);
        $matchingAttributes = 0;
        foreach (['storage', 'ram', 'color', 'voltage', 'size', 'capacity', 'version', 'cooling_btu'] as $attribute) {
            $leftValues = $expected['attributes'][$attribute] ?? [];
            if ($leftValues !== [] && $leftValues === ($actual['attributes'][$attribute] ?? [])) {
                $matchingAttributes++;
            }
        }
        $visualProof = ! $proof && $sameBrand && $comparison['conflicts'] === []
            && ($visual['method'] ?? '') === 'normalized_pixels_v1' && ($visual['informative'] ?? false) === true
            && ($visual['similarity'] ?? 0) >= max(0.95, (float) config('catalog_matching.visual_threshold', 0.97))
            && $matchingAttributes >= 2 && count($shared) >= 2 && $coverage >= 0.6 && $overlap >= 0.3;
        if ($visualProof) {
            $proof = true;
            $comparison['reasons'][] = 'Fotos normalizadas muito semelhantes, fabricante e pelo menos duas características coincidem';
        }
        if ($visual !== null) {
            $comparison['visual'] = $visual;
            $comparison['reasons'][] = 'Comparação visual é evidência auxiliar, não probabilidade de identidade';
        }
        if ($proof) {
            $comparison['score'] = max(80, min(100, (int) round(65 + 25 * $coverage + ($sameModel ? 10 : 0))));
            $comparison['reasons'][] = $sameModel ? 'Oferta: marca e modelo compatíveis com a ficha escolhida' : 'Oferta: marca e título compatíveis com a ficha escolhida';
            $comparison['reasons'][] = 'Campos ausentes não foram tratados como divergência';
            $comparison['method'] = $visualProof ? 'offer_brand_attributes_image' : ($sameModel ? 'offer_brand_model' : 'offer_brand_title');
        } elseif ($comparison['conflicts'] !== []) {
            $comparison['score'] = 0;
        }
        $comparison['proof'] = $proof;
        $comparison['offer_title_coverage'] = round($coverage, 4);

        return $comparison;
    }
}
