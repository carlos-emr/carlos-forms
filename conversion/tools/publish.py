#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
publish.py [layout ids]: copies the authoring directories that pass every check of prove.py into authoring/ of the repository that
publishes the form, and these tools into conversion/ of the first one. A form that fails is left as it is there and named.

Pictures and paper forms are not copied. Many belong to others, and each is already published as part of CARLOS or of the previous
package. review/media.json lists them with their digest, and media.py puts them back.
"""
import hashlib
import os
import shutil
import sys
from pathlib import Path

from package import BUILD, HERE, JOBS, LOCAL, read, write
from prove import Proof

# What only this machine needs is not published: local.json, build/, and the drafts of the report tools.
OWN = ('README.md', 'local.example.json', '.gitignore', 'open-decisions.md', 'tools', 'tests')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def sources():
    """Published files by digest: the previous packages first, then CARLOS itself."""
    found = {}
    for name, root, below in [(name, root, '.') for name, root in LOCAL['repositories'].items()] + [('carlos', LOCAL['originals'], 'src/main/resources'), ('carlos', LOCAL['previousEngine'], 'src/main/resources')]:
        for path in sorted((Path(root) / below).rglob('*')):
            if path.suffix.lower() in ('.pdf', '.png', '.gif', '.jpg', '.jpeg') and '.git' not in path.parts:
                found.setdefault(digest(path), []).append((name, str(path.relative_to(root))))
    return found


def media(form, known, output):
    """Where each picture of the form comes from; the same file under its own name is the better source."""
    listed = {}
    for path in sorted((form / 'media').rglob('*')) if (form / 'media').is_dir() else ():
        if path.is_file():
            choices = [(name, where) for name, where in known.get(digest(path), []) if name in ('carlos', output)]
            if not choices:
                raise SystemExit(f'{path}: not a file of CARLOS or of a published package')
            name, where = min(choices, key=lambda choice: (Path(choice[1]).name.lower() != path.name.lower(), choice[0] == 'carlos'))
            listed[str(path.relative_to(form / 'media'))] = {'from': 'carlos' if name == 'carlos' else 'packages', 'path': where, 'sha256': digest(path)}
    return listed


INTRODUCTION = '''# Authoring directories in the declarative format

**For review only. Do not install these.** They are generated from the packages in the directories above by the conversion tools and are
still being compared with the original pages. The packages above are unchanged.

A form is readable JSON: `form.json` has the questions, `layout.json` the page, `behaviour.json` what happens on it, `storage.json` the
columns of the original table, `reports.json` the paper form. Pictures and paper forms are listed in `review/media.json`, not included.
The clinical content keeps the terms in the `LICENSE.md` of each form.

"Open" counts parts of the previous page that have no counterpart yet. Zero does not mean that the form is proved equal to the original.

| Form | Pages | Questions | Paper form | Open |
|---|---:|---:|---|---:|
'''


def overview(output, target):
    """The table of the forms in one repository, and which of today's packages are missing."""
    merged, rows, missing = read(BUILD + '/merged.json', {}), [], []
    for job in JOBS.values():
        if job['out'] != output or job['suffix']:
            continue
        form = read(f'{target}/{job["id"]}/form.json')
        if form is None:
            missing.append(job['id'])
            continue
        count = sum(len(item.get('items', [item])) for page in form['pages'] for item in page.get('items', []))
        rows.append(f'| {job["id"]} | {len(form["pages"])} | {count} | {"yes" if (target / job["id"] / "reports.json").exists() else ""} | {len(merged.get(job["name"], {}).get("open", []))} |\n')
    ending = f'\nNot converted yet: {", ".join(missing)}.\n' if missing else ''
    (target / '.gitignore').write_text('/*/media/\n', encoding='utf-8')
    (target / 'README.md').write_text(INTRODUCTION + ''.join(rows) + ending, encoding='utf-8')


def main(names):
    failed = set()
    for name in names:
        proof = Proof(JOBS[name])
        proof.run()
        if proof.faults:
            failed.add(JOBS[name]['id'])
            print(f'{name}: not published, {len(proof.faults)} faults, first: {proof.faults[0][:200]}')
    known = sources()
    for job in {JOBS[name]['id']: JOBS[name] for name in names}.values():
        if job['id'] in failed:
            continue
        form = Path(HERE) / job['out'] / job['id']
        target = Path(LOCAL['repositories'][job['out']]) / 'authoring' / job['id']
        if target.exists():
            shutil.rmtree(target)
        shutil.copytree(form, target, ignore=shutil.ignore_patterns('media', 'print', '.*'))
        for page in target.glob('*.md'):  # one directory deeper than the package it comes from
            page.write_text(page.read_text(encoding='utf-8').replace('](../', '](../../'), encoding='utf-8')
        if listed := media(form, known, job['out']):
            write(str(target / 'review/media.json'), listed)
    first = Path(next(iter(LOCAL['repositories'].values()))) / 'conversion'
    for name in OWN:
        source, target = Path(HERE) / name, first / name
        if source.is_dir():
            if target.exists():
                shutil.rmtree(target)
            shutil.copytree(source, target, ignore=shutil.ignore_patterns('__pycache__', '*.local.*'))
        elif source.exists():
            os.makedirs(target.parent, exist_ok=True)
            shutil.copyfile(source, target)
    for output, root in LOCAL['repositories'].items():
        overview(output, Path(root) / 'authoring')
        # What only one repository may hold, such as its open decisions and the tools for its own tables.
        if (Path(HERE) / output / 'conversion').is_dir():
            shutil.copytree(Path(HERE) / output / 'conversion', Path(root) / 'conversion', dirs_exist_ok=True)
    print(f'published {len({JOBS[name]["id"] for name in names} - failed)}, not published {sorted(failed)}')


if __name__ == '__main__':
    main(sys.argv[1:] or [name for name, job in JOBS.items() if os.path.exists(f'{HERE}/{job["out"]}/{job["id"]}/form.json')])
