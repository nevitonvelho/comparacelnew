<?php

namespace App\Support\CatalogMatching;

use Illuminate\Support\Str;

class ProductIdentity
{
    public function text(string $value): string
    {
        return trim(preg_replace('/[^a-z0-9]+/', ' ', strtolower(Str::ascii($value))));
    }

    public function brand(string $value): string
    {
        $value = $this->text(preg_replace('/^(?:grupo\s+|marca\s*:|visite a loja(?: da| do| de)?\s*|brand\s*:)/iu', '', $value));
        if (in_array(str_replace(' ', '', $value), ['3coracoes', 'trescoracoes', 'tres'], true)) {
            return 'tres coracoes';
        }

        return in_array($value, ['', 'generico', 'generic', 'sem marca', 'nao informado'], true) ? '' : $value;
    }

    public function validGtin(string $value): ?string
    {
        $value = preg_replace('/[\s.-]/', '', $value);
        if (! preg_match('/^(?:\d{8}|\d{12,14})$/D', $value) || preg_match('/^0+$/D', $value)) {
            return null;
        }
        $digits = array_reverse(str_split(substr($value, 0, -1)));
        $sum = 0;
        foreach ($digits as $index => $digit) {
            $sum += ((int) $digit) * ($index % 2 === 0 ? 3 : 1);
        }

        return (10 - $sum % 10) % 10 === (int) substr($value, -1) ? str_pad($value, 14, '0', STR_PAD_LEFT) : null;
    }

    public function modelKey(string $value): string
    {
        return str_replace(' ', '', $this->text($value));
    }

    public function modelLabel(string $label): bool
    {
        return (bool) preg_match('/^(?:model|(?:(?:nome|numero|codigo|referencia)(?: do| de)? )?modelo(?: alfanumerico| do fabricante)?)$/D', $this->text($label));
    }

    /** @return array{title:string,brand:string,category:string,gtins:array,mpns:array,models:array,explicit_models:array,attributes:array,accessory:bool,condition:string} */
    public function make(array $input): array
    {
        $title = $this->text((string) ($input['name'] ?? $input['title'] ?? ''));
        $brand = $this->brand((string) ($input['brandName'] ?? $input['brand'] ?? ''));
        $category = $this->text((string) ($input['categorySlug'] ?? $input['category'] ?? ''));
        $gtins = [];
        $mpns = [];
        $models = [];
        $attributes = [];
        $add = static function (string $key, array $values) use (&$attributes): void {
            $values = array_values(array_unique(array_filter(array_merge($attributes[$key] ?? [], $values), static fn ($value): bool => $value !== '')));
            sort($values);
            if ($values !== []) {
                $attributes[$key] = $values;
            }
        };
        foreach ($input['specs'] ?? [] as $spec) {
            $label = $this->text((string) ($spec['name'] ?? $spec['keySlug'] ?? $spec['slug'] ?? ''));
            $raw = '';
            foreach (['value', 'value_text', 'display', 'value_number'] as $field) {
                if (isset($spec[$field]) && (string) $spec[$field] !== '') {
                    $raw = (string) $spec[$field];
                    break;
                }
            }
            $value = $this->text($raw);
            if (in_array($value, ['', 'nao informado', 'nao se aplica', 'desconhecido'], true)) {
                continue;
            }
            if (preg_match('/\b(ean|gtin|upc|codigo de barras|barcode)\b/', $label) && ($gtin = $this->validGtin($raw))) {
                $gtins[] = $gtin;
            }
            if (preg_match('/\b(mpn|part number|codigo do fabricante)\b/', $label)) {
                $mpns[] = strtoupper(preg_replace('/[^a-z0-9]/i', '', $raw));
            }
            if ($this->modelLabel($label) && strlen($value) >= 3 && ! in_array($value, ['generico', 'nao informado'], true)) {
                if ($barcode = $this->validGtin($raw)) {
                    $gtins[] = $barcode;
                } else {
                    $models[] = $value;
                }
            }
            if ($brand === '' && preg_match('/^(nome da marca|marca|fabricante)$/', $label)) {
                $brand = $this->brand($raw);
            }
            if (preg_match('/\bcor\b|color/', $label)) {
                $add('color', [$this->color($value)]);
            }
            if (preg_match('/voltagem|tensao/', $label)) {
                $add('voltage', $this->voltages($value.' '.($spec['unit'] ?? ''), true));
            }
            if (preg_match('/armazenamento|memoria interna|capacidade.*(?:disco|ssd)/', $label)) {
                $add('storage', $this->capacities($raw.' '.($spec['unit'] ?? '')));
            }
            if (preg_match('/memoria ram|^ram$/', $label)) {
                $add('ram', $this->capacities($raw.' '.($spec['unit'] ?? '')));
            }
            if (preg_match('/tamanho.*(?:tela|caixa)|polegadas|diagonal/', $label)) {
                $add('size', $this->sizes($raw.' '.($spec['unit'] ?? '')));
            }
            if (preg_match('/capacidade|volume/', $label)) {
                preg_match_all('/\b(\d+(?:[.,]\d+)?)\s*(litros?|l|kg)\b/i', $raw.' '.($spec['unit'] ?? ''), $matches, PREG_SET_ORDER);
                $add('capacity', array_map(static fn ($match): string => str_replace(',', '.', $match[1]).(str_starts_with(strtolower($match[2]), 'l') ? 'l' : 'kg'), $matches));
            }
        }
        foreach (['gtin', 'ean', 'upc'] as $field) {
            if (isset($input[$field]) && ($gtin = $this->validGtin((string) $input[$field]))) {
                $gtins[] = $gtin;
            }
        }
        if (! empty($input['mpn'])) {
            $mpns[] = strtoupper(preg_replace('/[^a-z0-9]/i', '', $input['mpn']));
        }
        if (! empty($input['model'])) {
            $models[] = $this->text($input['model']);
        }
        if (empty($attributes['color'])) {
            preg_match_all('/\b(preto|preta|branco|branca|azul|verde|rosa|prata|dourado|dourada|grafite|roxo|roxa|vermelho|vermelha)\b/', $title, $colors);
            $add('color', array_map($this->color(...), $colors[0]));
        }
        if (empty($attributes['voltage'])) {
            $add('voltage', $this->voltages($title));
        }
        if (empty($attributes['storage'])) {
            $capacities = $this->capacities($title);
            if (preg_match('/celular|smartphone|iphone|galaxy|notebook|tablet/', $title.' '.$category) && $capacities !== []) {
                usort($capacities, static fn ($left, $right): int => (float) $right <=> (float) $left);
                $capacities = [$capacities[0]];
            }
            $add('storage', $capacities);
        }
        if (empty($attributes['ram'])) {
            preg_match_all('/\b(\d+)\s*gb\s*(?:de\s*)?(?:ram|ddr[345])\b/i', $title, $ram);
            $add('ram', array_map(static fn ($value): string => $value.'gb', $ram[1]));
        }
        if (empty($attributes['size'])) {
            $add('size', $this->sizes((string) ($input['name'] ?? $input['title'] ?? '')));
        }
        $rawTitle = strtolower(Str::ascii((string) ($input['name'] ?? $input['title'] ?? '')));
        if (preg_match('/\b(\d{1,3}[.,]\d{3}|\d{4,5})\s*(?:btu|btus)\b/i', $rawTitle, $btu)) {
            $add('cooling_btu', [preg_replace('/\D/', '', $btu[1])]);
        } elseif (preg_match('/\b(\d{1,2})k\b/', $rawTitle, $btu) && preg_match('/ar[ -]cond|split/', $rawTitle)) {
            $add('cooling_btu', [(string) ((int) $btu[1] * 1000)]);
        }
        preg_match_all('/\b(?:ultra|pro|max|plus|mini|lite|cellular|gps)\b/', $title, $versions);
        if ($versions[0] !== [] || preg_match('/\b(?:iphone\s*\d+|galaxy\s*[asz]\d+)\b/', $title)) {
            $add('version', $versions[0] ?: ['standard']);
        }
        preg_match_all('/\b[a-z0-9]+(?:[.\/-][a-z0-9]+)*\b/i', (string) ($input['name'] ?? $input['title'] ?? ''), $tokens);
        $titleModels = [];
        foreach ($tokens[0] as $token) {
            $token = $this->text($token);
            if (strlen($token) >= 3 && preg_match('/[a-z]/', $token) && preg_match('/\d/', $token)
                && ! preg_match('/^(?:\d+(?:gb|tb|mb|mbps|gbps|ghz|mhz|hz|w|v|mah|kg|l|mm|cm|g|k|btu|btus)|hdr\d+|hdmi\d*|usb\d*|wifi\d*|r32|r410a|r290|ac\d{3,5}|ax\d{3,5}|be\d{3,5}|b0[a-z0-9]{8}|3coracoes)$/', str_replace(' ', '', $token))) {
                $titleModels[] = $token;
            }
        }
        preg_match_all('/\b([a-z]{1,5})[\s-]+(\d{1,5}[a-z]{0,3})\b/i', $title, $splitModels, PREG_SET_ORDER);
        foreach ($splitModels as $model) {
            if (! preg_match('/^\d+(?:gb|tb|mb|mbps|ghz|mhz|hz|w|v|kg|l|mm|cm|g|k)$/', $model[2]) && ! in_array($model[1], ['btu', 'btus', 'voice', 'free', 'wifi', 'wi', 'usb', 'hdmi', 'hdr', 'de', 'com', 'ate', 'tv', 'hd', 'full', 'smart', 'ai', 'frio', 'vento', 'sem', 'cor', 'preta', 'preto', 'branca', 'branco', 'da', 'do', 'dos', 'das', 'em', 'as', 'max', 'pro', 'plus', 'mini', 'ultra'], true)) {
                if (! preg_match('/^(?:r32|r410a|r290|ac\d{3,5}|ax\d{3,5}|be\d{3,5})$/', $model[1].$model[2])) {
                    $titleModels[] = $model[1].$model[2];
                }
            }
        }
        $unique = static fn (array $values): array => array_values(array_unique(array_filter($values)));

        return ['title' => $title, 'raw_title' => (string) ($input['name'] ?? $input['title'] ?? ''), 'brand' => $brand, 'category' => $category, 'gtins' => $unique($gtins), 'mpns' => $unique($mpns),
            'models' => $unique(array_merge($models, $titleModels)), 'explicit_models' => $unique($models), 'attributes' => $attributes,
            'accessory' => (bool) preg_match('/^(?:suporte|capa|pelicula|carregador|cabo|controle remoto|peca|refil|reposicao|capsulas|jarra para|bolsa|case)\b/', $title),
            'condition' => preg_match('/\b(usado|usada|used|seminovo|seminova|recondicionado|recondicionada|reembalado|reembalada|mostruario|renewed|refurbished|open box)\b/', $title.' '.($input['item_condition'] ?? '')) ? 'used' : (($input['item_condition'] ?? '') === 'new' ? 'new' : 'unknown')];
    }

    private function color(string $value): string
    {
        return preg_replace_callback('/\b(preta|branca|vermelha|roxa|dourada|black|white|red)\b/', static fn ($match): string => ['preta' => 'preto', 'branca' => 'branco', 'vermelha' => 'vermelho', 'roxa' => 'roxo', 'dourada' => 'dourado', 'black' => 'preto', 'white' => 'branco', 'red' => 'vermelho'][$match[0]], $value);
    }

    private function voltages(string $value, bool $explicit = false): array
    {
        if (str_contains($value, 'bivolt')) {
            return ['bivolt'];
        }
        preg_match_all($explicit ? '/\b(110|115|120|127|220|230|240)\s*(?:v(?:olts?)?)?\b/i' : '/\b(110|115|120|127|220|230|240)\s*(?:v(?:olts?)?)\b/i', $value, $matches);

        return array_values(array_unique($matches[1]));
    }

    private function capacities(string $value): array
    {
        preg_match_all('/\b(\d+(?:[.,]\d+)?)\s*(gb|tb)\b/i', $value, $matches, PREG_SET_ORDER);

        return array_map(static fn ($match): string => (string) ((float) str_replace(',', '.', $match[1]) * (strtolower($match[2]) === 'tb' ? 1024 : 1)).'gb', $matches);
    }

    private function sizes(string $value): array
    {
        preg_match_all('/\b(\d+(?:[.,]\d+)?)\s*(mm|pol\b|polegadas?|["″])/iu', $value, $matches, PREG_SET_ORDER);

        return array_map(static fn ($match): string => str_replace(',', '.', $match[1]).(strtolower($match[2]) === 'mm' ? 'mm' : 'in'), $matches);
    }
}
