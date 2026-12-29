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

import names
import registration
import storage
import translate
from corrections import Corrections
from forms import rules_of
from layout import Screen
from package import BUILD, HERE, JOBS, Layout, alternate, read, write
from rules import walk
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


def translate_exit(screen, look):
    """The captured page is English. A fixed "Save and Exit" would hide the words that original CARLOS had for this button in every language."""
    for node in walk([look['pages'], look.get('actions', {})]):
        if node.get('kind') == 'button' and node.get('label') == 'Save and Exit':
            node['label'] = {'text': screen.message('global.saveExit')}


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
    form = {'format': 1, 'id': layout.id, 'edition': str(layout.form.get('edition', '1')), 'release': '3.0.1', 'title': old['title'], 'language': 'en', 'region': 'CA',
            'license': 'AGPL-3.0-only', 'copyright': old.get('copyright', ''), 'pages': screen.form_json()}
    if layout.suffix:
        form = {'title': old['title'], 'pages': form['pages']}
    questions = {item['id']: item for page in form['pages'] for item in page.get('items', [])}
    for key, control in look.get('controls', {}).items():
        # The old page limited some boxes more than the column does. There is one limit now, and it belongs to the question.
        limit = control.pop('maxLength', None)
        if limit and limit < questions[key].get('maxLength', limit + 1):
            questions[key]['maxLength'] = limit
    pages = {item['id']: number for number, page in enumerate(form['pages'], 1) for item in page.get('items', [])}
    unsure = names.apply(layout.capture, questions, look.get('controls', {}), lambda key: screen.merged.get(key, (key, None))[0], pages, layout.override.get('endings'), layout.override.get('names'),
                         layout.override.get('labels'))
    for key, control in look.get('controls', {}).items():
        if control.get('control') == 'hidden':
            stored = layout.override.get('stored', {}).get(key, {})
            control.update({name: stored[name] for name in ('label', 'group') if name in stored})
    rules = behaviour.finish(questions)
    behaviour.after_layout(look)
    translate_exit(screen, look)
    changes, texts = Corrections(name), screen.locales()
    parts = {'form': form, 'layout': look, 'behaviour': rules, **texts}
    changes.screen(parts)
    form, look, rules, texts = parts.pop('form'), parts.pop('layout'), parts.pop('behaviour'), parts
    # After the corrections: a corrected wording is English in the languages whose translation is not declared right.
    untranslated = translate.whole_form(behaviour, look, [entry for entry in changes.words if 'right' in entry])
    for language, words in screen.locales().items():
        texts[language] = {**words, **texts.get(language, {})}
    behaviour.after_translation(form, texts)
    write(target + '/form.json', form)
    write(target + '/layout.json', look)
    write(target + '/behaviour.json', rules)
    if not layout.suffix or behaviour.PRESENTED:
        write(target + '/storage.json', storage.build(layout, behaviour.mapping, questions, behaviour, look.get('controls', {})))
    if not layout.suffix:
        write(root + '/registration.json', registration.build(layout, behaviour))
        layout.write_reports(root, {**{key: link for key, (link, option) in screen.merged.items() if option is None}, **behaviour.other_names})
        for file in ('LICENSE.md', 'NOTICE.md'):
            if os.path.exists(f'{layout.path}/{file}'):
                # An installed package has no directory above it, so a link to one is written out.
                with open(f'{layout.path}/{file}', encoding='utf-8') as source, open(f'{root}/{file}', 'w', encoding='utf-8') as out:
                    out.write(source.read().replace('](../', '](https://github.com/carlos-emr/carlos-forms/blob/main/'))
    for language, words in texts.items():
        # An alternate shares the wording files of the form.
        known = read(f'{root}/locale/{language}.json', {}).get('messages', {}) if layout.suffix else {}
        write(f'{root}/locale/{language}.json', {'format': 1, 'language': language, 'messages': dict(sorted({**known, **words}.items()))})
    for file, source in screen.media.items():
        os.makedirs(root + '/media', exist_ok=True)
        shutil.copyfile(source, f'{root}/media/{file}')
    screen.open += [f'a value of the test record became a word of the form: {word!r}' for word in sample_words(layout, look, behaviour.displays)]
    # What a comparison needs to find a question and a page of the previous form in the new one.
    os.makedirs(BUILD + '/found', exist_ok=True)
    found = {'keys': {key: link for key, (link, _) in screen.merged.items()}, 'pages': screen.kept, 'displays': behaviour.displays, 'facts': behaviour.SAMPLES,
             'columns': behaviour.other_names, 'untranslated': untranslated, 'open': screen.open, 'unsure': unsure}
    with open(f'{BUILD}/found/{name}.json', 'w') as file:
        json.dump(found, file)
    placed = set(screen.placed) | {key for key, (_, option) in screen.merged.items() if option is None}
    missing = [key for key in screen.questions if key not in placed]
    return screen, missing


if __name__ == '__main__':
    failed = []
    # An alternate layout adds its words to the wording files that its form writes, so it is always converted after it.
    asked = [name for name, job in JOBS.items() if not sys.argv[1:] or name in sys.argv[1:] or job['id'] in sys.argv[1:]]
    if unknown := set(sys.argv[1:]) - set(asked):
        sys.exit(f'no such layout: {sorted(unknown)}')
    for name in asked:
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
