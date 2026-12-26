#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Lists every layout of every package: the primary form and each alternate, with the assets that belong to it."""
import json
import os

# Words for visits of one build of OSCAR 19. No record says which build saved it, so the words could never be shown.
UNREACHABLE = {'history-5036.json'}
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with open(HERE + '/local.json', encoding='utf-8') as file:
    LOCAL = json.load(file)
ROOTS = LOCAL['repositories']  # {output directory: repository with the published packages}

def packages():
    for out, root in ROOTS.items():
        for name in sorted(os.listdir(root)):
            if os.path.isfile(f'{root}/{name}/form.json'):
                yield out, name, f'{root}/{name}'

def layouts(path):
    """Yields (suffix, form file, assets by role). History layouts carry the suffix of their questionnaire."""
    have = set(os.listdir(path + '/assets')) if os.path.isdir(path + '/assets') else set()
    def part(role, suffix):
        for name in (f'{role}{suffix}.json', f'{role}.json'):
            if name in have and not (role == 'presentation' and suffix and name == 'presentation.json'):
                return f'{path}/assets/{name}'
    yield '', f'{path}/form.json', {r: part(r, '') for r in ('geometry', 'presentation', 'screen')}
    for name in sorted(have):
        if name in UNREACHABLE:
            continue
        if name.startswith('history-') or name in ('numeric-pages.json',):
            suffix = '-' + name[len('history-'):-5] if name.startswith('history-') else '-numeric'
            yield suffix, f'{path}/assets/{name}', {r: part(r, suffix) for r in ('geometry', 'presentation', 'screen')}

def jobs():
    result = []
    for out, name, path in packages():
        manifest = json.load(open(path + '/manifest.json'))
        workflow = f'{path}/assets/workflow.json'
        flow = json.load(open(workflow)) if os.path.exists(workflow) else {}
        for suffix, form, assets in layouts(path):
            result.append({'id': name, 'name': name + suffix, 'suffix': suffix, 'path': path, 'out': out, 'form': form,
                           'files': sorted(manifest['sha256']), 'labels': f'{HERE}/build/labels/{name}{suffix}.json',
                           'assets': {k: v and os.path.relpath(v, path) for k, v in assets.items()},
                           'controller': flow.get('controller'), 'studyID': 'S1' if flow.get('studyId') else None, 'context': {}})
    return result

if __name__ == '__main__':
    os.makedirs(HERE + '/build/labels', exist_ok=True)
    with open(HERE + '/build/labels.tsv', 'w') as f:
        for out, name, path in packages():
            for suffix, form, assets in layouts(path):
                f.write('\t'.join([form, assets['presentation'] or '-', f'{HERE}/build/labels/{name}{suffix}.json']) + '\n')
    json.dump(jobs(), open(HERE + '/build/jobs.json', 'w'), indent=1)
