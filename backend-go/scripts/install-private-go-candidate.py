#!/usr/bin/env python3
"""Install only new, private candidate files; never changes active services."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import tarfile

FILES = {
    'deploy/compose.go-only.yaml', 'scripts/verify-go-release.mjs',
    'scripts/backup-go-runtime.py', 'services/search-loopback.py',
    'deploy/comparacel-go-backup.service', 'deploy/comparacel-go-backup.timer',
    'deploy/comparacel-go.service',
}

def install(source, tools_sha):
    if os.geteuid() != 0 or not re.fullmatch(r'/var/tmp/comparacel-go-preparation\.[A-Za-z0-9]+', str(source)) or source.is_symlink():
        raise RuntimeError('Root and private preparation directory required')
    os.umask(0o077)
    if shutil.disk_usage('/var/www').free < 5 * 1024**3:
        raise RuntimeError('Insufficient free space for isolated candidate')
    archive = source / 'deployment-tools.tar.gz'
    with archive.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != tools_sha:
            raise RuntimeError('Deployment tools hash differs')
    images = json.loads((source / 'images-manifest.json').read_text())
    image_file = source / 'images.tar'
    with image_file.open('rb') as stream:
        if image_file.stat().st_size != images['archiveBytes'] or hashlib.file_digest(stream, 'sha256').hexdigest() != images['archiveSHA256']:
            raise RuntimeError('Image bundle incomplete or hash differs')
    release = Path('/var/www/comparacel-go/releases/20261031-go-candidate')
    shared = Path('/var/www/comparacel-go/shared/candidate-20261031')
    media = Path('/var/lib/comparacel-go/media-candidate')
    if any(p.exists() or p.is_symlink() for p in [release, shared, media]):
        raise RuntimeError('Destination already exists; preserve and inspect it')
    with tarfile.open(archive, 'r:gz') as packed:
        members = packed.getmembers()
        if {m.name for m in members} != FILES or len(members) != len(FILES) or any(not m.isfile() for m in members):
            raise RuntimeError('Unexpected deployment archive contents')
        release.mkdir(parents=True, mode=0o700)
        for member in members:
            target = release / member.name
            target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            target.write_bytes(packed.extractfile(member).read())
            target.chmod(0o644 if member.name == 'services/search-loopback.py' else 0o600)
    shared.mkdir(parents=True, mode=0o700)
    for name in ['api.env', 'integrations.env', 'release.env', 'environment-fingerprints.json']:
        shutil.copyfile(source / name, shared / name)
        (shared / name).chmod(0o600)
    replacements = {
        'GO_API_ENV': str(shared / 'api.env'),
        'GO_INTEGRATIONS_ENV': str(shared / 'integrations.env'),
        'GO_SEARCH_PROXY_SCRIPT': str(release / 'services/search-loopback.py'),
    }
    content = (shared / 'release.env').read_text()
    for key, value in replacements.items():
        content, count = re.subn(r'^' + key + r'=.*$', key + '=' + json.dumps(value), content, flags=re.M)
        if count != 1:
            raise RuntimeError('Candidate environment path missing')
    (shared / 'release.env').write_text(content)
    media.mkdir(parents=True, mode=0o750)
    os.chown(media, 10001, 10001)
    report = {'privateCandidateFilesInstalled': True, 'imageBundleHashVerified': True,
              'activeSymlinksModified': False, 'servicesStarted': False,
              'productionTrafficModified': False, 'release': str(release), 'environment': str(shared / 'release.env')}
    (shared / 'installation-report.json').write_text(json.dumps(report, indent=2) + '\n')
    return report

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--tools-sha', required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(install(args.source, args.tools_sha)))
    except Exception:
        print('Candidate installation stopped; preserve private files for inspection.', file=__import__('sys').stderr)
        raise SystemExit(1)
