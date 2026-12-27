<?php
defined('ABSPATH') || exit;
get_header(); ?>
<main id="conteudo" class="wrap page b-list" data-page-type="blog">
<?php comparacel_crumbs(['Guias de compra' => home_url('/'), 'Web Stories' => '']); ?>
<header class="b-top"><div><h1>Web Stories</h1><p>Dicas rápidas e visuais para escolher e comparar produtos.</p></div></header>
<?php comparacel_tabs();
if (have_posts()) {
	echo '<div class="b-stories">';
	while (have_posts()) { the_post(); ?>
	<article class="b-story"><?php the_post_thumbnail('web-stories-poster-portrait', ['alt' => '', 'loading' => $wp_query->current_post < 4 ? 'eager' : 'lazy', 'sizes' => '(min-width:1000px) 300px, (min-width:640px) 33vw, 50vw']); ?><h2><a href="<?php the_permalink(); ?>"><?php the_title(); ?></a></h2></article>
	<?php }
	echo '</div>';
	the_posts_pagination(['prev_text' => 'Anterior', 'next_text' => 'Próxima', 'screen_reader_text' => 'Paginação das stories', 'aria_label' => 'Paginação das stories']);
} else echo '<div class="empty"><h2>Nenhuma story publicada ainda</h2><p>Enquanto isso, veja os guias de compra.</p><a class="cc-button" href="' . esc_url(home_url('/')) . '">Ver os guias</a></div>'; ?>
<p class="disclosure"><a href="/stories">Ver as Web Stories anteriores</a></p></main>
<?php get_footer();
