<?php
namespace App\Support\CatalogMatching;

/** Groups versions by named line, without changing exact product matching. */
class ProductFamily
{
    public function describe(array $input): ?array
    {
        $identity = new ProductIdentity;
        $normalize = fn (string $value): string => $identity->text($value);
        $brand = preg_replace('/^grupo /', '', $normalize((string) ($input['brand_name'] ?? $input['brandName'] ?? $input['brand'] ?? '')));
        $raw = (string) ($input['product_name'] ?? $input['name'] ?? $input['raw_title'] ?? $input['title'] ?? '');
        $title = $normalize($raw);
        if ($brand === '' || in_array($brand, ['generico', 'sem marca', 'generic'], true)) return null;
        $category = $normalize((string) ($input['categorySlug'] ?? $input['category'] ?? ''));
        $type = preg_match('/\bportatil\b/', $title) ? 'portatil' : (preg_match('/\bcassete\b/', $title) ? 'cassete' : (preg_match('/\bjanela\b/', $title) ? 'janela' : (preg_match('/\b(split|hi wall|high wall|hw)\b/', $title) ? 'split' : '')));
        $accessory = (bool) preg_match('/^(capa|pelicula|suporte|refil|controle remoto|peca|carregador)\b/', $title);
        $primary = preg_split('/\s[-–]\s/u', $raw)[0];
        $air = str_contains($category, 'ar condicionado') || (bool) preg_match('/\bar condicionado\b/', $title);
        $modelFree = $air ? preg_replace_callback('/\b[a-z0-9]+(?:[-\/][a-z0-9]+)*\b/i', fn ($m) => preg_match('/[a-z]/i', $m[0]) && preg_match('/\d/', $m[0]) ? ' ' : $m[0], $primary) : $primary;
        $text = $normalize(preg_replace('/\b\d+(?:[.,]\d+)?\s*(?:btus?|gb|tb|mb|mah|ghz|mhz|hz|volts?|v|watts?|w|litros?|l|kg|polegadas|pol|inch|cm|mm)\b/i', ' ', $modelFree));
        $stop = array_merge(explode(' ', 'a o os as e de da do das dos em com sem para por novo nova produto modelo marca fabricante original promocao oferta split hi high wall hw ar condicionado condicionador inverter inv smart ai ia wifi wi fi frio fr qf quente so ciclo monofasico trifasico btus btu r32 r 32 branco branca preto preta azul rosa prata vermelho vermelha cinza grafite verde dourado micro ondas microondas memoria ram placa mae processador gabinete fonte nobreak monitor water cooler headset energia protecao componentes computador litros litro gb tb v volts voltagem capacidade refrigeracao celular smartphone telefone tv televisor televisao notebook laptop geladeira refrigerador frost free duplex triplex lavadora maquina lavar roupas liquidificador cafeteira mouse teclado gamer sem fio bluetooth usb hdmi hdr hd full led oled qled camera fone ouvido ventilador portatil cassete janela controle remoto'), explode(' ', $brand));
        $words = array_values(array_unique(array_filter(explode(' ', $text), fn ($w) => (strlen($w) >= 2 || (!$air && ctype_digit($w))) && !in_array($w, $stop, true) && (!ctype_digit($w) || !$air))));
        $alpha = array_values(array_filter($words, fn ($w) => (bool) preg_match('/^[a-z]+$/', $w)));
        $codes = array_values(array_filter($words, fn ($w) => preg_match('/[a-z]/', $w) && preg_match('/\d/', $w)));
        $parts = preg_split('/\s[-–]\s/u', $raw); array_shift($parts);
        preg_match_all('/\b[a-z0-9]+(?:[-\/][a-z0-9]+)*\b/i', implode(' ', $parts), $tokens);
        $suffixCodes = array_map($normalize, array_values(array_filter($tokens[0], fn ($w) => preg_match('/[a-z]/i', $w) && preg_match('/\d/', $w))));
        $hasModel = count(array_filter($words, fn ($w) => (bool) preg_match('/\d/', $w))) > 0;
        $line = $air && $alpha !== [] ? $alpha : array_merge($words, !$air && !$hasModel ? $suffixCodes : []);
        if ($line === []) return null;
        $generation = '';
        foreach (['/\b(?:iphone|ipad)\s*(\d+)\b/', '/\bgalaxy\s*([asz]\d+)\b/', '/\bwatch\s*(?:series\s*)?(\d+)\b/'] as $pattern) {
            if (preg_match($pattern, $title, $m)) { $generation = $m[1]; break; }
        }
        sort($line);
        $family = implode(' ', $line).($generation !== '' ? ' '.$generation : '');
        return ['key' => implode('|', [$brand, $type, $accessory ? 'accessory' : 'product', $family]), 'category' => $category];
    }

    private function models(array $input): array
    {
        $values = $input['explicit_models'] ?? [];
        $identity = new ProductIdentity;
        foreach ($input['specs'] ?? [] as $spec) {
            if ($identity->modelLabel((string) ($spec['name'] ?? ''))) $values[] = (string) ($spec['value'] ?? $spec['display'] ?? $spec['value_text'] ?? '');
        }
        $brand = str_replace(' ', '', $identity->text((string) ($input['brand_name'] ?? $input['brandName'] ?? $input['brand'] ?? '')));
        $codes = [];
        foreach ($values as $value) {
            $value = $identity->text($value);
            if (count(explode(' ', $value)) > 2) continue;
            $code = str_replace(' ', '', $value);
            if ($code !== $brand && strlen($code) >= 4 && strlen($code) <= 45 && preg_match('/[a-z]/', $code) && preg_match('/\d/', $code) && !preg_match('/^(?:ddr|usb|hdmi|wifi|hdr|nr|ipx?|sync|btu)\d/', $code)) $codes[] = $code;
        }
        return array_unique($codes);
    }

    public function same(array $left, array $right): bool
    {
        $a = $this->describe($left); $b = $this->describe($right);
        if (!$a || !$b || explode('|', $a['key'])[0] !== explode('|', $b['key'])[0] || ($a['category'] !== '' && $b['category'] !== '' && $a['category'] !== $b['category']) || (explode('|', $a['key'])[1] !== '' && explode('|', $b['key'])[1] !== '' && explode('|', $a['key'])[1] !== explode('|', $b['key'])[1]) || explode('|', $a['key'])[2] !== explode('|', $b['key'])[2]) return false;
        $generation = function (array $input): string {
            $title = strtolower((string) ($input['name'] ?? $input['product_name'] ?? $input['raw_title'] ?? $input['title'] ?? ''));
            preg_match('/\b(?:iphone|ipad|watch(?: series)?)\s*(\d+)\b|\bgalaxy\s*([asz]\d+)\b/', $title, $m);
            return ($m[1] ?? '') ?: ($m[2] ?? '');
        };
        $ga = $generation($left); $gb = $generation($right);
        if ($ga !== '' && $gb !== '' && $ga !== $gb) return false;
        if (explode('|', $a['key'])[3] === explode('|', $b['key'])[3]) return true;
        $codes = function (array $input): array {
            preg_match_all('/\b[a-z0-9]+(?:[-\/][a-z0-9]+)*\b/i', (string) ($input['name'] ?? $input['product_name'] ?? $input['raw_title'] ?? $input['title'] ?? ''), $tokens);
            return array_map(fn ($value) => strtolower(preg_replace('/[^a-z0-9]/i', '', $value)), $tokens[0]);
        };
        $consistent = function (array $input, string $code) use ($codes): bool {
            $own = $codes($input); if (in_array($code, $own, true)) return true;
            $prefix = function (string $value): string { preg_match('/^[a-z]+/', $value, $m); return substr($m[0] ?? '', 0, 2); };
            foreach ($own as $other) if ($other !== $code && strlen($other) >= 4 && preg_match('/[a-z]/', $other) && preg_match('/\d/', $other) && $prefix($other) === $prefix($code)) return false;
            return true;
        };
        foreach ($this->models($left) as $code) if ($consistent($left, $code) && in_array($code, $codes($right), true)) return true;
        foreach ($this->models($right) as $code) if ($consistent($right, $code) && in_array($code, $codes($left), true)) return true;
        return false;
    }
}
