#!/bin/bash
# First installation of the WordPress blog. Does not touch the public site.
set -euo pipefail
R=/var/www/comparacel-blog W=$R/blog
[ ! -e $W/wp-config.php ] || { echo "já instalado"; exit 1; }
DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l apt-get install -y -q --no-install-recommends php8.5-gd > /root/comparacel-blog-apt.log 2>&1
id blogwp >/dev/null 2>&1 || useradd --system --home-dir $R --shell /usr/sbin/nologin blogwp
install -d -m 755 $R; install -d -o blogwp -g blogwp -m 755 $W; install -d -o blogwp -g blogwp -m 700 $R/tmp
if [ ! -x /usr/local/bin/wp ]; then
  curl -fsSL -o $t/wp https://raw.githubusercontent.com/wp-cli/builds/gh-pages/phar/wp-cli.phar
  s=$(curl -fsSL https://raw.githubusercontent.com/wp-cli/builds/gh-pages/phar/wp-cli.phar.sha512); echo "$s  $t/wp" | sha512sum -c --quiet; install -m 755 $t/wp /usr/local/bin/wp; rm -r $t
fi
cat > /etc/php/8.5/fpm/pool.d/comparacel-blog.conf <<P
[comparacel-blog]
user = blogwp
group = blogwp
listen = /run/php/comparacel-blog.sock
listen.owner = www-data
listen.group = www-data
pm = ondemand
pm.max_children = 5
pm.process_idle_timeout = 60s
pm.max_requests = 500
php_admin_value[open_basedir] = $R/:/usr/share/php/
php_admin_value[upload_tmp_dir] = $R/tmp
php_admin_value[sys_temp_dir] = $R/tmp
php_admin_value[memory_limit] = 256M
php_admin_value[upload_max_filesize] = 30M
php_admin_value[post_max_size] = 32M
php_admin_value[disable_functions] = exec,passthru,shell_exec,system,proc_open,popen
php_admin_flag[expose_php] = off
P
php-fpm8.5 -t 2>&1 | tail -1; systemctl restart php8.5-fpm; systemctl is-active php8.5-fpm
db=$(openssl rand -hex 24)
mysql -e "CREATE DATABASE IF NOT EXISTS comparacel_blog CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci; CREATE USER IF NOT EXISTS 'comparacel_blog'@'localhost' IDENTIFIED BY '$db'; ALTER USER 'comparacel_blog'@'localhost' IDENTIFIED BY '$db'; GRANT ALL ON comparacel_blog.* TO 'comparacel_blog'@'localhost';"
wpb(){ runuser -u blogwp -- env HOME=$R/tmp WP_CLI_CACHE_DIR=$R/tmp/cache php -d memory_limit=512M /usr/local/bin/wp --path=$W "$@"; }
wpb core download --locale=pt_BR
wpb config create --dbname=comparacel_blog --dbuser=comparacel_blog --dbhost=localhost --dbprefix=cb_ --prompt=dbpass <<< "$db" >/dev/null
unset db
gtm=$(grep -rhoE "NEXT_PUBLIC_GTM_ID=.?GTM-[A-Z0-9]+" /var/www/comparacel-astro /etc/systemd/system/comparacel-astro* /var/www/comparacel-frontend/shared --include='*.env*' --include='*.service' --include='*.conf' 2>/dev/null | grep -oE "GTM-[A-Z0-9]+" | sort -u | head -1 || true); echo "gtm: ${gtm:-NAO ACHEI}"
while read -r k v t; do wpb config set $k "$v" $t >/dev/null; done <<C
WP_HOME https://comparacel.com.br/blog
WP_SITEURL https://comparacel.com.br/blog
COMPARACEL_API https://comparacel.com.br
COMPARACEL_GTM $gtm
COMPARACEL_ADSENSE ca-pub-3752361675797235
DISALLOW_FILE_EDIT true --raw
DISABLE_WP_CRON true --raw
FORCE_SSL_ADMIN true --raw
WP_AUTO_UPDATE_CORE minor
WP_POST_REVISIONS 10 --raw
WP_TEMP_DIR $R/tmp
C
chown root:blogwp $W/wp-config.php; chmod 640 $W/wp-config.php
rm -rf $W/wp-content/plugins/{akismet,hello.php}
cp -r /root/comparacel-blog-src/themes/comparacel $W/wp-content/themes/; cp -r /root/comparacel-blog-src/plugins/comparacel-produtos $W/wp-content/plugins/
chown -R root:root $W/wp-content/themes/comparacel $W/wp-content/plugins/comparacel-produtos; chmod -R a+rX,go-w $W/wp-content/themes/comparacel $W/wp-content/plugins/comparacel-produtos
umask 077; pw=$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-22)
wpb core install --url=https://comparacel.com.br/blog --title='Blog ComparaCel' --admin_user="$1" --admin_email="$2" --prompt=admin_password --skip-email <<< "$pw" >/dev/null
printf 'Painel: https://comparacel.com.br/blog/wp-admin\nUsuário: %s\nSenha: %s\n' "$1" "$pw" > /root/comparacel-blog-acesso.txt; unset pw
wpb user update 1 --display_name='Neviton Velho' --nickname='Neviton Velho' --user_nicename=equipe
wpb option update show_avatars 0
echo INSTALADO; wpb core version; which sendmail || echo "sem envio de e-mail"; df -h / | tail -1
