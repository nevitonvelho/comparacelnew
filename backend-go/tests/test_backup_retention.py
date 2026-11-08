import datetime
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('go_backup_retention', Path(__file__).resolve().parents[1] / 'scripts/backup-go-runtime.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class RetentionTest(unittest.TestCase):
    def test_preserves_recent_corrupt_unknown_and_external_files(self):
        now = 1793480000
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            def saved(days):
                name = datetime.datetime.fromtimestamp(now - days * 86400, datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
                path = root / name
                path.mkdir()
                hashes = {}
                for file in ['postgres.dump', 'media.tar', 'compose-private.json']:
                    (path / file).write_bytes(b'fixture')
                    hashes[file] = hashlib.sha256(b'fixture').hexdigest()
                (path / 'manifest.json').write_text(json.dumps({'format': 'comparacel-go-backup-v1', 'complete': True, 'sha256': hashes}))
                return path
            current, yesterday, recent, expired, corrupt, unknown = [saved(days) for days in [0, 1, 10, 16, 20, 21]]
            (corrupt / 'postgres.dump').write_bytes(b'corrupt')
            (unknown / 'unexpected').write_text('preserve')
            outside = root / 'external'
            outside.mkdir()
            (root / '19990101T000000Z').symlink_to(outside, target_is_directory=True)
            self.assertEqual(module.prune_backups(root, current, 14, now), 1)
            self.assertFalse(expired.exists())
            self.assertTrue(all(p.exists() for p in [current, yesterday, recent, corrupt, unknown, outside]))

    def test_keeps_two_successful_backups_even_after_long_gap(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            for name in ['20200101T000000Z', '20200102T000000Z']:
                path = root / name
                path.mkdir()
                (path / 'manifest.json').write_text(json.dumps({'format': 'comparacel-go-backup-v1', 'complete': True}))
            self.assertEqual(module.prune_backups(root, root / '20200102T000000Z', 14), 0)

if __name__ == '__main__':
    unittest.main()
