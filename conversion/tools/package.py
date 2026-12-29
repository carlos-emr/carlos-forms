#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""One package of the previous format with everything the conversion needs: its files, the captured screens and the facts dumped from Java."""
import copy
import glob
import html
import json
import os
import re
import shutil
import sys
from functools import cached_property

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD = HERE + '/build'
TOKEN = re.compile('\u27e6([^\u27e7]*)\u27e7')
LANGUAGES = ('en', 'fr', 'es', 'pl', 'pt-BR')


def read(path, default=None):
    if not os.path.exists(path):
        return default
    with open(path, encoding='utf-8') as file:
        return json.load(file)


def own(kind, form, default):
    """What people wrote for one form in overrides/ or corrections/, here or beside the forms of one repository. Copies of this directory under build/ are not read."""
    return next((read(path) for path in (f'{HERE}/{kind}/{form}.json', *sorted(glob.glob(f'{HERE}/*/conversion/{kind}/{form}.json'))) if os.path.exists(path)), default)


LOCAL = read(HERE + '/local.json')  # where the other parts are on this machine, see README.md
sys.path.insert(0, LOCAL['packer'])
from pack import pretty  # noqa: E402  the packer's own writer keeps the files as an author would see them
import corrections  # noqa: E402  it reads with the functions above


def write(path, value):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    # A test or another run that reads the file at this moment finds the old one or the new one, never half of it.
    part = f'{path}.{os.getpid()}'
    with open(part, 'w', encoding='utf-8') as file:
        file.write(pretty(value))
    os.replace(part, path)


JOBS = {job['name']: job for job in read(BUILD + '/jobs.json')}
BUNDLE = {language: {key: html.unescape(value) for key, value in entries.items()} for language, entries in read(BUILD + '/bundle.json').items()}
ROWS = {**read(BUILD + '/rows.json'), **read(BUILD + '/visits.json', {})}  # DumpRows and, for tables with visits, DumpVisits


class Layout:
    """One screen layout of a package: the form itself or an alternate for records of a certain origin."""

    def __init__(self, job):
        self.job, self.name, self.id, self.suffix, self.path = job, job['name'], job['id'], job['suffix'], job['path']
        self.form = read(job['form'])
        asset = lambda role: read(f'{self.path}/{job["assets"][role]}') if job['assets'].get(role) else None
        self.geometry, self.presentation, self.screen = asset('geometry'), asset('presentation'), asset('screen') or {}
        self.labels = read(job['labels'])
        self.workflow = read(self.path + '/assets/workflow.json', {})
        self.routes = read(self.path + '/assets/routes.json', {})
        self.storage = read(self.path + '/assets/storage.json', {})
        self.capabilities = read(self.path + '/assets/capabilities.json', {})
        self.manifest = read(self.path + '/manifest.json')
        self.rows = ROWS.get(self.id)
        self.override = own('overrides', self.id, {})

    @property
    def source(self):
        """Key of the source in the site inventory: the name of the table of the records, as migration 104 registers it."""
        return self.storage['parent']['table']

    @cached_property
    def reports(self):
        """Paper form, converted by the report tools."""
        return {} if self.suffix else read(f'{HERE}/reports/{self.id}/reports.json', {})

    @cached_property
    def printed(self):
        """Stored columns that the paper form prints although today's form does not ask them, with their type if the report tools know it."""
        if self.suffix or not self.reports:
            return {}
        import schema  # it needs the paths of this module
        known, named, columns = read(f'{HERE}/reports/{self.id}/profile.json', {}).get('extra', {}), [], schema.names(self.storage['parent']['table'])

        def collect(value):
            for key, child in value.items() if isinstance(value, dict) else enumerate(value) if isinstance(value, list) else ():
                if key == 'item' and isinstance(child, str):
                    named.append(child)
                elif key != 'unplaced':
                    collect(child)
        collect(self.reports)
        return {name: known.get(name) for name in dict.fromkeys(named) if name not in self.questions and name.lower() in columns}

    def write_reports(self, root, names):
        """
        Takes the paper form as the report tools left it. They still work on it, so this runs again before a package is packed.

        @param names questions that are stored in a column under another name: {column: question}
        """
        if not self.reports:
            return

        def renamed(value):
            if isinstance(value, dict):
                return {key: names.get(child, child) if key == 'item' and isinstance(child, str) else renamed(child) for key, child in value.items()}
            return [renamed(child) for child in value] if isinstance(value, list) else value
        reports = renamed(self.reports)
        moved = {names[name] for name in self.printed if name in names}
        asked = {question['id'] for page in read(root + '/form.json')['pages'] for item in page.get('items', []) for question in [item, *item.get('items', [])]}
        for report in reports['reports'].values():
            # A column without a question is kept with the record and needs no word about the paper.
            report['unplaced'] = [entry for entry in report.get('unplaced', []) if entry.get('item') in asked and entry['item'] not in moved]
            if not report['unplaced']:
                del report['unplaced']
        write(root + '/reports.json', corrections.Corrections(self.id).paper(reports))
        if os.path.isdir(f'{HERE}/reports/{self.id}/assets'):
            shutil.copytree(f'{HERE}/reports/{self.id}/assets', root + '/media', dirs_exist_ok=True)

    @cached_property
    def capture(self):
        return read(f'{BUILD}/capture/{self.name}.json')

    @cached_property
    def questionnaire(self):
        return read(f'{self.path}/assets/questionnaire{self.suffix}.json') or read(f'{self.path}/assets/questionnaire.json')

    @cached_property
    def questions(self):
        """The questions as published today, by linkId, with their page number."""
        result = {}
        for number, page in enumerate(self.questionnaire['item'], 1):
            for item in page.get('item', []):
                result[item['linkId']] = {**item, 'page': number}
        return result


def alternate(suffix):
    """Name of an alternate: a build number needs a letter in front."""
    return suffix[1:] if suffix[1].isalpha() else 'build-' + suffix[1:]


def message_key(parts):
    """Name of a package message made of bundle keys and punctuation."""
    keys = [part for part in parts if any(part in BUNDLE['en'] for _ in (0,))]
    name = re.sub(r'^form\.|^colcamex\.', '', keys[0])
    if len(parts) > 1:
        name += '.' + '-'.join(re.sub(r'\W+', '', part.rsplit('.', 1)[-1]) for part in keys[1:]) if len(keys) > 1 else ''
        if any(part not in BUNDLE['en'] and part.strip() for part in parts):
            name += '.line'
    return re.sub(r'^(?=[^A-Za-z])', 'form-', re.sub(r'[^A-Za-z0-9_.-]', '', name))[:128].rstrip('.')


def plain(value):
    return copy.deepcopy(value)
