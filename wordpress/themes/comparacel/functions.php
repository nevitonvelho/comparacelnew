<?php
defined('ABSPATH') || exit;

const COMPARACEL_CATEGORIES = ['Geladeiras' => 'geladeiras', 'Fogões' => 'fogoes', 'Máquinas de lavar' => 'maquinas-de-lavar', 'Ar-condicionado' => 'ar-condicionado', 'Micro-ondas' => 'micro-ondas', 'TVs' => 'televisoes', 'Celulares' => 'celulares', 'Notebooks' => 'notebooks', 'Fones' => 'fones-de-ouvido', 'Cafeteiras' => 'cafeteiras'];

add_action('after_setup_theme', function () {
	add_theme_support('title-tag');
	add_theme_support('post-thumbnails');
	add_theme_support('automatic-feed-links');
	add_theme_support('responsive-embeds');
	add_theme_support('align-wide');
	add_theme_support('html5', ['search-form', 'comment-form', 'comment-list', 'gallery', 'caption', 'style', 'script']);
	add_theme_support('editor-styles');
	add_editor_style(['assets/site.css', 'theme.css']);
	add_image_size('comparacel-capa', 1100, 620, true);
	add_image_size('comparacel-cartao', 640, 380, true);
});

add_action('wp_enqueue_scripts', function () {
	$file = fn(string $name) => [get_theme_file_uri($name), (string) @filemtime(get_theme_file_path($name))];
	[$site, $v1] = $file('assets/site.css');
	[$theme, $v2] = $file('theme.css');
	[$script, $v3] = $file('assets/analytics.js');
	wp_enqueue_style('comparacel-site', $site, [], $v1);
	wp_enqueue_style('comparacel-theme', $theme, ['comparacel-site'], $v2);
	// The site's own measurement: it also confirms the click before the store opens.
	wp_enqueue_script('comparacel-analytics', $script, [], $v3, ['in_footer' => true, 'strategy' => 'defer']);
	if (is_singular('post')) {
		[$guide, $v4] = $file('theme.js');
		wp_enqueue_script('comparacel-guide', $guide, [], $v4, ['in_footer' => true, 'strategy' => 'defer']);
	}
	if (is_singular() && comments_open() && get_option('thread_comments')) wp_enqueue_script('comment-reply');
});

/** Tag Manager and AdSense, only where wp-config.php sets them: never on a test copy or for whoever is editing. */
function comparacel_gtm(): string {
	return defined('COMPARACEL_GTM') && preg_match('/^GTM-[A-Z0-9]+$/', COMPARACEL_GTM) && !current_user_can('edit_posts') ? COMPARACEL_GTM : '';
}
add_action('wp_head', function () {
	if ($id = comparacel_gtm()) echo '<script id="google-tag-manager">(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({"gtm.start":new Date().getTime(),event:"gtm.js"});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src="https://www.googletagmanager.com/gtm.js?id="+i;f.parentNode.insertBefore(j,f);})(window,document,"script","dataLayer",' . wp_json_encode($id) . ');</script>' . "\n";
	if (defined('COMPARACEL_ADSENSE') && preg_match('/^ca-pub-\d+$/', COMPARACEL_ADSENSE) && !current_user_can('edit_posts')) echo '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' . esc_attr(COMPARACEL_ADSENSE) . '" crossorigin="anonymous"></script>' . "\n";
	echo '<link rel="icon" href="/brand/comparacel-simbolo.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/brand/comparacel-apple-180.png"><meta name="theme-color" content="#173B67">' . "\n";
	echo '<link rel="preload" href="/brand/inter-ui.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/brand/manrope-ui.woff2" as="font" type="font/woff2" crossorigin>' . "\n";
}, 1);
add_action('wp_body_open', function () {
	if ($id = comparacel_gtm()) echo '<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=' . esc_attr($id) . '" height="0" width="0" style="display:none;visibility:hidden" title="Google Tag Manager"></iframe></noscript>';
});

/** Every section title gets an address, used by "Neste guia". */
function comparacel_sections(string $html): array {
	$items = [];
	$html = preg_replace_callback('#<h2\b([^>]*)>(.*?)</h2>#is', function ($match) use (&$items) {
		$title = trim(wp_strip_all_tags($match[2]));
		if ($title === '') return $match[0];
		if (preg_match('/\bid="([^"]+)"/', $match[1], $found)) $id = $found[1];
		else {
			$id = sanitize_title($title) ?: 'secao';
			for ($base = $id, $n = 2; isset($items[$id]); $n++) $id = "$base-$n";
			$match[1] .= ' id="' . esc_attr($id) . '"';
		}
		$items[$id] = $title;
		return '<h2' . $match[1] . '>' . $match[2] . '</h2>';
	}, $html) ?? $html;
	return [$html, $items];
}

function comparacel_crumbs(array $items): void {
	echo '<nav class="crumbs" aria-label="Caminho da página"><ol><li><a href="/">Início</a></li>';
	foreach ($items as $label => $url) echo '<li>' . ($url ? '<a href="' . esc_url($url) . '">' . esc_html($label) . '</a>' : '<span aria-current="page">' . esc_html($label) . '</span>') . '</li>';
	echo '</ol></nav>';
}

/** "26 dez 2026": short enough for a card, no doubt between day and month. */
function comparacel_date(string $which = 'date'): string {
	$time = $which === 'modified' ? get_post_datetime(null, 'modified') : get_post_datetime();
	return $time ? '<time datetime="' . esc_attr($time->format('c')) . '">' . esc_html(wp_date('j M Y', $time->getTimestamp())) . '</time>' : '';
}

function comparacel_minutes(): int {
	return max(1, (int) round(count(preg_split('/\s+/u', trim(wp_strip_all_tags(strip_shortcodes(get_the_content()))), -1, PREG_SPLIT_NO_EMPTY)) / 200));
}

function comparacel_tabs(): void {
	$current = is_category() ? get_queried_object_id() : 0;
	$tab = fn(string $url, string $label, bool $on) => '<a href="' . esc_url($url) . '"' . ($on ? ' aria-current="page"' : '') . '>' . esc_html($label) . '</a>';
	echo '<nav class="b-tabs" aria-label="Seções do blog">' . $tab(home_url('/'), 'Todos', is_home());
	foreach (get_categories() as $category) echo $tab(get_category_link($category), $category->name, $current === $category->term_id);
	// Only once there is a story to show.
	if (post_type_exists('web-story') && wp_count_posts('web-story')->publish > 0) echo $tab(get_post_type_archive_link('web-story'), 'Web Stories', is_post_type_archive('web-story'));
	echo '</nav>';
}
add_action('pre_get_posts', function ($query) {
	if (!is_admin() && $query->is_main_query() && $query->is_post_type_archive('web-story')) $query->set('posts_per_page', 12);
});

/** $kind: "" for the grid, "is-lead" for the newest guide, "is-side" for the short list beside it. */
function comparacel_post_card(string $kind = '', string $tag = 'h3'): void {
	$category = get_the_category()[0] ?? null;
	$lead = $kind === 'is-lead'; ?>
	<article class="b-card <?php echo esc_attr($kind); ?>"><a class="b-cover" href="<?php the_permalink(); ?>" tabindex="-1" aria-hidden="true"><?php the_post_thumbnail($lead ? 'comparacel-capa' : 'comparacel-cartao', ['alt' => '', 'loading' => $lead ? 'eager' : 'lazy', 'sizes' => $lead ? '(min-width:1000px) 760px, 100vw' : ($kind ? '160px' : '(min-width:1000px) 400px, (min-width:640px) 50vw, 100vw')] + ($lead ? ['fetchpriority' => 'high'] : [])); ?></a>
	<div class="b-text"><?php if ($category) echo '<p class="b-cat">' . esc_html($category->name) . '</p>'; ?>
	<<?php echo tag_escape($tag); ?> class="b-title"><a href="<?php the_permalink(); ?>"><?php the_title(); ?></a></<?php echo tag_escape($tag); ?>>
	<?php if ($kind !== 'is-side') echo '<p class="b-sum">' . esc_html(get_the_excerpt()) . '</p>'; ?>
	<p class="b-meta"><?php echo comparacel_date(); // phpcs:ignore -- escaped inside ?><span><?php echo comparacel_minutes(); ?> min de leitura</span></p></div></article>
<?php }
add_filter('excerpt_length', fn() => 28);
add_filter('excerpt_more', fn() => '…');
