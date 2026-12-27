<?php
defined('ABSPATH') || exit;
get_header();
the_post();
$category = get_the_category()[0] ?? null;
[$content, $sections] = comparacel_sections(apply_filters('the_content', get_the_content()));
$bio = get_the_author_meta('description'); ?>
<main id="conteudo" class="b-article" data-page-type="blog">
<header class="b-hero"><div class="wrap">
<div class="b-intro"><?php comparacel_crumbs(['Guias de compra' => home_url('/')] + ($category ? [$category->name => get_category_link($category)] : [])); ?>
<h1><?php the_title(); ?></h1><?php if (has_excerpt()) echo '<p class="b-stand">' . esc_html(get_the_excerpt()) . '</p>'; ?>
<p class="b-meta"><span>Por <?php the_author(); ?></span><span><?php echo comparacel_date(); // phpcs:ignore -- escaped inside ?></span><?php if (get_the_modified_date('Ymd') > get_the_date('Ymd')) echo '<span>Atualizado em ' . comparacel_date('modified') . '</span>'; // phpcs:ignore ?><span><?php echo comparacel_minutes(); ?> min de leitura</span></p>
<button type="button" class="b-share" onclick="const b=this.querySelector('span'),d={title:document.title,url:location.href.split('#')[0]};(navigator.share?navigator.share(d):navigator.clipboard.writeText(d.url).then(()=>{b.textContent='Link copiado!'})).catch(()=>{})"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg><span aria-live="polite">Compartilhar</span></button></div>
<?php the_post_thumbnail('comparacel-capa', ['class' => 'b-photo', 'loading' => 'eager', 'fetchpriority' => 'high', 'sizes' => '(min-width:1000px) 500px, 100vw']); ?>
</div></header>
<div class="wrap b-body"><aside><?php if (count($sections) > 1) { echo '<details class="b-toc" open><summary>Neste guia</summary><nav aria-label="Neste guia"><ol>'; foreach ($sections as $id => $title) echo '<li><a href="#' . esc_attr($id) . '">' . esc_html($title) . '</a></li>'; echo '</ol></nav></details>'; } ?></aside>
<article class="prose"><?php echo $content; // phpcs:ignore -- already filtered by the_content ?>
<?php wp_link_pages(); ?>
<section class="b-author"><h2>Sobre quem escreve</h2><p><strong><?php the_author(); ?></strong></p><?php if ($bio) echo '<p>' . esc_html($bio) . '</p>'; ?><p><a href="<?php echo esc_url(home_url('/sobre')); ?>">Conheça nossos critérios editoriais</a></p></section></article></div>
<?php
if (comments_open() || get_comments_number()) { echo '<div class="wrap">'; comments_template(); echo '</div>'; }
// Guides of the same subject first; newer guides of other subjects fill the remaining places.
$options = ['post_type' => 'post', 'posts_per_page' => 3, 'ignore_sticky_posts' => true, 'no_found_rows' => true];
$related = $category ? get_posts($options + ['category__in' => [$category->term_id], 'post__not_in' => [get_the_ID()]]) : [];
if (count($related) < 3) $related = array_merge($related, get_posts(['posts_per_page' => 3 - count($related), 'post__not_in' => array_merge([get_the_ID()], wp_list_pluck($related, 'ID'))] + $options));
if ($related) {
	echo '<section class="b-related"><div class="wrap"><h2>Leia também</h2><div class="b-grid">';
	foreach ($related as $post) { setup_postdata($post); comparacel_post_card(); }
	wp_reset_postdata();
	echo '</div></div></section>';
} ?></main>
<?php get_footer();
