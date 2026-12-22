#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
inventory.py [--check]: writes inventory.json (inventory.schema.json) beside the authoring directories of each repository: where the records of its forms
are, for Ontario and British Columbia. It is an example that a site reviews and installs with its policy. It is no part of a package, because a package never decides
which tables it may use. --check compares what is there with what would be written.

The columns come from the table definitions of both provinces, the kind of storage from storage.json, the restrictions from registration.json. The relations of a form
with several tables are named in overrides/<form>.json ("relations", {child in storage.json: table}).
"""
import json
import os
import sys

import schema
from package import HERE, JOBS, LOCAL, own, read

sys.path.insert(0, LOCAL['packer'])
from schema_check import Schemas  # noqa: E402 - the packer of CARLOS

COLUMNS = {'patient': 'demographic_no', 'created': 'formcreated', 'edited': 'formedited', 'author': 'provider_no'}
# Tables that forms read and that are no forms themselves. They are never in the list of the chart.
READ_ONLY = {'rehabStudy2004': {'label': 'Study number', 'record': {'id': 'studyID', 'patient': 'demographic_no', 'numbered': False}}}


class Unlike(Exception):
    """The package and the tables of a province do not fit."""


def live(name):
    """{province: columns} of a table under its exact name."""
    found = schema.table(name)
    if any(actual != name for actual, _ in found.values()):
        raise Unlike(f'{name} is called {sorted({actual for actual, _ in found.values()})}')
    if not found:
        raise Unlike(f'{name} is in no province')
    return {province: columns for province, (_, columns) in found.items()}


def record(name, tables, stored):
    """The columns that identify a record, from storage.json. Each has to be in the table of every province; the one that numbers the rows must be the identifier."""
    found = {key: value['column'] if isinstance(value, dict) else value for key in ('id', 'patient', 'created', 'edited', 'author') if (value := stored.get(key))}
    for province, columns in tables.items():
        if missing := [column for column in found.values() if column not in columns]:
            raise Unlike(f'{name} in {province} has no {missing}')
        if stored.get('numbered', True) and 'auto_increment' not in columns[found['id']].extra:
            raise Unlike(f'{name} in {province}: {found["id"]} does not number the rows')
        # What the migration finds by itself is never something else.
        for key, column in COLUMNS.items():
            if (usual := next((actual for actual in columns if actual.lower() == column), None)) and found.get(key) != usual:
                raise Unlike(f'{name}: {key} is {usual}, storage.json has {found.get(key)}')
    return {'table': name, **found}


def registered(name):
    return sorted({entry[0] for entries in schema.ENTRIES.values() for entry in entries if entry[2] == name})


def source(root, override):
    storage, registration = (read(f'{root}/{part}.json') for part in ('storage', 'registration'))
    name = storage['source']
    tables = live(name)
    relations = {'record': record(name, tables, storage['record'])}
    for role, child in storage.get('children', {}).items():
        if child['kind'] == 'list':  # is in a column of the record itself
            continue
        table = override['relations'][role]
        needed = [child['owner'], child['value'], *child['key'], *child.get('match', {}), *([child['patient']] if 'patient' in child else [])]
        for province, columns in (live(table) if table != 'native_form_note' else {}).items():
            if missing := [column for column in needed if column not in columns]:
                raise Unlike(f'{table} in {province} has no {missing}')
        relations[role] = {'table': table, **{key: child[key] for key in ('owner', 'patient', 'match') if key in child}}
    names = registered(name)
    access = registration.get('access', {})
    out = {'key': name, 'label': names[0] if names else registration['names']['en'], 'names': names or [entry['label'] for entry in registration['entries'][:1]]}
    if len(tables) == 1:
        out['provinces'] = list(tables)
    out['relations'] = relations
    if access:
        out['access'] = {**access, **({'require': [rule['object'] for rule in access['require']]} if 'require' in access else {})}
    # The chart never listed what is in no list of forms: these are opened from another screen.
    out['listed'] = 'listed' if names else 'direct'
    out['write'] = 'frozen' if storage['backend'] == 'continued' else 'append'
    return out


def inventories():
    """{path of the file: content}"""
    made, reads = {}, {}
    for name, job in JOBS.items():
        root = f'{HERE}/{job["out"]}/{job["id"]}'
        if job['suffix'] or not os.path.exists(f'{root}/storage.json'):
            continue
        override = own('overrides', job['id'], {})
        made.setdefault(job['out'], []).append(source(root, override))
        for use in read(f'{root}/behaviour.json', {}).get('operations', {}).values():
            if other := use.get('input', {}).get('source'):
                reads.setdefault(job['out'], set()).add(other)
    for out, names in reads.items():
        for name in sorted(names - {entry['key'] for entry in made[out]}):
            known = READ_ONLY[name]
            made[out].append({'key': name, 'label': known['label'], 'relations': {'record': record(name, live(name), known['record'])}, 'listed': 'direct', 'write': 'none'})
    return {f'{HERE}/{out}/inventory.json': {'format': 1, 'sources': sorted(sources, key=lambda entry: entry['key'].lower())} for out, sources in made.items()}


if __name__ == '__main__':
    different = False
    for path, content in inventories().items():
        Schemas().require('inventory.schema.json', content, os.path.relpath(path, HERE))
        text = json.dumps(content, indent=2, ensure_ascii=False) + '\n'
        if '--check' in sys.argv:
            if not os.path.exists(path) or open(path, encoding='utf-8').read() != text:
                different = True
                print(f'{os.path.relpath(path, HERE)}: not up to date')
            continue
        with open(path, 'w', encoding='utf-8') as file:
            file.write(text)
        print(f'{os.path.relpath(path, HERE)}: {len(content["sources"])} sources')
    sys.exit(different)
