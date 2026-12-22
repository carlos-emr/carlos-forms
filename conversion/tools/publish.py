#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
publish.py [layout ids]: copies the authoring directories that pass every check of prove.py into authoring/ of the repository that
publishes the form, and these tools into conversion/ of the first one. A form that fails is left as it is there and named. So is one that the
engine has not accepted in exactly this version: build/check*.json is the output of `VerifyFormsMain check --json` for the packages in build/packed.

Pictures and paper forms are not copied. Many belong to others, and each is already published as part of CARLOS or of the previous
package. review/media.json lists them with their digest, and media.py puts them back.
"""
import hashlib
import os
import shutil
import subprocess
import sys
from pathlib import Path

from package import BUILD, HERE, JOBS, LOCAL, read, write
from prove import Proof

# What only this machine needs is not published: local.json, build/, and the drafts of the report tools.
OWN = ('README.md', 'local.example.json', '.gitignore', 'open-decisions.md', 'tools', 'tests', 'corrections', 'overrides')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def sources():
    """Published files by digest: the previous packages first, then CARLOS itself."""
    found = {}
    ours = [('carlos', LOCAL[checkout], f'src/main/{below}') for checkout in ('originals', 'previousEngine') for below in ('resources', 'webapp/form/graphics')]
    for name, root, below in [(name, root, '.') for name, root in LOCAL['repositories'].items()] + ours:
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

**For review and for test sites with invented records only.** They are generated from the packages in the directories above by the
conversion tools and are still being compared with the original pages. The packages above are unchanged.

`conversion/tools/assemble.py` of the general forms puts the pictures back and packs these directories. `grants.json` names the packages that
the engine has accepted, each with the digest of its manifest and with what a site has to allow for it: `carlos-ctl forms install --grants`.

A form is readable JSON: `form.json` has the questions, `layout.json` the page, `behaviour.json` what happens on it, `storage.json` the
columns of the original table, `reports.json` the paper form. Pictures and paper forms are listed in `review/media.json`, not included.
The clinical content keeps the terms in the `LICENSE.md` of each form.

"Open" counts parts of the previous page that have no counterpart yet. Zero does not mean that the form is proved equal to the original.

| Form | Pages | Questions | Paper form | Open |
|---|---:|---:|---|---:|
'''


def overview(output, target):
    """The table of the forms in one repository, and which of today's packages are missing."""
    rows, missing = [], []
    for job in JOBS.values():
        if job['out'] != output or job['suffix']:
            continue
        form = read(f'{target}/{job["id"]}/form.json')
        if form is None:
            missing.append(job['id'])
            continue
        count = sum(len(item.get('items', [item])) for page in form['pages'] for item in page.get('items', []))
        rows.append(f'| {job["id"]} | {len(form["pages"])} | {count} | {"yes" if (target / job["id"] / "reports.json").exists() else ""} | {len(read(f"{BUILD}/found/{job['name']}.json", {}).get("open", []))} |\n')
    ending = f'\nNot converted yet: {", ".join(missing)}.\n' if missing else ''
    (target / '.gitignore').write_text('/*/media/\n', encoding='utf-8')
    (target / 'README.md').write_text(INTRODUCTION + ''.join(rows) + ending, encoding='utf-8')


def committed(names, target):
    """Replaces a directory by these names as they were committed. Work of somebody that is not finished stays here."""
    if target.exists():
        shutil.rmtree(target)
    os.makedirs(target)
    folder = names[0] if len(names) == 1 and '/' in names[0] else ''
    packed = subprocess.run(['git', '-C', HERE, 'archive', f'HEAD:{folder}' if folder else 'HEAD', *([] if folder else names)], check=True, capture_output=True).stdout
    subprocess.run(['tar', '-x', '-C', str(target)], input=packed, check=True)


def accepted():
    """Digests of the manifests that the engine calls available."""
    return {entry['manifest'] for path in Path(BUILD).glob('check*.json') for entry in (read(path) or {}).get('packages', []) if entry['state'] == 'AVAILABLE'}


def grants(package):
    """What a site has to allow for this package, in the words of its policy: no more than the package asks for, and nothing for an empty list."""
    manifest, registration = read(f'{package}/manifest.json'), read(f'{package}/assets/registration.json')
    found, aliases = set(registration.get('history', {}).get('sources', [])), registration.get('aliases', {})
    for path in package.rglob('*.json'):  # the package and its presentations for older records
        content = read(str(path))
        if path.name == 'storage.json' and content.get('source'):
            found.add(content['source'])
        if path.name == 'behaviour.json':
            found |= {use['input']['source'] for use in content.get('operations', {}).values()
                      if use['operation'].startswith('form.') and isinstance(use.get('input', {}).get('source'), str)}
    asked = {'sources': found, 'settings': manifest.get('requires', {}).get('settings', []), 'addresses': [entry['path'] for entry in aliases.get('paths', [])],
             'names': [*aliases.get('names', []), *aliases.get('classes', [])]}
    return {'id': manifest['id'], 'release': manifest['release'], 'manifest': digest(package / 'manifest.json'), **{key: sorted(set(value)) for key, value in asked.items() if value}}


def main(names):
    failed, compiled = set(), accepted()
    packed = lambda job: Path(BUILD) / 'packed' / job['out'] / job['id']
    for name in names:
        proof = Proof(JOBS[name])
        proof.run()
        if not JOBS[name]['suffix'] and digest(packed(JOBS[name]) / 'manifest.json') not in compiled:
            proof.faults.append('the engine has not checked this version')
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
        if listed := media(form, known, job['out']):
            write(str(target / 'review/media.json'), listed)
        if (Path(HERE) / job['out'] / 'inventory.json').exists():
            shutil.copy(Path(HERE) / job['out'] / 'inventory.json', target.parent)
    for output, root in LOCAL['repositories'].items():
        target = Path(root) / 'authoring'
        write(str(target / 'grants.json'), {'format': 1, 'packages': [grants(packed({'out': output, 'id': form.parent.name}))
                                                                              for form in sorted(target.glob('*/form.json')) if form.parent.name not in failed]})
    committed([name for name in OWN if os.path.exists(f'{HERE}/{name}')], Path(next(iter(LOCAL['repositories'].values()))) / 'conversion')
    for output, root in LOCAL['repositories'].items():
        overview(output, Path(root) / 'authoring')
        # What only one repository may hold, such as its open decisions, its tests and the tools for its own tables.
        if (Path(HERE) / output / 'conversion').is_dir():
            committed([f'{output}/conversion'], Path(root) / 'conversion')
    print(f'published {len({JOBS[name]["id"] for name in names} - failed)}, not published {sorted(failed)}')


if __name__ == '__main__':
    main(sys.argv[1:] or [name for name, job in JOBS.items() if os.path.exists(f'{HERE}/{job["out"]}/{job["id"]}/form.json')])
