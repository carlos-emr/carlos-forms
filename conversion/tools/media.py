#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Optional migration of previously reviewed images and PDFs from authorized local files.

Write private media directories for assembling historical content. No network requests,
checkout conventions or package grants. New forms can provide their own media directly.
"""
import argparse
import hashlib
import json
import re
import shutil
import sys
import tempfile
from pathlib import Path


def digest(path):
    with path.open('rb') as stream:
        sha = hashlib.sha256()
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            sha.update(block)
        return sha.hexdigest()


def inventory(directory):
    """Historical comparisons only. pack.py always computes the actual package digests."""
    return {path.relative_to(directory).as_posix(): {'sha256': digest(path)}
            for path in sorted(directory.rglob('*')) if path.is_file() and not path.is_symlink()}


def reviewed(form):
    path = form / 'review/media.json'
    if not path.exists():
        return {}
    entries = json.loads(path.read_text(encoding='utf-8'))
    for name in entries:
        if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]*(/[A-Za-z0-9][A-Za-z0-9_.-]*){0,3}', name):
            raise ValueError(f'{path}: invalid media path {name!r}')
    return entries


def verify(form, directory):
    expected, actual = reviewed(form), inventory(directory)
    errors = [name for name in sorted(expected.keys() | actual.keys()) if expected.get(name) != actual.get(name)]
    if errors:
        raise ValueError(f'{form.name}: differs from review/media.json: {", ".join(errors)}')


def collect(repository, output, sources):
    """Find historical source files by content, even when their original names differed."""
    required = {}
    for definition in sorted((repository / 'authoring').glob('*/form.json')):
        for path, record in reviewed(definition.parent).items():
            target = Path(definition.parent.name) / 'media' / path
            required.setdefault(record['sha256'], []).append(target)
    if not required:
        raise ValueError(f'{repository}: no media inventory')
    if output.exists():
        raise ValueError(f'{output}: choose a new private directory')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        staged = Path(temp) / 'sources'
        staged.mkdir(mode=0o700)
        for source in sources:
            if not source.is_dir():
                raise ValueError(f'{source}: expected a directory')
            for file in source.rglob('*'):
                if file.suffix.lower() not in ('.png', '.jpg', '.jpeg', '.pdf') or file.is_symlink() or not file.is_file():
                    continue
                key = digest(file)
                for name in required.pop(key, []):
                    target = staged / name
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(file, target)
                    if digest(target) != key:
                        raise ValueError(f'{name}: changed while copying')
        if required:
            missing = ', '.join(str(path) for group in required.values() for path in group)
            raise ValueError(f'missing historical media: {missing}')
        staged.rename(output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('repository', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('sources', nargs='+', type=Path)
    args = parser.parse_args()
    try:
        collect(args.repository, args.output, args.sources)
    except (OSError, ValueError) as error:
        sys.exit(str(error))
