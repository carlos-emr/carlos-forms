#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Builds storage.json from the real tables, the dumped column contract and the questions."""
import re

import schema
from facts import initial

IDENTITY = {'id', 'demographic_no', 'provider_no', 'formcreated', 'formedited', 'formcreatedby'}
TEXT = {'char', 'varchar', 'tinytext', 'text', 'mediumtext', 'longtext'}


def base(column):
    return re.sub(r'[( ].*', '', column.type)


def words(name):
    """A readable label for a column that no page shows."""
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

    def column(self, key):
        return self.columns.get(self.controls.get(key, {}).get('column', key).lower())

    def kind(self, key):
        column = self.column(key)
        return base(column) if column else None

    def is_flag(self, key):
        return self.kind(key) in ('tinyint', 'bit')


def build(layout, mapping, questions, behaviour):
    """
    @param questions final questions by linkId, extra ones included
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
    out = {'format': 1, 'backend': 'mapped', 'source': layout.source, 'record': record, 'fields': fields}
    fixed, retained = dict(behaviour.storage_columns()), []
    for name, column in mapping.columns.items():
        if name in used or name in IDENTITY or column.name in fixed:
            continue
        value = initial(fresh.get(name), base(column) == 'date') if fresh.get(name) != '0' else None
        if value is not None:
            fixed[column.name] = {'set': 'create', 'value': value}
        else:
            entry = {'column': column.name, 'label': words(column.name)}
            if base(column) == 'tinyint' or column.default not in (None, ''):
                entry['default'] = column.default or '0'
            retained.append(entry)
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
