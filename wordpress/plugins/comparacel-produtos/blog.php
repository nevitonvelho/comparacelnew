<?php
/** How WordPress lives under comparacel.com.br/blog: addresses, the site around it and access. */
defined('ABSPATH') || exit;

// The blog home has always been /blog. The site used to send /blog/ there, so the opposite redirect would loop.
add_filter('home_url', fn($url, $path) => $path === '/' || $path === '' ? untrailingslashit($url) : $url, 10, 2);
add_filter('redirect_canonical', fn($target, $asked) => rtrim((string) wp_parse_url($asked, PHP_URL_PATH), '/') === (string) wp_parse_url(home_url('/'), PHP_URL_PATH) && untrailingslashit(strtok($target, '?')) === home_url('/') ? false : $target, 10, 2);

// Addresses of the previous blog.
add_action('template_redirect', function () {
	$page = filter_input(INPUT_GET, 'pagina', FILTER_VALIDATE_INT) ?: 1;
	$name = isset($_GET['categoria']) && is_string($_GET['categoria']) ? sanitize_text_field(wp_unslash($_GET['categoria'])) : '';
	if (!is_home() || ($name === '' && !isset($_GET['pagina']))) return;
	$category = $name === '' ? null : get_term_by('name', $name, 'category');
	$url = $category ? get_category_link($category) : home_url('/');
	wp_safe_redirect($page > 1 ? "$url/page/$page" : $url, 301);
	exit;
});

// Smaller attack surface: no XML-RPC, no user list for visitors, no version number.
add_filter('xmlrpc_enabled', '__return_false');
add_filter('rest_endpoints', function ($endpoints) {
	if (!is_user_logged_in()) unset($endpoints['/wp/v2/users'], $endpoints['/wp/v2/users/(?P<id>[\d]+)']);
	return $endpoints;
});
add_action('template_redirect', function () {
	if (is_author() || isset($_GET['author'])) { wp_safe_redirect(home_url('/sobre'), 301); exit; }
}, 1);
add_filter('wp_sitemaps_add_provider', fn($provider, $name) => $name === 'users' ? false : $provider, 10, 2);
remove_action('wp_head', 'wp_generator');
remove_action('wp_head', 'rsd_link');
add_filter('login_errors', fn() => 'Usuário ou senha incorretos.');

// Store links typed in an article are affiliate links: search engines must not follow them.
add_filter('the_content', function ($html) {
	$tags = new WP_HTML_Tag_Processor($html);
	while ($tags->next_tag('a')) {
		$host = strtolower((string) wp_parse_url((string) $tags->get_attribute('href'), PHP_URL_HOST));
		if (preg_match('/(^|\.)(amazon\.[a-z.]+|amzn\.(to|com)|a\.co|mercadolivre\.com(\.br)?|mercadolibre\.com|meli\.la|shopee\.com(\.br)?|shope\.ee)$/', $host)) $tags->set_attribute('rel', 'sponsored nofollow noopener noreferrer');
	}
	return $tags->get_updated_html();
}, 20);
