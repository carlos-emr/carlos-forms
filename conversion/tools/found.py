#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
found.py [form ...]: what originals.py read on the original pages of each form, beside what the converted form does. The reader of the pages can miss something without an
error, so a form with nothing found and every difference is printed as a line that a person has to look at ("LOOK"). It also writes build/dates/<form>.json for
tests/dates.mjs (for every date the page that checked it, or null), and without names two lists for the ledger: build/boxes.md, the boxes of one or more lines that took more
characters than their column held in CARLOS or in OSCAR 19, and build/date-columns.md, the dates that no page checked although their column is of type DATE.
"""
import glob
import json
import os
import re
import sys

import originals
from package import BUILD, HERE, JOBS, LOCAL, Layout, read
from storage import TEXT, Mapping


BOXES, UNCHECKED = [], []


def checked(mapping, look):
    """{question: {page: "source:page" that checked its date, or None, text: whether its column can hold any text}}."""
    source = '1:' if any(title.startswith('1:') for title in mapping.pages) else '0:'
    out = {}
    for key, control in look.get('controls', {}).items():
        if control.get('date') and mapping.column(key):
            out[key] = {'page': next((title for title, page in mapping.pages.items() if title.startswith(source) and mapping.column(key).name.lower() in page['dates']), None),
                        'text': mapping.kind(key) in TEXT}
    return out


def limits(mapping, form, look):
    """Questions that take a longer or a shorter text than the original page and its column did."""
    out = []
    for item in (item for page in form['pages'] for item in page.get('items', []) if item['type'] in ('string', 'text')):
        column = mapping.column(item['id'])
        if column is None or '(' not in column.type or 'char' not in column.type:
            continue
        room = int(column.type.partition('(')[2].partition(')')[0])
        before = min(room, originals.longest(mapping.pages, column.name.lower()) or room)
        now = min(room, item.get('maxLength', 1 << 16), look.get('controls', {}).get(item['id'], {}).get('maxLength', 1 << 16))
        if before != now:
            out.append(f'{item["id"]} {before} -> {now}')
    return out


def width(kind):
    """The number of characters of a column, None when it is no short text."""
    found = re.fullmatch(r'(?:var)?char\((\d+)\)', kind or '')
    return int(found[1]) if found else None


def earlier():
    """{table: {column: type}} of OSCAR 19, all names in lower case, from the scripts that created its database."""
    out, table = {}, None
    for path in sorted(glob.glob(LOCAL['originalPages'][1] + '/../../../../database/mysql/oscarinit*.sql')):
        with open(path, encoding='utf-8', errors='replace') as file:
            for text in file:
                if start := re.match(r'CREATE TABLE (?:IF NOT EXISTS )?`?(\w+)', text, re.I):
                    table = out.setdefault(start[1].lower(), {})
                elif table is not None and (column := re.match(r'\s+`(\w+)` ([^\s,]+)', text)):
                    table[column[1].lower()] = column[2].lower()
                elif text.startswith(')'):
                    table = None
    return out


EARLIER = earlier()


def roomy(mapping, form):
    """Typed boxes of an original that took more characters than their column held: the database cut the rest without a word. The last cell is the limit of the new form."""
    questions, out = {item['id']: item for page in form['pages'] for item in page.get('items', [])}, {}
    for title, page in mapping.pages.items():
        for name, kind in page['controls'].items():
            column = mapping.columns.get(name)
            if title[0] not in '01' or kind not in ('text', 'textarea') or column is None:
                continue
            room = width(column.type if title[0] == '0' else EARLIER.get(mapping.table.lower(), {}).get(name.lower(), column.type))
            length = page['lengths'].get(name)
            if room and (length is None or length > room):
                entry = out.setdefault(column.name, {'kind': kind})
                entry[title[0]] = f'{length or "none"} into {room}'
    limit = lambda name: next((item.get('maxLength', 'the whole column') for key, item in questions.items() if mapping.column(key) is not None and mapping.column(key).name == name), 'not a question')
    return [f'{name} | {entry["kind"]} | {entry.get("0", "fits")} | {entry.get("1", "fits")} | {limit(name)}' for name, entry in out.items()]


def line(name):
    if not os.path.exists(f'{HERE}/{JOBS[name]["out"]}/{JOBS[name]["id"]}/form.json'):
        print(f'{name}: not converted yet')
        return True
    job = JOBS[name]
    mapping, root = Mapping(Layout(job)), f'{HERE}/{job["out"]}/{job["id"]}'
    behaviour, look = read(root + '/behaviour.json', {}), read(root + '/layout.json', {})
    told = {part: originals.told(mapping.pages, part) for part in ('dates', 'times', 'confirm', 'copied')}
    dates, times, copied = ({name for page in told[part] for name in page} & mapping.columns.keys() for part in ('dates', 'times', 'copied'))
    column = lambda key: mapping.column(key).name.lower() if mapping.column(key) else key.lower()
    asked = [submission for submission in ('save', 'saveExit') if any(page.get(submission) for page in told['confirm'])]
    does = [submission for submission in ('save', 'saveExit') if submission in (behaviour.get('lifecycle') or {}).get('confirmSave', {})]
    refreshed = {column(entry['item']) for entry in (behaviour.get('chartRefresh') or {}).get('items', [])}
    strict = {column(key) for key, control in look.get('controls', {}).items() if control.get('date') and control['date'].get('accept') != 'text'}
    timed = {column(key) for check in behaviour.get('checks', []) if check['id'].startswith('time-') for key in check['items']}
    look_at = []
    if not mapping.pages:
        look_at.append('no original page was read')
    elif not (dates or times or copied or asked):
        look_at.append('nothing was found on its pages')
    if asked != does:
        look_at.append(f'the original asks before {asked}, the form before {does}')
    if copied != refreshed:
        look_at.append(f'Synchronize: only original {sorted(copied - refreshed)}, only form {sorted(refreshed - copied)}')
    if dates - strict:
        look_at.append(f'dates checked only by the original: {sorted(dates - strict)[:8]}')
    text = {key for key in strict - dates if mapping.columns.get(key) is not None and 'char' in mapping.columns[key].type}
    if text:
        look_at.append(f'dates checked only by the form, in a text column: {sorted(text)[:8]}')
    longer = limits(mapping, read(root + '/form.json', {'pages': []}), look)
    if longer:
        look_at.append(f'{len(longer)} limits of a text differ: {", ".join(longer[:8])}')
    dated = checked(mapping, look)
    os.makedirs(BUILD + '/dates', exist_ok=True)
    with open(f'{BUILD}/dates/{name}.json', 'w', encoding='utf-8') as file:
        json.dump({'root': f'{job["out"]}/{job["id"]}', 'dates': dated}, file, indent=1)
    unchecked = [mapping.column(key).name for key, entry in dated.items() if not entry['page'] and not entry['text']]
    UNCHECKED.extend([f'| {name} | {len(unchecked)} | {", ".join(unchecked)} |'] if unchecked else [])
    BOXES.extend(f'| {name} | {entry} |' for entry in roomy(mapping, read(root + '/form.json', {'pages': []})))
    if times != timed:
        look_at.append(f'times: only original {sorted(times - timed)}, only form {sorted(timed - times)}')
    pages = sorted({title.partition(':')[2] for title in mapping.pages if title[0] != '2'})
    look_at += [f'not understood: {call}' for call in sorted({call for page in originals.told(mapping.pages, 'unread') for call in page})]
    print(f'{name}: {len(pages)} pages, asks before {", ".join(asked) or "nothing"}, dates checked {len(dates)}, times {len(times)}, Synchronize {len(copied)}')
    for entry in look_at:
        print('    LOOK', entry)
    return bool(look_at)


if __name__ == '__main__':
    names = sys.argv[1:] or [name for name, job in JOBS.items() if not job['suffix']]
    print(sum(line(name) for name in names), 'of', len(names), 'forms need a look')
    if not sys.argv[1:]:
        for name, head, lines in (('boxes', 'Form | Box | Kind | CARLOS: maxlength into column | OSCAR 19: maxlength into column | Limit of the new form', BOXES), ('date-columns', 'Form | Dates | Columns', UNCHECKED)):
            with open(f'{BUILD}/{name}.md', 'w', encoding='utf-8') as file:
                file.write('\n'.join([f'| {head} |', '|---' * (head.count('|') + 1) + '|', *lines, '']))
