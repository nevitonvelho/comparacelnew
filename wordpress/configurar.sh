#!/bin/sh
# Settings of the blog, the same on the local copy and in production. Safe to run again.
set -eu
wp language core install pt_BR --activate
wp plugin is-installed wordpress-seo || wp plugin install wordpress-seo
wp plugin is-installed web-stories || wp plugin install web-stories
wp plugin activate wordpress-seo web-stories comparacel-produtos
wp language plugin install wordpress-seo pt_BR
wp language plugin install web-stories pt_BR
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
$titles["title-web-story"] = "%%title%% | Comparacel";
$titles["title-ptarchive-web-story"] = "Web Stories: dicas para escolher e comparar %%page%% | Blog ComparaCel";
$titles["metadesc-ptarchive-web-story"] = "Dicas rápidas e visuais para escolher e comparar produtos.";
$titles["disable-author"] = true; $titles["disable-date"] = true; $titles["disable-attachment"] = true;
$titles["noindex-tax-post_tag"] = true; $titles["noindex-tax-post_format"] = true;
$titles["company_or_person"] = "company"; $titles["company_name"] = "Comparacel"; $titles["website_name"] = "Blog ComparaCel";
update_option("wpseo_titles", $titles);
$seo = get_option("wpseo", []); $seo["tracking"] = false; $seo["enable_xml_sitemap"] = true; update_option("wpseo", $seo);
'
# Web Stories: the brand's logo and colors, ready in the editor. What was changed there later is kept.
if [ -z "$(wp option get web_stories_active_publisher_logo 2>/dev/null | grep -v '^0$')" ]; then
  logo=$(wp media import https://comparacel.com.br/brand/comparacel-apple-180.png --title='Comparacel' --alt='Comparacel' --porcelain)
  wp option update web_stories_active_publisher_logo "$logo"
  wp option update web_stories_publisher_logos "[$logo]" --format=json
fi
wp option get web_stories_style_presets >/dev/null 2>&1 || wp option update web_stories_style_presets --format=json '{"colors":[{"color":{"r":23,"g":59,"b":103}},{"color":{"r":31,"g":107,"b":224}},{"color":{"r":91,"g":155,"b":255}},{"color":{"r":18,"g":185,"b":129}},{"color":{"r":15,"g":27,"b":45}},{"color":{"r":243,"g":246,"b":251}},{"color":{"r":255,"g":255,"b":255}}],"textStyles":[]}'
wp rewrite flush
