#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
notes.py [form ids]: writes review/changes.md of each form: which corrections it has and where each is tested, which answers are kept without a place on a page, and
what else is different from the original page. Prints the corrections that no test of the form names.

The corrections are those of the review ledger ("ledger" in local.json, a list of files). "differences" in overrides/<form>.json has the other differences, a sentence each.
"""
import glob
import os
import re
import sys

from package import HERE, JOBS, LOCAL, own, read

GROUPS = {'answers': 'Clinical answers', 'details': 'Details of the record'}


def tests_of(form):
    """{file: text} of the tests of one form, with the shared suites that they load."""
    found = {}
    for path in glob.glob(f'{HERE}/tests/*.test.js') + glob.glob(f'{HERE}/*/conversion/tests/*.test.js'):
        with open(path, encoding='utf-8') as file:
            text = file.read()
        year = re.fullmatch(r'(\w+)-(\d{4})', form)
        if os.path.basename(path) in (form + '.test.js', 'every-form.test.js') or re.search(rf"['\"`]{re.escape(form)}['\"`]", text) or year and f'`{year[1]}-${{year}}`' in text:
            found[os.path.basename(path)] = text
            for other in re.findall(r"require\('\./([\w-]+\.cjs)'\)", text):
                with open(f'{os.path.dirname(path)}/{other}', encoding='utf-8') as file:
                    found.setdefault(other, file.read())
    return found


def cell(text):
    return re.sub(r'\s+', ' ', str(text)).replace('|', '\\|').strip()


def notes(form, root):
    parts = {name: read(f'{root}/{name}.json', {}) for name in ('form', 'layout', 'storage', 'behaviour')}
    english = read(f'{root}/locale/en.json', {}).get('messages', {})
    said = lambda text: english.get(text['text'], '') if isinstance(text, dict) else text
    override = own('overrides', form, {})
    tests, untested = tests_of(form), []
    words = {entry['id'] for entry in own('corrections', form, []) if 'old' in entry and not {'after', 'before'} & entry.keys()}  # tests/corrections.test.js reads the same list
    out = [f'# {parts["form"]["title"]}: what is different from the original page', '',
           'Written by `tools/notes.py`. The numbers are those of the review ledger of CARLOS (`docs/native-forms/corrections-for-review.md`), where the sources stand.', '', '## Corrections', '']
    rows = []
    for entry in LEDGER:
        if form in entry['forms']:
            where = sorted([name for name, text in tests.items() if re.search(entry['id'] + r'\b', text)] + ['corrections.test.js'] * (entry['id'] in words))
            if not where:
                untested.append(entry['id'])
            rows.append(f'| {entry["id"]} | {entry.get("change", "")} | {cell(entry["correction"])} | {cell(entry.get("savedRecords", ""))} | {", ".join(f"`{name}`" for name in where) or "not named in a test of this form"} |')
    out += ['| Number | Kind | Correction | Records saved before | Tested in |', '|---|---|---|---|---|', *rows, ''] if rows else ['None.', '']
    out += ['Every paper copy also carries the confidentiality statement and page numbers (COR-94). CARLOS writes them, not this package.', '']
    questions = {item['id']: item for page in parts['form']['pages'] for item in page.get('items', [])}
    hidden = {key: control for key, control in parts['layout'].get('controls', {}).items() if control.get('control') == 'hidden'}
    fields = parts['storage'].get('fields', {})
    out += ['## Kept without a place on a page', '']
    if hidden or parts['storage'].get('retained'):
        out += ['Shown below the form when something is recorded there.' if hidden else '', '', '| Group | Answer | Column | Default of the column |', '|---|---|---|---|']
        for group, title in GROUPS.items():
            for key, control in hidden.items():
                if control.get('group', 'answers') == group:
                    field = fields.get(key, {})
                    place = field.get('column') or ', '.join(map(str, field.get('key', [])))
                    out.append(f'| {title} | {cell(said(control.get("label")) or questions.get(key, {}).get("text", key))} | `{place}` | |')
        for entry in parts['storage'].get('retained', []):
            out.append(f'| {GROUPS[entry.get("group", "answers")]} | {cell(entry.get("label", entry["column"]))} | `{entry["column"]}` | {cell(entry.get("default", ""))} |')
        out.append('')
    else:
        out += ['Nothing.', '']
    others = [*override.get('differences', []), *(f'`{key}`: {reason}' for key, reason in override.get('dropped', {}).items())]
    if others:
        out += ['## Other differences', '', *(f'- {line}' for line in others), '']
    os.makedirs(f'{root}/review', exist_ok=True)
    with open(f'{root}/review/changes.md', 'w', encoding='utf-8') as file:
        file.write('\n'.join(line for at, line in enumerate(out) if line or (out[at - 1] if at else True)))
    return untested


LEDGER = sorted((entry for path in LOCAL.get('ledger', []) for entry in read(path)), key=lambda entry: (entry['id'].split('-')[0], int(entry['id'].split('-')[1])))

if __name__ == '__main__':
    for job in {job['id']: job for job in JOBS.values() if not sys.argv[1:] or job['id'] in sys.argv[1:]}.values():
        directory = f'{HERE}/{job["out"]}/{job["id"]}'
        if os.path.exists(directory + '/storage.json'):
            missing = notes(job['id'], directory)
            if missing:
                print(f'{job["id"]}: no test names {", ".join(missing)}')
