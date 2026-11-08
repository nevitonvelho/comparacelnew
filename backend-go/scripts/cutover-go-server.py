#!/usr/bin/env python3
"""Phased, private ComparaCel cutover. No shared PHP/MySQL service is stopped."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import time
import urllib.request

STATE = Path('/var/lib/comparacel-go/cutover-20261101')
PREP = Path('/var/tmp/comparacel-go-preparation.X9znjZ')
RELEASE = Path('/var/www/comparacel-go/releases/20261031-go-candidate')
SHARED = Path('/var/www/comparacel-go/shared/candidate-20261031')
FINAL = Path('/var/lib/comparacel-go/rehearsal-final-20261101')
FRONT_ENV = Path('/var/www/comparacel-frontend/shared/production.env')
SITES = {'frontend': Path('/etc/nginx/sites-available/comparacel-frontend'),
         'management': Path('/etc/nginx/sites-available/comparacel-admin'),
         'api': Path('/etc/nginx/sites-available/comparacel-api')}
TEMPLATE = Path('/etc/nginx/sites-available/comparacel-admin-tls-template')
TIMERS = ['comparacel-awin-sync.timer', 'comparacel-cleanup.timer',
          'comparacel-catalog-search-sync.timer', 'comparacel-page-cache-cleanup.timer',
          'comparacel-backup.timer', 'comparacel-management-domain.timer']
WRITERS = ['comparacel-awin-sync.service', 'comparacel-cleanup.service', 'comparacel-catalog-search-sync.service']
COMPOSE = ['docker', 'compose', '--env-file', str(SHARED/'release.env'), '-f', str(RELEASE/'deploy/compose.go-only.yaml')]

def emit(step, **values):
    print(json.dumps(dict(step=step, **values)), flush=True)

def run(args, timeout=300, capture=False):
    with (STATE/'operations-private.log').open('ab') as log:
        r = subprocess.run(args, stdout=subprocess.PIPE if capture else log, stderr=log, timeout=timeout)
    if r.returncode:
        raise RuntimeError('Operation failed: '+args[0]+'; inspect private log')
    return r.stdout if capture else None

def active(unit):
    return subprocess.run(['systemctl', 'is-active', '--quiet', unit], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0

def save(name, data):
    (STATE/name).write_text(json.dumps(data, indent=2)+'\n')

def validate_nginx(mapping):
    text = Path('/etc/nginx/nginx.conf').read_text()
    includes = []
    for path in sorted(Path('/etc/nginx/sites-enabled').iterdir()):
        resolved = path.resolve()
        replacement = mapping.get(resolved, path)
        includes.append('include '+str(replacement)+';')
    text, n = re.subn(r'include\s+/etc/nginx/sites-enabled/\*\s*;', '\n'.join(includes), text)
    if n != 1:
        raise RuntimeError('Unexpected Nginx include layout')
    # Nginx resolves relative includes against the main config directory;
    # keep the unreferenced validation file under /etc/nginx as well.
    test = Path('/etc/nginx/.comparacel-go-validation-20261101.conf')
    with test.open('x') as stream:
        stream.write(text)
    try:
        run(['nginx', '-t', '-c', str(test)])
    finally:
        test.unlink()

def prepare():
    STATE.mkdir(mode=0o700, exist_ok=True)
    if (STATE/'prepared.json').exists() or (STATE/'maintenance-active.json').exists():
        raise RuntimeError('Preparation already completed; inspect existing state')
    (STATE/'original').mkdir(mode=0o700, exist_ok=True)
    (STATE/'candidate').mkdir(mode=0o700, exist_ok=True)
    (STATE/'maintenance').mkdir(mode=0o700, exist_ok=True)
    original = {}
    for name, path in dict(SITES, template=TEMPLATE, frontend_environment=FRONT_ENV).items():
        target = STATE/'original'/name
        shutil.copyfile(path, target)
        original[name] = {'sha256': hashlib.sha256(target.read_bytes()).hexdigest(), 'mode': path.stat().st_mode & 0o777}
    for name, path in SITES.items():
        source = path.read_text()
        maintenance, count = re.subn(r'(?m)^(\s*server\s*\{)', r'\1\n    add_header Retry-After 1200 always;\n    return 503;', source)
        if count < 1:
            raise RuntimeError('Unexpected virtual host layout')
        (STATE/'maintenance'/name).write_text(maintenance)
        if name == 'api':
            candidate = (PREP/'api.conf').read_text()
        else:
            proxy = '''proxy_pass http://127.0.0.1:28082;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_connect_timeout 5s;
        proxy_read_timeout 240s;
        proxy_send_timeout 240s;
        proxy_buffering off;'''
            candidate, count = re.subn(r'(location[^\n]*\{)([^{}]*fastcgi_pass[^{}]*)(\})',
                lambda m: m[1]+'\n        '+('access_log off;\n        ' if 'access_log off;' in m[2] else '')+proxy+'\n    '+m[3], source)
            if count != {'frontend': 5, 'management': 3}[name]:
                raise RuntimeError('Unexpected callback inventory')
        if re.search(r'fastcgi_pass|index\.php', candidate):
            raise RuntimeError('Unconverted PHP ingress')
        (STATE/'candidate'/name).write_text(candidate)
    validate_nginx({path: STATE/'candidate'/name for name, path in SITES.items()})
    validate_nginx({path: STATE/'maintenance'/name for name, path in SITES.items()})
    save('prepared.json', {'original': original, 'timersOriginallyActive': [u for u in TIMERS if active(u)],
                           'backupRetentionWaivedByUser': True, 'productionModified': False})
    emit('prepared', realNginxCandidateSyntaxPassed=True, maintenanceSyntaxPassed=True)

def freeze():
    prepared = json.loads((STATE/'prepared.json').read_text())
    if (STATE/'frozen.json').exists():
        raise RuntimeError('Already frozen; inspect existing state')
    for name, path in SITES.items():
        if hashlib.sha256(path.read_bytes()).hexdigest() != prepared['original'][name]['sha256']:
            raise RuntimeError('Ingress changed since preparation')
    for name, path in SITES.items():
        path.write_bytes((STATE/'maintenance'/name).read_bytes())
    try:
        run(['nginx', '-t'])
        run(['systemctl', 'reload', 'nginx'])
    except Exception:
        for name, path in SITES.items():
            path.write_bytes((STATE/'original'/name).read_bytes())
        run(['nginx', '-t'])
        run(['systemctl', 'reload', 'nginx'])
        raise
    save('maintenance-active.json', {'startedAt': time.time(), 'sourceStillPreserved': True})
    for unit in prepared['timersOriginallyActive']:
        run(['systemctl', 'stop', unit])
    started = time.monotonic()
    while time.monotonic()-started < 300:
        running = [u for u in WRITERS if active(u)]
        if time.monotonic()-started >= 250 and not running:
            break
        emit('draining', elapsedSeconds=int(time.monotonic()-started), scheduledServicesRunning=len(running))
        time.sleep(25)
    if any(active(u) for u in WRITERS):
        raise RuntimeError('Writer still active; maintenance retained, no snapshot taken')
    run(['systemctl', 'stop', 'comparacel-frontend.service', 'comparacel-admin-integrations.service'], timeout=360)
    counts = json.loads(run(['php', str(PREP/'remote-runtime-counts.php')], capture=True))
    if counts['counts']['jobs'] != 0 or counts['counts']['failed_jobs'] != 0:
        raise RuntimeError('Source queue needs resolution; source preserved')
    save('frozen.json', dict(counts, writersFrozen=True, publicIngressBlocked=True, frozenAt=time.time()))
    emit('frozen', counts=counts['counts'], sourceUntouched=True)

def export():
    assert json.loads((STATE/'frozen.json').read_text())['writersFrozen']
    FINAL.mkdir(mode=0o700)
    with (FINAL/'source.zip').open('xb') as out, (FINAL/'source-export-private.log').open('xb') as log:
        r = subprocess.run(['php', str(PREP/'export-source-private.php'), '/tmp/comparacel-go-staging-server20261031/snapshot'], stdout=out, stderr=log, timeout=900)
    if r.returncode:
        raise RuntimeError('Final source export failed; source preserved')
    run(['env', 'GOMAXPROCS=1', 'GOMEMLIMIT=96MiB', '/tmp/comparacel-go-staging-server20261031/snapshot',
         '--mode=extract-archive', '--archive='+str(FINAL/'source.zip'), '--directory='+str(FINAL/'snapshot')])
    manifest = json.loads((FINAL/'snapshot/manifest.json').read_text())
    frozen = json.loads((STATE/'frozen.json').read_text())
    actual = {t['name']: t['rows'] for t in manifest['tables']}
    for name, count in frozen['counts'].items():
        if count is not None and actual.get(name) != count:
            raise RuntimeError('Source counts changed after freeze')
    report = {'sourceSnapshot': hashlib.sha256((FINAL/'snapshot/manifest.json').read_bytes()).hexdigest(),
              'tables': len(manifest['tables']), 'sourceFrozen': True, 'counts': frozen['counts']}
    save('final-snapshot.json', report)
    emit('final-snapshot-verified', **report)

def load():
    assert json.loads((STATE/'final-snapshot.json').read_text())['sourceFrozen']
    if active('comparacel-go.service'):
        raise RuntimeError('Destination already active as production')
    run(COMPOSE+['stop', 'integrations', 'search-bridge', 'api'], timeout=360)
    # Only the disposable candidate database; never the source MySQL or another DB.
    run(COMPOSE+['exec', '-T', 'postgres', 'dropdb', '-U', 'comparacel', '--force', 'comparacel_go_candidate_test'])
    run(COMPOSE+['exec', '-T', 'postgres', 'createdb', '-U', 'comparacel', 'comparacel_go_candidate_test'])
    run(COMPOSE+['run', '--rm', '--no-deps', '--pull', 'never', '--entrypoint', 'migrate', 'api', '--apply', '--database=comparacel_go_candidate_test'])
    run(COMPOSE+['run', '--rm', '--no-deps', '--pull', 'never', '--user', '0:0', '-v', str(FINAL/'snapshot')+':/snapshot:ro',
        '--entrypoint', 'snapshot', 'api', '--mode=import', '--directory=/snapshot', '--database=comparacel_go_candidate_test', '--source-timezone=UTC', '--apply'], timeout=1800)
    run(COMPOSE+['run', '--rm', '--no-deps', '--pull', 'never', '--user', '0:0', '-v', '/var/www/comparacel-api/shared/storage/app/private:/source-media:ro',
        '--entrypoint', 'media-sync', 'api', '--mode=copy', '--source-root=/source-media', '--target-root=/data/media', '--database=comparacel_go_candidate_test', '--apply'], timeout=600)
    media = Path('/var/lib/comparacel-go/media-candidate')
    for root, dirs, files in os.walk(media, followlinks=False):
        for p in [Path(root)]+[Path(root)/name for name in files]:
            if p.is_symlink():
                raise RuntimeError('Unexpected media symlink')
            os.chown(p, 10001, 10001)
    run(COMPOSE+['exec', '-T', 'redis', 'redis-cli', 'FLUSHDB'])
    run(COMPOSE+['up', '-d', '--pull', 'never', '--wait', '--wait-timeout', '180', 'api', 'search-bridge', 'integrations'])
    run(['python3', str(RELEASE/'scripts/verify-server-candidate.py'), '--snapshot', str(FINAL/'snapshot'),
        '--environment', str(SHARED/'api.env'), '--reference', str(RELEASE/'scripts/reference-snapshot-wire.php')], timeout=600)
    run(COMPOSE+['run', '--rm', '--no-deps', '--pull', 'never', '--entrypoint', 'identity-audit', 'api', '--database=comparacel_go_candidate_test'])
    save('loaded.json', {'finalDataLoadedAndHttpParityPassed': True, 'sourceStillFrozen': True, 'writesEnabled': False})
    emit('final-data-loaded-and-verified', sourcePreserved=True, writesEnabled=False)

def activate():
    assert json.loads((STATE/'loaded.json').read_text())['finalDataLoadedAndHttpParityPassed']
    if hashlib.sha256(FRONT_ENV.read_bytes()).hexdigest() != json.loads((STATE/'prepared.json').read_text())['original']['frontend_environment']['sha256']:
        raise RuntimeError('Frontend environment changed unexpectedly')
    content = FRONT_ENV.read_text()
    line = 'LARAVEL_BACKEND_URL="http://127.0.0.1:28082"'
    if re.search(r'^LARAVEL_BACKEND_URL=', content, re.M):
        content = re.sub(r'^LARAVEL_BACKEND_URL=.*$', line, content, flags=re.M)
    else:
        content = content.rstrip()+'\n'+line+'\n'
    FRONT_ENV.write_text(content)
    env = SHARED/'release.env'
    text, count = re.subn(r'^GO_WRITES_ENABLED=.*$', 'GO_WRITES_ENABLED="true"', env.read_text(), flags=re.M)
    if count != 1:
        raise RuntimeError('Missing destination write flag')
    env.write_text(text)
    current = Path('/var/www/comparacel-go/current')
    shared_env = Path('/var/www/comparacel-go/shared/release.env')
    if current.exists() or current.is_symlink() or shared_env.exists() or shared_env.is_symlink():
        raise RuntimeError('Production links already exist; inspect state')
    current.symlink_to(RELEASE, target_is_directory=True)
    shared_env.symlink_to(env)
    shutil.copyfile(RELEASE/'deploy/comparacel-go.service', '/etc/systemd/system/comparacel-go.service')
    Path('/etc/systemd/system/comparacel-go.service').chmod(0o644)
    run(['systemctl', 'daemon-reload'])
    run(['systemctl', 'enable', '--now', 'comparacel-go.service'], timeout=360)
    run(['systemctl', 'start', 'comparacel-frontend.service'])
    for _ in range(60):
        try:
            with urllib.request.urlopen('http://127.0.0.1:3000/', timeout=5) as r:
                if r.status == 200:
                    break
        except OSError:
            pass
        time.sleep(2)
    else:
        raise RuntimeError('Frontend did not start; maintenance retained')
    validate_nginx({path: STATE/'candidate'/name for name, path in SITES.items()})
    for name, path in SITES.items():
        path.write_bytes((STATE/'candidate'/name).read_bytes())
    TEMPLATE.write_bytes((STATE/'candidate/management').read_bytes())
    run(['nginx', '-t'])
    run(['systemctl', 'reload', 'nginx'])
    finish_activation()

def finish_activation():
    if not active('comparacel-go.service'):
        raise RuntimeError('Go production service is not active')
    for name, path in SITES.items():
        if path.read_bytes() != (STATE/'candidate'/name).read_bytes():
            raise RuntimeError('Production ingress is not the verified Go configuration')
    # Rebuild the public catalog from the final Go data rather than waiting
    # for cached pages from before the freeze to expire.
    values = {}
    for item in (SHARED/'api.env').read_text().splitlines():
        if item.startswith(('CACHE_INVALIDATION_URL=', 'CACHE_INVALIDATION_TOKEN=')):
            key, value = item.split('=', 1)
            values[key] = json.loads(value).replace('$$', '$')
    request = urllib.request.Request(values['CACHE_INVALIDATION_URL'], data=b'{}',
        headers={'Authorization': 'Bearer '+values['CACHE_INVALIDATION_TOKEN'], 'Content-Type': 'application/json'}, method='POST')
    for attempt in range(10):
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                if response.status == 200:
                    break
        except OSError:
            if attempt == 9:
                raise RuntimeError('Catalog cache invalidation failed after reload retries')
        time.sleep(2)
    else:
        raise RuntimeError('Catalog cache invalidation failed')
    # Existing Node timers now use Go through the preserved frontend env.
    for unit in ['comparacel-awin-sync.timer', 'comparacel-cleanup.timer', 'comparacel-catalog-search-sync.timer', 'comparacel-page-cache-cleanup.timer']:
        run(['systemctl', 'start', unit])
    run(['systemctl', 'disable', 'comparacel-admin-integrations.service'])
    run(['systemctl', 'disable', 'comparacel-backup.timer'])
    save('activated.json', {'publicBackend': 'go', 'sourceLaravelInactiveForComparaCel': True,
                           'catalogCacheInvalidated': True, 'periodicBackupsDisabledByUser': True, 'activatedAt': time.time()})
    emit('activated', publicBackend='go', periodicBackupsEnabled=False)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--phase', required=True, choices=['prepare', 'freeze', 'export', 'load', 'activate', 'finish_activation'])
    args = parser.parse_args()
    os.umask(0o077)
    try:
        if os.geteuid() != 0:
            raise RuntimeError('Server root required')
        globals()[args.phase]()
    except Exception as error:
        emit('stopped', phase=args.phase, reason=str(error), sourceDatabasePreserved=True)
        raise SystemExit(1)
