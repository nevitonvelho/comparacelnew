#!/bin/bash
# Fills the blog and opens it only on 127.0.0.1:8443, for tests.
set -euo pipefail
R=/var/www/comparacel-blog W=$R/blog D=$R/tmp/dados
cat > /usr/local/bin/comparacel-blog-wp <<'X'
#!/bin/bash
# WP-CLI of the Comparacel blog, always as its own user.
exec runuser -u blogwp -- env HOME=/var/www/comparacel-blog/tmp WP_CLI_CACHE_DIR=/var/www/comparacel-blog/tmp/cache php -d memory_limit=512M /usr/local/bin/wp --path=/var/www/comparacel-blog/blog "$@"
X
chmod 755 /usr/local/bin/comparacel-blog-wp
wp(){ comparacel-blog-wp "$@"; }; export -f wp
rm -rf $D; mkdir $D; tar xzf /root/dados.tgz -C $D; cp /root/comparacel-blog-src/importar.php $D/; chown -R blogwp:blogwp $D; rm /root/dados.tgz
bash /root/comparacel-blog-src/configurar.sh | tail -3
ids=$(wp post list --post_type=post,page --post_status=any --post__in=1,2,3 --format=ids); [ -z "$ids" ] || wp post delete $ids --force
wp term update category 1 --name=Geral --slug=geral || true
wp eval-file $D/importar.php $D/artigos.json $D/capas $D/sobre.html
wp plugin auto-updates enable wordpress-seo || true
wp yoast index --skip-confirmation 2>&1 | tail -1
rm -rf $D
cat > /etc/nginx/conf.d/comparacel-blog.conf <<'N'
# Visitors arrive through Cloudflare, so the login limit follows the address it reports.
map $http_cf_connecting_ip $blog_client { "" $binary_remote_addr; default $http_cf_connecting_ip; }
limit_req_zone $blog_client zone=blog_login:1m rate=10r/m;
server {
    listen 127.0.0.1:8443 ssl;
    server_name comparacel.com.br;
    ssl_certificate /etc/letsencrypt/live/comparacel.com.br/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/comparacel.com.br/privkey.pem;
    set $blog_root /var/www/comparacel-blog;
    set $blog_php unix:/run/php/comparacel-blog.sock;
    include /etc/nginx/comparacel-blog-locations.conf;
}
N
cp /root/comparacel-blog-src/nginx-blog.conf /etc/nginx/comparacel-blog-locations.conf
nginx -t 2>&1 | tail -2; systemctl reload nginx
cat > /etc/systemd/system/comparacel-blog-cron.service <<'U'
[Unit]
Description=ComparaCel blog: scheduled articles and updates
[Service]
Type=oneshot
ExecStart=/usr/local/bin/comparacel-blog-wp cron event run --due-now --quiet
TimeoutStartSec=600
U
cat > /etc/systemd/system/comparacel-blog-cron.timer <<'U'
[Unit]
Description=Run the ComparaCel blog schedule every five minutes
[Timer]
OnCalendar=*:0/5
[Install]
WantedBy=timers.target
U
cat > /usr/local/sbin/comparacel-blog-backup <<'X'
#!/bin/bash
# Weekly copy of the blog: database, media and settings. Keeps 2 copies.
set -euo pipefail; umask 077
B=/var/backups/comparacel-blog; mkdir -p $B; t=$(date -u +%Y%m%d); w=$(mktemp -d $B/.novo.XXXX); trap 'rm -rf "$w"' EXIT
mysqldump --single-transaction --no-tablespaces --set-gtid-purged=OFF comparacel_blog | gzip > $w/banco.sql.gz
gzip -t $w/banco.sql.gz; zcat $w/banco.sql.gz | tail -1 | grep -q 'Dump completed'
tar czf $w/arquivos.tgz -C /var/www/comparacel-blog/blog wp-config.php wp-content/uploads wp-content/plugins wp-content/themes
rm -rf "$B/$t"; mv $w $B/$t; trap - EXIT
find $B -mindepth 1 -maxdepth 1 -type d -name '20[0-9][0-9][0-9][0-9][0-9][0-9]' | sort | head -n -2 | xargs -r rm -rf
du -sh $B/$t
X
chmod 700 /usr/local/sbin/comparacel-blog-backup
printf '[Unit]\nDescription=ComparaCel blog weekly backup\n[Service]\nType=oneshot\nExecStart=/usr/local/sbin/comparacel-blog-backup\n' > /etc/systemd/system/comparacel-blog-backup.service
printf '[Unit]\nDescription=ComparaCel blog weekly backup\n[Timer]\nOnCalendar=Sat *-*-* 07:20:00 UTC\nPersistent=true\n[Install]\nWantedBy=timers.target\n' > /etc/systemd/system/comparacel-blog-backup.timer
systemctl daemon-reload
echo "publicados $(wp post list --post_type=post --post_status=publish --format=count) agendados $(wp post list --post_type=post --post_status=future --format=count) capas $(wp post list --post_type=attachment --format=count)"
systemctl start comparacel-blog-cron.service && echo cron ok; /usr/local/sbin/comparacel-blog-backup
