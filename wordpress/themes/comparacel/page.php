<?php
defined('ABSPATH') || exit;
get_header();
the_post(); ?>
<main id="conteudo" class="wrap page" data-page-type="blog"><?php comparacel_crumbs(['Guias de compra' => home_url('/'), get_the_title() => '']); ?>
<header class="page-head"><h1><?php the_title(); ?></h1></header><article class="prose"><?php the_content(); ?></article></main>
<?php get_footer();
