"""Run on the frontend server with the release archive as the only argument.

Starts a separate production service, checks it, then switches the existing
frontend map. APIs run in the Astro process.
On failure, restores the previous Nginx files before returning an error.
"""
import datetime
import json
import pathlib
import re
import shutil
import subprocess
import sys
import time
import urllib.request


def run(*args):
    subprocess.run(args, check=True)


stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
root = pathlib.Path('/var/www/comparacel-astro')
archive = pathlib.Path(sys.argv[1]).resolve()
KEEP_RELEASES = 3
MIN_FREE_BYTES = 1536 * 1024 * 1024

# A full disk stops the Go API's Postgres container and takes the whole site
# down (it happened on 2026-11-11). Refuse to extract another release when the
# space left to non-root processes is already short.
free = shutil.disk_usage('/').free
if free < MIN_FREE_BYTES:
    raise SystemExit(f'Only {free // (1024 * 1024)} MB free on /. Free space before deploying; nothing was changed.')


def releases_in_use():
    used = set()
    for unit in pathlib.Path('/etc/systemd/system').glob('comparacel-astro*.service'):
        match = re.search(r'WorkingDirectory=(\S+)', unit.read_text())
        if match:
            used.add(pathlib.Path(match.group(1)).parent.resolve())
    current = root / 'current'
    if current.exists():
        used.add(current.resolve())
    return used


def prune(keep_archive=False):
    """Remove the uploaded archive and all but the newest releases that nothing runs from."""
    removed = []
    try:
        if not keep_archive and archive.parent == pathlib.Path('/tmp'):
            for path in (archive, archive.with_name(archive.name + '.sha256')):
                if path.exists():
                    path.unlink()
                    removed.append(str(path))
        used = releases_in_use()
        candidates = sorted((path for path in (root / 'releases').glob('*-production') if path.is_dir()), key=lambda path: path.name, reverse=True)
        for path in candidates[KEEP_RELEASES:]:
            if path.resolve() not in used:
                shutil.rmtree(path)
                removed.append(str(path))
    except Exception as error:  # Cleanup must never turn a good deploy into a failure.
        print(json.dumps({'cleanup': 'incomplete', 'error': str(error)}), flush=True)
    print(json.dumps({'cleanup': removed, 'freeMB': shutil.disk_usage('/').free // (1024 * 1024)}), flush=True)


release = root / 'releases' / (stamp + '-production')
backup = root / ('before-production-' + stamp)
backup.mkdir(parents=True)
release.mkdir(parents=True)
run('tar', '-xzf', str(archive), '-C', str(release))
run('chown', '-R', 'www-data:www-data', str(release))
vhost = pathlib.Path('/etc/nginx/sites-available/comparacel-frontend')
mapfile = pathlib.Path('/etc/nginx/conf.d/comparacel-astro-preview.conf')
original_vhost = vhost.read_text()
original_map = mapfile.read_text()
(backup / 'nginx.conf').write_text(original_vhost)
(backup / 'map.conf').write_text(original_map)
previous_port = int(re.search(r'default (\d+);', original_map).group(1))
port = 4433 if previous_port == 4432 else 4432
previous_service = None
primary_unit = pathlib.Path('/etc/systemd/system/comparacel-astro.service')
if previous_port in [4432, 4433]:
    previous_service = f'comparacel-astro-{previous_port}'
    if primary_unit.exists() and f'Environment=PORT={previous_port}\n' in primary_unit.read_text() and subprocess.run(['systemctl', 'is-active', '--quiet', 'comparacel-astro']).returncode == 0:
        previous_service = 'comparacel-astro'
service = 'comparacel-astro' if not primary_unit.exists() else f'comparacel-astro-{port}'
unitpath = pathlib.Path(f'/etc/systemd/system/{service}.service')
old_unit = unitpath.read_text() if unitpath.exists() else None
if old_unit is not None:
    active = subprocess.run(['systemctl', 'is-active', '--quiet', service]).returncode == 0
    if active:
        raise RuntimeError('Candidate port is already in use by an active service')
    (backup / 'candidate-unit.conf').write_text(old_unit)
(backup / 'state.json').write_text(json.dumps({'previousService': previous_service, 'service': service, 'previousPort': previous_port, 'port': port}))
unit = f'''[Unit]
Description=ComparaCel Astro production frontend
After=network-online.target comparacel-go.service
[Service]
Type=simple
User=www-data
Group=www-data
WorkingDirectory={release}/frontend-astro
EnvironmentFile=/var/www/comparacel-frontend/shared/production.env
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT={port}
Environment=PREVIEW_MODE=false
Environment=CATALOG_PREVIEW_FILE=
Environment=CONTENT_PREVIEW_FILE=
Environment=SITE_ORIGIN=https://comparacel.com.br
Environment=NODE_OPTIONS=--max-old-space-size=768
ExecStart=/usr/local/bin/node dist/server/entry.mjs
Restart=on-failure
RestartSec=5
LimitCORE=0
NoNewPrivileges=true
PrivateTmp=true
UMask=0027
[Install]
WantedBy=multi-user.target
'''
unitpath.write_text(unit)
run('systemctl', 'daemon-reload')
run('systemctl', 'start', service)
checks = []


BROWSER_HEADERS = {
    # Public requests traverse Cloudflare, whose Browser Integrity Check answers 403
    # (error code 1010) to urllib's defaults: a Python-urllib agent and no Accept.
    # Sending what a browser sends makes the check measure the site rather than the
    # bot filter. Real visitors are unaffected; only this verification was blocked.
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'pt-BR,pt;q=0.9',
}


def check(path, public=False):
    origin = 'https://comparacel.com.br' if public else f'http://127.0.0.1:{port}'
    headers = {'Host': 'comparacel.com.br'}
    if public:
        headers.update(BROWSER_HEADERS)
    request = urllib.request.Request(origin + path, headers=headers)
    with urllib.request.urlopen(request, timeout=120) as response:
        body = response.read().decode()
        assert response.status == 200, path
        assert 'noindex' not in response.headers.get('X-Robots-Tag', ''), path
        if path == '/api/auth/session':
            session = json.loads(body)
            assert session.get('enabled') is True and session.get('user') is None, 'Anonymous backend session unavailable'
        elif path == '/robots.txt':
            assert 'Disallow: /\n' not in body and 'Sitemap:' in body
        elif path == '/sitemap.xml':
            assert '<urlset' in body and '/produto/' in body
        elif public and path == '/blog':
            # Nginx sends the public /blog to WordPress, not to this release.
            assert '/wp-content/themes/comparacel/' in body, path
            assert re.search(r'name=.robots. content=.index, follow', body), path
        elif not path.startswith('/api/'):
            assert 'astro' in body and '/_next/static/' not in body, path
            if path not in ['/minha-conta']:
                assert re.search(r'name="robots" content="index, follow"', body), path
        checks.append({'path': path, 'public': public, 'status': response.status})
        print(json.dumps(checks[-1]), flush=True)
        return body


switched = False
try:
    for attempt in range(30):
        try:
            home = check('/')
            break
        except Exception:
            if attempt == 29:
                raise
            time.sleep(1)
    routes = ['/catalogo', '/celulares', '/comunidade', '/mais-acessados', '/blog', '/sobre', '/minha-conta', '/api/auth/session', '/robots.txt', '/sitemap.xml']
    product = re.search(r'href="(/produto/[^"?#]+)', home)
    assert product, 'No products on production home'
    routes.append(product.group(1))
    for route in routes:
        check(route)
    mapfile.write_text(re.sub(r'(default|astro) \d+;', lambda match: f'{match.group(1)} {port};', original_map))
    switched = True
    run('nginx', '-t')
    run('systemctl', 'reload', 'nginx')
    # A graceful Nginx reload returns before all workers have changed. Wait for
    # a fresh public request to reach Astro before checking the remaining URLs.
    for attempt in range(15):
        try:
            check('/', public=True)
            break
        except Exception:
            # urlopen raises HTTPError for any non-2xx before the asserts run, so
            # catching only AssertionError let a transient status during the reload
            # window abort the activation. The internal retry above already waits
            # on Exception; this one has to match it.
            if attempt == 14:
                raise
            time.sleep(1)
    for route in ['/', *routes]:
        check(route, public=True)
    run('systemctl', 'enable', service)
    current = root / 'current'
    if current.is_symlink():
        current.unlink()
    current.symlink_to(release)
    if previous_service:
        run('systemctl', 'disable', '--now', previous_service)
    print(json.dumps({'status': 'passed', 'release': str(release), 'service': service, 'port': port, 'backup': str(backup), 'checks': checks}))
    prune()
except Exception:
    if switched:
        mapfile.write_text(original_map)
        vhost.write_text(original_vhost)
        run('nginx', '-t')
        run('systemctl', 'reload', 'nginx')
    run('systemctl', 'stop', service)
    if old_unit is None:
        unitpath.unlink()
    else:
        unitpath.write_text(old_unit)
    run('systemctl', 'daemon-reload')
    # The release never went live; drop it but keep the archive for a retry.
    shutil.rmtree(release, ignore_errors=True)
    raise
