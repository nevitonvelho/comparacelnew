<?php defined('ABSPATH') || exit; ?><!doctype html>
<html <?php language_attributes(); ?>><head>
<meta charset="<?php bloginfo('charset'); ?>"><meta name="viewport" content="width=device-width, initial-scale=1">
<?php wp_head(); ?>
</head><body <?php body_class(); ?>><?php wp_body_open(); ?><a class="skip-link" href="#conteudo">Pular para o conteúdo</a>
<header id="topo" class="site-header">
<div class="wrap h-main">
<details class="cc-menu"><summary class="h-menu" aria-label="Abrir menu"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></summary>
<nav aria-label="Menu"><h2>Categorias</h2><?php foreach (COMPARACEL_CATEGORIES as $name => $slug) echo '<a href="/' . esc_attr($slug) . '">' . esc_html($name) . '</a>'; ?><a href="/catalogo">Todas as categorias</a><h2>Descobrir</h2><a href="/comparar">Comparar produtos</a><a href="/comunidade">Mais comparados</a><a href="/mais-acessados">50 mais acessados</a><a href="/blog">Guias de compra</a><a href="/marcas">Marcas</a><a href="/grupo">Grupo de ofertas no WhatsApp</a></nav></details>
<a href="/" class="h-logo" aria-label="Comparacel, início"><img src="/brand/comparacel-horizontal-claro.svg" width="437" height="128" alt="Comparacel"></a>
<form action="/catalogo" class="h-search" role="search"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input type="search" name="q" placeholder="Qual produto você quer comparar?" aria-label="Busque produtos, marcas ou modelos" maxlength="200" required><button type="submit" class="cc-button">Buscar</button></form>
<div class="h-actions"><a class="h-action" href="/comparar"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4"/></svg><span class="h-label">Comparar</span></a><a class="h-action" href="/minha-conta"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg><span class="h-label">Minha conta</span></a></div>
</div>
<div class="h-band"><nav class="wrap h-nav" aria-label="Categorias"><?php foreach (COMPARACEL_CATEGORIES as $name => $slug) echo '<a href="/' . esc_attr($slug) . '">' . esc_html($name) . '</a>'; ?><a class="h-all" href="/catalogo">Ver tudo</a></nav></div>
</header>
