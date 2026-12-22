#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
media.py <authoring directory of a form> <CARLOS checkout> [repository with the previous packages]: puts the pictures and paper forms of
review/media.json back into media/, each with the bytes that the package was checked with. The last argument defaults to the repository
that holds the authoring directory.
"""
import hashlib
import json
import sys
from pathlib import Path


def main(form, carlos, packages=None, isQuiet=False):
    form = Path(form).resolve()
    listed = form / 'review/media.json'
    if not listed.exists():
        if not isQuiet:
            print('This form has no pictures.')
        return
    roots = {'carlos': Path(carlos), 'packages': Path(packages) if packages else form.parent.parent}
    for name, entry in json.loads(listed.read_text(encoding='utf-8')).items():
        data = (roots[entry['from']] / entry['path']).read_bytes()
        if hashlib.sha256(data).hexdigest() != entry['sha256']:
            raise SystemExit(f'{entry["path"]} is not the file that this form was checked with.')
        target = form / 'media' / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        if not isQuiet:
            print(target)


if __name__ == '__main__':
    if len(sys.argv) not in (3, 4):
        sys.exit(__doc__.strip())
    main(*sys.argv[1:])
