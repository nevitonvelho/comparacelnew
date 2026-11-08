#!/usr/bin/env python3
"""Bound only regenerable Next route-cache files; never touch app, media or DB."""
import argparse
import json
import os
from pathlib import Path
import time


def clean(releases, active, maximum=2 * 1024**3, minimum_free=3 * 1024**3,
          max_age=15 * 60, protect_seconds=60, apply=False, now=None):
    now = time.time() if now is None else now
    releases = Path(releases).resolve()
    active = Path(active).resolve()
    files = []
    for release in releases.iterdir():
        if release.is_symlink() or not release.is_dir():
            continue
        root = release / '.next/server/route-cache'
        if not root.is_dir() or root.is_symlink():
            continue
        for path in root.rglob('*'):
            if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(root.resolve()):
                continue
            stat = path.stat()
            files.append((path, stat, release.resolve() != active))
    total = sum(stat.st_size for _, stat, _ in files)
    removed = 0
    freed = 0
    for path, old, inactive in sorted(files, key=lambda item: (not item[2], item[1].st_mtime)):
        space = os.statvfs(releases)
        free = space.f_bavail * space.f_frsize
        if now - old.st_mtime < protect_seconds:
            continue
        if not (inactive or now - old.st_mtime > max_age or total > maximum or free < minimum_free):
            continue
        try:
            current = path.stat()
            if (current.st_ino, current.st_mtime_ns, current.st_size) != (old.st_ino, old.st_mtime_ns, old.st_size):
                continue
            if apply:
                path.unlink()
            total -= old.st_size
            freed += old.st_size
            removed += 1
        except FileNotFoundError:
            continue
    return {'apply': apply, 'filesRemoved': removed, 'bytesFreed': freed, 'bytesRemaining': total}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--releases', default='/var/www/comparacel-frontend/releases')
    parser.add_argument('--active', default='/var/www/comparacel-frontend/current')
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    print(json.dumps(clean(args.releases, args.active, apply=args.apply)))
