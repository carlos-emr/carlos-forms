#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
Declared changes of words: corrections/<form>.json, a list of entries

    {"id": "COR-57", "old": "Vitamin D - 400 mg/day", "new": "Vitamin D - 400 IU/day"}
    {"id": "COR-55", "old": "mmol/L", "new": "\u00b5mol/L", "after": ["creat1"]}        only the first such words after a question
    {"id": "COR-77", "old": "ocassionally", "new": "Occasionally", "done": true}        the earlier package was right already
    {"id": "COR-81", "old": "Cord Gasses", "new": "Cord Gases", "right": ["fr", "es"]}  these translations never had the mistake and stay

Without "right" a corrected text of the message files is English in every language: its translations have the same mistake. Read them before you decide.
Every entry has to find something on the screen, otherwise the conversion stops; the same words on the paper form are changed with it. A stored value, the name
of a question and the code of an option are never touched. The change notes of a package list what was done.
"""
import json

from package import own, read

NAMES = {'id', 'item', 'code', 'command', 'select', 'set', 'classes', 'for', 'calendar', 'tag', 'kind', 'column', 'asset', 'page', 'region', 'operation', 'link'}


def declared(form):
    return own('corrections', form, [])


def fold(text):
    return text.replace('\xa0', ' ')


class Corrections:
    def __init__(self, form):
        self.form, self.entries = form, declared(form)
        self.words = [entry for entry in self.entries if 'old' in entry]
        self.found = {index: 0 for index, _ in enumerate(self.words)}

    def screen(self, parts):
        """@param parts {file name: content} of everything that the page shows; changed in place"""
        for index, entry in enumerate(self.words):
            before = self.found[index]
            for name, content in parts.items():
                if 'after' in entry or 'before' in entry:
                    if name == 'layout':
                        self.beside(index, entry, content)
                elif name not in entry.get('not', []):
                    parts[name] = self.replaced(index, entry, content)
            if self.found[index] == before and not entry.get('done'):
                raise ValueError(f'{self.form}: {entry["id"]} finds no {entry["old"]!r}')
            shown = json.dumps(list(parts.values()), ensure_ascii=False)
            if entry.get('done') and 'after' not in entry and entry['new'] not in shown:
                raise ValueError(f'{self.form}: {entry["id"]}: {entry["new"]!r} is not there')

    def replaced(self, index, entry, value):
        if isinstance(value, str):
            at = fold(value).find(entry['old'])
            while at >= 0 and not (entry['new'].find(entry['old']) >= 0 and fold(value)[at - entry['new'].find(entry['old']):].startswith(entry['new'])):
                value = value[:at] + entry['new'] + value[at + len(entry['old']):]
                self.found[index] += 1
                at = fold(value).find(entry['old'], at + len(entry['new']))
            return value
        if isinstance(value, dict):
            return {key: child if key in NAMES else self.replaced(index, entry, child) for key, child in value.items()}
        return [self.replaced(index, entry, child) for child in value] if isinstance(value, list) else value

    def beside(self, index, entry, layout):
        """The words next to one control, when the same words stand elsewhere with another meaning."""
        line = []

        def collect(holder, key):
            node = holder[key]
            if isinstance(node, str):
                line.append(('text', holder, key))
            elif isinstance(node, dict):
                if node.get('kind') == 'field':
                    line.append(('field', node['item'], None))
                for place in range(len(node.get('items', []))):
                    collect(node['items'], place)
        for page in layout['pages']:
            for place in range(len(page['items'])):
                collect(page['items'], place)
        step = 1 if 'after' in entry else -1
        wanted_words = entry['new'] if entry.get('done') else entry['old']
        for wanted in entry.get('after', entry.get('before')):
            at = next(position for position, token in enumerate(line) if token[:2] == ('field', wanted)) + step
            while line[at][0] != 'text' or wanted_words not in fold(line[at][1][line[at][2]]):
                if line[at][0] == 'field':
                    raise ValueError(f'{self.form}: {entry["id"]} finds no {wanted_words!r} beside {wanted}')
                at += step
            _, holder, key = line[at]
            if not entry.get('done'):
                holder[key] = (holder[key] if entry['old'] in holder[key] else fold(holder[key])).replace(entry['old'], entry['new'], 1)
                self.found[index] += 1

    def paper(self, reports):
        """@return reports.json with the corrections of the paper form"""
        for index, entry in enumerate(self.words):
            if 'after' in entry or 'before' in entry or entry.get('done'):
                continue
            reports = self.replaced(index, entry, reports)
        if self.form == 'bc-ar-2007':
            # At eight points the caption runs into the first answer on all three record pages.
            for sheet in reports['reports']['print']['sheets']:
                for mark in sheet['marks']:
                    if mark['kind'] == 'caption' and mark['text'] == 'Alternate phone number(s):':
                        mark['font']['size'] = 7
        return reports
