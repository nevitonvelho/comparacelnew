#!/usr/bin/env python3
"""Read-only HTTP parity using the actual offline Laravel decoder and snapshot."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import urllib.request
import urllib.error

def verify(snapshot, environment, reference):
    token = None
    for line in environment.read_text().splitlines():
        if line.startswith('FRONTEND_SERVICE_TOKEN='):
            token = json.loads(line.split('=', 1)[1]).replace('$$', '$')
    if not token or len(token) < 32:
        raise RuntimeError('Private service token unavailable')
    counts = {}
    def check(batch):
        req = urllib.request.Request('http://127.0.0.1:28082/api/v1/internal/get',
            data=json.dumps({'paths': [d['path'] for d in batch]}).encode(), method='POST',
            headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json',
                     'Host': 'api.comparacel.com.br'})
        with urllib.request.urlopen(req, timeout=30) as response:
            actual = json.load(response)
        if actual.get('documents') != batch:
            raise RuntimeError('Snapshot HTTP document or version mismatch; values redacted')
        for document in batch:
            root = document['path'].split('/')[0]
            counts[root] = counts.get(root, 0) + 1
    with (snapshot.parent / 'offline-reference-private.log').open('xb') as diagnostics:
        proc = subprocess.Popen(['php', str(reference), str(snapshot)], stdout=subprocess.PIPE, stderr=diagnostics)
        try:
            batch = []
            for line in proc.stdout:
                batch.append(json.loads(line))
                if len(batch) == 100:
                    check(batch)
                    batch = []
            if batch:
                check(batch)
            if proc.wait(timeout=30) != 0:
                raise RuntimeError('Offline Laravel reference failed')
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
            proc.stdout.close()
    manifest = json.loads((snapshot / 'manifest.json').read_text())
    products = next(t['rows'] for t in manifest['tables'] if t['name'] == 'products')
    if counts.get('products') != products:
        raise RuntimeError('Product parity coverage incomplete')
    with urllib.request.urlopen('http://127.0.0.1:28082/readyz', timeout=15) as response:
        if response.status != 200:
            raise RuntimeError('Candidate not ready')
    report = {'httpSnapshotParityPassed': True, 'exactDataAndVersions': True,
              'documentsByCollection': counts, 'reference': 'offline actual Laravel decoder; no source database access',
              'snapshot': hashlib.sha256((snapshot / 'manifest.json').read_bytes()).hexdigest(),
              'snapshotIsFinal': False, 'productionTrafficModified': False}
    (snapshot.parent / 'http-parity-report.json').write_text(json.dumps(report, indent=2) + '\n')
    return report

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--snapshot', type=Path, required=True)
    parser.add_argument('--environment', type=Path, required=True)
    parser.add_argument('--reference', type=Path, required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(verify(args.snapshot, args.environment, args.reference)))
    except Exception:
        print('Server candidate parity failed; private values redacted.', file=__import__('sys').stderr)
        raise SystemExit(1)
