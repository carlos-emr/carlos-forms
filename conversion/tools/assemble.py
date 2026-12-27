#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Build one self-contained native form ZIP per selected authoring directory.

Use the standalone native form toolkit and authorized local files only.
A build never installs a form or changes the site's permissions.
"""
import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

import media


def permissions(package, manifest):
    """List the requested site permissions across all presentations for manual review."""
    sources = set()
    for name in manifest['sha256']:
        if not re.fullmatch(r'assets/([^/]+/)?(registration|storage|behaviour)\.json', name):
            continue
        part = json.loads(package.read(name))
        sources.update(part.get('history', {}).get('sources', []))
        if part.get('source'):
            sources.add(part['source'])
        for use in part.get('operations', {}).values():
            source = use.get('input', {}).get('source')
            if use['operation'].startswith('form.') and isinstance(source, str):
                sources.add(source)
    aliases = json.loads(package.read('assets/registration.json')).get('aliases', {})
    asked = {'sources': sources, 'settings': manifest['requires'].get('settings', []),
             'addresses': [entry['path'] for entry in aliases.get('paths', [])],
             'names': [*aliases.get('names', []), *aliases.get('classes', [])]}
    return {key: sorted(set(values)) for key, values in asked.items() if values}


def proposal(archive, previous):
    with zipfile.ZipFile(archive) as package:
        raw = package.read('manifest.json')
        manifest = json.loads(raw)
        requested = permissions(package, manifest)
    form_id = manifest['id']
    if form_id not in previous or requested != previous[form_id]:
        raise ValueError(f'{form_id}: permissions differ from 3.0.0. Omit --review-grants and review individually.')
    return {'id': form_id, 'release': manifest['release'], 'manifest': hashlib.sha256(raw).hexdigest(), **requested}


def pack(form, packer, sources, staged, verify):
    """Assemble outside the repository. Never fall back to another source of images."""
    if form.is_symlink():
        raise ValueError(f'{form}: expected a form directory, not a link')
    with tempfile.TemporaryDirectory() as work:
        draft = Path(work) / form.name
        shutil.copytree(form, draft, symlinks=True, ignore=shutil.ignore_patterns('review', 'media'))
        root = sources / form.name if sources else form
        directory = root / 'media'
        if directory.is_symlink() or root.is_symlink():
            raise ValueError(f'{directory}: expected a local media directory, not a link')
        if directory.exists():
            shutil.copytree(directory, draft / 'media', symlinks=True)
        if verify:
            media.verify(form, draft / 'media')
        archive = staged / 'package.zip'
        subprocess.run([sys.executable, str(packer), 'pack', str(draft), str(archive)], check=True)
        if not archive.is_file():
            raise ValueError('Use the native form toolkit with ZIP support')
        with zipfile.ZipFile(archive) as package:
            manifest = json.loads(package.read('manifest.json'))
        if manifest['id'] != form.name:
            raise ValueError(f'{form}: form id must match the directory name')
        return archive.rename(staged / f"{form.name}-{manifest['release']}.zip")


def assemble(repository, toolkit, output, names=(), sources=None, verify_sources=False, review_grants=False):
    authoring = repository / 'authoring'
    forms = {file.parent.name: file.parent for file in sorted(authoring.glob('*/form.json'))}
    if not forms or set(names) - forms.keys():
        raise ValueError(f'{authoring}: no forms or unknown form ids {sorted(set(names) - forms.keys())}')
    if output.is_symlink() or output.exists() and any(output.iterdir()):
        raise ValueError(f'{output}: use a new or empty directory')
    packer = toolkit / 'scripts/native-forms/pack.py'
    if not packer.is_file():
        raise ValueError(f'{packer}: missing native form toolkit')
    if sources and not sources.is_dir():
        raise ValueError(f'{sources}: expected a directory of authorized sources')
    if review_grants:
        prior = json.loads((authoring / 'grants-3.0.0.json').read_text(encoding='utf-8'))
        previous = {entry['id']: {k: v for k, v in entry.items() if k not in ('id', 'release', 'manifest')}
                    for entry in prior['packages']}
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        staged = Path(temp) / 'packages'
        staged.mkdir(mode=0o700)
        grants = []
        for name in sorted(set(names) or forms.keys()):
            archive = pack(forms[name], packer, sources, staged, verify_sources)
            if review_grants:
                grants.append(proposal(archive, previous))
        if grants:
            (staged / 'grants-for-review.json').write_text(
                json.dumps({'format': 1, 'packages': grants}, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
        staged.rename(output)
    print(f'{len(set(names) or forms)} packages in {output}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('repository', type=Path)
    parser.add_argument('toolkit', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('names', nargs='*', metavar='FORM_ID')
    parser.add_argument('--sources', type=Path, help='use DIR/<form-id>/media in place of authoring/<form-id>/media')
    parser.add_argument('--verify-sources', action='store_true', help='compare media with the historical review inventory')
    parser.add_argument('--review-grants', action='store_true', help='propose a local grant file for unchanged permissions')
    try:
        assemble(**vars(parser.parse_intermixed_args()))
    except (OSError, ValueError, subprocess.CalledProcessError, zipfile.BadZipFile) as error:
        sys.exit(str(error))
