<?php
defined('ABSPATH') || exit;
get_header();
the_post();
$category = get_the_category()[0] ?? null;
[$content, $sections] = comparacel_sections(apply_filters('the_content', get_the_content()));
$bio = get_the_author_meta('description'); ?>
<main id="conteudo" class="wrap page article" data-page-type="blog">
<?php comparacel_crumbs(['Guias de compra' => home_url('/')] + ($category ? [$category->name => get_category_link($category)] : [])); ?>
<header class="page-head"><h1><?php the_title(); ?></h1><?php if (has_excerpt()) echo '<p>' . esc_html(get_the_excerpt()) . '</p>'; ?>
<p class="post-meta">Por <?php the_author(); ?>. Publicado em <time datetime="<?php echo esc_attr(get_the_date('c')); ?>"><?php echo esc_html(get_the_date('d/m/Y')); ?></time>.<?php if (get_the_modified_date('Ymd') > get_the_date('Ymd')) : ?> Atualizado em <time datetime="<?php echo esc_attr(get_the_modified_date('c')); ?>"><?php echo esc_html(get_the_modified_date('d/m/Y')); ?></time>.<?php endif; ?></p>
<button type="button" class="cc-button is-plain cc-share" onclick="const b=this,d={title:document.title,url:location.href.split('#')[0]};(navigator.share?navigator.share(d):navigator.clipboard.writeText(d.url).then(()=>{b.textContent='Link copiado!'})).catch(()=>{})">Compartilhar</button></header>
<?php the_post_thumbnail('comparacel-capa', ['class' => 'cover', 'loading' => 'eager', 'fetchpriority' => 'high', 'sizes' => '(min-width:1312px) 1248px, 100vw']); ?>
<div class="article-in"><aside><?php if ($sections) { echo '<nav class="toc" aria-label="Neste guia"><h2>Neste guia</h2><ol>'; foreach ($sections as $id => $title) echo '<li><a href="#' . esc_attr($id) . '">' . esc_html($title) . '</a></li>'; echo '</ol></nav>'; } ?></aside>
<article class="prose"><?php echo $content; // phpcs:ignore -- already filtered by the_content ?>
<?php wp_link_pages(); ?>
<section class="author"><h2>Sobre quem escreve</h2><p><strong><?php the_author(); ?></strong></p><?php if ($bio) echo '<p>' . esc_html($bio) . '</p>'; ?><a href="<?php echo esc_url(home_url('/sobre')); ?>">Conheça nossos critérios editoriais</a></section></article></div>
<?php
if (comments_open() || get_comments_number()) comments_template();
// Guides of the same subject first; newer guides of other subjects fill the remaining places.
$options = ['post_type' => 'post', 'posts_per_page' => 3, 'ignore_sticky_posts' => true, 'no_found_rows' => true];
$related = $category ? get_posts($options + ['category__in' => [$category->term_id], 'post__not_in' => [get_the_ID()]]) : [];
if (count($related) < 3) $related = array_merge($related, get_posts(['posts_per_page' => 3 - count($related), 'post__not_in' => array_merge([get_the_ID()], wp_list_pluck($related, 'ID'))] + $options));
if ($related) {
	echo '<section class="block"><h2>Leia também</h2><div class="posts">';
	foreach ($related as $post) { setup_postdata($post); comparacel_post_card(); }
	wp_reset_postdata();
	echo '</div></section>';
} ?></main>
<?php get_footer();
