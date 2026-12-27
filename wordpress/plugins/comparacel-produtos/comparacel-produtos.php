<?php
/**
 * Plugin Name: Comparacel Produtos
 * Description: Blocos com produtos do catálogo do Comparacel, sempre com o preço e a ficha atuais.
 * Version: 1.0.0
 * Requires PHP: 8.1
 * Text Domain: comparacel-produtos
 */
defined('ABSPATH') || exit;
require __DIR__ . '/blog.php';

const COMPARACEL_FRESH = 15 * MINUTE_IN_SECONDS;

function comparacel_api(): string {
	return rtrim(defined('COMPARACEL_API') ? COMPARACEL_API : 'https://comparacel.com.br', '/');
}

function comparacel_ids($value): array {
	$ids = is_array($value) ? $value : explode(',', (string) $value);
	$ids = array_filter(array_map(fn($id) => is_string($id) ? trim($id) : '', $ids), fn($id) => preg_match('/^[a-z0-9-]{1,400}$/', $id));
	return array_slice(array_values(array_unique($ids)), 0, 12);
}

/**
 * Products by id, in the requested order. The last good answer is kept, without prices once it is
 * a day old, so an article never breaks and never shows an old price when the catalog is offline.
 */
function comparacel_products(array $ids): array {
	if (!$ids) return [];
	$key = 'comparacel_' . md5(implode(',', $ids));
	$saved = get_transient($key);
	if (is_array($saved) && time() - $saved['at'] < COMPARACEL_FRESH) return $saved['products'];
	$response = wp_remote_get(comparacel_api() . '/api/blog/products?ids=' . rawurlencode(implode(',', $ids)), ['timeout' => 4]);
	$body = is_wp_error($response) || wp_remote_retrieve_response_code($response) !== 200 ? null : json_decode(wp_remote_retrieve_body($response), true);
	if (is_array($body['products'] ?? null)) {
		set_transient($key, ['at' => time(), 'products' => $products = comparacel_with_pair($body), 'read' => time()], WEEK_IN_SECONDS);
		return $products;
	}
	if (!is_array($saved)) return [];
	$read = $saved['read'] ?? $saved['at'];
	$products = $saved['products'];
	if (time() - $read > DAY_IN_SECONDS) $products = array_map(fn($product) => ['offer' => null] + $product, $products);
	// Wait a minute before asking again.
	set_transient($key, ['at' => time() - COMPARACEL_FRESH + MINUTE_IN_SECONDS, 'products' => $saved['products'], 'read' => $read], WEEK_IN_SECONDS);
	return $products;
}

/** The comparison address travels with the first product, so both are saved together. */
function comparacel_with_pair(array $body): array {
	if (!empty($body['comparePath']) && count($body['products']) === 2) $body['products'][0]['comparePath'] = $body['comparePath'];
	return $body['products'];
}

function comparacel_money($value): string {
	return 'R$ ' . number_format((float) $value, 2, ',', '.');
}
function comparacel_at_store(string $store): string {
	return (preg_match('/^(amazon|shopee|magalu)/i', $store) ? 'na ' : (preg_match('/^mercado/i', $store) ? 'no ' : 'em ')) . $store;
}
function comparacel_day(?string $value): string {
	$time = $value ? strtotime($value) : false;
	return $time ? wp_date('d/m/Y', $time) : '';
}
/** Site-relative paths only: the answer must not be able to send readers elsewhere. */
function comparacel_path($value): string {
	return is_string($value) && preg_match('#^/(?!/)#', $value) ? $value : '/';
}

function comparacel_offer_button(array $product): string {
	$offer = $product['offer'] ?? null;
	if (!$offer) return '<a class="cc-button is-plain" href="' . esc_url(comparacel_path($product['path'])) . '">Ver ficha completa</a>';
	$label = 'Ver oferta de ' . $product['name'] . ' na loja ' . $offer['store'] . ' por ' . comparacel_money($offer['price']);
	return sprintf(
		'<a class="cc-button offer-link" href="%s" target="_blank" rel="sponsored noopener noreferrer" data-affiliate-link="" data-product-id="%s" data-product-name="%s" data-offer-id="%s" data-merchant="%s" data-button-position="blog_article" aria-label="%s">%s</a>',
		esc_url(comparacel_path($offer['href'])), esc_attr($product['id']), esc_attr($product['name']), esc_attr($offer['id']), esc_attr($offer['store']), esc_attr($label), esc_html($offer['cta'] ?? 'Ver oferta')
	);
}

function comparacel_card(array $product): string {
	$offer = $product['offer'] ?? null;
	$path = esc_url(comparacel_path($product['path']));
	$view = $offer ? sprintf(' data-analytics-view="offer_view" data-product-id="%s" data-offer-id="%s" data-product-name="%s" data-merchant="%s" data-button-position="blog_article"', esc_attr($product['id']), esc_attr($offer['id']), esc_attr($product['name']), esc_attr($offer['store'])) : '';
	$html = '<article class="guide-product"' . $view . '><a href="' . $path . '" tabindex="-1" aria-hidden="true">';
	if (!empty($product['imageUrl'])) $html .= '<img src="' . esc_url($product['imageUrl']) . '" alt="" width="180" height="160" loading="lazy" decoding="async">';
	$html .= '</a><div><p class="p-brand">' . esc_html($product['brand'] ?? '') . '</p><a class="g-name" href="' . $path . '">' . esc_html($product['name']) . '</a><div class="g-price">';
	if ($offer) {
		$date = comparacel_day($offer['updatedAt'] ?? null);
		$html .= (!empty($offer['from']) ? '<small class="from">a partir de </small>' : '') . '<strong>' . esc_html(comparacel_money($offer['price'])) . '</strong><span>' . esc_html(comparacel_at_store($offer['store']) . (!empty($offer['pix']) ? ', à vista no Pix' : '') . ($date ? ". Preço de $date" : '')) . '</span>';
	} else $html .= '<span>Sem oferta agora</span>';
	$html .= '</div><div class="cc-actions">' . comparacel_offer_button($product);
	if ($offer) $html .= '<a class="cc-button is-plain" href="' . $path . '">Comparar preços</a>';
	return $html . '</div></div></article>';
}

function comparacel_tiles(array $products): string {
	$html = '<p class="disclosure">Análise baseada em ficha técnica e preços: não testamos estes produtos. Podemos receber comissão pelos links das lojas, sem custo extra para você.</p><div class="tiles">';
	foreach ($products as $product) {
		$html .= '<a href="' . esc_url(comparacel_path($product['path'])) . '">';
		if (!empty($product['imageUrl'])) $html .= '<img src="' . esc_url($product['imageUrl']) . '" alt="" width="140" height="120" loading="lazy" decoding="async">';
		$html .= '<strong>' . esc_html($product['shortName']) . '</strong><b' . (empty($product['offer']) ? ' class="is-off"' : '') . '>' . esc_html(!empty($product['offer']) ? comparacel_money($product['offer']['price']) : 'Sem oferta agora') . '</b></a>';
	}
	$html .= '</div>';
	if (!empty($products[0]['comparePath'])) $html .= '<a class="cc-button" href="' . esc_url(comparacel_path($products[0]['comparePath'])) . '">Comparar os dois</a>';
	return $html;
}

function comparacel_table(array $products): string {
	$count = [];
	foreach ($products as $product) foreach ($product['facts'] ?? [] as $fact) $count[$fact['label']] = ($count[$fact['label']] ?? 0) + 1;
	$labels = array_keys(array_filter($count, fn($times) => $times * 2 > count($products)));
	$html = '<div class="table-wrap" tabindex="0" role="region" aria-label="Tabela comparativa dos produtos"><table><thead><tr><th scope="col">Modelo</th><th scope="col">Preço atual</th>';
	foreach ($labels as $label) $html .= '<th scope="col">' . esc_html($label) . '</th>';
	$html .= '<th scope="col">Preço coletado em</th></tr></thead><tbody>';
	foreach ($products as $product) {
		$offer = $product['offer'] ?? null;
		$facts = array_column($product['facts'] ?? [], 'value', 'label');
		$html .= '<tr><th scope="row"><a href="' . esc_url(comparacel_path($product['path'])) . '">' . esc_html($product['shortName']) . '</a></th><td>';
		$html .= $offer ? (!empty($offer['from']) ? '<small class="from">a partir de </small>' : '') . '<strong>' . esc_html(comparacel_money($offer['price'])) . '</strong><small>' . esc_html($offer['store'] . (!empty($offer['pix']) ? ', no Pix' : '')) . '</small>' : 'Sem oferta agora';
		$html .= '</td>';
		foreach ($labels as $label) $html .= '<td>' . esc_html($facts[$label] ?? '—') . '</td>';
		$html .= '<td>' . esc_html(comparacel_day($offer['updatedAt'] ?? null) ?: '—') . '</td></tr>';
	}
	return $html . '</tbody></table></div><p class="disclosure">Especificações da ficha técnica das lojas; o traço indica um dado que não consta nela. Confirme preço, frete e versão no anúncio antes de comprar.</p>';
}

function comparacel_render($attributes): string {
	$attributes = is_array($attributes) ? $attributes : [];
	$products = comparacel_products(comparacel_ids($attributes['ids'] ?? []));
	if (!$products) return '';
	// Short names chosen by the editor, such as "Consul CRM40MB".
	$names = is_array($attributes['nomes'] ?? null) ? $attributes['nomes'] : [];
	foreach ($products as &$product) if (is_string($names[$product['id']] ?? null) && $names[$product['id']] !== '') $product['shortName'] = $names[$product['id']];
	unset($product);
	$view = $attributes['formato'] ?? 'cartao';
	$html = $view === 'tabela' ? comparacel_table($products) : ($view === 'grade' ? comparacel_tiles($products) : implode('', array_map('comparacel_card', $products)));
	return '<div class="cc-produtos is-' . esc_attr($view) . '" data-page-type="blog">' . $html . '</div>';
}

add_action('init', function () {
	wp_register_script('comparacel-produtos-editor', plugins_url('editor.js', __FILE__), ['wp-blocks', 'wp-element', 'wp-components', 'wp-block-editor', 'wp-api-fetch', 'wp-server-side-render', 'wp-url'], (string) filemtime(__DIR__ . '/editor.js'), true);
	register_block_type('comparacel/produtos', [
		'api_version' => 3,
		'title' => 'Produtos do Comparacel',
		'category' => 'widgets',
		'icon' => 'cart',
		'description' => 'Produtos do catálogo com preço e ficha atualizados.',
		'keywords' => ['oferta', 'preço', 'comparação', 'tabela'],
		'attributes' => ['ids' => ['type' => 'array', 'default' => [], 'items' => ['type' => 'string']], 'nomes' => ['type' => 'object', 'default' => (object) []], 'formato' => ['type' => 'string', 'default' => 'cartao', 'enum' => ['cartao', 'grade', 'tabela']]],
		'supports' => ['html' => false],
		'editor_script_handles' => ['comparacel-produtos-editor'],
		'render_callback' => 'comparacel_render',
	]);
});
// The same block for the classic editor: [comparacel_produtos ids="a,b" formato="tabela"]
add_shortcode('comparacel_produtos', fn($attributes) => comparacel_render(shortcode_atts(['ids' => '', 'formato' => 'cartao'], $attributes)));

add_action('rest_api_init', function () {
	register_rest_route('comparacel/v1', '/busca', [
		'methods' => 'GET',
		'permission_callback' => fn() => current_user_can('edit_posts'),
		'args' => ['q' => ['type' => 'string', 'default' => ''], 'ids' => ['type' => 'string', 'default' => '']],
		'callback' => function (WP_REST_Request $request) {
			$ids = comparacel_ids($request['ids']);
			$query = $ids ? ['ids' => implode(',', $ids)] : ['q' => mb_substr($request['q'], 0, 120), 'limit' => 12];
			$response = wp_remote_get(comparacel_api() . '/api/catalog/search?' . http_build_query($query), ['timeout' => 8]);
			$body = is_wp_error($response) ? null : json_decode(wp_remote_retrieve_body($response), true);
			if (!is_array($body['products'] ?? null)) return new WP_Error('comparacel_busca', 'O catálogo não respondeu. Tente de novo.', ['status' => 502]);
			return array_map(fn($p) => ['id' => $p['id'], 'name' => $p['name'], 'price' => $p['price'], 'imageUrl' => $p['imageUrl']], $body['products']);
		},
	]);
});
