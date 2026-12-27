<?php
defined('ABSPATH') || exit;
get_header();
$current = is_category() ? get_queried_object_id() : 0;
$title = is_search() ? 'Resultados para “' . get_search_query(false) . '”' : (is_category() ? single_cat_title('', false) : (is_archive() ? wp_strip_all_tags(get_the_archive_title()) : 'Guias de compra')); ?>
<main id="conteudo" class="wrap page b-list" data-page-type="blog">
<?php comparacel_crumbs(is_home() ? ['Guias de compra' => ''] : ['Guias de compra' => home_url('/'), $title => '']); ?>
<header class="b-top"><div><h1><?php echo esc_html($title); ?></h1><?php if (is_home()) echo '<p>Entenda as diferenças entre os produtos e escolha com mais clareza.</p>'; elseif (is_category() && category_description()) echo wp_kses_post(category_description()); ?></div>
<form class="b-search" role="search" action="<?php echo esc_url(home_url('/')); ?>"><input type="search" name="s" value="<?php echo esc_attr(get_search_query(false)); ?>" placeholder="Buscar nos guias" aria-label="Buscar nos guias" maxlength="120" required><button type="submit" aria-label="Buscar nos guias"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></button></form></header>
<nav class="b-tabs" aria-label="Filtrar guias por categoria"><a href="<?php echo esc_url(home_url('/')); ?>"<?php echo is_home() ? ' aria-current="page"' : ''; ?>>Todos</a><?php foreach (get_categories() as $category) echo '<a href="' . esc_url(get_category_link($category)) . '"' . ($current === $category->term_id ? ' aria-current="page"' : '') . '>' . esc_html($category->name) . '</a>'; ?></nav>
<?php if (have_posts()) {
	$front = is_home() && !is_paged();
	if ($front) {
		echo '<section class="b-front" aria-label="Guias mais recentes">';
		the_post();
		comparacel_post_card('is-lead', 'h2');
		echo '<div class="b-side">';
		for ($n = 0; $n < 3 && have_posts(); $n++) { the_post(); comparacel_post_card('is-side', 'h2'); }
		echo '</div></section>';
	}
	if (have_posts()) {
		echo '<section id="artigos" aria-label="Guias">' . ($front ? '<h2 class="b-more">Mais guias</h2>' : '') . '<div class="b-grid">';
		while (have_posts()) { the_post(); comparacel_post_card('', $front ? 'h3' : 'h2'); }
		echo '</div></section>';
	}
	the_posts_pagination(['prev_text' => 'Anterior', 'next_text' => 'Próxima', 'screen_reader_text' => 'Paginação dos guias', 'aria_label' => 'Paginação dos guias']);
} else echo '<div class="empty"><h2>Nenhum guia encontrado</h2><p>Tente outra palavra ou veja todos os guias.</p><a class="cc-button" href="' . esc_url(home_url('/')) . '">Ver todos os guias</a></div>'; ?>
<p class="disclosure"><a href="<?php echo esc_url(home_url('/sobre')); ?>">Como produzimos os guias e quais são os critérios editoriais</a></p></main>
<?php get_footer();
