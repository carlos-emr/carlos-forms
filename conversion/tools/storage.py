#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Builds storage.json from the real tables, the dumped column contract and the questions."""
import re

import originals
import schema
from facts import initial
from package import BUILD, read

IDENTITY = {'id', 'demographic_no', 'provider_no', 'formcreated', 'formedited', 'formcreatedby'}
PAGES = read(BUILD + '/originals.json', {})
TEXT = {'char', 'varchar', 'tinytext', 'text', 'mediumtext', 'longtext'}


def base(column):
    return re.sub(r'[( ].*', '', column.type)


def words(name, spell={}):
    """
    A readable label for a column that no page shows.
    @param spell {pattern of a whole column name: its label} of the form
    """
    for pattern, label in spell.items():
        if re.fullmatch(pattern, name):
            return re.sub(pattern, label, name)
    name = re.sub(r'^(?:[cp]|pg|ar)\d*_', '', name)
    spaced = re.sub(r'(?<=[a-z0-9])(?=[A-Z])|_|(?<=[a-z])(?=\d)', ' ', name).strip()
    return spaced[:1].upper() + spaced[1:]


class Mapping:
    """The columns of one form by name, taken from the province that has the table."""

    def __init__(self, layout):
        self.layout = layout
        self.table = layout.storage['parent']['table']
        self.by_province = schema.table(self.table)
        self.actual, columns = next(iter(self.by_province.values()))
        self.columns = {name.lower(): column for name, column in columns.items()}
        self.controls = (layout.rows or {}).get('controls', {})
        own = [*(layout.rows or {}).get('routes', []), (layout.routes.get('path') or '').partition('?')[0].rpartition('/')[2].removesuffix('.jsp')]
        self.pages = originals.pages_of(PAGES, own, set(self.columns))
        self.ticks = originals.ticks({**self.pages, **originals.alike(PAGES, set(self.columns))}, set(self.columns))

        routes = [route.lower() + '.jsp' for route in own[1:-1]]
        by_name = {key.partition(':')[2].lower(): page.get('page') for key, page in reversed(self.pages.items()) if page.get('page')}
        codes = [by_name.get(route) for route in routes]
        # What each page of the original wrote to c_lastVisited. Pages that all write the same open every record on the first page.
        self.codes = codes if 'c_lastvisited' in self.columns and all(codes) and len(set(codes)) == len(codes) == len(layout.questionnaire['item']) else []

    def column(self, key):
        return self.columns.get(self.controls.get(key, {}).get('column', key).lower())

    def kind(self, key):
        column = self.column(key)
        return base(column) if column else None

    def is_flag(self, key):
        return self.kind(key) in ('tinyint', 'bit')


def said(key, questions, controls):
    """Name of a question in English."""
    label = controls.get(key, {}).get('label')
    return label if isinstance(label, str) else questions[key].get('text')


def kept(layout, mapping, column, questions, controls):
    """
    A column without a question. A 0 is declared as nothing recorded only with evidence that the column is a check box: a page of the original shows it as
    one, or it is the twin of one on another page of the paper. Otherwise overrides/<form>.json names it, with the reason or as undecided.
    """
    known, name = layout.override.get('stored', {}).get(column.name, {}), column.name.lower()
    twin = next((key for key in questions if re.sub(r'pg\d$', '', name) == key.lower()), None)
    page = re.search(r'pg(\d)$', name)
    entry = {'column': column.name, 'label': known.get('label') or (f'{said(twin, questions, controls) or words(twin)} (page {page[1]})' if twin and page else words(column.name, layout.override.get('columnNames', {})))}
    if known.get('group'):
        entry['group'] = known['group']
    if column.default not in (None, '', 'NULL'):
        entry['default'] = column.default
    elif known.get('default') is not None:
        entry['default'] = known['default']
    elif base(column) in ('tinyint', 'bit'):
        if name in mapping.ticks or twin and mapping.is_flag(twin):
            entry['default'] = '0'
        elif column.name not in layout.override.get('undecided', {}):
            raise KeyError(f'{layout.id}: nothing says what 0 means in {column.name}: name it in overrides/{layout.id}.json')
    return entry


def build(layout, mapping, questions, behaviour, controls):
    """
    @param questions final questions by linkId, extra ones included
    @param controls their entries, which can name them
    """
    fresh = {name.lower(): value for name, value in (layout.rows or {}).get('fresh', {}).items()}
    used, fields = set(), {}
    study = not layout.rows
    for key, question in questions.items():
        special = behaviour.storage_field(key, question)
        if special is not None:
            fields[key] = special
            if special.get('column'):
                used.add(special['column'].lower())
            continue
        column = mapping.column(key)
        if column is None:
            raise KeyError(f'{layout.id}: no column for {key}')
        used.add(column.name.lower())
        fields[key] = field(question, column, fresh.get(column.name.lower(), '0' if study and base(column) == 'tinyint' else '' if study and base(column) in TEXT else None))
    record = {'id': mapping.columns['id'].name, 'patient': mapping.columns['demographic_no'].name}
    author = mapping.columns.get('provider_no') or mapping.columns.get('formcreatedby')
    if author:
        record['author'] = {'column': author.name, 'set': behaviour.AUTHOR if author.name == 'provider_no' else 'create'}
    created, edited = mapping.columns.get('formcreated'), mapping.columns.get('formedited')
    if created:
        record['created'] = {'column': created.name, 'codec': 'date' if base(created) == 'date' else 'timestamp', 'set': 'create'}
        if 'formcreated' in used:
            shown = next(key for key, value in fields.items() if value.get('column', '').lower() == 'formcreated')
            record['created']['item'] = shown
            del fields[shown]
    if edited:
        record['edited'] = {'column': edited.name, 'codec': 'timestamp', 'set': 'revision', 'oncePerSecond': True}
    codes = {f'page-{number}': code for number, code in enumerate(mapping.codes, 1)}
    if len(codes) > 1 and 'c_lastvisited' not in used:
        record['page'] = {'column': mapping.columns['c_lastvisited'].name, 'codes': codes}
        used.add('c_lastvisited')
    out = {'format': 1, 'backend': layout.override.get('backend', {}).get('kind', 'mapped'), 'source': layout.source, 'record': record, 'fields': fields}
    fixed, retained = dict(behaviour.storage_columns()), []
    for name, column in mapping.columns.items():
        if name in used or name in IDENTITY or column.name in fixed:
            continue
        value = initial(fresh.get(name), base(column) == 'date') if fresh.get(name) != '0' else None
        if value is not None:
            width = re.search(r'\((\d+)\)', column.type)
            if base(column) in ('char', 'varchar') and width:
                value = {'slice': [value, 0, int(width.group(1))]}
            fixed[column.name] = {'set': 'create', 'value': value}
        else:
            retained.append(kept(layout, mapping, column, questions, controls))
    earlier = layout.override.get('earlier', {})
    for name in earlier.get('columns', {}):  # the topic of the box "OK" beside it, or the topic that the package gives for a column without one
        beside = re.sub('No$', 'Ok', name)
        topic = re.sub(r'[,:] OK\b', '', said(beside, questions, controls)) + ', no' if name.endswith('No') and beside in questions else earlier['labels'][name] + ': ticked'
        retained.append({'column': name, 'label': f'{topic} (earlier table)', 'default': '0'})
    if fixed:
        out['columns'] = fixed
    if retained:
        out['retained'] = retained
    out['xmlArchive'] = True
    behaviour.storage(out)
    return out


def field(question, column, fresh):
    """Only what differs from the engine's usual rule for this question and column type."""
    out, kind = {'column': column.name}, base(column)
    text = kind in TEXT
    if question['type'] == 'boolean':
        if text:
            raise KeyError(f'{column.name}: a yes/no answer in a text column needs its words')
        if column.nullable:
            out['cleared'] = 'zero'
            if fresh == '0':
                out['unset'] = 'zero'
    elif text:
        if fresh is not None and column.nullable:
            out['unset'] = 'blank'
        if question['type'] == 'choice':
            out['ignoreCase'] = True
        if question['type'] == 'date':
            raise KeyError(f'{column.name}: a date in a text column is a text question with a date entry')
    if question['type'] == 'decimal' and kind == 'int' and not column.nullable:
        out['unset'] = out['cleared'] = 'zero'
    return out
