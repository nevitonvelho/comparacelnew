#!/usr/bin/env python3
"""Read-only preparation audit; redirect output to a private 0600 file."""
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
from pathlib import Path

def command(args):
    try:
        result = subprocess.run(args, capture_output=True, text=True, timeout=20)
        return {'exit': result.returncode, 'stdout': result.stdout, 'stderr': result.stderr}
    except (OSError, subprocess.TimeoutExpired):
        return {'exit': -1, 'stdout': '', 'stderr': 'unavailable'}

relevant = re.compile(r'comparacel|php|postgres|mysql|mariadb|redis|nginx|supervisor|horizon|queue|docker', re.I)
def filtered(args):
    result = command(args)
    result['stdout'] = '\n'.join(line for line in result['stdout'].splitlines() if relevant.search(line))
    return result

paths = ['/var/www/comparacel-api/current', '/var/www/comparacel-frontend/current', '/var/www/comparacel-admin-integrations/current']
files = {}
for name in ['comparacel-api', 'comparacel-frontend', 'comparacel-admin', 'comparacel-admin-tls-template']:
    path = Path('/etc/nginx/sites-available') / name
    if path.is_file():
        text = path.read_text()
        files[str(path)] = {'sha256': hashlib.sha256(text.encode()).hexdigest(), 'contents': text}

environments = {}
for name in ['/var/www/comparacel-api/current/.env', '/var/www/comparacel-frontend/shared/production.env']:
    path = Path(name)
    if path.is_file():
        # Record presence only. Do not export secret values or private keys.
        names = re.findall(r'^\s*([A-Z_][A-Z0-9_]*)\s*=', path.read_text(), re.M)
        environments[name] = {'keys': sorted(set(names)), 'mode': oct(path.stat().st_mode & 0o777)}

report = {
    'architecture': platform.machine(),
    'cpus': os.cpu_count(),
    'meminfo': Path('/proc/meminfo').read_text(),
    'disk': command(['df', '-h', '/var/www']),
    'docker': command(['docker', 'version', '--format', '{{.Server.Version}}']),
    'compose': command(['docker', 'compose', 'version', '--short']),
    'services': filtered(['systemctl', 'list-units', '--all', '--type=service', '--no-pager', '--no-legend']),
    'timers': filtered(['systemctl', 'list-timers', '--all', '--no-pager', '--no-legend']),
    'processes': filtered(['ps', '-eo', 'pid,ppid,user,comm,args']),
    'rootCrontab': filtered(['crontab', '-l']),
    'wwwDataCrontab': filtered(['crontab', '-u', 'www-data', '-l']),
    'releases': {path: os.path.realpath(path) for path in paths},
    'nginx': files,
    'environmentPresence': environments,
    'nginxSyntax': command(['nginx', '-t']),
    'productionModified': False,
}
print(json.dumps(report))
