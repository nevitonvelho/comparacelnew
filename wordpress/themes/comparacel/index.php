<?php
defined('ABSPATH') || exit;
get_header();
$current = is_category() ? get_queried_object_id() : 0;
$title = is_search() ? 'Resultados para “' . get_search_query(false) . '”' : (is_category() ? single_cat_title('', false) : (is_archive() ? wp_strip_all_tags(get_the_archive_title()) : 'Guias de compra')); ?>
<main id="conteudo" class="wrap page" data-page-type="blog">
<?php comparacel_crumbs(is_home() ? ['Guias de compra' => ''] : ['Guias de compra' => home_url('/'), $title => '']); ?>
<header class="page-head"><h1><?php echo esc_html($title); ?></h1><?php if (is_home()) echo '<p>Guias de compra e comparativos para entender as diferenças entre produtos e escolher com mais clareza.</p>'; elseif (is_category() && category_description()) echo wp_kses_post(category_description()); ?></header>
<form class="cc-search" role="search" action="<?php echo esc_url(home_url('/')); ?>"><input type="search" name="s" value="<?php echo esc_attr(get_search_query(false)); ?>" placeholder="Buscar nos guias" aria-label="Buscar artigos" maxlength="120" required><button type="submit" class="cc-button">Buscar</button></form>
<nav class="chips" aria-label="Filtrar artigos por categoria"><a href="<?php echo esc_url(home_url('/')); ?>"<?php echo is_home() ? ' aria-current="page"' : ''; ?>>Todos</a><?php foreach (get_categories() as $category) echo '<a href="' . esc_url(get_category_link($category)) . '"' . ($current === $category->term_id ? ' aria-current="page"' : '') . '>' . esc_html($category->name) . '</a>'; ?></nav>
<?php if (have_posts()) {
	if (is_home() && !is_paged()) { the_post(); comparacel_post_card(true); }
	echo '<section id="artigos" class="posts" aria-label="Artigos">';
	while (have_posts()) { the_post(); comparacel_post_card(); }
	echo '</section>';
	the_posts_pagination(['prev_text' => 'Anterior', 'next_text' => 'Próxima', 'screen_reader_text' => 'Paginação dos artigos', 'aria_label' => 'Paginação dos artigos']);
} else echo '<div class="empty"><h2>Nenhum artigo encontrado</h2><p>Tente outra palavra ou veja todos os guias.</p></div>'; ?>
<p class="disclosure"><a href="<?php echo esc_url(home_url('/sobre')); ?>">Como produzimos os guias e quais são os critérios editoriais</a></p></main>
<?php get_footer();
