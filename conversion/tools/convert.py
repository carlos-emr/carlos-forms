#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""convert.py [layout names]: writes the authoring directory of each package."""
import json
import os
import shutil
import subprocess
import sys
import traceback

import registration
import storage
from forms import rules_of
from layout import Screen
from package import BUILD, HERE, JOBS, Layout, alternate, read, write
from wording import SPACE


def sample_words(layout, look, displays):
    """Values of the test record that ended up as fixed words of the form."""
    values, words = set(), set()

    def collect(node):
        if 'text' in node:
            (values if (node.get('source') or {}).get('kind') == 'display' else words).add(SPACE.sub(' ', node['text']).strip())
        for child in node.get('items', []):
            collect(child)

    def literals(value):
        if isinstance(value, str):
            yield value.strip()
        for child in value.values() if isinstance(value, dict) else value if isinstance(value, list) else ():
            yield from literals(child)
    for page in layout.capture:
        for tree in page['screen']['trees']:
            collect(tree)
    # A rule of the form itself can say one of these words, such as the title above the patient's own practitioner.
    return sorted((values - words - set(literals(displays))) & set(literals([page.get('items', []) for page in look['pages']])))


def convert(name):
    job = JOBS[name]
    layout = Layout(job)
    behaviour = rules_of(layout)
    screen = Screen(layout, behaviour)
    look = screen.build()
    behaviour.printed_columns(screen, look)
    root = f'{HERE}/{job["out"]}/{layout.id}'
    target = root + (f'/alternates/{alternate(layout.suffix)}' if layout.suffix else '')
    old = layout.questionnaire
    form = {'format': 1, 'id': layout.id, 'edition': str(layout.form.get('edition', '1')), 'release': '3.0.0', 'title': old['title'], 'language': 'en', 'region': 'CA',
            'license': 'AGPL-3.0-only', 'copyright': old.get('copyright', ''), 'pages': screen.form_json()}
    if layout.suffix:
        form = {'title': old['title'], 'pages': form['pages']}
    questions = {item['id']: item for page in form['pages'] for item in page.get('items', [])}
    for key, control in look.get('controls', {}).items():
        # The old page limited some boxes more than the column does. There is one limit now, and it belongs to the question.
        limit = control.pop('maxLength', None)
        if limit and limit < questions[key].get('maxLength', limit + 1):
            questions[key]['maxLength'] = limit
    rules = behaviour.finish(questions)
    behaviour.after_layout(look)
    write(target + '/form.json', form)
    write(target + '/layout.json', look)
    write(target + '/behaviour.json', rules)
    if not layout.suffix:
        write(root + '/registration.json', registration.build(layout, behaviour))
        write(root + '/storage.json', storage.build(layout, behaviour.mapping, questions, behaviour))
        layout.write_reports(root, behaviour.other_names)
        for file in ('LICENSE.md', 'NOTICE.md'):
            if os.path.exists(f'{layout.path}/{file}'):
                shutil.copyfile(f'{layout.path}/{file}', f'{root}/{file}')
    for language, words in screen.locales().items():
        # An alternate shares the wording files of the form.
        known = read(f'{root}/locale/{language}.json', {}).get('messages', {}) if layout.suffix else {}
        write(f'{root}/locale/{language}.json', {'format': 1, 'language': language, 'messages': dict(sorted({**known, **words}.items()))})
    for file, source in screen.media.items():
        os.makedirs(root + '/media', exist_ok=True)
        shutil.copyfile(source, f'{root}/media/{file}')
    screen.open += [f'a value of the test record became a word of the form: {word!r}' for word in sample_words(layout, look, behaviour.displays)]
    # What a comparison needs to find a question and a page of the previous form in the new one.
    merged = read(BUILD + '/merged.json', {})
    merged[name] = {'keys': {key: link for key, (link, _) in screen.merged.items()}, 'pages': screen.kept, 'displays': behaviour.displays, 'facts': behaviour.SAMPLES,
                    'columns': behaviour.other_names, 'open': screen.open}
    with open(BUILD + '/merged.json', 'w') as file:
        json.dump(merged, file)
    placed = set(screen.placed) | {key for key, (_, option) in screen.merged.items() if option is None}
    missing = [key for key in screen.questions if key not in placed]
    return screen, missing


if __name__ == '__main__':
    failed = []
    for name in sys.argv[1:] or JOBS:
        if not os.path.exists(f'{BUILD}/capture/{name}.json'):
            print(name, 'NOT CAPTURED')
            continue
        try:
            screen, missing = convert(name)
        except Exception as error:
            failed.append(name)
            print(f'{name}: FAILED {type(error).__name__} {error} at {traceback.extract_tb(error.__traceback__)[-1]}')
            continue
        print(f'{name}: {len(screen.controls)} questions placed, {len(missing)} not placed {missing[:5]}, dropped styles {dict(screen.dropped)}, open {len(screen.open)}')
        for line in screen.open[:6]:
            print('   ', line)
    sys.exit(f'failed: {failed}' if failed else 0)
