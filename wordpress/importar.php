<?php
/**
 * wp eval-file importar.php artigos.json capas/ [sobre.html]
 * Brings the articles of the previous blog with their addresses, dates, covers and schedule.
 * Running it again skips what was already imported and adds the covers still missing.
 */
if (!defined('WP_CLI')) exit(1);
global $wpdb;
require_once ABSPATH . 'wp-admin/includes/image.php';
require_once ABSPATH . 'wp-admin/includes/file.php';
require_once ABSPATH . 'wp-admin/includes/media.php';
$posts = json_decode(file_get_contents($args[0]), true, 512, JSON_THROW_ON_ERROR);
kses_remove_filters();
$done = $skipped = 0;
$cover = function (int $id, array $post) use ($args): void {
	if (!$post['cover'] || has_post_thumbnail($id)) return;
	$copy = wp_tempnam($post['cover']);
	if (!copy(rtrim($args[1], '/') . '/' . $post['cover'], $copy)) WP_CLI::error("Capa de {$post['slug']} não encontrada.");
	$image = media_handle_sideload(['name' => $post['cover'], 'tmp_name' => $copy], $id, $post['title']);
	if (is_wp_error($image)) WP_CLI::error("Capa de {$post['slug']}: " . $image->get_error_message());
	update_post_meta($image, '_wp_attachment_image_alt', $post['coverAlt']);
	set_post_thumbnail($id, $image);
};
foreach ($posts as $post) {
	if ($existing = get_page_by_path($post['slug'], OBJECT, 'post')) { $cover($existing->ID, $post); $skipped++; continue; }
	$author = get_users(['search' => $post['author'], 'search_columns' => ['display_name'], 'number' => 1])[0] ?? null;
	if (!$author) WP_CLI::error("Crie antes o usuário com o nome {$post['author']}.");
	if ($post['authorBio'] && !get_the_author_meta('description', $author->ID)) wp_update_user(['ID' => $author->ID, 'description' => $post['authorBio']]);
	$term = term_exists($post['category'], 'category') ?: wp_insert_term($post['category'], 'category');
	if (is_wp_error($term)) WP_CLI::error($term);
	$at = strtotime($post['publishAt'] ?: $post['updatedAt']);
	$status = $post['status'] === 'draft' || !$post['reviewed'] ? 'draft' : ($at > time() ? 'future' : 'publish');
	$id = wp_insert_post(wp_slash([
		'post_type' => 'post', 'post_name' => $post['slug'], 'post_title' => $post['title'], 'post_excerpt' => $post['description'], 'post_content' => $post['content'],
		'post_status' => $status, 'post_author' => $author->ID, 'post_category' => [(int) $term['term_id']], 'comment_status' => 'closed', 'ping_status' => 'closed',
		'post_date_gmt' => gmdate('Y-m-d H:i:s', $at), 'post_date' => wp_date('Y-m-d H:i:s', $at),
		'meta_input' => ['_yoast_wpseo_title' => $post['seoTitle'], '_yoast_wpseo_metadesc' => $post['description']],
	]), true);
	if (is_wp_error($id)) WP_CLI::error($id);
	$cover($id, $post);
	// WordPress stamps "now" as the last change: keep the real one.
	if ($status === 'publish') {
		$changed = max($at, strtotime($post['updatedAt']));
		$wpdb->update($wpdb->posts, ['post_modified_gmt' => gmdate('Y-m-d H:i:s', $changed), 'post_modified' => wp_date('Y-m-d H:i:s', $changed)], ['ID' => $id]);
		clean_post_cache($id);
	}
	$done++;
}
if (isset($args[2]) && !get_page_by_path('sobre')) {
	$html = preg_replace(['#^<article[^>]*>|</article>$#', '#<h2>(.*?)</h2>#', '#<p>(.*?)</p>#s'], ['', "<!-- wp:heading -->\n<h2 class=\"wp-block-heading\">$1</h2>\n<!-- /wp:heading -->\n\n", "<!-- wp:paragraph -->\n<p>$1</p>\n<!-- /wp:paragraph -->\n\n"], trim(file_get_contents($args[2])));
	wp_insert_post(wp_slash(['post_type' => 'page', 'post_name' => 'sobre', 'post_title' => 'Informação para uma escolha mais consciente', 'post_content' => $html, 'post_status' => 'publish', 'comment_status' => 'closed',
		'meta_input' => ['_yoast_wpseo_title' => 'Sobre o blog e critérios editoriais | Comparacel', '_yoast_wpseo_metadesc' => 'Como o Blog ComparaCel produz e revisa guias de compra e comparativos.']]));
}
WP_CLI::success("$done importados, $skipped já existiam.");
