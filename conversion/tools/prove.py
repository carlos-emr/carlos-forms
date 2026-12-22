#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""prove.py [layout ids]: packs every converted form with the application's own packer, and checks what a schema cannot see:
references between the files, the questions and the types of the old package, and every column of the real tables."""
import collections
import json
import os
import re
import sys
import zlib
from pathlib import Path

from package import BUILD, HERE, JOBS, Layout, alternate, read
import schema

import pack  # noqa: E402

LOOK = pack.SCHEMAS.files['layout.schema.json']['properties']['sheet']['properties']
LOOK.setdefault('look', {'enum': ['plain']})  # agreed with the browser runtime, not merged into the schema yet
BUILT_IN = {'save', 'saveExit', 'exit', 'print', 'nextPage', 'previousPage', 'refreshChart', 'page'}


def walk(value, path=''):
    if isinstance(value, dict):
        yield path, value
        for name, child in value.items():
            yield from walk(child, f'{path}/{name}')
    elif isinstance(value, list):
        for index, child in enumerate(value):
            yield from walk(child, f'{path}/{index}')


# Values of the records that were made up for dumping, capturing and comparing a form (DumpRows, compare.cjs, the report tools).
MARKS = ('\u27e6', '\u27e7', 'FAKE', 'Synthetic', 'fixture', 'Zq', '1987-06-05', '05/06/1987', '1961-02-03', '03/02/1961', '1961/02/03', '2011-02-')
SAMPLES = read(f'{BUILD}/samples.json', {})


def image_words(path):
    """Text in the metadata of a picture or a PDF."""
    data = path.read_bytes()
    out = []
    if data.startswith(b'\x89PNG'):
        at = 8
        while at < len(data):
            size, kind = int.from_bytes(data[at:at + 4], 'big'), data[at + 4:at + 8]
            part = data[at + 8:at + 8 + size]
            if kind in (b'tEXt', b'iTXt', b'eXIf', b'tIME'):
                out.append(part.decode('latin-1'))
            elif kind == b'zTXt':
                name, _, packed = part.partition(b'\0')
                out.append(name.decode('latin-1') + ' ' + zlib.decompress(packed[1:]).decode('latin-1'))
            at += size + 12
    elif data.startswith(b'%PDF'):
        out += [part.decode('latin-1') for part in re.findall(rb'/(?:Author|Title|Subject|Keywords)\s*\([^)]*\)', data)]
    return out


class Proof:
    def __init__(self, job):
        if not job['suffix']:
            Layout(job).write_reports(f'{HERE}/{job["out"]}/{job["id"]}', read(f'{BUILD}/merged.json', {}).get(job['name'], {}).get('columns', {}))
        self.job, self.root = job, f'{HERE}/{job["out"]}/{job["id"]}'
        self.here = self.root + (f'/alternates/{alternate(job["suffix"])}' if job['suffix'] else '')
        self.faults = []
        part = lambda name: read(f'{self.here}/{name}') or read(f'{self.root}/{name}', {})
        self.form, self.layout, self.behaviour = part('form.json'), part('layout.json'), part('behaviour.json')
        self.reports, self.storage, self.registration = part('reports.json'), part('storage.json'), part('registration.json')
        self.questions, self.groups, self.page_of = {}, {}, {}
        for number, page in enumerate(self.form['pages'], 1):
            for item in page.get('items', []):
                for question in item['items'] if item['type'] == 'group' else [item]:
                    self.questions[question['id']] = question
                    self.page_of[question['id']] = number
                if item['type'] == 'group':
                    self.groups[item['id']] = item

    def fault(self, text):
        self.faults.append(text)

    def references(self):
        words = set().union(*(read(f'{self.root}/locale/{file}', {}).get('messages', {}) for file in os.listdir(self.root + '/locale'))) if os.path.isdir(self.root + '/locale') else set()
        sections = {name: set(self.behaviour.get(name, {})) for name in ('commands', 'operations', 'links', 'derived')}
        used = collections.defaultdict(set)
        parameters = set(self.registration.get('parameters', {}))
        for file, content in (('layout', self.layout), ('behaviour', self.behaviour), ('reports', self.reports), ('registration', self.registration)):
            for path, node in walk(content):
                at = f'{file}{path}'
                if path.endswith(('/assign', '/styles')) and file == 'layout':
                    continue
                for name in ('item', 'stored', 'column'):
                    key = node.get(name)
                    if isinstance(key, str) and key not in self.questions and key not in self.groups and '/plots' not in path and '/overflow' not in path and '/marks' not in path:
                        self.fault(f'{at}: no question {key}')
                for name in ('items', 'members', 'edited'):
                    for key in node.get(name, []) if isinstance(node.get(name), list) else []:
                        if isinstance(key, str) and re.fullmatch(r'[A-Za-z_][\w.-]*', key) and file == 'behaviour' and key not in self.questions and key not in self.groups \
                                and '/items' not in path.replace('/items/0', '') and node.get('kind') is None:
                            self.fault(f'{at}/{name}: no question {key}')
                for name in ('derived', 'result', 'parameter'):
                    key = node.get(name)
                    if isinstance(key, str) and len(node) <= 2 and not (file == 'behaviour' and path == ''):
                        used['operations' if name == 'result' else name if name == 'derived' else 'parameters'].add(key)
                        known = {'derived': sections['derived'], 'result': sections['operations'], 'parameter': parameters}[name]
                        if key not in known:
                            self.fault(f'{at}: no {name} {key}')
                if isinstance(node.get('text'), str) and set(node) <= {'text', 'with'} and words and node['text'] not in words and '/pages' not in path[:0]:
                    if re.fullmatch(r'[A-Za-z][\w.-]*', node['text']) and '.' in node['text']:
                        self.fault(f'{at}: no wording {node["text"]}')
                for name in ('command', 'doubleClick', 'click', 'change'):
                    command = node.get(name)
                    if command is None or file == 'registration':
                        continue
                    called = command if isinstance(command, str) else command.get('name') if isinstance(command, dict) else None
                    if called is None:
                        continue
                    used['commands'].add(called)
                    if called not in sections['commands'] and called not in BUILT_IN:
                        self.fault(f'{at}: no command {called}')
                    elif called in sections['commands']:
                        wanted, given = self.behaviour['commands'][called].get('arguments', {}), command.get('with', {}) if isinstance(command, dict) else {}
                        if set(wanted) != set(given):
                            self.fault(f'{at}: command {called} takes {sorted(wanted)}, got {sorted(given)}')
                        for argument, kind in wanted.items():
                            if kind == 'item' and given.get(argument) not in self.questions:
                                self.fault(f'{at}: command {called} needs a question, not {given.get(argument)}')
                if node.get('do') == 'invoke':
                    used['operations'].add(node['operation'])
                    if node['operation'] not in sections['operations']:
                        self.fault(f'{at}: no operation {node["operation"]}')
                if node.get('do') == 'open':
                    used['links'].add(node['link'])
                    if node['link'] not in sections['links']:
                        self.fault(f'{at}: no link {node["link"]}')
        for name in ('commands', 'operations', 'links', 'derived'):
            for key in sorted(sections[name] - used[name]):
                self.fault(f'behaviour/{name}/{key} is never used')

    def placement(self):
        seen, options = collections.Counter(), collections.defaultdict(set)
        for number, page in enumerate(self.layout.get('pages', []), 1):
            for _, node in walk(page):
                if node.get('kind') != 'field':
                    continue
                key = node['item']
                if key in self.questions and self.page_of[key] != number:
                    self.fault(f'{key} is placed on page {number}, not on its page {self.page_of[key]}')
                if 'option' in node:
                    options[key].add(node['option'])
                else:
                    seen[key] += 1
        for key, question in self.questions.items():
            if key in options:
                wanted = {option['code'] for option in question.get('options', [])}
                if options[key] != wanted and options[key] != {'yes', 'no'}:
                    self.fault(f'{key}: options {sorted(wanted ^ options[key])} are not placed once')
            elif seen[key] != 1:
                self.fault(f'{key} is placed {seen[key]} times')

    def old_questions(self):
        """Every question of the previous package is there with its type, options, length and protection."""
        old = Layout(self.job)
        new_by_field = {}
        merged = read(f'{BUILD}/merged.json', {}).get(self.job['name'], {}).get('keys', {})
        changes = []
        for key, item in old.questions.items():
            target = merged.get(key, key)
            question = self.questions.get(target)
            if question is None:
                self.fault(f'{key} of the previous package is missing')
                continue
            new_by_field[key] = target
            if target != key:
                continue
            for name in ('type', 'maxLength', 'readOnly', 'required'):
                if item.get(name) != question.get(name) and not (name in ('readOnly', 'required') and not item.get(name) and not question.get(name)):
                    changes.append((key, name, item.get(name), question.get(name)))
            options = [option['valueCoding']['code'] for option in item.get('answerOption', [])]
            if options != [option['code'] for option in question.get('options', [])]:
                changes.append((key, 'options', len(options), len(question.get('options', []))))
        return changes

    def columns(self):
        """Every column of the real table is mapped, set or retained, and no other name is used."""
        fields = self.storage.get('fields', {})
        if self.storage.get('backend') == 'generic':
            return
        for key in self.questions:
            if key not in fields and self.storage['record'].get('created', {}).get('item') != key and self.storage['record'].get('edited', {}).get('item') != key and key not in self.groups:
                self.fault(f'{key} has no place in storage')
        for key in fields:
            if key not in self.questions:
                self.fault(f'storage/fields/{key}: no such question')
        record = self.storage['record']
        named = [record['id'], record['patient']] + [record[name]['column'] for name in ('author', 'created', 'edited') if name in record]
        named += [field['column'] for field in fields.values() if 'column' in field] + list(self.storage.get('columns', {})) + [entry['column'] for entry in self.storage.get('retained', [])]
        twice = [name for name, count in collections.Counter(named).items() if count > 1]
        if twice:
            self.fault(f'columns used twice: {twice[:5]}')
        real = {column for _, columns in schema.table(Layout(self.job).storage['parent']['table']).values() for column in columns}
        if real - set(named):
            self.fault(f'{len(real - set(named))} columns are neither mapped nor retained: {sorted(real - set(named))[:5]}')
        if set(named) - real:
            self.fault(f'columns that do not exist: {sorted(set(named) - real)[:5]}')

    def samples(self):
        """No value of a test record is left anywhere in the package: not in the pages, the wording, the paper form or the metadata of a picture."""
        long, short = set(MARKS), set()
        for name, values in SAMPLES.items():
            for value in values:
                (long if re.fullmatch(r'\d{4}[-/]\d\d[-/]\d\d', value) or value.startswith('/') and value.count('/') > 1 else short).add(value.strip())
        short -= {'-1'}  # the clinic itself in the list of letterheads, a code of the original
        own = set()  # the same short word can be a caption of the form itself

        def captions(node):
            if 'text' in node and (node.get('source') or {}).get('kind') != 'display':
                own.add(re.sub(r'\s+', ' ', node['text']).strip())
            for text in node.get('attributes', {}).values() if 'tag' in node else ():
                own.add(str(text))
            for child in node.get('items', []):
                captions(child)
        for page in Layout(self.job).capture or []:
            for tree in page['screen']['trees']:
                captions(tree)

        def strings(value, path):
            if isinstance(value, str):
                yield path, value
            for key, child in value.items() if isinstance(value, dict) else enumerate(value) if isinstance(value, list) else ():
                yield from strings(child, f'{path}/{key}')
        said = {'text', 'label', 'title', 'placeholder', 'message', 'display', 'value', 'alt', 'empty', 'unavailable'}
        for path in sorted(Path(self.root).rglob('*')):
            if not path.is_file() or path.suffix == '.md':
                continue
            where = path.relative_to(self.root)
            if path.suffix != '.json':
                # A file of the original keeps what its own author wrote into it. Only our records must not be in there.
                for words in image_words(path):
                    for value in (*MARKS, *(value for value in short if ' ' in value)):
                        if value in words:
                            self.fault(f'{where}: value of a test record in the metadata: {value!r}')
                continue
            for at, text in strings(read(path), ''):
                for value in long:
                    if value in text:
                        self.fault(f'{where}{at}: value of a test record {value!r}')
                place = at.rsplit('/', 1)[-1]
                if text.strip() in short and text.strip() not in own and path.name != 'form.json' and '/retained/' not in at and (place in said or place.isdigit() and at.split('/')[-2] in ('items', 'concat') or where.parts[0] == 'locale') \
                        and not re.search(r'/controls/|/options/', at):
                    self.fault(f'{where}{at}: perhaps a value of a test record: {text!r}')

    def run(self):
        self.references()
        self.placement()
        self.samples()
        changes = self.old_questions()
        if not self.job['suffix']:
            self.columns()
            try:
                target = Path(f'{BUILD}/packed/{self.job["out"]}/{self.job["id"]}')
                target.parent.mkdir(parents=True, exist_ok=True)
                pack.pack(Path(self.root), target, target.exists())
            except (pack.Refused, OSError) as failure:
                self.fault(str(failure))
        return changes


if __name__ == '__main__':
    names, bad = sys.argv[1:] or [name for name, job in JOBS.items() if os.path.exists(f'{HERE}/{job["out"]}/{job["id"]}/form.json')], 0
    verbose = os.environ.get('DETAILS')
    for name in names:
        proof = Proof(JOBS[name])
        changes = proof.run()
        kinds = collections.Counter((what, str(old), str(new)) if what == 'type' else (what,) for _, what, old, new in changes)
        print(f'{name}: {len(proof.questions)} questions, {"OK" if not proof.faults else f"{len(proof.faults)} FAULTS"}' + (f', changed {dict(kinds)}' if kinds else ''))
        bad += bool(proof.faults)
        for fault in proof.faults[:1000 if verbose else 6]:
            print('    ', fault[:300])
    sys.exit(bool(bad))
