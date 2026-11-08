"""Integration check against the existing development PostgreSQL, never production."""
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import tarfile
import tempfile
import unittest
from unittest.mock import patch
import uuid

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('go_backup', ROOT / 'backend-go/scripts/backup-go-runtime.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class BackupTest(unittest.TestCase):
    def test_dump_and_media_restore_and_corruption_rejection(self):
        database = 'backup_' + uuid.uuid4().hex[:16] + '_test'
        restored = database + '_restore'
        docker = ['docker', 'compose', '-f', str(ROOT / 'backend-go/compose.yaml'), 'exec', '-T', 'postgres']
        env = dict(__import__('os').environ, FRONTEND_SERVICE_TOKEN='development-backup-fixture-token-32bytes')
        def run(args, **kwargs):
            return subprocess.run(docker + args, env=env, check=True, capture_output=True, **kwargs)
        def sql(db, query):
            return run(['psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'comparacel', '-d', db, '-c', query]).stdout
        parent = ROOT / 'data/migration-private'
        parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        directory = Path(tempfile.mkdtemp(prefix='go-backup-fixture-', dir=parent))
        media = directory / 'media'
        media.mkdir()
        payload = b'Go media snapshot fixture\x00\xff'
        (media / 'fixture.bin').write_bytes(payload)
        environment = directory / 'release.env'
        environment.write_text('')
        compose = directory / 'compose.json'
        compose.write_text(json.dumps({'name': 'comparacel-go-dev', 'services': {
            'postgres': {'image': 'postgres:18.6', 'environment': {'POSTGRES_DB': database}},
            'api': {'image': 'comparacel-go-candidate:20261031', 'volumes': [str(media) + ':/data/media']},
        }}))
        try:
            run(['createdb', '-U', 'comparacel', database])
            run(['createdb', '-U', 'comparacel', restored])
            sql(database, "CREATE TABLE firebase_storage_objects(local_path text,sha256 text,size_bytes bigint); INSERT INTO firebase_storage_objects VALUES ('fixture.bin','" + hashlib.sha256(payload).hexdigest() + "'," + str(len(payload)) + "); CREATE TABLE fixture_data(value text); INSERT INTO fixture_data VALUES ('preserved');")
            original_run = subprocess.run
            inserted = False
            def concurrent_write(args, **kwargs):
                nonlocal inserted
                if 'pg_dump' in args and not inserted:
                    inserted = True
                    (media / 'later.bin').write_bytes(b'later')
                    sql(database, "INSERT INTO firebase_storage_objects VALUES ('later.bin','" + hashlib.sha256(b'later').hexdigest() + "',5); INSERT INTO fixture_data VALUES ('after-snapshot');")
                return original_run(args, **kwargs)
            with patch.object(module.subprocess, 'run', side_effect=concurrent_write):
                report = module.backup(environment, compose, directory / 'backups')
            self.assertTrue(inserted)
            self.assertTrue(report['complete'])
            self.assertTrue(report['postgresAndMediaShareSnapshot'])
            self.assertEqual(report['uniqueMediaFiles'], 1)
            saved = next((directory / 'backups').iterdir())
            with tarfile.open(saved / 'media.tar') as archive:
                self.assertEqual(archive.getnames(), ['fixture.bin'])
                self.assertEqual(archive.extractfile('fixture.bin').read(), payload)
            run(['pg_restore', '-U', 'comparacel', '-d', restored, '--exit-on-error'], input=(saved / 'postgres.dump').read_bytes())
            self.assertEqual(sql(restored, 'SELECT value FROM fixture_data').strip(), b'preserved')
            self.assertEqual(sql(database, 'SELECT count(*) FROM firebase_storage_objects').strip(), b'2')
            self.assertEqual(sql(restored, 'SELECT count(*) FROM firebase_storage_objects').strip(), b'1')
            self.assertEqual(sql(restored, 'SELECT sha256 FROM firebase_storage_objects').strip().decode(), hashlib.sha256(payload).hexdigest())
            (media / 'fixture.bin').write_bytes(b'x' * len(payload))
            with self.assertRaisesRegex(RuntimeError, 'hash differs'):
                module.backup(environment, compose, directory / 'corrupt-backups')
            self.assertFalse(list((directory / 'corrupt-backups').glob('*/manifest.json')))
            self.assertTrue((saved / 'manifest.json').exists())
        finally:
            run(['dropdb', '-U', 'comparacel', '--if-exists', restored])
            run(['dropdb', '-U', 'comparacel', '--if-exists', database])

if __name__ == '__main__':
    unittest.main()
