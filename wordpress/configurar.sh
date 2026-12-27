#!/bin/sh
# Settings of the blog, the same on the local copy and in production. Safe to run again.
set -eu
wp language core install pt_BR --activate
wp plugin is-installed wordpress-seo || wp plugin install wordpress-seo
wp plugin activate wordpress-seo comparacel-produtos
wp language plugin install wordpress-seo pt_BR
wp theme activate comparacel
wp option update blogname 'Blog ComparaCel'
wp option update blogdescription 'Guias de compra e comparativos'
wp option update timezone_string America/Sao_Paulo
wp option update date_format d/m/Y
wp option update posts_per_page 13
wp option update users_can_register 0
wp option update default_comment_status closed
wp option update default_ping_status closed
wp option update category_base categoria
wp option update permalink_structure '/%postname%'
wp eval '
$titles = get_option("wpseo_titles", []);
$titles["title-home-wpseo"] = "Blog ComparaCel — escolha com mais clareza";
$titles["metadesc-home-wpseo"] = "Guias de compra e comparativos para entender as diferenças entre produtos e escolher com mais clareza.";
$titles["title-post"] = "%%title%% | Blog ComparaCel";
$titles["title-page"] = "%%title%% | Comparacel";
$titles["title-tax-category"] = "%%term_title%%: guias de compra %%page%% | Blog ComparaCel";
$titles["disable-author"] = true; $titles["disable-date"] = true; $titles["disable-attachment"] = true;
$titles["noindex-tax-post_tag"] = true; $titles["noindex-tax-post_format"] = true;
$titles["company_or_person"] = "company"; $titles["company_name"] = "Comparacel"; $titles["website_name"] = "Blog ComparaCel";
update_option("wpseo_titles", $titles);
$seo = get_option("wpseo", []); $seo["tracking"] = false; $seo["enable_xml_sitemap"] = true; update_option("wpseo", $seo);
'
wp rewrite flush
