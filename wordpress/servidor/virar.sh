#!/bin/bash
# Sends /blog to WordPress; goes back by itself if the checks fail.
set -euo pipefail
V=/etc/nginx/sites-available/comparacel-frontend B=/root/comparacel-frontend.nginx.antes-do-wordpress
grep -q comparacel-blog-locations $V && { echo "já virado"; exit 0; }
cp -p $V $B
python3 - <<'P'
p='/etc/nginx/sites-available/comparacel-frontend';s=open(p).read()
i=s.index('    server_name comparacel.com.br;\n    http2 on;');a='\n    location / {\n';assert s.count(a,i)==1
j=s.index(a,i)
s=s[:j]+'\n    # Blog in WordPress. Remove these three lines to go back to the previous blog.\n    set $blog_root /var/www/comparacel-blog;\n    set $blog_php unix:/run/php/comparacel-blog.sock;\n    include /etc/nginx/comparacel-blog-locations.conf;\n'+s[j:]
open(p,'w').write(s)
P
back(){ cp -p $B $V; nginx -t && systemctl reload nginx; echo "VOLTEI ao blog anterior: $1"; exit 1; }
nginx -t 2>&1 | tail -1 || back config
systemctl reload nginx; sleep 2
g(){ curl -s -m 20 -o /tmp/blog-check -w '%{http_code}' --resolve comparacel.com.br:443:127.0.0.1 "https://comparacel.com.br$1"; }
[ "$(g /blog)" = 200 ] && grep -q themes/comparacel /tmp/blog-check || back /blog
[ "$(g /blog/o-que-e-cache-no-celular)" = 200 ] && grep -q themes/comparacel /tmp/blog-check || back artigo
[ "$(g /)" = 200 ] && ! grep -q themes/comparacel /tmp/blog-check || back inicio
[ "$(g /celulares)" = 200 ] || back categoria
rm -f /tmp/blog-check; systemctl enable --now comparacel-blog-cron.timer comparacel-blog-backup.timer 2>&1 | grep -v Created || true
echo VIRADO
