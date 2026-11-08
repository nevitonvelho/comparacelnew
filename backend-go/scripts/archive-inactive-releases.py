#!/usr/bin/env python3
"""Archive inactive ComparaCel code releases before an acknowledged offload.

No databases, media roots, shared configuration or backup directories are removed.
Keep current, the two newest versions, and every process working directory.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

ROOTS = [Path('/var/www') / name / 'releases' for name in
         ['comparacel-api', 'comparacel-frontend', 'comparacel-admin-integrations']]
NAME = re.compile(r'^20\d{6}-[A-Za-z0-9_-]+$')

def protected(root):
    current = (root.parent / 'current').resolve(strict=True)
    versions = sorted(p for p in root.iterdir() if p.is_dir() and not p.is_symlink() and NAME.fullmatch(p.name))
    keep = {current, *versions[-2:]}
    for cwd in Path('/proc').glob('[0-9]*/cwd'):
        try:
            parts = cwd.resolve(strict=True).relative_to(root).parts
            if parts:
                keep.add(root / parts[0])
        except (OSError, ValueError):
            pass
    return keep

def plan():
    selected, keep = [], []
    for root in ROOTS:
        if not root.is_dir() or root.is_symlink():
            raise RuntimeError('Expected release root missing or symlinked')
        preserved = protected(root)
        keep.extend(str(p) for p in sorted(preserved))
        for path in sorted(root.iterdir()):
            if path.is_dir() and not path.is_symlink() and NAME.fullmatch(path.name) and path not in preserved:
                selected.append(str(path))
    return {'selected': selected, 'protected': keep, 'createdAt': time.time()}

def validate(paths):
    for value in paths:
        path = Path(value)
        if path.parent not in ROOTS or not NAME.fullmatch(path.name) or path.is_symlink() or path.resolve() != path:
            raise RuntimeError('Unsafe release path')
        if path in protected(path.parent):
            raise RuntimeError('Release is now protected or active')

def excluded(parts):
    return parts[-2:] == ('.next', 'cache') or parts[-3:] == ('.next', 'server', 'route-cache')

def fingerprint(root):
    digest = hashlib.sha256()
    for current, directories, files in os.walk(root, followlinks=False):
        parent = Path(current)
        directories[:] = sorted(d for d in directories if not excluded((parent / d).relative_to(root).parts))
        for name in sorted(directories + files):
            path = parent / name
            stat = path.lstat()
            relative = str(path.relative_to(root))
            # Directory mtimes can change through excluded regenerable caches.
            value = [relative, stat.st_mode, stat.st_size if not path.is_dir() else 0,
                     stat.st_mtime_ns if not path.is_dir() else 0,
                     os.readlink(path) if path.is_symlink() else '']
            digest.update(json.dumps(value, ensure_ascii=True).encode() + b'\n')
    return digest.hexdigest()

def archive(plan_file):
    data = json.loads(plan_file.read_text())
    paths = data['selected']
    if not paths:
        raise RuntimeError('No releases selected')
    validate(paths)
    before = {path: fingerprint(Path(path)) for path in paths}
    args = ['nice', '-n', '19', 'ionice', '-c', '3', 'tar', '-C', '/var/www',
            '--exclude=*/.next/cache', '--exclude=*/.next/server/route-cache', '-czf', '-']
    args.extend(str(Path(path).relative_to('/var/www')) for path in paths)
    process = subprocess.Popen(args, stdout=subprocess.PIPE)
    digest, length = hashlib.sha256(), 0
    for chunk in iter(lambda: process.stdout.read(1024 * 1024), b''):
        sys.stdout.buffer.write(chunk)
        digest.update(chunk)
        length += len(chunk)
    sys.stdout.buffer.flush()
    if process.wait() != 0:
        raise RuntimeError('Archive incomplete; discard output')
    validate(paths)
    if any(fingerprint(Path(path)) != before[path] for path in paths):
        raise RuntimeError('Release changed during archive; discard output')
    data.update({'fingerprints': before, 'archiveSHA256': digest.hexdigest(), 'archiveBytes': length, 'archiveComplete': True})
    metadata = plan_file.with_suffix('.archive.json')
    metadata.write_text(json.dumps(data))
    metadata.chmod(0o600)

def apply(plan_file, acknowledged):
    data = json.loads(plan_file.with_suffix('.archive.json').read_text())
    if not data.get('archiveComplete') or acknowledged != data.get('archiveSHA256') or not re.fullmatch('[a-f0-9]{64}', acknowledged or ''):
        raise RuntimeError('Verified off-server archive acknowledgement required')
    # Keep every API release on the server as an extra safeguard for PHP
    # storage layouts and immediate rollback. Offload only frontend/Node code.
    paths = [path for path in data['selected'] if Path(path).parent.parent.name in
             ['comparacel-frontend', 'comparacel-admin-integrations']]
    if not paths:
        raise RuntimeError('No eligible frontend/integration releases')
    validate(paths)
    if any(fingerprint(Path(path)) != data['fingerprints'][path] for path in paths):
        raise RuntimeError('Release changed after archive')
    before = shutil.disk_usage('/var/www').free
    removed = []
    for path in paths:
        validate([path])
        if fingerprint(Path(path)) != data['fingerprints'][path]:
            raise RuntimeError('Release changed before removal')
        shutil.rmtree(path)
        removed.append(path)
    return {'removed': removed, 'archiveSHA256': acknowledged, 'freeBefore': before,
            'freeAfter': shutil.disk_usage('/var/www').free, 'currentAndPreviousPreserved': True,
            'allApiReleasesPreserved': True,
            'databasesMediaSharedConfigurationAndBackupsModified': False}

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--mode', choices=['plan', 'archive', 'apply'], default='plan')
    parser.add_argument('--plan-file', type=Path)
    parser.add_argument('--ack-archive-sha')
    args = parser.parse_args()
    os.nice(15)
    if args.mode == 'plan':
        print(json.dumps(plan()))
    elif args.mode == 'archive':
        archive(args.plan_file)
    else:
        print(json.dumps(apply(args.plan_file, args.ack_archive_sha)))
