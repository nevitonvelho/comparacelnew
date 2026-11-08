#!/usr/bin/env python3
"""Remove only the retired ComparaCel Laravel installation after Go cutover."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import urllib.request

LEGACY = Path('/var/www/comparacel-api')
STATE = Path('/var/lib/comparacel-go/cutover-20261101')
POOL = Path('/etc/php/8.5/fpm/pool.d/comparacel-admin.conf')
OLD_UNITS = [Path('/etc/systemd/system')/name for name in
             ['comparacel-backup.service', 'comparacel-backup.timer', 'comparacel-admin-integrations.service']]

def command(args):
    result = subprocess.run(args, capture_output=True)
    if result.returncode:
        raise RuntimeError('Command failed: '+args[0])
    return result.stdout

def active(name):
    return subprocess.run(['systemctl', 'is-active', '--quiet', name], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0

def remove(apply):
    if os.geteuid() != 0 or LEGACY.is_symlink() or LEGACY.resolve() != LEGACY:
        raise RuntimeError('Unexpected legacy root or user')
    verified = json.loads((STATE/'production-verification.json').read_text())
    if verified.get('productionBackend') != 'go' or not verified.get('temporaryWriteReadDeletePassed'):
        raise RuntimeError('Go cutover has not been verified')
    for service in ['comparacel-go', 'comparacel-frontend', 'comprarjogo-worker']:
        if not active(service):
            raise RuntimeError('Required live service is not active')
    for service in ['comparacel-admin-integrations', 'comparacel-backup.timer', 'comparacel-backup.service']:
        if active(service):
            raise RuntimeError('Retired service still active')
    config = command(['nginx', '-T']).decode()
    if str(LEGACY) in config or 'php8.5-fpm-comparacel-admin.sock' in config:
        raise RuntimeError('Live ingress still references retired Laravel')
    for entry in Path('/proc').glob('[0-9]*/cwd'):
        try:
            if entry.resolve(strict=True).is_relative_to(LEGACY):
                raise RuntimeError('A process still uses retired Laravel')
        except OSError:
            pass
    ids = command(['docker', 'ps', '-aq']).decode().split()
    containers = json.loads(command(['docker', 'inspect', *ids])) if ids else []
    for container in containers:
        for mount in container.get('Mounts', []):
            if Path(mount.get('Source', '/')).is_relative_to(LEGACY):
                raise RuntimeError('A container still mounts retired Laravel')
    with urllib.request.urlopen('http://127.0.0.1:28082/', timeout=10) as response:
        if json.load(response).get('service') != 'Comparacel API':
            raise RuntimeError('Go API is not available')
    for domain in ['comparacel.com.br', 'api.comparacel.com.br', 'gerencia.comparacel.com.br/painel/entrar']:
        with urllib.request.urlopen('https://'+domain, timeout=30) as response:
            if response.status != 200:
                raise RuntimeError('Public application is not healthy')
    if LEGACY.exists():
        current = LEGACY/'current'
        release = current.resolve(strict=True)
        if not release.is_relative_to(LEGACY/'releases'):
            raise RuntimeError('Unexpected legacy current target')
        composer = json.loads((release/'composer.json').read_text())
        if 'laravel/framework' not in composer.get('require', {}) or not (release/'artisan').is_file():
            raise RuntimeError('Legacy root does not identify Laravel')
    if POOL.exists() and '[comparacel-admin]' not in POOL.read_text():
        raise RuntimeError('Unexpected PHP pool identity')
    report = {'apply': apply, 'legacyRoot': str(LEGACY), 'goHealthyBeforeRemoval': True,
              'liveLegacyReferences': 0, 'mysqlDatabasesModified': False,
              'goDataAndMediaModified': False, 'sharedPhpAndMysqlKept': True}
    if not apply:
        return report
    os.umask(0o077)
    removed = []
    if POOL.exists():
        original = POOL.read_bytes()
        POOL.unlink()
        try:
            command(['php-fpm8.5', '-t'])
            command(['systemctl', 'reload', 'php8.5-fpm'])
        except Exception:
            POOL.write_bytes(original)
            POOL.chmod(0o644)
            raise
        removed.append(str(POOL))
    for path in OLD_UNITS:
        if path.exists():
            command(['systemctl', 'disable', path.name])
            path.unlink()
            removed.append(str(path))
    old_backup = Path('/usr/local/sbin/comparacel-backup')
    if old_backup.is_file() and not old_backup.is_symlink():
        old_backup.unlink()
        removed.append(str(old_backup))
    if LEGACY.exists():
        shutil.rmtree(LEGACY)
        removed.append(str(LEGACY))
    command(['systemctl', 'daemon-reload'])
    command(['nginx', '-t'])
    report.update(removed=removed, legacyRootAbsent=not LEGACY.exists(), rootFreeBytes=shutil.disk_usage('/').free)
    (STATE/'laravel-removal.json').write_text(json.dumps(report, indent=2)+'\n')
    return report

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    try:
        print(json.dumps(remove(args.apply)))
    except Exception as error:
        print(json.dumps({'removalStopped': True, 'reason': str(error), 'privateValuesRedacted': True}))
        raise SystemExit(1)
