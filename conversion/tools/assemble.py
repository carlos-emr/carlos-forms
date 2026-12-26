#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
assemble.py <repository> <CARLOS checkout> <output directory> [form ids]: packs what is in authoring/ of a published repository, ready for
`carlos-ctl forms install --grants <repository>/authoring/grants.json <output directory>/*`.

The repository holds no pictures and no paper forms. This program takes each from where review/media.json says and checks its digest. A
package whose manifest is not the one of grants.json is refused: it is not the version that was tested. The repository is not changed.
"""
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import media


def main(repository, carlos, output, names):
    authoring, output = Path(repository).resolve() / 'authoring', Path(output).resolve()
    expected = {entry['id']: entry['manifest'] for entry in json.loads((authoring / 'grants.json').read_text(encoding='utf-8'))['packages']}
    wrong = sorted(set(names) - expected.keys())
    output.mkdir(parents=True, exist_ok=True)
    for name in [name for name in expected if not names or name in names]:
        with tempfile.TemporaryDirectory() as work:
            form = Path(work) / name
            shutil.copytree(authoring / name, form)
            media.main(form, carlos, repository, isQuiet=True)
            packed = subprocess.run([sys.executable, str(Path(carlos) / 'scripts/native-forms/pack.py'), 'pack', str(form), str(output / name), '--replace'], capture_output=True, text=True)
        if packed.returncode or hashlib.sha256((output / name / 'manifest.json').read_bytes()).hexdigest() != expected[name]:
            print(f'{name}: {(packed.stderr or packed.stdout).strip()[-400:] if packed.returncode else "is not the version of grants.json"}')
            wrong.append(name)
            if (output / name).exists():
                shutil.rmtree(output / name)
    print(f'{len(expected) if not names else len(names)} asked for, {len(wrong)} refused {wrong or ""}')
    return 1 if wrong else 0


if __name__ == '__main__':
    if len(sys.argv) < 4:
        sys.exit(__doc__.strip())
    sys.exit(main(*sys.argv[1:4], sys.argv[4:]))
