# Blog em WordPress (`comparacel.com.br/blog`)

- `themes/comparacel`: tema com o visual do site. `assets/` e `footer.php` são gerados por `node scripts/build-wordpress.mjs https://comparacel.com.br/sobre`; rode de novo quando o CSS ou o rodapé do site mudar.
- `plugins/comparacel-produtos`: bloco "Produtos do Comparacel" (cartão, grade ou tabela). Preço e ficha vêm de `/api/blog/products` e são guardados por 15 minutos; sem resposta, o artigo continua no ar e preços com mais de um dia são omitidos. `blog.php` cuida dos endereços e da segurança.
- `configurar.sh`: configurações do WordPress e do Yoast, iguais aqui e em produção.
- `importar.php`: traz os artigos do blog anterior. Entrada gerada por `scripts/export-blog-wordpress.mjs`.
- `nginx-blog.conf`: regras de `/blog` incluídas no site.

## Cópia local

`docker compose -f wordpress/docker-compose.yml up -d` e abra `http://127.0.0.1:8099/blog`. O site precisa responder em `http://127.0.0.1:4602`, ou defina `SITE`.

Em produção, `wp-config.php` define `COMPARACEL_GTM` e `COMPARACEL_ADSENSE`. Sem eles, nada é medido.
