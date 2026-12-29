#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
Names of questions for messages, lists and screen readers, from the words beside the control on the captured page. Many packages of the previous
format only had the column name, taken apart at its capital letters. A name that somebody wrote is never replaced.
"""
import re
from collections import defaultdict

ROW, CELL = {'tr'}, {'td', 'th'}
BLOCK = {'div', 'p', 'table', 'tbody', 'thead', 'fieldset', 'section', 'ul', 'ol', 'li', 'form', 'br', 'hr'} | ROW | CELL
ANSWERS = {'yes', 'no', 'normal', 'abnormal', 'y', 'n', 'done', 'reactive', 'non-reactive', 'pos', 'neg'}
TICKS = {'checkbox', 'radio'}
SPACE = re.compile(r'\s+')
NEGATIVE = re.compile(r"\b(no|not|non|never|none|without|negative)\b|n't", re.I)


def plain(value):
    return re.sub(r'[^a-z0-9]', '', (value or '').lower())


def is_made(name, key):
    """True if the name is only the key with spaces."""
    return not name or name.lower().strip(' :') in ANSWERS or plain(name) in (plain(key), plain(re.sub(r'^[a-z]{1,2}\d*_|^pg\d_|^ar\d_', '', key)))


def clean(text):
    text = SPACE.sub(' ', text.replace('\xa0', ' ')).strip(' :;,*.\u2022-_/')
    for opened, closed in ('()', '[]'):  # half of a pair is left when the words end at a control
        if text.count(opened) != text.count(closed):
            text = text.strip(opened + closed + ' :;,*')
            if text.count(opened) > text.count(closed):
                text = re.sub(r'\s*' + re.escape(opened) + r'[^' + re.escape(closed) + r']*$', '', text)
    return text if re.search(r'[A-Za-z]{2}|^[A-Za-z]$|#', text) else ''


def shorten(text, limit=90):
    if len(text) <= limit:
        return text
    cut = max(text.rfind(mark, 20, limit) for mark in ('. ', ' (', ', ', '; ', ' '))
    return text[:cut].rstrip(' ,;.(') + ' \u2026'


def tokens(node, out, row, cell):
    """The page in reading order: ('text', words), ('field', key, kind) and ('break', what), each with the row and cell that contain it."""
    if 'text' in node:
        if (node.get('source') or {}).get('kind') != 'display':
            out.append(('text', node['text'], row, cell))
        return
    tag, source = node.get('tag'), node.get('source') or {}
    if tag in ('select', 'datalist', 'textarea', 'input', 'button', 'svg'):
        if source.get('kind') == 'field' and tag != 'button':
            kind = node.get('attributes', {}).get('type', 'text') if tag == 'input' else tag
            out.append(('field', source['key'], kind, row, cell))
        return
    row, cell = (node, cell) if tag in ROW else (row, cell), node if tag in CELL else cell
    if isinstance(row, tuple):
        row = row[0]
    if tag in BLOCK:
        out.append(('break', tag, row, cell))
    for child in node.get('items', []):
        tokens(child, out, row, cell)
    if tag in BLOCK:
        out.append(('break', tag, row, cell))


def beside(line, at, step, stop):
    """The nearest words in one direction: a run of text that ends at a control or a break."""
    words, position = [], at + step
    while 0 <= position < len(line):
        token = line[position]
        if token[0] == 'text' and token[1].strip():
            words.append(token[1])
        elif token[0] == 'field' and (words or token[2] in stop):
            break
        elif token[0] == 'break' and clean(' '.join(words[::step])):
            break
        position += step
    return clean(' '.join(words[::step]))


def related(key, words):
    """True if a part of the column name is the beginning of one of the words, or the other way round."""
    parts = [part.lower() for part in re.findall(r'[A-Z]+(?![a-z])|[A-Z]?[a-z]+', re.sub(r'^[a-z]{1,2}\d*_|^pg\d_|^ar\d_', '', key))]
    said = re.findall(r'[a-z]+', re.sub(r"['\u2019.]", '', words.lower()))
    return any(len(part) > 1 and (word.startswith(part) or len(word) > 2 and part.startswith(word) or len(part) > 3 and part[:4] == word[:4]) for part in parts for word in said)


def grid(table):
    """Rows of a table as {first column: cell}, without the rows of tables inside it."""
    rows = []

    def walk(node):
        for child in node.get('items', []):
            if child.get('tag') == 'tr':
                column, cells = 0, {}
                for cell in child.get('items', []):
                    if cell.get('tag') in CELL:
                        cells[column] = cell
                        column += int(cell.get('attributes', {}).get('colspan') or 1)
                rows.append((child, cells))
            elif child.get('tag') != 'table' and 'items' in child:
                walk(child)
    walk(table)
    return rows


def said(cell):
    """(words, whether the cell has a control)"""
    line = []
    tokens(cell, line, None, None)
    return clean(' '.join(token[1] for token in line if token[0] == 'text')), any(token[0] == 'field' for token in line)


def headings(trees):
    """{key: (heading of its row, heading of its column)} for controls in tables, the innermost one."""
    found = {}

    def walk(node):
        for child in node.get('items', []):
            walk(child)
        if node.get('tag') != 'table':
            return
        rows = [(row, {column: (cell, *said(cell)) for column, cell in cells.items()}) for row, cells in grid(node)]
        for number, (row, cells) in enumerate(rows):
            head = next((words for _, words, field in cells.values() if words and not field), '')
            for column, (cell, _, field) in cells.items():
                if not field:
                    continue
                above = ''
                for _, earlier in reversed(rows[:number]):
                    over = max((start for start in earlier if start <= column), default=None)
                    if over is not None and len(earlier) > 1 and earlier[over][1] and not earlier[over][2]:
                        above = earlier[over][1]
                        break
                line = []
                tokens(cell, line, None, None)
                for token in line:
                    if token[0] == 'field':
                        found.setdefault(token[1], (head, above))
    for tree in trees:
        walk(tree)
    return found


def captions(trees):
    """{key: [words beside the control, words on its other side, heading of its row, heading of its column]} of one captured page."""
    line, found, tables = [], {}, headings(trees)
    for tree in trees:
        tokens(tree, line, None, None)
    for at, token in enumerate(line):
        if token[0] != 'field' or token[1] in found:
            continue
        key, kind, row = token[1], token[2], token[3]
        near = [part for part in line if part[-2] is row] if row is not None else None
        own = near if near is not None else line[max(0, at - 40):at + 40]
        here = own.index(token)
        typed = {'text', 'date', 'textarea', 'select', 'number', None}
        after, before = beside(own, here, 1, typed), beside(own, here, -1, TICKS | typed if near is None else TICKS)
        head, above = tables.get(key, ('', ''))
        found[key] = [*((after, before) if kind in TICKS else (before, after)), head, above]
    return found


def apply(pages, questions, controls, link, page, spell=None, known=None, given=None):
    """
    @param pages captured pages
    @param link  {captured key: question} for controls that became one question
    @param page  {question: number of its page}
    @param known {column name without its endings: words} of the package
    @param spell {ending of a column name: words} of the package, such as an age or one of several marks, see overrides
    @param given {question: name} of the package, where none of the words on the page fit
    @return questions whose column name fits none of the words around them
    """
    beside_control = {}
    for captured in pages:
        for key, words in captions(captured['screen']['trees']).items():
            if any(words):
                beside_control.setdefault(link(key), words)
    made, more, unsure, known = {}, {}, [], known or {}
    for key, question in questions.items():
        name = question.get('text') or controls.get(key, {}).get('label')
        if question.get('type') == 'group' or not is_made(name, key):
            continue
        # Words that share nothing with the column name can belong to a neighbour. The spaced column name is ugly, but never wrong.
        said, rest = ending(key, spell or {})
        bare = re.sub(r'^[a-z]{1,2}\d*_|^pg\d_|^ar\d_', '', rest)
        words = known.get(bare) or next((words for words in beside_control.get(key, ()) if related(rest, words)), None)
        if not words and key in beside_control and beside_control[key][0].lower() in ANSWERS and related(rest, beside_control[key][2]):
            words = beside_control[key][0]
        row = beside_control[key][2] if words and key in beside_control else None
        if words and words.lower() in ANSWERS and row and row != words:
            words = f'{shorten(row, 60)}: {words}'
        if not words:
            unsure.append(key)
            if name and not name[:1].islower():
                continue
            words = SPACE.sub(' ', re.sub(r'(?<=[a-z0-9])(?=[A-Z])|_|(?<=[a-z])(?=\d)', ' ', bare)).strip()
            words = words[:1].upper() + words[1:]
        made[key], more[key] = shorten(words), [said] if said else []

    def heading(words):
        return words if len(words) <= 40 and words != 'X' else ''
    for extra in (lambda key: ' '.join(re.findall(r'\d+$', key)), lambda key: f'page {page[key]}', lambda key: heading(beside_control.get(key, [''] * 4)[3]), None):
        same = defaultdict(list)
        for key, name in made.items():
            same[(name, *more[key])].append(key)
        for keys in same.values():
            words = [extra(key) for key in keys] if extra else [str(number) for number in range(1, len(keys) + 1)]
            if len(keys) > 1 and len(set(words)) > 1:
                for key, word in zip(keys, words):
                    more[key] += [word] if word and word != made[key] else []
    # Names of the previous package that several questions share, such as the same line at three visits.
    written = defaultdict(list)
    for key, question in questions.items():
        name = question.get('text') or controls.get(key, {}).get('label')
        if key not in made and isinstance(name, str) and re.search(r'\d$', key):
            written[name].append(key)
    for name, keys in written.items():
        numbers = {re.search(r'\d+$', key)[0] for key in keys}
        if len(keys) > 1 and len(numbers) == len(keys):
            made.update(dict.fromkeys(keys, name))
            more.update({key: [re.search(r'\d+$', key)[0]] for key in keys})
    for key, name in made.items():
        full = ', '.join((name, *more[key]))
        if questions[key].get('text') or not controls.get(key, {}).get('label'):
            questions[key]['text'] = full
        if controls.get(key, {}).get('label'):
            controls[key]['label'] = full
    for key, words in (given or {}).items():
        if questions[key].get('text'):
            questions[key]['text'] = words
        if controls.get(key, {}).get('label') or not questions[key].get('text'):
            controls.setdefault(key, {})['label'] = words
    distinct(questions, controls, page, given or {})
    return [key for key in unsure if key not in (given or {})]


def distinct(questions, controls, page, given):
    """
    Tells questions of the same name apart where the reason is plain: the tick for "No", the same line on two pages, and the box for words beside a tick. Whatever is
    left has a name that belongs to something else, and rules.py reports it.
    """
    def name_of(key):
        label = controls.get(key, {}).get('label')
        return questions[key].get('text') if label is None else label

    def rename(key, name):
        for entry, part in ((questions[key], 'text'), (controls.get(key, {}), 'label')):
            if isinstance(entry.get(part), str):
                entry[part] = name

    def same():
        found = defaultdict(list)
        for key, question in questions.items():
            if question.get('type') != 'group' and isinstance(name_of(key), str) and controls.get(key, {}).get('control') != 'hidden':
                found[name_of(key).strip(' :').lower()].append(key)
        return [keys for keys in found.values() if len(keys) > 1]

    for key, question in questions.items():
        if key not in given and question.get('type') == 'boolean' and re.search(r'[a-z0-9]No$', key) and isinstance(name_of(key), str) and not NEGATIVE.search(name_of(key)):
            rename(key, name_of(key).rstrip(' :') + ': No')
    for keys in same():
        if len({page[key] for key in keys}) > 1:
            for key in keys:
                rename(key, f'{name_of(key).rstrip(" :")}, page {page[key]}')
    for keys in same():
        words = [key for key in keys if questions[key]['type'] != 'boolean']
        if len(words) == len(keys) - 1 == 1:
            rename(words[0], name_of(words[0]).rstrip(' :') + ': details')


def ending(key, spell):
    """(words for the endings of a column name, such as an age and a mark, the name without them)"""
    words, rest = [], key
    while True:
        match = next(((pattern, said) for pattern, said in spell.items() if re.search(pattern + '$', rest)), None)
        if not match:
            return ', '.join(words), rest
        found = re.search(match[0] + '$', rest)
        words.insert(0, found.expand(match[1]))
        rest = rest[:found.start()]
