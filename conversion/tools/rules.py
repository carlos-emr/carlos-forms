#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
rules.py [form ...]: what reading a converted form alone does not show. prove.py runs the same checks.

    untouched   a new record that nobody has touched has no score and no other calculated value
    partial     a scale, a sum or an average says how many answers it needs
    pages       every page is the first one for some records, or can be reached from there by the buttons of the pages
    names       no two questions have the same name, and no question has the name of the box beside it. The tick for "No" says no

A form declares an exception with its reason in overrides/<form>.json: {"rules": {"untouched": {"score": "reason"}, "partial": ..., "pages": ..., "names": ...}}. The reason names
the line of the original page (formx.jsp:123), and the number of the correction or question where the original itself is in doubt.
"""
import collections
import json
import os
import re
import subprocess
import sys

from names import NEGATIVE, ROW, plain
from package import HERE, JOBS, alternate, read

SCALES = ('mean', 'sum', 'min', 'max')
SPACE = re.compile(r'\s+')
LINE = re.compile(r'\w\.(?:jspf?|js|html?|java):\d+')
SMALL = {'yes', 'no', 'y', 'n', 'na', 'none', 'normal', 'abnormal', 'other', 'date', 'comments', 'year', 'age', 'result', 'results'}


def walk(value):
    if isinstance(value, dict):
        yield value
        value = value.values()
    elif not isinstance(value, list):
        return
    for child in value:
        yield from walk(child)


def evaluated(roots):
    """{directory: what rules.cjs found}"""
    out = subprocess.run(['node', f'{HERE}/tools/rules.cjs', *roots], capture_output=True, text=True, check=True).stdout
    return dict(zip(roots, (json.loads(line) for line in out.splitlines() if line.startswith('{'))))


class Rules:
    def __init__(self, job, found=None):
        root = f'{HERE}/{job["out"]}/{job["id"]}'
        here = root + (f'/alternates/{alternate(job["suffix"])}' if job['suffix'] else '')
        part = lambda name: read(f'{here}/{name}') or read(f'{root}/{name}', {})
        self.form, self.layout, self.behaviour = part('form.json'), part('layout.json'), part('behaviour.json')
        self.words, self.found = read(f'{root}/locale/en.json', {}).get('messages', {}), found or {}
        folder = f'{HERE}/{"overrides" if job["out"] == "forms" else job["out"] + "/conversion/overrides"}'
        override = read(f'{folder}/{job["id"]}.json', {})
        self.reasons, self.written = override.get('rules', {}), override.get('labels', {})  # a name in "labels" was chosen by a person who read the page
        self.questions = {question['id']: question for page in self.form['pages'] for item in page.get('items', [])
                          for question in (item['items'] if item['type'] == 'group' else [item])}
        self.faults = [('reasons', place, f'the reason for {rule} {place} names no line of the original page')
                       for rule, places in self.reasons.items() for place, reason in places.items() if not LINE.search(reason)]

    def fault(self, rule, place, text):
        if place not in self.reasons.get(rule, {}):
            self.faults.append((rule, place, text))

    # ---- calculations

    def untouched(self):
        for place, value in self.found.get('filled', {}).items():
            self.fault('untouched', place, f'{place} is "{value}" in a new record that nobody has touched')

    @staticmethod
    def limited(value):
        """True if a condition on the number of answers decides whether there is a result."""
        return any('"count"' in json.dumps(node['if'][0]) for node in walk(value) if isinstance(node.get('if'), list))

    def whole(self, value, seen=()):
        """The value with the derived values that it reads."""
        derived = self.behaviour.get('derived', {})
        names = {node['derived'] for node in walk(value) if isinstance(node.get('derived'), str)} & derived.keys() - set(seen)
        return [value] + [part for name in names for part in self.whole(derived[name].get('value'), (*seen, *names))]

    def partial(self):
        calculated = {entry['item']: self.whole(entry['value']) for entry in self.behaviour.get('calculations', [])}
        for place, entry in self.found.get('partial', {}).items():
            if not self.limited(calculated.get(place, [])):
                self.fault('partial', place, f'{place} has a result from {entry["given"]} of {entry["of"]} answers on, and no limit is written down')
        for section in ('calculations', 'derived', 'commands', 'checks'):
            content = self.behaviour.get(section, {})
            for name, entry in content.items() if isinstance(content, dict) else [(entry.get('item') or entry.get('id'), entry) for entry in content]:
                for scale in SCALES:
                    if any(scale in node and len(self.asked(node[scale])) > 1 for node in walk(entry)) and not self.limited(entry):
                        self.fault('partial', name, f'{section}/{name}: "{scale}" skips missing answers, and no limit is written down')

    @staticmethod
    def asked(value):
        """Questions that a value reads."""
        nodes = list(walk(value))
        return {node['item'] for node in nodes if isinstance(node.get('item'), str)} | {item for node in nodes if isinstance(node.get('items'), list) for item in node['items'] if isinstance(item, str)}

    # ---- pages

    def pages(self):
        pages, navigation = [page['id'] for page in self.layout.get('pages', [])], self.layout.get('navigation') or {}
        if len(pages) < 2 or navigation.get('show', 'one') != 'one' or navigation.get('style') in ('none', 'tabs', 'links', 'steps'):
            return
        bars = [self.layout.get('actions', {})] + ([{'command': 'nextPage'}, {'command': 'previousPage'}] if navigation.get('style') == 'pager' else [])
        waiting = [index for index, page in enumerate(pages) if index == 0 or f'"{page}"' in json.dumps(navigation.get('initial'))]
        reached = set(waiting)
        while waiting:
            number = waiting.pop()
            page = self.layout['pages'][number]
            events = [event for event in self.behaviour.get('events', []) if not event.get('items') or self.asked(page) & set(event['items'])]
            for target in self.targets([page, bars, events], number, pages) - reached:
                reached.add(target)
                waiting.append(target)
        for number, page in enumerate(pages):
            if number not in reached:
                self.fault('pages', page, f'{page} cannot be reached')

    def targets(self, content, number, pages, seen=()):
        """Numbers of the pages that something on a page opens."""
        commands, out = self.behaviour.get('commands', {}), set()
        for node in walk(content):
            for name in ('command', 'click', 'doubleClick', 'change'):
                command = node.get(name)
                called = command if isinstance(command, str) else command.get('name') if isinstance(command, dict) else None
                given = json.dumps(command.get('with', {})) if isinstance(command, dict) else ''
                named = lambda text: {index for index, page in enumerate(pages) if f'"{page}"' in text}
                if called in ('nextPage', 'previousPage'):
                    out.add(max(0, min(number + (1 if called == 'nextPage' else -1), len(pages) - 1)))
                elif called == 'page':
                    out |= named(given)
                elif called in commands and called not in seen:
                    for step in walk(commands[called]):
                        if step.get('do') == 'page':
                            out |= named(json.dumps(step['page'])) | (named(given) if '"var"' in json.dumps(step['page']) else set())
                    out |= self.targets(commands[called], number, pages, (*seen, called))
        return out

    # ---- names

    def said(self, message):
        """A message in English, or None if it depends on the record."""
        if isinstance(message, str):
            return message
        return self.words.get(message['text'], message['text']) if isinstance(message, dict) and set(message) == {'text'} and isinstance(message['text'], str) else None

    def line(self, node, out, row=None):
        """The page in reading order: ('text', words, row) and ('field', question, row)."""
        if isinstance(node, str):
            out.append(('text', node, row))
        elif isinstance(node, list):
            for child in node:
                self.line(child, out, row)
        elif node.get('kind') in ('field', 'mirror'):
            out.append(('field', node['item'], row))
        else:
            if node.get('kind') == 'text' or 'kind' not in node and 'text' in node:
                out.append(('text', self.said(node['text'] if 'kind' in node else {'text': node['text']}) or '', row))
            self.line(node.get('items', []), out, id(node) if node.get('tag') in ROW else row)

    def names(self):
        controls = self.layout.get('controls', {})
        name = {key: self.said(controls.get(key, {}).get('label', question.get('text') or key)) or '' for key, question in self.questions.items()
                if controls.get(key, {}).get('control') != 'hidden'}
        same = collections.defaultdict(list)
        for key, words in name.items():
            if words:
                same[SPACE.sub(' ', words).strip(' :').lower()].append(key)
        for words, keys in same.items():
            for key in keys if len(keys) > 1 else []:
                self.fault('names', key, f'{len(keys)} questions are called "{words[:90]}": {", ".join(keys[:5])}')
        for key, words in name.items():
            if self.questions[key]['type'] == 'boolean' and re.search(r'[a-z0-9]No$', key) and not NEGATIVE.search(words):
                self.fault('names', key, f'the tick for "No" is called "{words[:90]}"')
        for page in self.layout.get('pages', []):
            line = []
            self.line(page.get('items', []), line)
            words = [(at, plain(token[1]), token[2]) for at, token in enumerate(line) if token[0] == 'text' and token[1].strip()]
            for at, (kind, key, row) in enumerate(line):
                if kind == 'field' and name.get(key) and key not in self.written:
                    self.neighbour(line, words, at, key, name[key], row)

    def neighbour(self, line, words, at, key, name, row):
        """A part of the name that stands on the page only behind the box and in another row, with a box of its own, is the caption of something else."""
        for part in (plain(part) for part in re.split(r':\s+', name)):
            if len(part) < 4 or part in SMALL:
                continue
            places = [(place, own) for place, text, own in words if part == text or len(part) > 12 and part in text]
            if places and all(place > at and (own != row or row is None) for place, own in places):
                first = places[0][0]
                apart = any(token[0] == 'field' or token[1].strip() for token in line[at + 1:first]) or row is not None
                if apart and any(token[0] == 'field' for token in line[first:first + 12]):
                    self.fault('names', key, f'"{name[:90]}" has words that belong to a later box')
                    return

    def run(self):
        for rule in (self.untouched, self.partial, self.pages, self.names):
            rule()
        return self.faults


def rules_of(names):
    """{layout name: [(rule, place, text)]}"""
    folder = lambda name: f'{HERE}/{JOBS[name]["out"]}/{JOBS[name]["id"]}'
    main = [name for name in names if not JOBS[name]['suffix']]
    found = evaluated([folder(name) for name in main]) if main else {}
    out = {name: Rules(JOBS[name], None if JOBS[name]['suffix'] else found.get(folder(name))).run() for name in names}
    for name in main:
        if 'error' in found.get(folder(name), {'error': ''}):
            out[name].append(('untouched', '', 'the form could not be opened: ' + found.get(folder(name), {}).get('error', 'no answer')))
    return out


if __name__ == '__main__':
    every = sys.argv[1:] or [name for name, job in JOBS.items() if os.path.exists(f'{HERE}/{job["out"]}/{job["id"]}/form.json')]
    limit, bad = 1000 if os.environ.get('DETAILS') else 3, 0
    for name, faults in rules_of(every).items():
        counts = collections.Counter(rule for rule, _, _ in faults)
        print(f'{name}: {", ".join(f"{rule} {count}" for rule, count in counts.items()) or "nothing"}')
        bad += bool(faults)
        for rule in counts:
            for _, _, text in [fault for fault in faults if fault[0] == rule][:limit]:
                print(f'     {rule}: {text}')
    print(bad, 'of', len(every), 'layouts have faults')
    sys.exit(bool(bad))
