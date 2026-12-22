#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
Growth charts: formGrowth0_36.jsp and formGrowthChart.jsp of OSCAR 19 and original CARLOS.

A double click on a box calculated the age or the body mass index of its row, or changed pounds, feet and inches into the units of the chart. Where the
original wrote "NaN", an infinite number or a time before birth into the box, nothing is written and a message says why.
"""
from behaviour import Behaviour
from facts import no_birth_date
from forms import form

SEX = {'fact': 'patient.sex'}
IS_KNOWN = {'in': [SEX, ['F', 'M']]}
CHARTS = {'F': ('Girls', 'Girls\u2019 chart'), 'M': ('Boys', 'Boys\u2019 chart')}
DIGITS = '0123456789.'
BOX = {'var': 'box'}
UNDECIDED = '#dddddd'


def is_number(value):
    """isNumber of the pages let every text of digits and points pass. With "1.2.3" the print of both references failed, so it is no number here."""
    return {'and': [{'consistsOf': [value, DIGITS]}, {'answered': {'number': value}}]}


def missing(value):
    return {'missing': value}


def one(*conditions):
    return {'or': list(conditions)}


class Growth(Behaviour):
    ROWS, CHECKED, LENGTHS = 0, (), ()

    def said(self, key, words, **values):
        """A sentence of the package with values in it."""
        self.screen.messages['growth.' + key] = {'en': words}
        return {'text': 'growth.' + key, **({'with': values} if values else {})}

    @staticmethod
    def stop(when, message):
        return {'do': 'alert', 'when': when, 'message': message, 'stop': True}

    def invalid(self, value):
        return self.stop({'not': is_number(value)}, self.said('invalid', 'Invalid {value}. Nothing was changed.', value=value))

    def write(self, value, question):
        """The last steps of a command. A result that the box cannot hold is not cut."""
        return [self.stop({'gt': [{'length': value}, question['maxLength']]}, self.said('long', 'The result {result} does not fit into this box. Check the values of this row. Nothing was changed.', result=value)),
                {'do': 'assign', 'assign': [{'item': BOX, 'value': value}]}]

    def on_rows(self, command, column, **others):
        """The command for a double click on every box of one column. Alt+Enter follows by itself."""
        for row in range(1, self.ROWS + 1):
            self.events.append({'on': 'doubleClick', 'items': [f'{column}_{row}'],
                                'command': {'name': command, 'with': {'box': f'{column}_{row}', **{name: f'{name}_{row}' for name in others['with_']}} if others else {'box': f'{column}_{row}'}}})

    def rules(self, questions):
        super().rules(questions)
        self.age(questions)
        self.pounds(questions)
        self.feet(questions)
        self.numbers(questions)

    # ---- what a double click did

    def start(self):
        """@return the day from which the age is counted"""
        return {'fact': 'patient.birthDate'}

    def elapsed(self, days):
        """@return the text of the age after so many days"""
        raise NotImplementedError

    @staticmethod
    def tenths(days, length):
        """Whole units and tenths of the next one, both rounded down."""
        return {'concat': [{'text': {'idiv': [days, length]}}, '.', {'text': {'idiv': [{'mul': [{'mod': [days, length]}, 10]}, length]}}]}

    def age(self, questions):
        """calcAge. It did nothing without a complete date in the row."""
        start = self.start()
        days = {'days': [start, {'var': 'date'}]}
        self.commands['calculateAge'] = {'arguments': {'box': 'item', 'date': 'item'}, 'steps': [
            {'do': 'stop', 'when': missing({'var': 'date'})},
            self.stop(missing(start), no_birth_date('The age was not calculated. Correct the date of birth in the chart.')),
            self.stop({'lt': [days, 0]}, self.said('early', 'The date of this row is before {start}, from which the age is counted. The age was not calculated.', start={'format': [start, 'yyyy/MM/dd']})),
            *self.write(self.elapsed(days), questions['age_1'])]}
        self.on_rows('calculateAge', 'age', with_=['date'])

    def pounds(self, questions):
        """wtEnglish2Metric. An empty box was offered as 0 kg; now nothing happens."""
        metric = {'text': {'div': [{'round': [{'mul': [{'number': BOX}, 10, 0.4536]}, 0]}, 10]}}
        self.commands['convertPounds'] = {'arguments': {'box': 'item'}, 'steps': [
            {'do': 'stop', 'when': missing(BOX)}, self.invalid(BOX),
            {'do': 'confirm', 'message': self.said('pounds', 'Are you sure you want to change {pounds} pounds to {kilograms}kg?', pounds=BOX, kilograms=metric)},
            *self.write(metric, questions['weight_1'])]}
        self.on_rows('convertPounds', 'weight')

    def feet(self, questions):
        """htEnglish2Metric: 4'2", 4' and 20" are changed. A text without either mark is left alone, as before; a sign, a blank or a text behind the inches is refused."""
        part = lambda text, sign, index: {'at': [{'split': [text, sign]}, index]}
        feet = part(BOX, "'", 0)
        has_feet = {'and': [{'contains': [BOX, "'"]}, {'answered': feet}]}
        rest = {'if': [has_feet, {'slice': [BOX, {'add': [{'length': feet}, 1]}]}, BOX]}
        inches = {'first': [part(rest, '"', 0), '0']}
        plain = lambda value: {'and': [{'consistsOf': [value, DIGITS]}, {'answered': {'number': value}}]}
        metric = {'text': {'div': [{'round': [{'mul': [{'add': [{'mul': [{'if': [has_feet, {'number': feet}, 0]}, 30.48]}, {'mul': [{'number': inches}, 2.54]}]}, 10]}, 0]}, 10]}}
        unclear = one({'and': [has_feet, {'not': plain(feet)}]}, {'not': plain(inches)}, {'answered': part(rest, '"', 1)})
        self.commands['convertFeet'] = {'arguments': {'box': 'item'}, 'steps': [
            {'do': 'stop', 'when': {'not': one({'contains': [BOX, "'"]}, {'contains': [BOX, '"']})}},
            self.stop(unclear, self.said('unclear', 'Invalid {value}. Type feet and inches as 4\'2", 4\' or 20". Nothing was changed.', value=BOX)),
            {'do': 'confirm', 'when': has_feet, 'message': self.said('feet', 'Are you sure you want to change {feet} feet {inches} inch(es) to {centimetres}cm?', feet=feet, inches=inches, centimetres=metric)},
            {'do': 'confirm', 'when': {'not': has_feet}, 'message': self.said('inches', 'Are you sure you want to change {inches} inch(es) to {centimetres}cm?', inches=inches, centimetres=metric)},
            *self.write(metric, questions[self.LENGTHS[0] + '_1'])]}
        for column in self.LENGTHS:
            self.on_rows('convertFeet', column)

    # ---- what stopped saving and printing

    def numbers(self, questions):
        """checkAllDates of OSCAR 19, before Save, Save and Exit and every print. A box that nobody touched in this editor stops nothing."""
        for column in self.CHECKED:
            for row in range(1, self.ROWS + 1):
                self.number(column, row, questions, 'number', 'Invalid {value} in {field}. Use only digits and a point.')

    def number(self, column, row, questions, sentence, words, severity='error', least=()):
        key = f'{column}_{row}'
        value = {'item': key}
        self.checks.append({'id': f'number-{column}-{row}', 'valid': one(missing(value), {'and': [is_number(value), *least]}), 'items': [key], 'severity': severity, 'on': ['save', 'print'],
                            'scope': 'edited', 'message': self.said(sentence, words, value=value, field=questions[key]['text'])})

    # ---- print and appearance

    def special_growthPrint(self, screen, node, paper, source):
        """
        One button for each block of rows. The original took the boys' chart for everybody who is not F. Q-28: without F or M in the chart the clinician
        chooses, and the sheet says so. Each chart is a selection of its own, so that a reprint is the same.
        """
        selection = source['selection']
        self.derived['isSexKnown'] = {'value': IS_KNOWN}
        known, unknown = {'derived': 'isSexKnown'}, {'not': {'derived': 'isSexKnown'}}
        report = lambda name, when: {'do': 'print', 'when': when, 'report': 'print', 'selection': name, 'save': 'never'}
        command = 'print' + selection[0].upper() + selection[1:]
        self.commands[command] = {'readOnly': True, 'steps': [
            {'do': 'choose', 'when': unknown, 'title': 'The sex of the patient is not recorded as F or M. Which growth chart do you want to print?',
             'options': [{'label': label, 'value': code} for code, (_, label) in CHARTS.items()], 'as': 'chart'},
            report(selection, known), *(report(selection + name, {'and': [unknown, {'eq': [{'var': 'chart'}, code]}]}) for code, (name, _) in CHARTS.items())]}
        return self.pressed(screen, node, paper, command)

    def after_layout(self, out):
        """Pink for the girls' chart and blue for the boys' chart. Neither stands behind a chart that has not been chosen."""
        coloured = lambda node: {**node, 'styleWhen': [{'when': {'eq': [SEX, 'F']}, 'classes': ['girls']}, {'when': {'eq': [SEX, 'M']}, 'classes': ['boys']}]}
        found = 0

        def walk(nodes):
            nonlocal found
            for index, node in enumerate(nodes):
                if not isinstance(node, dict):
                    continue
                walk(node.get('items', []))
                if node.get('style', {}).get('background-color') == '#ffccff':
                    del node['style']['background-color']
                    if not node['style']:
                        del node['style']
                    node.setdefault('classes', []).append('undecided')
                    nodes[index], found = coloured(node), found + 1
                elif 'reference-colour' in node.get('classes', []):
                    nodes[index], found = coloured(node), found + 1
        for page in out['pages']:
            walk(page['items'])
        rule = next(rule for rule in out['styles'] if rule['select'] == '.reference-colour')
        if rule['set']['background-color'] != '#ffccff' or found < 3:
            raise ValueError(f'{self.id}: the tables of the original are not where they were ({found})')
        rule['set']['background-color'] = UNDECIDED
        out['styles'] += [{'select': select, 'set': {'background-color': colour}} for select, colour in (('.undecided', UNDECIDED), ('.girls', '#ffccff'), ('.boys', '#99ccff'))]


@form('growth-0-36m')
class Infant(Growth):
    ROWS, CHECKED, LENGTHS = 20, ('age',), ('length', 'headCirc')

    def start(self):
        """Q-27: from the due date as soon as one is there, otherwise from birth."""
        return {'first': [{'item': 'edc'}, {'fact': 'patient.birthDate'}]}

    def elapsed(self, days):
        return self.tenths(days, 30.5)

    def after_layout(self, out):
        """
        The due date is a free text of the original, which calculated the age NaN.NaN from a text that is no date. No expression can tell such a text from an empty box, and an
        age that is quietly counted from birth would be wrong. So the box takes a date, a month or a year until one can ("written", contract of the next round).
        """
        super().after_layout(out)
        out['controls']['edc']['date']['accept'] = 'partial'


@form('growth-charts')
class Child(Growth):
    ROWS, CHECKED, LENGTHS = 42, ('age', 'stature', 'bmi'), ('stature',)

    def elapsed(self, days):
        return self.tenths(days, 365)

    def rules(self, questions):
        super().rules(questions)
        self.mass(questions)

    def mass(self, questions):
        """calcBMIMetric. With a value of the row missing or 0 the box stayed as it was."""
        stature, weight = {'var': 'stature'}, {'var': 'weight'}
        zero = lambda value: {'eq': [{'number': value}, 0]}
        result = {'text': {'div': [{'round': [{'div': [{'mul': [{'number': weight}, 100000]}, {'mul': [{'number': stature}, {'number': stature}]}]}, 0]}, 10]}}
        self.commands['calculateBmi'] = {'arguments': {'box': 'item', 'stature': 'item', 'weight': 'item'}, 'steps': [
            {'do': 'stop', 'when': one(missing(stature), missing(weight))}, self.invalid(stature), self.invalid(weight),
            {'do': 'stop', 'when': one(zero(stature), zero(weight))}, *self.write(result, questions['bmi_1'])]}
        self.on_rows('calculateBmi', 'bmi', with_=['stature', 'weight'])

    def numbers(self, questions):
        super().numbers(questions)
        # Original CARLOS refused such a weight as well, OSCAR 19 saved it. It is saved, and the clinician hears that the chart cannot show it.
        for row in range(1, self.ROWS + 1):
            self.number('weight', row, questions, 'weight', '{value} in {field} is no weight in kilograms. It is saved as typed, but the chart cannot show it.', 'warning',
                        [{'ge': [{'number': {'item': f'weight_{row}'}}, 0.001]}])
