#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Builds registration.json from the encounter form seeds of both provinces and the original routes."""
import re
import urllib.parse

import schema


def slug(text):
    return re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')


def split(address):
    """Path below the application root and fixed query parameters of a registered address."""
    path, _, query = address.partition('?')
    path = '/' + path.replace('../', '', 1).lstrip('/')
    given = {name: value for name, value in urllib.parse.parse_qsl(query, keep_blank_values=True) if value}
    return re.sub(r'\.(jsp|do)$', '', path), given


def registered(layout):
    """Seed rows of this form: {name: {province: (path, query, order)}}, the plain form first."""
    own = split(layout.routes['path'])[0]
    found = {}
    for province, rows in schema.ENTRIES.items():
        for name, value, table, order in rows:
            path, query = split(value)
            wanted = layout.workflow.get('formName')
            if path.lower() == own.lower() and (not wanted or query.get('formName', wanted) == wanted):
                found.setdefault(name, {})[province] = (path, query, int(order))
    return dict(sorted(found.items(), key=lambda entry: (bool({k: v for k, v in next(iter(entry[1].values()))[1].items() if k != 'formName'}), entry[0].lower())))


def build(layout, behaviour):
    seeds = registered(layout)
    title = layout.questionnaire['title']
    entries, names, paths, parameters = [], [], [], {}
    routes = behaviour.routes()
    for name, provinces in seeds.items():
        names.append(name)
        path, query, _ = next(iter(provinces.values()))
        preset = {key: value for key, value in query.items() if key != 'formName'}
        entry = {'id': layout.id if not entries else f'{layout.id}-{slug("-".join(preset.values()) or name)}', 'label': name}
        if len(provinces) < 2:
            entry['provinces'] = list(provinces)
        orders = {province: seed[2] for province, seed in provinces.items()}
        if len(set(orders.values())) == 1:
            entry['menu'] = menu(next(iter(orders.values())))
        else:
            entry['menu'] = {'byProvince': {province: menu(order) for province, order in orders.items()}}
        if preset:
            entry['parameters'] = preset
            for key, value in preset.items():
                parameters.setdefault(key, set()).add(value)
            paths.append({'path': path, 'query': preset, 'entry': entry['id']})
        entries.append(entry)
    if not entries:
        entries.append({'id': layout.id, 'label': layout.routes.get('name') or title, 'menu': {'offerNew': False}})
        if len(schema.table(layout.storage['parent']['table'])) < 2:
            entries[0]['provinces'] = list(schema.table(layout.storage['parent']['table']))
        names.append(entries[0]['label'])
    main = split(layout.routes['path'])[0]
    for route in dict.fromkeys([main, *(f'/form/{route}' for route in routes)]):
        entry = {'path': route}
        entry.update(routes.get(route.rsplit('/', 1)[-1]) or {})
        paths.append(entry)
    for number, page in enumerate((layout.rows or {}).get('pages', []) if len((layout.rows or {}).get('pages', [])) > 1 else [], 1):
        entry = next((path for path in paths if path['path'] == '/form/' + page), None)
        if entry is not None:
            entry.setdefault('page', f'page-{number}')
    out = {'format': 1, 'names': {'en': title}, 'entries': entries, 'aliases': {'names': names, 'classes': [layout.routes['formClass']], 'paths': paths}}
    if parameters:
        out['parameters'] = {name: {'type': 'text', 'values': sorted(values)} for name, values in parameters.items()}
    out['history'] = {'sources': [layout.source]}
    behaviour.registration(out)
    # Original pages that the lists of CARLOS do not have, with the page of the package that shows the same part.
    paths.extend({'path': f'/form/{name}', **target} for name, target in layout.override.get('addresses', {}).items())
    return out


def menu(order):
    return {'offerNew': order > 0, **({'order': order} if order > 0 else {})}
