#!/usr/bin/env python3
"""Consistent PostgreSQL + referenced immutable media backup, without PHP/MySQL."""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import shutil
import subprocess
import tarfile
import time

def prune_backups(destination, current, retention_days, now=None):
    """Only verified backups in our format, after a new backup completed."""
    if not 1 <= retention_days <= 365:
        raise RuntimeError('Invalid backup retention')
    eligible = []
    for path in destination.iterdir():
        if path.is_symlink() or not path.is_dir() or not re.fullmatch(r'\d{8}T\d{6}Z', path.name):
            continue
        try:
            timestamp = datetime.datetime.strptime(path.name, '%Y%m%dT%H%M%SZ').replace(tzinfo=datetime.timezone.utc).timestamp()
            manifest_file = path / 'manifest.json'
            if manifest_file.is_symlink():
                continue
            manifest = json.loads(manifest_file.read_text())
            if not isinstance(manifest, dict):
                continue
            if manifest.get('format') != 'comparacel-go-backup-v1' or manifest.get('complete') is not True:
                continue
            eligible.append((path, timestamp, manifest))
        except (ValueError, OSError):
            continue
    protected = {current, *(p for p, _, _ in sorted(eligible, key=lambda item: item[1])[-2:])}
    cutoff = (time.time() if now is None else now) - retention_days * 86400
    allowed = {'postgres.dump', 'media.tar', 'compose-private.json', 'manifest.json', 'private-diagnostics.log'}
    removed = 0
    for path, timestamp, manifest in eligible:
        if path in protected or timestamp >= cutoff:
            continue
        try:
            members = list(path.iterdir())
            if any(x.name not in allowed or x.is_symlink() or not x.is_file() for x in members):
                continue
            hashes = manifest.get('sha256', {})
            if set(hashes) != {'postgres.dump', 'media.tar', 'compose-private.json'}:
                continue
            valid = True
            for name, expected in hashes.items():
                with (path / name).open('rb') as stream:
                    valid = valid and hashlib.file_digest(stream, 'sha256').hexdigest() == expected
            if not valid:
                continue
            shutil.rmtree(path)
            removed += 1
        except OSError:
            continue
    return removed

class HashReader:
    def __init__(self, stream, destination, minimum_free):
        self.stream = stream
        self.digest = hashlib.sha256()
        self.destination = destination
        self.minimum_free = minimum_free
    def read(self, size):
        if shutil.disk_usage(self.destination).free < self.minimum_free + size:
            raise RuntimeError('Backup disk reserve reached')
        data = self.stream.read(size)
        self.digest.update(data)
        return data

def backup(environment, compose, destination, minimum_free=1024**3, retention_days=14):
    os.umask(0o077)
    if not 1 <= retention_days <= 365:
        raise RuntimeError('Invalid backup retention')
    base = ['docker', 'compose', '--env-file', str(environment.resolve()), '-f', str(compose.resolve()), '--profile', 'workers']
    result = subprocess.run(base + ['config', '--format', 'json'], capture_output=True, check=True)
    config = json.loads(result.stdout)
    database = config['services']['postgres']['environment']['POSTGRES_DB']
    if not re.fullmatch('[A-Za-z_][A-Za-z0-9_]{0,62}', database):
        raise RuntimeError('Invalid backup database')
    media = next(Path(v['source']) for v in config['services']['api']['volumes'] if v['target'] == '/data/media').resolve(strict=True)
    destination.mkdir(parents=True, exist_ok=True, mode=0o700)
    directory = destination / time.strftime('%Y%m%dT%H%M%SZ', time.gmtime())
    directory.mkdir(mode=0o700)
    (directory / 'compose-private.json').write_bytes(result.stdout)
    psql = base + ['exec', '-T', 'postgres', 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'comparacel', '-d', database]
    diagnostics = open(directory / 'private-diagnostics.log', 'wb')
    holder = subprocess.Popen(psql, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=diagnostics)
    try:
        holder.stdin.write(b'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\nSELECT pg_export_snapshot();\n')
        holder.stdin.flush()
        snapshot = holder.stdout.readline().decode().strip()
        if not re.fullmatch('[0-9A-Fa-f-]{5,100}', snapshot):
            raise RuntimeError('Could not hold backup snapshot')
        query = "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET TRANSACTION SNAPSHOT '" + snapshot + "'; SELECT COALESCE(json_agg(json_build_object('path',local_path,'sha256',sha256,'size',size_bytes)),'[]'::json) FROM firebase_storage_objects; COMMIT;"
        records = json.loads(subprocess.run(psql + ['-c', query], stdout=subprocess.PIPE, stderr=diagnostics, check=True, timeout=120).stdout)
        media_bytes = sum({r['path']: r['size'] for r in records}.values())
        dump_budget = shutil.disk_usage(directory).free - media_bytes - minimum_free
        if dump_budget < 64 * 1024**2:
            raise RuntimeError('Insufficient space for backup and disk reserve')
        def limit_dump():
            resource.setrlimit(resource.RLIMIT_FSIZE, (dump_budget, dump_budget))
        dump = directory / 'postgres.dump.partial'
        with dump.open('xb') as stream:
            subprocess.run(base + ['exec', '-T', 'postgres', 'pg_dump', '-U', 'comparacel', '-d', database,
                                  '--format=custom', '--no-owner', '--no-acl', '--snapshot=' + snapshot],
                           stdout=stream, stderr=diagnostics, check=True, timeout=1200, preexec_fn=limit_dump)
            stream.flush()
            os.fsync(stream.fileno())
        dump.rename(directory / 'postgres.dump')
        objects = {}
        for record in records:
            relative = Path(record['path'])
            if relative.is_absolute() or '..' in relative.parts:
                raise RuntimeError('Unsafe media path in backup snapshot')
            if record['path'] in objects and objects[record['path']] != record:
                raise RuntimeError('Conflicting media metadata')
            objects[record['path']] = record
        with tarfile.open(directory / 'media.tar.partial', 'w') as archive:
            for name, record in sorted(objects.items()):
                path = media / name
                if path.is_symlink() or not path.resolve(strict=True).is_relative_to(media):
                    raise RuntimeError('Referenced media escaped backup root')
                with path.open('rb') as stream:
                    initial = os.fstat(stream.fileno())
                    if initial.st_size != record['size']:
                        raise RuntimeError('Referenced media size differs')
                    info = archive.gettarinfo(str(path), arcname=name)
                    reader = HashReader(stream, directory, minimum_free)
                    archive.addfile(info, reader)
                    final = os.fstat(stream.fileno())
                    if reader.digest.hexdigest() != record['sha256'] or (initial.st_ino, initial.st_size, initial.st_mtime_ns) != (final.st_ino, final.st_size, final.st_mtime_ns):
                        raise RuntimeError('Referenced media changed or hash differs')
        (directory / 'media.tar.partial').rename(directory / 'media.tar')
        holder.stdin.write(b'ROLLBACK;\n\\q\n')
        holder.stdin.flush()
        holder.stdin.close()
        if holder.wait(timeout=20) != 0:
            raise RuntimeError('Backup snapshot holder failed')
        hashes = {}
        for name in ['postgres.dump', 'media.tar', 'compose-private.json']:
            with (directory / name).open('rb') as stream:
                hashes[name] = hashlib.file_digest(stream, 'sha256').hexdigest()
        manifest = {'format': 'comparacel-go-backup-v1', 'complete': True, 'postgresAndMediaShareSnapshot': True, 'mediaObjects': len(records),
                    'uniqueMediaFiles': len(objects), 'sha256': hashes, 'cacheRebuildRequiredOnRestore': True,
                    'sourceDatabaseModified': False, 'retentionDays': retention_days}
        (directory / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
        removed = prune_backups(destination, directory, retention_days)
        return dict(manifest, expiredBackupsRemoved=removed)
    finally:
        if holder.poll() is None:
            holder.kill()
            holder.wait()
        if holder.stdin and not holder.stdin.closed:
            holder.stdin.close()
        if holder.stdout:
            holder.stdout.close()
        diagnostics.close()

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--environment', type=Path, required=True)
    parser.add_argument('--compose', type=Path, required=True)
    parser.add_argument('--destination', type=Path, required=True)
    parser.add_argument('--minimum-free-bytes', type=int, default=1024**3)
    parser.add_argument('--retention-days', type=int, default=14)
    args = parser.parse_args()
    try:
        if args.minimum_free_bytes < 1024**3:
            raise RuntimeError('Minimum disk reserve is one GiB')
        print(json.dumps(backup(args.environment, args.compose, args.destination, args.minimum_free_bytes, args.retention_days)))
    except Exception:
        print('Go backup incomplete; inspect private diagnostics; no existing backup removed.', file=__import__('sys').stderr)
        raise SystemExit(1)
