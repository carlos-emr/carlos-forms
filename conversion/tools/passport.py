#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
B.C. Health Passport: formbchppg1.jsp, formbchppg2.jsp and FrmBCHPRecord of OSCAR 19 and original CARLOS.

A new passport starts with the medications, the vaccines and the doctor of the chart. A saved one is never filled again. The patient carries this
paper: what the chart has and the passport cannot show, or what could not be read, is said on the page, never left out without a word.

G44, three corrections of both originals: "as needed" stands on both pages, a missing dose is named, and only vaccines take the places for vaccines.
"""
from behaviour import Behaviour
from forms import form
from labs import notice

FIRST, SECOND, MEDICATIONS, DATES, TYPES = 'pg1_', 'pg2_', 14, 7, 6
# COR-27: the vaccine names in use now. The operation gives them for the old ones too (Flu, HepA, HepB).
ROWS = {'Inf': 'pg1_fluDate', 'Pneu-C': 'pg1_pneumoVaccDate', 'Td': 'pg1_tdDate', 'HA': 'pg1_hepaDate', 'HB': 'pg1_hepbDate'}
NAMES = {'Inf': 'Flu', 'Pneu-C': 'Pneumo vacc', 'Td': 'Td', 'HA': 'Hep A', 'HB': 'Hep B'}  # as the page calls its rows
LONG = 255  # the columns are text: the limits of the page held for typing only, not for what the chart gave

IS_NEW = {'record': 'isNew'}
GIVEN, NOT_GIVEN = ['given', 'external'], ['refused', 'ineligible']


def row(field):
    return {'var': 'row', 'field': field}


# The five rows of the page are vaccines whatever the list of the clinic says; some lists do not have all of them.
HAS_ROW = {'in': [row('type'), list(ROWS)]}
IS_VACCINE = {'or': [HAS_ROW, {'eq': [row('category'), 'immunization']}]}
IS_UNKNOWN_KIND = {'not': {'or': [HAS_ROW, {'answered': row('category')}]}}


def text(node):
    return {'kind': 'text', 'text': node}


@form('health-passport')
class Passport(Behaviour):
    def said(self, key, words, **values):
        """A sentence of the package with values in it."""
        self.screen.messages['passport.' + key] = {'en': words}
        return {'text': 'passport.' + key, **({'with': values} if values else {})}

    def setup(self):
        super().setup()
        self.operations['medications'] = {
            'operation': 'medication.list@1', 'load': 'open', 'when': IS_NEW, 'input': {'scope': 'current', 'order': 'positionDescending'},
            'unavailable': 'The medications of the chart could not be read, so the passport lists none. This does not mean that the patient takes none. Enter them by hand.'}
        self.operations['vaccines'] = {
            'operation': 'prevention.list@1', 'load': 'open', 'when': IS_NEW, 'input': {'order': 'oldest'},
            'unavailable': 'The vaccines of the chart could not be read, so the passport has no vaccine dates. This does not mean that none were given. Enter them by hand.'}

    def rules(self, questions):
        super().rules(questions)
        self.doctor()
        self.medications(questions)
        self.vaccines(questions)
        for key, limit in (('pg1_patientName', LONG), ('pg1_phone', LONG), ('pg1_md', LONG), ('pg1_msp', 20)):
            questions[key]['maxLength'] = limit

    def fill(self, key, value):
        self.prefills[key] = {'item': key, 'value': value}

    def doctor(self):
        name = {'fact': 'mrp.lastName'}
        self.fill('pg1_md', {'if': [{'answered': name}, {'concat': ['Dr. ', name]}, None]})
        self.fill('pg1_msp', {'fact': 'mrp.ohipNumber'})

    # ---- medications

    def medications(self, questions):
        """
        Everything that was not stopped, as the page listed it: repeats and prescriptions that have ended as well, the last position first.
        "How often" is amount and frequency, as before, and "PRN" when the medication is taken only as needed. Both originals left that out.
        """
        for number in range(2 * MEDICATIONS):
            page, line = (FIRST, number + 1) if number < MEDICATIONS else (SECOND, number + 1 - MEDICATIONS)
            value = lambda expression: {'at': [{'each': [{'result': 'medications'}, expression]}, number]}
            self.fill(f'{page}date{line}', value(row('startDate')))
            self.fill(f'{page}medName{line}', value(row('name')))
            self.fill(f'{page}dose{line}', value(row('dose')))
            self.fill(f'{page}howOften{line}', value(row('schedule')))
            for name in ('medName', 'dose', 'howOften'):
                questions[f'{page}{name}{line}']['maxLength'] = LONG

    # ---- vaccines

    @staticmethod
    def given(condition):
        """COR-17: only what was given, here or elsewhere. Refused vaccines and those for which the patient was not eligible were entered like the others."""
        return {'where': [{'result': 'vaccines'}, {'and': [{'in': [row('status'), GIVEN]}, condition]}]}

    def vaccines(self, questions):
        for kind, box in ROWS.items():
            self.dates({'eq': [row('type'), kind]}, box)
        self.dates({'eq': [row('type'), 'Inf']}, 'pg2_fluDate', DATES)
        # Every other vaccine has a row of its own, in the order of its first date: one on the first page, five on the second.
        for number in range(1, TYPES + 1):
            known = list(ROWS) + [{'derived': f'otherVaccine{earlier}'} for earlier in range(1, number)]
            self.derived[f'otherVaccine{number}'] = {'type': 'text', 'value': {'at': [{'each': [self.given(self.another(known)), row('type')]}, 0]}}
            name, box = ('pg1_otherVac', 'pg1_otherDate') if number == 1 else (f'pg2_otherVac{number - 1}', f'pg2_other{number - 1}Date')
            self.fill(name, {'derived': f'otherVaccine{number}'})
            questions[name]['maxLength'] = LONG
            self.dates({'eq': [row('type'), {'derived': f'otherVaccine{number}'}]}, box)

    @staticmethod
    def another(types):
        """A vaccine of another type. Both originals also gave these places to examinations, to smoking and to whatever else the list of preventions holds."""
        literals, values = [one for one in types if isinstance(one, str)], [one for one in types if not isinstance(one, str)]
        return {'and': [{'eq': [row('category'), 'immunization']}, {'not': {'in': [row('type'), literals]}}, *[{'not': {'eq': [row('type'), value]}} for value in values]]}

    def dates(self, condition, box, skipped=0):
        for number in range(DATES):
            self.fill(f'{box}{number + 1}', {'at': [{'each': [self.given(condition), row('date')]}, number + skipped]})

    # ---- page

    def after_layout(self, out):
        first = out['pages'][0]['items']
        first[:0] = [self.too_many_medications(), self.too_many_dates(), self.too_many_types(), self.partial('medications', {'result': 'medications'}, 'startDate', 'startText', 'name'),
                     self.partial('vaccines', self.given(IS_VACCINE), 'date', 'dateText', 'type'), *self.incomplete_medications(), *self.uncertain_vaccines()]
        for page in out['pages']:
            self.heading(page['items'])

    def too_many_medications(self):
        count, room = {'countRows': [{'result': 'medications'}]}, 2 * MEDICATIONS
        return notice({'gt': [count, room]}, text(self.said('medications.many', 'The chart has {count} medications that were not stopped. The passport has room for {room}. The last {left} are missing here. '
                                                            'Compare it with the list of medications.', count=count, room=room, left={'sub': [count, room]})))

    def too_many_dates(self):
        rows = [(kind, NAMES[kind], 2 * DATES if kind == 'Inf' else DATES) for kind in ROWS] + [({'derived': f'otherVaccine{number}'}, {'derived': f'otherVaccine{number}'}, DATES) for number in range(1, TYPES + 1)]
        count = lambda kind: {'countRows': [self.given({'eq': [row('type'), kind]})]}
        full = [{'gt': [count(kind), room]} for kind, _, room in rows]
        told = {'join': [', ', *[{'if': [condition, {'concat': [name, ' (', {'text': count(kind)}, ' dates, room for ', str(room), ')']}, None]} for condition, (kind, name, room) in zip(full, rows)]]}
        return notice({'or': full}, text(self.said('dates.many', 'The chart has more dates than the passport has boxes. The latest dates are missing here: {vaccines}.', vaccines=told)))

    def too_many_types(self):
        left = self.given(self.another(list(ROWS) + [{'derived': f'otherVaccine{number}'} for number in range(1, TYPES + 1)]))
        told = {'join': [', ', {'each': [left, {'join': [' ', row('type'), row('dateText')]}]}]}
        return notice({'gt': [{'countRows': [left]}, 0]}, text(self.said('types.many', 'The passport has rows for {room} other vaccines. The chart has more, which are missing here: {vaccines}.', room=TYPES, vaccines=told)))

    def partial(self, name, rows, day, written, title):
        """The chart can hold a year or a month without the day. The boxes take complete dates only."""
        unknown = {'where': [rows, {'missing': row(day)}]}
        told = {'join': [', ', {'each': [unknown, {'join': [' ', row(title), {'first': [row(written), 'without a date']}]}]}]}
        return notice({'gt': [{'countRows': [unknown]}, 0]}, text(self.said(name + '.partial', 'The chart has no complete date for: {entries}. The date box is empty.', entries=told)))

    def named(self, rows, condition, entry, key, words):
        """A sentence with every entry of the chart to which the condition applies."""
        found = {'where': [rows, condition]}
        return notice({'gt': [{'countRows': [found]}, 0]}, text(self.said(key, words, entries={'join': [', ', {'each': [found, entry]}]})))

    def incomplete_medications(self):
        prescriptions, day = {'result': 'medications'}, {'first': [row('startText'), 'without a date']}
        # 0 is what a prescription with free directions has in the columns of the dose. Both originals printed it, so it stays in the box, but it is no dose.
        return [self.named(prescriptions, {'or': [{'missing': row('dose')}, {'eq': [row('dose'), '0']}]}, {'first': [row('name'), day]}, 'medications.dose',
                           'The chart has no complete dose, or the dose 0, for: {entries}. Look at the prescription and enter the dose.'),
                self.named(prescriptions, {'missing': row('name')}, day, 'medications.name', 'The chart has a medication without a name, prescribed: {entries}. Look at the prescription and enter the name.')]

    def uncertain_vaccines(self):
        """Something that may be a vaccine is never left out without a word, and never entered as one."""
        entry, vaccines = {'join': [' ', row('type'), row('dateText')]}, {'result': 'vaccines'}
        return [self.named(vaccines, {'and': [{'in': [row('status'), GIVEN]}, IS_UNKNOWN_KIND]}, entry, 'vaccines.kind',
                           'The list of preventions does not say whether these are vaccines: {entries}. They are not on the passport. Enter those that are.'),
                self.named(vaccines, {'and': [{'not': {'in': [row('status'), GIVEN + NOT_GIVEN]}}, {'or': [IS_VACCINE, IS_UNKNOWN_KIND]}]}, entry, 'vaccines.state',
                           'The chart does not say whether these were given: {entries}. They are not on the passport.')]

    def heading(self, nodes):
        """The words stood before the title only when somebody was reading (view=1). CARLOS showed them always."""
        for node in nodes:
            if isinstance(node, dict):
                items = node.get('items', [])
                if 'VIEW PAGE: B.C. Health Passport' in items:
                    items[:] = [{'kind': 'element', 'tag': 'span', 'style': {'color': 'yellow'}, 'when': {'record': 'isReadOnly'}, 'items': ['VIEW PAGE: ']}, 'B.C. Health Passport']
                self.heading(items)
