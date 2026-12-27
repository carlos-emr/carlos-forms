# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Run with NATIVE_FORMS_TOOLKIT set to the extracted standalone toolkit."""
import base64
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import assemble
import media

TOOLKIT = os.environ.get('NATIVE_FORMS_TOOLKIT')
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')
PDF = b'%PDF-1.4\n% synthetic packer test\n%%EOF\n'


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value), encoding='utf-8')


class MediaTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.form = self.root / 'repo/authoring/example'
        self.source = self.root / 'private/example/media'
        self.output = self.root / 'out'
        write(self.form / 'form.json', {
            'format': 1, 'id': 'example', 'edition': '2026', 'release': '3.0.1', 'title': 'Synthetic',
            'language': 'en', 'region': 'CA', 'license': 'CC0-1.0', 'copyright': 'Synthetic test',
            'pages': [{'text': 'Example'}]})
        (self.form / 'LICENSE.md').write_text('Synthetic test')
        write(self.form / 'layout.json', {'pages': [
            {'id': 'pageOne', 'label': 'Page', 'items': [
                {'kind': 'image', 'asset': 'assets/photo.png', 'alt': 'Synthetic'}]}]})
        write(self.form / 'reports.json', {'format': 1, 'reports': {
            'example': {'title': 'Example', 'sheets': [
                {'id': 'paper', 'background': {'asset': 'assets/print/sheet.pdf'}}]}}})
        (self.source / 'print').mkdir(parents=True)
        (self.source / 'photo.png').write_bytes(PNG)
        (self.source / 'print/sheet.pdf').write_bytes(PDF)

    def test_migration_by_content_keeps_paths_and_refuses_incomplete_set(self):
        write(self.form / 'review/media.json', media.inventory(self.source))
        (self.source / 'photo.png').rename(self.source / 'previous-name.png')
        media.collect(self.root / 'repo', self.output, [self.source])
        media.verify(self.form, self.output / 'example/media')
        (self.source / 'previous-name.png').unlink()
        with self.assertRaisesRegex(ValueError, 'photo.png'):
            media.collect(self.root / 'repo', self.root / 'incomplete', [self.source])
        self.assertFalse((self.root / 'incomplete').exists())

    def test_migration_rejects_unsafe_paths(self):
        write(self.form / 'review/media.json', {'../photo.png': {'sha256': '0' * 64}})
        with self.assertRaisesRegex(ValueError, 'invalid media path'):
            media.collect(self.root / 'repo', self.output, [self.source])

    def test_optional_source_comparison_detects_changed_bytes(self):
        write(self.form / 'review/media.json', media.inventory(self.source))
        (self.source / 'print/sheet.pdf').write_bytes(PDF + b'\n')
        with self.assertRaisesRegex(ValueError, 'print/sheet.pdf'):
            media.verify(self.form, self.source)

    def build(self, *args, success=True):
        command = [sys.executable, assemble.__file__, self.root / 'repo', TOOLKIT, self.output,
                   '--sources', self.root / 'private', *args]
        result = subprocess.run(command, capture_output=True, text=True)
        self.assertEqual(result.returncode == 0, success, result.stderr)
        return result.stderr

    @unittest.skipUnless(TOOLKIT, 'set NATIVE_FORMS_TOOLKIT for ZIP tests')
    def test_standalone_zip_needs_no_grants_or_source_hashes(self):
        self.build('example')
        archive = self.output / 'example-3.0.1.zip'
        self.assertEqual(list(self.output.iterdir()), [archive])
        with zipfile.ZipFile(archive) as package:
            manifest = json.loads(package.read('manifest.json'))
            self.assertEqual(manifest['formStandard']['type'], 'carlos-modular')
            self.assertEqual(package.read('assets/photo.png'), PNG)
            self.assertEqual(package.read('assets/print/sheet.pdf'), PDF)
            self.assertEqual(package.read('LICENSE.md'), b'Synthetic test')
            questionnaire = json.loads(package.read(manifest['questionnaire']))
            self.assertEqual(questionnaire['resourceType'], 'Questionnaire')
            self.assertEqual(questionnaire['version'], '3.0.1')
            for name, digest in manifest['sha256'].items():
                self.assertEqual(hashlib.sha256(package.read(name)).hexdigest(), digest)
        self.assertFalse((self.form / 'media').exists())
        self.assertIn('empty directory', self.build(success=False))

    @unittest.skipUnless(TOOLKIT, 'set NATIVE_FORMS_TOOLKIT for ZIP tests')
    def test_no_fallback_no_partial_output(self):
        (self.source / 'print/sheet.pdf').unlink()
        for path in [self.form / 'media/print/sheet.pdf', self.root / 'repo/example/assets/print/sheet.pdf']:
            path.parent.mkdir(parents=True)
            path.write_bytes(PDF)
        self.assertIn('sheet.pdf', self.build(success=False))
        self.assertFalse(self.output.exists())

    @unittest.skipUnless(TOOLKIT, 'set NATIVE_FORMS_TOOLKIT for ZIP tests')
    def test_grants_are_opt_in_and_cannot_gain_permissions(self):
        old = {'id': 'example', 'release': '3.0.0', 'manifest': 'a' * 64}
        write(self.form.parent / 'grants-3.0.0.json', {'format': 1, 'packages': [old]})
        self.build('--review-grants')
        grants = json.loads((self.output / 'grants-for-review.json').read_text())
        with zipfile.ZipFile(self.output / 'example-3.0.1.zip') as package:
            new_hash = hashlib.sha256(package.read('manifest.json')).hexdigest()
        self.assertEqual(grants['packages'], [dict(old, release='3.0.1', manifest=new_hash)])
        self.output = self.root / 'new'
        write(self.form / 'registration.json', {'format': 1, 'entries': [{'id': 'example', 'label': 'Sample'}],
                                                'aliases': {'names': ['NewName']}})
        self.assertIn('permissions differ', self.build('--review-grants', success=False))
        self.assertFalse(self.output.exists())


if __name__ == '__main__':
    unittest.main()
