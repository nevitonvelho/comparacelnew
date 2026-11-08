#!/usr/bin/env python3
"""Finish the requested management hostname after its DNS record is published."""
import json
import re
import socket
import subprocess
import time
import urllib.request
from pathlib import Path

DOMAIN = 'gerencia.comparacel.com.br'
EXPECTED_IPV4 = '89.167.61.211'
STATE = Path('/var/lib/comparacel-admin/domain-activation.json')
CERTIFICATE = Path('/etc/letsencrypt/live/gerencia.comparacel.com.br/fullchain.pem')
TEMPLATE = Path('/etc/nginx/sites-available/comparacel-admin-tls-template')
ACTIVE = Path('/etc/nginx/sites-available/comparacel-admin')
FRONTEND = Path('/etc/nginx/sites-available/comparacel-frontend')
ENVIRONMENT = Path('/var/www/comparacel-frontend/shared/production.env')
RELOAD_HOOK = '/usr/local/lib/comparacel/reload-nginx.sh'

def dns_points_here():
    try:
        addresses = {entry[4][0] for entry in socket.getaddrinfo(DOMAIN, 80, socket.AF_INET, socket.SOCK_STREAM)}
        return addresses == {EXPECTED_IPV4}
    except socket.gaierror:
        return False

def command(*args):
    subprocess.run(args, check=True, timeout=210, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

def activate():
    if not dns_points_here():
        print('Management DNS pending; existing admin remains available.')
        return 'pending'
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    if time.time() - state.get('attemptedAt', 0) < 3600 and not state.get('activatedAt'):
        return 'retry-later'
    STATE.parent.mkdir(parents=True, exist_ok=True, mode=0o750)
    STATE.write_text(json.dumps({'attemptedAt': time.time()}))
    STATE.chmod(0o600)
    valid = CERTIFICATE.exists() and subprocess.run(['openssl', 'x509', '-checkend', '604800', '-noout', '-in', str(CERTIFICATE)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
    if not valid:
        command('certbot', 'certonly', '--webroot', '-w', '/var/www/html', '-d', DOMAIN, '--non-interactive', '--agree-tos', '--deploy-hook', RELOAD_HOOK)
    previous = ACTIVE.read_text()
    ACTIVE.write_text(TEMPLATE.read_text())
    try:
        command('nginx', '-t')
        command('systemctl', 'reload', 'nginx')
        for attempt in range(5):
            try:
                with urllib.request.urlopen('https://' + DOMAIN + '/painel/entrar', timeout=30) as response:
                    if response.status != 200 or b'Entrar com Google' not in response.read():
                        raise RuntimeError('Management login health check failed.')
                break
            except (OSError, RuntimeError):
                if attempt == 4:
                    raise
                time.sleep(2)
    except Exception:
        ACTIVE.write_text(previous)
        command('nginx', '-t')
        command('systemctl', 'reload', 'nginx')
        raise
    current = FRONTEND.read_text()
    current = re.sub(r'location = /admin \{ return 30[1278] [^;]+; \}', 'location = /admin { return 302 /; }', current)
    FRONTEND.write_text(current)
    command('nginx', '-t')
    command('systemctl', 'reload', 'nginx')
    content = re.sub(r'^ADMIN_MANAGEMENT_URL=.*(?:\r?\n)?', '', ENVIRONMENT.read_text(), flags=re.M)
    ENVIRONMENT.write_text(content.rstrip() + '\nADMIN_MANAGEMENT_URL="https://' + DOMAIN + '/painel"\n')
    STATE.write_text(json.dumps({'activatedAt': time.time(), 'domain': DOMAIN}))
    STATE.chmod(0o600)
    command('systemctl', 'disable', '--now', 'comparacel-management-domain.timer')
    print('Management HTTPS activated; public /admin redirects home.')
    return 'activated'

if __name__ == '__main__':
    try:
        activate()
    except Exception as error:
        print('Management activation will retry after the cooldown: ' + type(error).__name__)
        raise SystemExit(1)
