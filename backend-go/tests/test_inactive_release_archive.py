import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('offload', Path(__file__).resolve().parents[1] / 'scripts/archive-inactive-releases.py')
offload = importlib.util.module_from_spec(spec)
spec.loader.exec_module(offload)

class OffloadProtection(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.base = Path(self.directory.name)
        self.root = self.base / 'comparacel-frontend/releases'
        self.root.mkdir(parents=True)
        self.versions = [self.root / f'2026100{i}-fixture' for i in [1, 2, 3]]
        for version in self.versions:
            version.mkdir()
            (version / 'app.js').write_text('fixture code')
        (self.root.parent / 'current').symlink_to(self.versions[-1])
        self.original = offload.ROOTS
        offload.ROOTS = [self.root]
    def tearDown(self):
        offload.ROOTS = self.original
        self.directory.cleanup()
    def test_plan_preserves_current_and_previous(self):
        self.assertEqual(offload.plan()['selected'], [str(self.versions[0])])
        with self.assertRaises(RuntimeError):
            offload.validate([str(self.versions[1])])
    def test_old_current_stays_protected(self):
        current = self.root.parent / 'current'
        current.unlink()
        current.symlink_to(self.versions[0])
        self.assertEqual(offload.plan()['selected'], [])
    def test_outside_and_symlink_releases_are_refused(self):
        outside = self.base / '20260930-outside'
        outside.mkdir()
        link = self.root / '20260930-symlink'
        link.symlink_to(outside)
        for path in [outside, link]:
            with self.assertRaises(RuntimeError):
                offload.validate([str(path)])
    def test_code_change_detected_cache_change_excluded(self):
        old = self.versions[0]
        cache = old / '.next/cache'
        cache.mkdir(parents=True)
        (cache / 'entry').write_text('old cache')
        before = offload.fingerprint(old)
        (cache / 'entry').write_text('new cache bytes')
        self.assertEqual(before, offload.fingerprint(old))
        (old / 'app.js').write_text('new code')
        self.assertNotEqual(before, offload.fingerprint(old))
    def test_changed_release_refused_even_with_acknowledgement(self):
        plan = self.base / 'plan.json'
        data = offload.plan()
        data.update(archiveComplete=True, archiveSHA256='a' * 64,
                    fingerprints={str(self.versions[0]): offload.fingerprint(self.versions[0])})
        plan.with_suffix('.archive.json').write_text(json.dumps(data))
        (self.versions[0] / 'app.js').write_text('changed after export')
        with self.assertRaises(RuntimeError):
            offload.apply(plan, 'a' * 64)
        self.assertTrue(self.versions[0].exists())
    def test_wrong_archive_acknowledgement_refused(self):
        plan = self.base / 'plan.json'
        data = offload.plan()
        data.update(archiveComplete=True, archiveSHA256='a' * 64)
        plan.with_suffix('.archive.json').write_text(json.dumps(data))
        with self.assertRaises(RuntimeError):
            offload.apply(plan, 'b' * 64)
        self.assertTrue(self.versions[0].exists())

if __name__ == '__main__':
    unittest.main()
