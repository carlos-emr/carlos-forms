#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Builds behaviour.json: what the previous engine did for a form in Java, in its page script and in workflow.json."""
import collections
import re

import originals
from facts import age_text, initial, no_birth_date
from package import BUNDLE
from storage import TEXT, Mapping, words
from wording import SPACE, text_of


class Behaviour:
    """What every form shares. A form with rules of its own has a subclass in forms.py."""
    AUTHOR = 'revision'
    PRESENTED = False  # True if an alternate has questions of its own, which need columns of their own
    SAMPLES = {}  # facts for a comparison of the screens

    def __init__(self, layout):
        self.layout, self.id, self.flow = layout, layout.id, layout.workflow
        self.rows = layout.rows or {}
        self.fields = layout.form['fields']
        self.commands, self.operations, self.links, self.events, self.derived = {}, {}, {}, [], {}
        self.prefills, self.live, self.calculations, self.choices, self.dependencies, self.copies, self.checks, self.effects = {}, [], [], [], [], [], [], []
        self.lifecycle, self.refresh, self.synchronized = {}, None, []
        self.extra = collections.OrderedDict()
        self.displays = {}  # what stands in place of a value that the old page printed
        self.other_names = {}  # {column: question} where a paper form prints a column that a question of another name stores
        self.asides = {}  # old page number of a page that becomes a dialog: its title
        self.mapping = Mapping(layout)
        self.retype()
        self.setup()

    DATE_FORMAT = ''  # how the original wrote the dates of its DATE columns, where the previous package did not say it

    def setup(self):
        """Rules that the layout needs while it is converted."""

    def retype(self):
        """A DATE column holds dates, whatever the old control was called. A date typed into a text column keeps its spelling, so it is a text with a date entry."""
        self.date_text, self.number_text, self.picked = set(), set(), set()
        self.checked = {part: set().union(*map(set, originals.told(self.mapping.pages, part))) for part in ('dates', 'times')}
        for page in self.layout.questionnaire['item']:
            for item in page.get('item', []):
                kind = self.mapping.kind(item['linkId'])
                if item.get('readOnly') and self.fields.get(item['linkId'], {}).get('doubleClick'):
                    # Nobody could type into the box, but its calendar and a double click changed the answer.
                    del item['readOnly']
                    self.picked.add(item['linkId'])
                if item['type'] == 'string' and kind == 'date':
                    item['type'] = 'date'
                    item.pop('maxLength', None)
                elif item['type'] == 'date' and kind in TEXT:
                    item['type'] = 'string'
                    width = re.search(r'\((\d+)\)', self.mapping.column(item['linkId']).type)
                    item['maxLength'] = int(width.group(1)) if width else 255
                    self.date_text.add(item['linkId'])
                elif item['type'] in ('decimal', 'integer') and kind in TEXT:
                    # Free text of the original that usually holds a number, such as "38 1/2".
                    item['type'] = 'string'
                    self.number_text.add(item['linkId'])
                width = kind in ('varchar', 'char') and re.search(r'\((\d+)\)', self.mapping.column(item['linkId']).type)
                if width and item['type'] in ('string', 'text'):
                    allowed = originals.longest(self.mapping.pages, self.column_name(item['linkId']))
                    item['maxLength'] = min(int(width.group(1)), (item.get('maxLength') if allowed is None else allowed) or 1 << 16)

    # ---- the companion files

    def finish(self, questions):
        """@return behaviour.json"""
        self.initial_values(questions)
        self.exclusive(questions)
        self.shortcuts(questions)
        self.rules(questions)
        self.asks()
        if self.synchronized and not self.refresh:
            self.refresh = {'mode': 'command', 'items': [{'item': key, 'value': self.chart(key)} for key in self.synchronized]}
        for key, prefill in self.prefills.items():
            # Nobody can shorten a value of the chart in a box that is read-only or only printed.
            fixed = self.fields.get(key, {}).get('readOnly') is True or self.screen.controls.get(key, {}).get('control') == 'readout'
            if fixed and questions[key].get('maxLength'):
                is_code = bool(re.search(r"'(patient\.(?:phone|hin|hinVersion|chartNo)|clinic\.(?:phone|fax)|provider\.(?:ohipNumber|billingNumber)|ohipNumber|billingNumber)'", repr(prefill.get('value'))))
                prefill.setdefault('overflow', 'blank' if is_code else 'cut')
        self.silent()
        # A double click has no counterpart on a keyboard, so Alt+Enter does the same.
        self.events += [{'on': 'key', 'key': 'Alt+Enter', **{name: event[name] for name in ('items', 'command')}} for event in self.events if event['on'] == 'doubleClick']
        out = {'format': 1}
        parts = {'prefill': list(self.prefills.values()), 'live': self.live, 'chartRefresh': self.refresh, 'derived': self.derived, 'calculations': self.calculations,
                 'choices': self.choices, 'dependencies': self.dependencies, 'copies': self.copies, 'checks': self.checks, 'commands': self.commands,
                 'events': self.events, 'operations': self.operations, 'effects': self.effects, 'lifecycle': self.lifecycle, 'links': self.links}
        out.update({name: value for name, value in parts.items() if value})
        return out

    def silent(self):
        """A date of birth or an address of the clinic that is not there would only be noticed on the paper, so a new form says it."""
        words = {'patient.birthDate': no_birth_date(),
                 'clinic.': 'CARLOS has no {} of the clinic. Ask an administrator to enter it before this form is printed or sent.'}
        for start, message in words.items():
            for prefill in sorted(self.prefills.values(), key=lambda prefill: 'clinic.name' not in repr(prefill['value'])):
                facts = set(re.findall(r"'fact': '([^']+)'", repr(prefill['value'])))
                if facts and all(fact.startswith(start) for fact in facts) and "'age'" not in repr(prefill['value']):
                    prefill.setdefault('missing', message.format(min(facts).split('.')[1]) if isinstance(message, str) else message)
                    break

    def after_layout(self, out):
        """Last word of one form on its layout file."""

    def after_translation(self, form, texts):
        """Apply edition-specific metadata and corrections once all message keys are known."""

    def message(self, words):
        """The message of CARLOS with these words, in every language that has it, else the words."""
        resource = next((name for name, text in BUNDLE['en'].items() if text == words), None)
        return {'text': self.screen.message(resource)} if resource else words

    def asks(self):
        """The question before saving, one for each button that asked. Some pages asked only when the window was to be closed as well."""
        asked = next(iter(originals.told(self.mapping.pages, 'confirm')), {})
        if asked:
            self.lifecycle.setdefault('confirmSave', {submission: self.message(words) for submission, words in asked.items()})

    @staticmethod
    def fitted(width, *texts):
        """The first of these calculated texts that a column can hold, or nothing. A result is never cut, and never keeps a record from being saved."""
        fitting = [{'if': [{'le': [{'length': text}, width]}, text, None]} for text in texts]
        return fitting[0] if len(fitting) == 1 else {'first': fitting}

    def rules(self, questions):
        """Rules of one form that need the final list of questions."""

    def initial_values(self, questions):
        fresh = {**self.rows.get('fresh', {}), **(self.rows.get('withBirthDate') or {})}
        by_column = {self.mapping.column(key).name: key for key in questions if self.mapping.column(key)}
        for column, value in fresh.items():
            key = by_column.get(column)
            if key is None or value == '0' or key in self.prefills or column.lower() in ('formcreated', 'formedited'):
                continue
            is_date = questions[key]['type'] == 'date'
            if re.fullmatch(r'\d+ years', value or ''):
                expression = age_text()
            elif value and value.replace('/', '-') == '1961-02-03':
                expression = initial(self.rows['fresh'][column], is_date) or {'fact': 'patient.birthDate'}
            else:
                expression = initial(value, is_date)
            if expression is not None:
                self.prefills[key] = {'item': key, 'value': expression}

    def exclusive(self, questions):
        """Answers that have a column each and of which at most one is yes."""
        groups = collections.OrderedDict()
        for key, field in self.fields.items():
            if field.get('group') and questions.get(key, {}).get('type') == 'boolean':
                groups.setdefault(field['group'], []).append(key)
        for members in groups.values():
            self.choices.append({'members': members, 'relation': 'exclusive'})

    def repeated(self):
        """Controls that show a value of another question again: {key: question}."""
        return {}

    def unasked(self, screen, key, node, paper):
        """Node in place of a control of the old page that never held an answer of the record."""
        return None

    def storage_field(self, key, question):
        return None

    def storage_columns(self):
        """Columns that the server fills and no page shows."""
        return {}

    def storage(self, out):
        """Last word of one form on its storage file."""

    def registration(self, out):
        """Last word of one form on its registration file."""

    def routes(self):
        """Original page names below /form/, with what they open."""
        return {route: None for route in self.rows.get('routes', [])}

    def originals(self, page, count):
        """Original pages below /form/ that show this page of the package. Their words come from the message files."""
        routes, own = self.routes(), self.layout.routes['path'].rsplit('/', 1)[-1].split('?')[0].split('.')[0]
        return [name for name, target in routes.items() if (target or {}).get('page') == page] or list(dict.fromkeys([*(name for number, name in enumerate(self.rows.get('pages', []), 1) if f'page-{number}' == page), own]))

    # ---- asked by the layout converter

    def navigation(self, mode, geometry, pages):
        if pages == 1:
            return None
        return {'style': 'custom', 'show': 'one'}

    def element(self, node, screen, source):
        return None

    def hidden(self, screen, node, paper):
        """Something that the old page kept out of sight and that has no question. It is left out unless a form still needs it."""
        return None

    def field(self, node, key, field, source, screen, first):
        return None

    def control(self, key, field, question, control):
        kind = (question or {}).get('type')
        counter = self.layout.screen.get('textCounters', {}).get(key)
        if counter:
            control['counter'] = {name: counter[name] for name in ('characters', 'lines') if name in counter}
        if kind == 'date' or key in self.date_text:
            pattern = (field.get('dateFormat') or self.DATE_FORMAT).lower()
            rule = self.rows.get('controls', {}).get(key, {}).get('date')
            date = {'order': 'day-first' if pattern.startswith('dd') or not pattern and rule == 'day-first' else 'year-first', 'separator': '-' if '-' in pattern else '/'}
            if key in self.date_text:
                date['accept'] = 'date' if self.mapping.column(key).name.lower() in self.checked['dates'] else 'text'
            for name in ('minYear', 'maxYear'):
                if (field.get(name) or rule) and date.get('accept') != 'text':
                    date[name] = field.get(name) or (1900 if name == 'minYear' else self.rows['maxYear'])
            if key in self.picked:
                control['date'] = {**date, 'typed': False}
            elif field.get('readOnly') is not True:
                control['date'] = date
            else:
                control['date'] = {name: date[name] for name in ('order', 'separator')}
        elif key in self.number_text:
            control['number'] = {'accept': 'text'}
        elif kind == 'decimal':
            number = {}
            if field.get('integerDigits'):
                number['integerDigits'] = field['integerDigits']
            if field.get('scale') is not None:
                number['fractionDigits'] = field['scale']
            if number:
                control['number'] = number

    def extra_questions(self, page):
        return [question for number, question in self.extra.values() if number == page]

    def action(self, name, *steps, **more):
        """Name of a command, which is written down at its first use."""
        self.commands.setdefault(name, {**more, 'steps': list(steps)})
        return name

    def open_link(self, name, to, saved=False, **more):
        self.links[name] = {'to': to, **more}
        return self.action('open' + name[0].upper() + name[1:], {'do': 'open', 'link': name, **({'saved': True} if saved else {})}, readOnly=True)

    def button(self, screen, node, text):
        """Name of the command behind a button that is not one of the fixed actions."""
        step = node.get('data', {}).get('step')
        if step:
            return {'next': 'nextPage', 'previous': 'previousPage'}[step]
        classes = node.get('classes', [])
        if 'planner' in classes or 'inline-planner' in classes:
            return self.open_link('planner', 'prevention.planner')
        if 'consultation' in classes:
            return self.open_link('consultation', 'consultation.new')
        if text in self.page_labels():
            return self.page_link(screen, node)
        if text == 'Print Page':
            return self.action('printPage', {'do': 'print', 'pages': 'current'}, readOnly=True)
        return None

    def print_command(self, screen, selection=None):
        """The Print button: the paper form where there is one, else the browser's own print. NativeRowSnapshot.reportAction."""
        report = self.layout.reports.get('reports', {}).get('print')
        if not report:
            return 'print'
        if selection is None and len(self.kept_pages()) > 1 and f'page{screen.page}' in report.get('selections', {}):
            selection = f'page{screen.page}'
        return self.action('printForm' if selection is None else 'print' + selection[0].upper() + selection[1:],
                           {'do': 'print', 'report': 'print', **({'selection': selection} if selection else {}), 'save': 'changed' if report.get('shows') != 'current' else 'never'},
                           readOnly=True)

    def kept_pages(self):
        return [page for page in range(1, len(self.layout.questionnaire['item']) + 1) if page not in self.asides]

    def page_labels(self):
        """Number of each page by the words of the link that opens it."""
        labels = ((self.layout.geometry or {}).get('navigation') or {}).get('labels') or []
        return {' '.join(filter(None, (label['title'], label.get('detail')))) if isinstance(label, dict) else label: number for number, label in enumerate(labels, 1)}

    def page_link(self, screen, node):
        number = node.get('data', {}).get('pageLink') or self.page_labels().get(SPACE.sub(' ', text_of(node)).strip())
        if number:
            # The original opened some of these pages beside the form, to look at. See open-decisions.md, "Another page beside the form".
            return {'name': 'page', 'with': {'page': screen.page_id(int(number))}}
        return None

    def special(self, screen, kind, node, paper, source):
        made = getattr(self, 'special_' + kind, None)
        return made(screen, node, paper, source) if made else None

    def details(self):
        """Values that the old page printed without a control, by name: a text with the stored columns in it. NativeRowPrefill.details."""
        return self.rows.get('details', {})

    def special_display(self, screen, node, paper, source):
        """A value that the old page printed. A stored column is shown as a read-only answer, so an old record keeps what it recorded."""
        detail = self.details().get(source['value'])
        if detail is None:
            return None
        parts = [part for part in re.split('(\u27e6[^\u27e7]*\u27e7)', detail) if part] if isinstance(detail, str) else detail
        self.displays[source['value']] = parts
        out = []
        for part in parts:
            if isinstance(part, str) and part[0] != '\u27e6':
                out.append(part)
                continue
            made = self.recorded(screen, part[1:-1]) if isinstance(part, str) else {**part, 'classes': []}
            made.pop('sample', None)
            if 'tag' in node:
                screen.decorate(made, node, paper, 'span')
            out.append(screen.finish(made))
        return out

    def recorded(self, screen, column):
        """A stored column on the page: its field at the first place, a copy anywhere else."""
        first = column not in screen.placed
        if first:
            screen.placed[column] = screen.page
            self.recorded_column(screen, column, 'readout')
        return {'kind': 'field' if first else 'mirror', 'item': column, 'classes': []}

    def printed_columns(self, screen, look):
        """
        Columns that only the paper form shows. The old page did not have them, so their field is a hidden one: the runtime lists what
        they hold with the other stored answers that have no place on the page.
        """
        owners = {self.mapping.column(key).name: key for key in [*screen.controls, *self.fields] if self.mapping.column(key) and screen.link_id(key) == key}
        for column, kind in self.layout.printed.items():
            if column in screen.placed:
                continue
            if column in owners:
                self.other_names[column] = owners[column]
                continue
            prefix = re.match(r'(?:pg|ar|p)(\d)_', column)
            screen.page = int(prefix.group(1)) if prefix and int(prefix.group(1)) <= len(look['pages']) else 1
            screen.placed[column] = screen.page
            self.recorded_column(screen, column, 'hidden', kind)
            look['pages'][screen.page - 1]['items'].append({'kind': 'field', 'item': column})
            look.setdefault('controls', {})[column] = screen.controls[column]

    def recorded_column(self, screen, column, control, wanted=None):
        """A stored column that no question asked for becomes a read-only question."""
        kind = self.mapping.kind(column)
        if kind is None:
            raise KeyError(f'{self.id}: no column {column}')
        made = 'date' if kind == 'date' else 'boolean' if self.mapping.is_flag(column) else wanted if wanted in ('string', 'text') else 'text' if kind.endswith('text') else 'string'
        question = {'id': column, 'type': made, 'text': self.label(column), 'readOnly': True}
        width = re.search(r'\((\d+)\)', self.mapping.column(column).type)
        if made == 'string':
            question['maxLength'] = int(width.group(1)) if width else 255
        self.extra[column] = (screen.page, question)
        # The original stored 0 for each box that was not ticked: a box that no page shows says nothing then.
        silent = {'default': False} if control == 'hidden' and made == 'boolean' else {}
        screen.controls[column] = {'control': control, **silent, **({'date': {'order': 'day-first' if self.rows.get('dayFirst') else 'year-first', 'separator': '/'}} if kind == 'date' else {})}

    def special_icon(self, screen, node, paper, source):
        """The calendar button beside a date, or a tick drawn on the page."""
        if node['tag'] == 'img':
            made = {'kind': 'icon', 'icon': 'check', 'classes': []}
            screen.decorate(made, node, paper, 'i')
            return screen.finish(made)
        target = screen.link_id(source.get('target') or node['data']['target'])
        if source.get('icon') == 'clear':
            made = {'kind': 'button', 'command': self.action('clear' + re.sub(r'\W|_', '', target.title()), {'do': 'clear', 'items': [target]}), 'label': 'Clear the date',
                    'appearance': 'plain', 'items': [{'kind': 'icon', 'icon': 'xmark'}], 'classes': []}
            screen.decorate(made, node, paper, 'icon')
            return screen.finish(made)
        if source.get('icon', 'calendar') != 'calendar':
            return None
        text = SPACE.sub(' ', text_of(node)).strip()
        made = {'kind': 'icon', 'icon': 'calendar', 'calendar': target, 'classes': []}
        label = node['attributes'].get('aria-label') or node['attributes'].get('title')
        if label and not label.startswith('Set '):  # words that the previous engine made of the name of the column
            made['label'] = screen.wording(label)
        if text:
            made['label'] = text
        screen.decorate(made, node, paper, 'icon')
        return screen.finish(made)

    # A button of the old page with a kind of its own keeps its words and its look; only the command behind it is new.

    def pressed(self, screen, node, paper, command, appearance=None):
        return screen.button({**node, 'data': {}}, paper, command, appearance)

    def special_action(self, screen, node, paper, source):
        return screen.button(node, paper)

    def special_planner(self, screen, node, paper, source):
        return self.pressed(screen, node, paper, self.open_link('planner', 'prevention.planner'))

    def special_hint(self, screen, node, paper, source):
        self.hints = getattr(self, 'hints', {})
        name = self.hints.setdefault(source['hint'], 'hint' + str(len(self.hints) + 1) if self.hints else 'instruction')
        return self.pressed(screen, node, paper, self.action(name, {'do': 'alert', 'message': source['hint']}, readOnly=True))

    def special_report(self, screen, node, paper, source):
        return self.pressed(screen, node, paper, self.print_command(screen, self.SELECTIONS.get(source['selection'], source['selection'])))

    special_growthPrint = special_report
    SELECTIONS = {}

    def special_sync(self, screen, node, paper, source):
        """
        "Synchronize" of the original (syncDemo) copied the chart into the record, and was there only while one of the details that it compared
        differed. Most pages copied the health number without comparing it.
        """
        flow = self.flow.get('syncTargetsByPage') or [self.flow.get('syncTargets', [])]
        self.synchronized = list(dict.fromkeys(screen.link_id(key) for keys in flow for key in keys))
        compared = {name for page in originals.told(self.mapping.pages, 'compared') for name in page}
        made = {'kind': 'button', 'command': 'refreshChart', 'label': screen.wording(source['value']) if source.get('value') else 'Synchronize', 'appearance': 'link', 'classes': [],
                'when': {'not': {'and': [self.unchanged(key) for key in self.synchronized if self.column_name(key) in compared]}}}
        if 'tag' in node:
            screen.decorate(made, node, paper, 'span')
        return screen.finish(made)

    def column_name(self, key):
        return self.mapping.column(key).name.lower()

    def unchanged(self, key):
        chart = self.chart(key)
        return {'or': [{'eq': [{'item': key}, chart]}, {'and': [{'missing': {'item': key}}, {'missing': chart}]}]}

    def chart(self, key):
        """What the chart says now, for a question that a new record takes from it."""
        return initial(self.rows['fresh'][self.mapping.column(key).name], False)

    def special_provider(self, screen, node, paper, source):
        """The list of the clinic's practitioners, which wrote "First Last" (formbcarpg1namepopup.jsp)."""
        # Whoever bills under one of these numbers (OSCAR 19: ProviderDao.getBillableProvidersInBC).
        self.operations['practitioners'] = {'operation': 'directory.provider@1', 'load': 'demand', 'unavailable': 'The list of practitioners is not available. Type the name.',
                                            'input': {'active': True, 'withNumber': ['ohipNumber', 'rmaNumber', 'billingNumber', 'hsoNumber']}}
        name = lambda row: {'concat': [{'var': row, 'field': 'firstName'}, ' ', {'var': row, 'field': 'lastName'}]}
        self.commands['choosePractitioner'] = {'arguments': {'target': 'item'}, 'steps': [
            {'do': 'invoke', 'operation': 'practitioners', 'as': 'found'},
            {'do': 'choose', 'title': 'Provider List', 'from': {'var': 'found'}, 'label': name('row'), 'as': 'chosen'},
            {'do': 'assign', 'assign': [{'item': {'var': 'target'}, 'value': name('chosen')}]}]}
        return self.pressed(screen, node, paper, {'name': 'choosePractitioner', 'with': {'target': screen.link_id(source['target'])}})

    def special_reset(self, screen, node, paper, source):
        keys = [screen.link_id(key) for key in source['keys']]
        name = 'clear' + '-'.join(re.sub(r'[^A-Za-z0-9]', '', key) for key in keys[:2])
        return self.pressed(screen, node, paper, self.action(name[:120], {'do': 'clear', 'items': keys}))

    def special_bulk(self, screen, node, paper, source):
        """One button for every positive answer of a column."""
        rule = next(rule for page in self.flow['pages'] for rule in page.get('bulkChoices', []) if rule['before'] == source['target'])
        name = 'all' + source['target'].title().replace('_', '')  # with the page: the same question has a column on several pages
        self.commands[name] = {'steps': [{'do': 'assign', 'assign': [{'item': key, 'value': True} for key in rule['keys']]}]}
        return self.pressed(screen, node, paper, name)

    def special_page(self, screen, node, paper, source):
        """A look at another page while this one is being filled in."""
        return screen.link(node, paper)

    def special_referenceLabel(self, screen, node, paper, source):
        made = {'kind': 'value', 'value': {'map': [{'fact': 'patient.sex'}, {'F': source['female'], 'M': source['male']}, source['unknown']]}, 'classes': []}
        screen.decorate(made, node, paper, 'span')
        return screen.finish(made)

    def special_notice(self, screen, node, paper, source):
        made = {'kind': 'element', 'tag': 'div', 'items': [source['value']], 'classes': []}
        screen.decorate(made, node, paper, 'div')
        return screen.finish(made)

    def shortcuts(self, questions):
        """A double click on a date fills in today, or takes it away again."""
        for key, field in self.fields.items():
            kind = field.get('doubleClick')
            if kind not in ('set-today', 'toggle-today') or key not in questions:
                continue
            value = {'fact': 'today'}
            if questions[key]['type'] != 'date':
                value = {'format': [value, 'dd/MM/yyyy' if (field.get('dateFormat') or '').startswith('dd') else 'yyyy/MM/dd']}
            entry = {'item': {'var': 'date'}, 'value': value if kind == 'set-today' else {'if': [{'answered': {'var': 'date'}}, None, value]}}
            name = 'setToday' if kind == 'set-today' else 'toggleToday'
            suffix = '' if self.commands.get(name, {'steps': [{'assign': [entry]}]})['steps'][0]['assign'] == [entry] else 'Text'
            self.commands.setdefault(name + suffix, {'arguments': {'date': 'item'}, 'steps': [{'do': 'assign', 'assign': [entry]}]})
            self.events.append({'on': 'doubleClick', 'items': [key], 'command': {'name': name + suffix, 'with': {'date': key}}})

    def on_double_click(self, key, command, **arguments):
        self.events.append({'on': 'doubleClick', 'items': [key], 'command': {'name': command, 'with': arguments}})

    MEASUREMENT_UNITS = {'BP': '', 'HR': '', 'HT': 'cm', 'WT': 'kg', 'HEAD': 'cm'}
    MEASUREMENT_INSTRUCTIONS = {'BP': 'sitting position', 'HR': '', 'HT': 'in cm', 'WT': 'in kg', 'HEAD': 'in cm (nnn) Range:30-70 Interval:2mo.'}
    MEASUREMENT_WORDINGS = {
        'BP': [{'type': 'BP', 'instruction': 'Sitting Position (nnn/nnn) Target:<130/80 Interval:3mo.'}],
        'HR': [{'type': 'HR', 'instruction': 'in bpm (nnn) Range:40-180'}],
        'HT': [{'type': 'HT', 'instruction': 'in cm (nnn) Range:0-300'}],
        'WT': [{'type': 'WT', 'instruction': 'in kg (nnn.n) Range:0-300 Interval:3mo.'}],
        'HEAD': [{'type': 'HEAD', 'instruction': 'in cm'}],
    }

    def measurement_command(self, kinds):
        """demographicMeasurementModal.jsp: take an earlier value, or type one and keep it in the chart as well."""
        unavailable = 'The measurements of the chart could not be read. Type the value.'
        self.operations['measurements'] = {'operation': 'measurement.history@1', 'load': 'demand',
                                           'input': {'types': kinds, 'instructions': ['any'] * len(kinds), 'units': [self.MEASUREMENT_UNITS.get(kind, '') for kind in kinds]},
                                           'unavailable': unavailable}
        wordings = [entry for kind in kinds for entry in self.MEASUREMENT_WORDINGS.get(kind, ())]
        self.operations['newMeasurement'] = {'operation': 'measurement.append@1', 'load': 'demand',
                                             **({'input': {'wordings': wordings}} if wordings else {}),
                                             'unavailable': 'The measurement was not saved in the chart. The form keeps its value.'}
        row = lambda name: {'var': 'row', 'field': name}
        chosen = lambda name: {'var': 'chosen', 'field': name}
        self.commands['measurement'] = {'arguments': {'answer': 'item', 'kind': 'text'}, 'steps': [
            {'do': 'invoke', 'operation': 'measurements', 'as': 'found'},
            {'do': 'choose', 'title': 'What do you want to do?', 'as': 'wish', 'options': [
                {'label': 'Use a measurement of the chart', 'value': 'take'}, {'label': 'Save the value of the form in the chart', 'value': 'keep'}]},
            {'do': 'choose', 'when': {'eq': [{'var': 'wish'}, 'take']}, 'title': 'Measurements', 'from': {'where': [{'var': 'found'}, {'eq': [row('type'), {'var': 'kind'}]}]},
             'label': {'join': [' ', {'first': [row('reading'), row('value')]}, row('instruction'),
                                {'if': [{'answered': row('otherUnit')}, {'concat': ['[unit: ', row('otherUnit'), ']']}, None]}, row('remark'),
                                {'concat': ['(', {'text': row('date')}, ')']}]}, 'as': 'chosen'},
            {'do': 'alert', 'when': {'and': [{'eq': [{'var': 'wish'}, 'take']}, {'missing': chosen('value')}]},
             'message': {'value': {'join': [' ', 'This measurement cannot be copied into the form automatically.',
                                            {'if': [{'answered': chosen('otherUnit')}, {'concat': ['Its unit is ', chosen('otherUnit'), '.']}, None]}, chosen('remark')]}},
             'stop': True},
            {'do': 'assign', 'when': {'eq': [{'var': 'wish'}, 'take']}, 'assign': [{'item': {'var': 'answer'}, 'value': chosen('value')}]},
            {'do': 'stop', 'when': {'eq': [{'var': 'wish'}, 'take']}},
            {'do': 'alert', 'when': {'missing': {'var': 'answer'}}, 'message': 'Enter the value in the form first.', 'stop': True},
            {'do': 'confirm', 'message': {'value': {'concat': ['Save ', {'var': 'kind'}, ' ', {'var': 'answer'}, ' in the chart of this patient, with the date of today?']}}},
            {'do': 'invoke', 'operation': 'newMeasurement', 'input': {'type': {'var': 'kind'}, 'value': {'var': 'answer'}, 'date': {'fact': 'today'},
                                                                     'instruction': {'map': [{'var': 'kind'}, {kind: self.MEASUREMENT_INSTRUCTIONS.get(kind, '') for kind in kinds}, '']}}}]}

    def banner(self):
        return self.flow['banner']['asset'] if isinstance(self.flow.get('banner'), dict) else self.flow['banner']

    NAMES = {'pname': 'Patient', 'c_patientname': 'Patient', 'patientname': 'Patient', 'clientname': 'Patient', 'age': 'Age', 'sex': 'Sex', 'formdate': 'Date',
             'birthdate': 'Date of birth', 'clientdob': 'Date of birth', 'clientaddress': 'Address', 'c_surname': 'Surname', 'c_givenname': 'Given name',
             'c_clinicname': 'Name of the clinic', 'cl_name': 'Name of the clinic', 'cl_address1': 'Address of the clinic', 'cl_address2': 'City of the clinic',
             'cl_phone': 'Phone of the clinic', 'cl_fax': 'Fax of the clinic', 'doc_name': 'Practitioner', 'clinicname': 'Name of the clinic', 'clinicaddress': 'Address of the clinic',
             'cliniccity': 'City of the clinic', 'clinicpc': 'Postal code of the clinic', 'reqprovname': 'Ordering practitioner', 'provname': 'Practitioner of the patient',
             'practitionerno': 'Practitioner number', 'healthnumber': 'Health number', 'version': 'Version', 'hctype': 'Province of the health card',
             'patientlastname': 'Last name', 'patientfirstname': 'First name', 'patientbirthyear': 'Year of birth', 'patientbirthmth': 'Month of birth',
             'patientbirthday': 'Day of birth', 'patientaddress': 'Address of the patient', 'patientcity': 'City of the patient', 'patientpc': 'Postal code of the patient',
             'patientchartno': 'Chart number', 'phonenumber': 'Phone number'}

    def label(self, column):
        return self.NAMES.get(column.lower()) or words(column)
