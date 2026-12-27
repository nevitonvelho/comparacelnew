# Blog em WordPress (`comparacel.com.br/blog`)

- `themes/comparacel`: tema com o visual do site. `assets/` e `footer.php` são gerados por `node scripts/build-wordpress.mjs https://comparacel.com.br/sobre`; rode de novo quando o CSS ou o rodapé do site mudar.
- `plugins/comparacel-produtos`: bloco "Produtos do Comparacel" (cartão, grade ou tabela). Preço e ficha vêm de `/api/blog/products` e são guardados por 15 minutos; sem resposta, o artigo continua no ar e preços com mais de um dia são omitidos. `blog.php` cuida dos endereços e da segurança.
- `configurar.sh`: configurações do WordPress, do Yoast e do plugin Web Stories (logo e cores da marca), iguais aqui e em produção.
- Web Stories: criadas em **Stories** no WordPress, com lista em `/blog/web-stories` (`archive-web-story.php`). As feitas antes no painel continuam em `/stories`.
- `importar.php`: traz os artigos do blog anterior. Entrada gerada por `scripts/export-blog-wordpress.mjs`.
- `nginx-blog.conf`: regras de `/blog` incluídas no site.

## Cópia local

`docker compose -f wordpress/docker-compose.yml up -d` e abra `http://127.0.0.1:8099/blog`. O site precisa responder em `http://127.0.0.1:4602`, ou defina `SITE`.

Em produção, `wp-config.php` define `COMPARACEL_GTM` e `COMPARACEL_ADSENSE`. Sem eles, nada é medido.

## Servidor

- Arquivos em `/var/www/comparacel-blog/blog`, usuário `blogwp`, PHP em `/run/php/comparacel-blog.sock`, banco `comparacel_blog`. Tema e plugin pertencem ao root e só mudam por cópia deste diretório.
- `comparacel-blog-wp <comando>` roda o WP-CLI. Agenda a cada 5 minutos (`comparacel-blog-cron.timer`); `WP_CRON` pelas visitas está desligado.
- Cópia semanal em `/var/backups/comparacel-blog` (2 cópias, no mesmo servidor): `comparacel-blog-backup`.
- Scripts em `servidor/`: `instalar.sh`, `preparar.sh` e `virar.sh`, nesta ordem.
- Para voltar ao blog anterior: tire as linhas do blog em `/etc/nginx/sites-available/comparacel-frontend`, rode `nginx -t && systemctl reload nginx`. Os artigos antigos seguem no banco do site.
- O servidor não envia e-mail: recuperar senha exige `comparacel-blog-wp user update neviton --prompt=user_pass`.
