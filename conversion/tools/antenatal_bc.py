#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
The British Columbia antenatal records of 2003, 2007 and 2012: formbcarpg1-3.jsp, formbcar2007pg1-3.jsp and formbcar2012pg1-3.jsp of OSCAR 19 with
their scripts, FrmBCARRecord, FrmBCAR2007Record, FrmBCAR2012Record and FrmPdfGraphicAR.

The INR record of British Columbia: formbcinr.jsp and FrmBCINRRecord.
"""
import collections
import re

from behaviour import Behaviour
from facts import initial
from forms import form


def item(key):
    return {'item': key}


def var(name):
    return {'var': name}


def number(value):
    return {'number': value}


def words(*parts):
    """A message with values in it."""
    return {'value': {'concat': list(parts)}}


def alert(when, message):
    """Says why nothing happens, and ends the command."""
    return {'do': 'alert', 'when': when, 'message': message, 'stop': True}


def fits(value, width, check):
    """A result is never cut, and never keeps a record from being saved: it is told instead of written."""
    return alert({'gt': [{'length': value}, width]}, words('The result does not fit into this box: ', value, f'. Check {check}.'))


def walk(items):
    """Every node of a page tree."""
    for node in items:
        if isinstance(node, dict):
            yield node
            yield from walk(node.get('items', []))


def assign(target, value):
    return {'do': 'assign', 'assign': [{'item': target, 'value': value}]}


class AntenatalRecord(Behaviour):
    """What the editions of the record on three pages share."""
    IDENTITY = {'c_surname': 'patient.lastName', 'c_givenName': 'patient.firstName', 'c_address': 'patient.address', 'c_city': 'patient.city', 'c_province': 'patient.province',
                'c_postal': 'patient.postal', 'c_phn': 'patient.hin', 'c_phone': 'patient.phone', 'c_phoneAlt1': 'patient.phoneWork', 'c_phoneAlt2': 'patient.phoneCell'}
    VISITS = 16
    PREGNANCIES = range(1, 6)

    # COR-74: the list said "Hindu", which is a religion, for the language Hindi. A record that says Hindu keeps it.
    LANGUAGES = ['English', 'French', 'Mandarin', 'Cantonese', 'Hindi', 'Punjabi', 'Pushtu', 'Spanish', 'Tagalog', 'Urdu', 'Tamil', 'Other']
    ORIGINS = ['Caucasian', 'Black', 'South Asian', 'Pakistani', 'Sri Lankan', 'Japanese', 'Filipino', 'Chinese', 'Vietnamese', 'Hispanic', 'First Nations', 'Jewish', 'Other']
    BIRTHS = ['SVD', 'C-section', 'Vacuum', 'Forceps', 'Vacuum and Forceps', 'Forceps Trial and C-section']
    CONTRACEPTION = ['Nothing', 'Condom', 'OCP', 'Diaphragm', 'IUD', 'Other']
    HOSPITALS = ['BCWH', 'SPH', 'LGH', 'RCH', 'RGH']
    URINE = ['-ve', '+', '++', '+++', '++++']
    POSITIONS = ['ceph', 'breech', 'transv']
    BIRTHPLACES = ['hospital', 'home']
    GROUP_B = None
    COPIED = {'ar2_age': 'pg1_ageAtEDD'}  # formbcar2007pg2.jsp and formbcar2012pg2.jsp 88
    COPIED_ON = (2, 3)
    EXAMINED = ['headNeck', 'muscSpine', 'breaNipp', 'variSkin', 'heartLung', 'pelvic', 'abdomen', 'swabsCerv']

    PREGNANCY_NAMES = {'obHistDate': 'date', 'birthOrAbort': 'place of birth or abortion', 'laboHr': 'hours in labour', 'deliWeek': 'gestational age', 'deliType': 'type of birth',
                       'periComp': 'perinatal complications', 'obHistSex': 'sex', 'birthWeit': 'birth weight', 'birthWeitUnits': 'unit of the birth weight',
                       'breastfed': 'breastfed (y/n)', 'presHealth': 'present health'}
    VISIT_NAMES = {'date': 'date', 'bp': 'B.P.', 'urine': 'urine P', 'urineG': 'urine G', 'wt': 'weight (kg)', 'bmi': 'BMI', 'gest': 'gestational age (weeks)', 'ht': 'fundus (cm)',
                   'fhrAct': 'FHR', 'fm': 'FM', 'pos': 'presentation and position', 'comment': 'comments', 'retIn': 'return in'}

    def column(self, *names):
        """The question for a stored column: some packages spelled the names of the page, others those of the table."""
        by_column = getattr(self, 'by_column', None)
        if by_column is None:
            by_column = self.by_column = {self.mapping.column(key).name.lower(): key for key in self.fields if self.mapping.column(key)}
        return next(by_column[name.lower()] for name in names if name.lower() in by_column)

    def visits(self, stem):
        """The questions of one column of the visit tables on pages 2 and 3."""
        return [(page, visit, self.column(f'pg{page}_{stem}{visit}')) for page in (2, 3) for visit in range(1, self.VISITS + 1)]

    def chart(self, key):
        """c_phoneAlt2 is the cell phone of the chart, which FrmBCAR2007Record and FrmBCAR2012Record read from the extension demo_cell."""
        return {'fact': self.IDENTITY[key]} if key in self.IDENTITY else initial(self.rows['fresh'][self.mapping.column(key).name], False)

    # ---- the pages

    def retype(self):
        super().retype()
        for page in self.layout.questionnaire['item']:
            for question in page.get('item', []):
                if question['linkId'] == 'ar2_tweakT':  # int(2): the column of a number, although the page had a plain text box
                    question['type'] = 'decimal'

    def control(self, key, field, question, control):
        super().control(key, field, question, control)
        if key == 'ar2_tweakT':
            control['number'] = {'integerDigits': 9, 'fractionDigits': 0}
        if re.fullmatch(r'pg1_obHistDate\d', key):
            control['date']['writes'] = 'MMM yyyy'  # Calendar.setup({ifFormat: "%b %Y"}); anything can be typed
        if re.fullmatch(r'pg1_birthWeitUnits\d', key):
            control['control'] = 'select'  # as on the original page the list has no empty line: a weight does not lose its unit
        if re.fullmatch(r'pg\d_ht\d+', key):
            control.pop('number', None)  # the rule in fundus() reads the characters

    def special_sync(self, screen, node, paper, source):
        """The link was red and bold on every page (formbcarpg1.jsp 783, formbcar2007pg1.jsp 1053, formbcar2012pg1.jsp 1127)."""
        return {**super().special_sync(screen, node, paper, source), 'style': {'color': 'red', 'font-size': '16px', 'font-weight': 'bold'}}

    def page_link(self, screen, node):
        """The second part took a blank age from the first page each time it was opened. A record that is only read keeps its answers, so its link opens the page alone."""
        made = super().page_link(screen, node)
        if not made or made['with']['page'] not in [screen.page_id(page) for page in self.COPIED_ON]:
            return made
        self.commands['openPart2'] = {'arguments': {'page': 'text'}, 'steps': [self.copied(), {'do': 'page', 'page': var('page')}]}
        return {**made, 'name': 'openPart2'}

    def copied(self, **more):
        return {'do': 'assign', **more, 'assign': [{'item': key, 'value': item(source), 'ifEmpty': True, 'when': {'answered': item(source)}} for key, source in self.COPIED.items()]}

    def after_layout(self, out):
        out['navigation']['initial'] = {'record': 'page'}
        for page in out['pages']:
            for node in list(walk([page])):
                self.number_heading(node)
                self.links_to_look_at(node)
                self.differing_total(node)
                self.links_of_a_read_record(node)
        if any('total-differs' in node.get('classes', []) for node in walk(out['pages'])):
            out['styles'].append({'select': '.total-differs', 'set': {'color': '#8b0000', 'font-weight': 'bold', 'margin-left': '6px'}})

    def differing_total(self, node):
        """COR-128: a recorded total that does not agree with its answers is marked beside each of its boxes, by the condition and with the words of the paper."""
        said = collections.defaultdict(dict)
        for sheet in self.layout.reports['reports']['print']['sheets']:
            for mark in sheet['marks']:
                for word, key in (('TWEAK:', 'pg1_tweakScore'), ('EPDS:', 'ar2_EPDSscore')):
                    if mark['kind'] == 'note' and mark['text'].startswith(word):
                        said[key][mark['text']] = {'kind': 'text', 'text': mark['text'], 'when': mark['when']}
        items = node.get('items', [])
        for at in reversed([at for at, child in enumerate(items) if isinstance(child, dict) and child.get('item') in said]):
            place = next((child for child in items[at + 1:] if isinstance(child, dict) and child.get('attributes', {}).get('role') == 'status'), None)
            if not place:  # the second page had an empty place for this, the first had none
                place = {'kind': 'element', 'tag': 'span', 'attributes': {'role': 'status'}}
                items.insert(at + 1, place)
            place['classes'] = ['total-differs']  # the light red of the empty place cannot be read well on the blue page
            place['items'] = list(said[items[at]['item']].values())

    def links_to_look_at(self, node):
        """G33: "View" showed the second part in a window of its own, only to read (formbcarpg1.jsp 2048, view=1). It never writes the age or the LMP into it."""
        items = node.get('items', [])
        if any(isinstance(child, dict) and child.get('items') == ['View:'] for child in items):
            for child in items:
                if isinstance(child, dict) and isinstance(child.get('command'), dict) and child['command']['name'] == 'openPart2':
                    child['command'] = {**child['command'], 'name': 'page'}

    def links_of_a_read_record(self, node):
        reading, items = {'record': 'isReadOnly'}, []
        for child in node.get('items', []):
            items.append(child)
            if isinstance(child, dict) and isinstance(child.get('command'), dict) and child['command']['name'] == 'openPart2':
                items.append({**child, 'command': {**child['command'], 'name': 'page'}, 'when': reading})
                child['when'] = {'not': reading}
        if items:
            node['items'] = items

    def number_heading(self, node):
        """The number of this section was lost when the page was converted for the first time (formbcar2012pg2.jsp 2504)."""
        for at, child in enumerate(node.get('items', [])):
            if isinstance(child, str) and child.lstrip().startswith('Other Investigations & Comments'):
                node['items'][at] = child.replace('Other', '18. Other', 1)

    # ---- rules

    def rules(self, questions):
        self.identity(questions)
        self.name(questions)
        self.scales()
        self.birth_weights()
        self.dates()
        self.measurements()
        self.lists(questions)
        self.fundus(questions)
        self.combined_prints()
        # A record that was saved on the second or third page opened there again (formbcar.jsp, formbcar2007.jsp, formbcar2012.jsp), and the page copied then as well.
        pages = [f'page-{page}' for page in self.COPIED_ON]
        self.commands['copyToPart2'] = {'steps': [self.copied(when={'and': [{'in': [{'record': 'page'}, pages]}, {'not': {'record': 'isReadOnly'}}]})]}
        self.events.append({'on': 'open', 'command': 'copyToPart2'})

    def combined_prints(self):
        """COR-47: "Print AR1 & AR2" and "Print All" have the third page when something is recorded on it. The pages looked at its first visit only."""
        selections = self.layout.reports['reports']['print']['selections']
        for command, name in (('printPair', 'pair'), ('printAll', 'all')):
            if command in self.commands:
                self.commands[command]['steps'] = [{**step, 'selection': one, 'when': selections[one]['when']} for step in self.commands[command]['steps'] for one in (name, name + '3')]

    def identity(self, questions):
        for key in self.IDENTITY:
            if key in questions:
                self.prefills[key] = {'item': key, 'value': self.chart(key), 'overflow': 'refuse'}

    def name(self, questions):
        """A question of a table is called by its own line and column, never by a caption beside it. The other names are in the override file."""
        for stem, name in self.PREGNANCY_NAMES.items():
            for row in self.PREGNANCIES:
                if f'pg1_{stem}{row}' in questions:
                    questions[f'pg1_{stem}{row}']['text'] = f'Pregnancy {row}: {name}'
        for stem, name in self.VISIT_NAMES.items():
            for page, visit, key in self.visits(stem):
                questions[key]['text'] = f'Page {page}, visit {visit}: {name}'

    def on_double_click(self, key, command, **arguments):
        self.events.append({'on': 'doubleClick', 'items': [key], 'command': {'name': command, 'with': arguments} if arguments else command})

    def requested(self, target, name, value, *questions, check=None):
        """A result that the clinician asks for with a double click and can change afterwards. A text can be too long for its column."""
        if check:
            questions, value = (*questions, fits(value, self.width(target), check)), self.fitted(self.width(target), value)
        self.calculations.append({'item': target, 'value': value, 'mode': 'command', 'override': 'allowed', 'missing': 'keep'})
        self.commands[name] = {'steps': [*questions, {'do': 'calculate', 'items': [target]}]}
        self.on_double_click(target, name)

    def scales(self):
        """
        calcEPDSscore and calcTweakScore: the sum of what is answered so far, after each answer. Q-14: whether an unfinished scale has a total is open, so it stays as it was.
        Only a scale without any answer has no total. Opening a record calculates nothing.
        """
        self.calculations.append({'item': 'ar2_EPDSscore', 'value': {'text': {'sum': [number(item(f'ar2_EPDS{line}')) for line in range(1, 11)]}}, 'mode': 'automatic', 'override': 'locked'})
        letters = [item('ar2_tweak' + letter) for letter in 'TWEAK']
        points = [{'if': [{'gt': [letters[0], 2]}, 2, 0]}] + [{'if': [{'eq': [letter, 'Yes']}, worth, 0]} for letter, worth in zip(letters[1:], (2, 1, 1, 1))]
        self.calculations.append({'item': 'pg1_tweakScore', 'value': {'if': [{'or': [{'answered': letters[0]}, {'anyAnswered': letters[1:]}]}, {'text': {'add': points}}, None]}, 'mode': 'automatic', 'override': 'allowed'})

    def birth_weights(self):
        """convertWeightUnits: another unit converts the number, so that the pair stays the same weight."""
        weight, unit = var('weight'), var('unit')
        factor = 2.20462262185
        converted = {'fixed': [{'if': [{'eq': [unit, 'lbs']}, {'mul': [number(weight), factor]}, {'div': [number(weight), factor]}]}, 3]}
        self.commands['convertBirthWeight'] = {'arguments': {'weight': 'item', 'unit': 'item', 'unknown': 'boolean'}, 'steps': [
            {'do': 'stop', 'when': {'or': [{'missing': weight}, {'missing': unit}]}},
            alert({'missing': number(weight)}, words('The birth weight "', weight, '" is not a number, so it was not converted. Check that it fits the new unit.')),
            alert({'gt': [{'length': converted}, self.width('pg1_birthWeit1')]}, words('The birth weight ', weight, ' was not converted, because the result does not fit into the box: ', converted, '. Check weight and unit.')),
            {'do': 'confirm', 'when': {'eq': [var('unknown'), True]}, 'message': words('This record was saved without a unit for this birth weight. Convert ', weight, ' to ', unit, ' as well?')},
            assign(weight, converted)]}
        for row in self.PREGNANCIES:
            weight, unit = f'pg1_birthWeit{row}', f'pg1_birthWeitUnits{row}'
            unknown = {'and': [{'missing': {'stored': unit}}, {'not': {'record': 'isNew'}}]}
            self.events.append({'on': 'change', 'items': [unit], 'command': {'name': 'convertBirthWeight', 'with': {'weight': weight, 'unit': unit, 'unknown': unknown}}})

    def undated(self, date, result):
        """G38: an empty box and a text that is no date are both "missing" here, so the sentence is true for both and asks nobody to enter what is there."""
        return f'The {date} holds no valid date (dd/mm/yyyy), so the {result} was not calculated.'

    def dates(self):
        birth, due, last = item('pg1_dateOfBirth'), item('c_EDD'), item('pg1_lmp')
        # COR-08: 280 calendar days, from the date alone. calByLMP set year, month and day of today one after the other, so a short month moved it.
        self.requested('pg1_eddByDate', 'calculateEddByDates', {'addDays': [last, 280]}, alert({'missing': last}, self.undated('LMP', 'EDD by Dates')))
        self.ages(due, birth)
        # calcWeek with the first day of the pregnancy, 280 days before the due date (FrmGraphicAR.getStartDate). A visit before it has no gestational age, as in COR-14.
        days = {'sub': [280, {'days': [var('day'), due]}]}
        self.commands['gestation'] = {'arguments': {'answer': 'item', 'day': 'item'}, 'steps': [
            alert({'missing': due}, self.undated('EDD', 'gestational age')),
            alert({'missing': var('day')}, self.undated('date of this visit', 'gestational age')),
            alert({'lt': [days, 0]}, 'This visit is before the first day of the pregnancy. Check the date of the visit and the EDD.'),
            assign(var('answer'), {'concat': [{'text': {'idiv': [days, 7]}}, 'w+', {'text': {'mod': [days, 7]}}]})]}
        for page, visit, key in self.visits('gest'):
            self.on_double_click(key, 'gestation', answer=key, day=self.column(f'pg{page}_date{visit}'))

    def ages(self, due, birth):
        # calcAgeAtEDD and calcEDDAge: the difference of the years, less one before the birthday. Who was born on 29 February has it on 1 March.
        within = lambda date: {'add': [{'mul': [{'month': date}, 100]}, {'day': date}]}
        age = {'text': {'sub': [{'sub': [{'year': due}, {'year': birth}]}, {'if': [{'lt': [within(due), within(birth)]}, 1, 0]}]}}
        earlier = alert({'lt': [due, birth]}, 'The EDD is before the date of birth. Check both dates.')
        self.requested('pg1_ageAtEDD', 'calculateAgeAtEdd', age, alert({'missing': due}, self.undated('EDD (section 14 of AR2)', 'age at EDD')),
                       alert({'missing': birth}, self.undated('date of birth', 'age at EDD')), earlier, check='both dates')
        self.requested('ar2_age', 'calculateAge', age, alert({'missing': due}, self.undated('EDD', 'age')), alert({'missing': birth}, self.undated('date of birth', 'age')), earlier, check='both dates')

    def measurements(self):
        weight, height = var('weight'), var('height')
        kilograms = {'text': {'round': [{'mul': [number(weight), 0.4536]}, 1]}}
        self.commands['toKilograms'] = {'arguments': {'weight': 'item'}, 'steps': [
            alert({'or': [{'missing': number(weight)}, {'not': {'consistsOf': [weight, '0123456789.']}}]}, 'Enter the weight in pounds, with digits and one decimal point only, before converting it to kilograms.'),
            fits(kilograms, self.width('c_ppWt'), 'the weight'),
            {'do': 'confirm', 'message': words('Are you sure you want to change ', weight, ' pounds to ', kilograms, 'kg?')}, assign(weight, kilograms)]}
        for key in ['c_ppWt', *(key for _, _, key in self.visits('wt'))]:
            self.on_double_click(key, 'toKilograms', weight=key)

        # Feet stand before the ' and inches behind it, with or without " at the end. 5' has no inches. A mark at any other place, a sign or a blank is refused (G37).
        last = {'sub': [{'length': height}, 1]}
        bare = {'if': [{'eq': [{'slice': [height, last]}, '"']}, {'slice': [height, 0, last]}, height]}
        parts = {'split': [bare, "'"]}
        feet, rest = number({'at': [parts, 0]}), {'at': [parts, 1]}
        inches = {'if': [{'eq': [bare, {'concat': [{'at': [parts, 0]}, "'"]}]}, 0, number(rest)]}
        readable = {'and': [{'consistsOf': [bare, "0123456789.'"]}, {'contains': [bare, "'"]}, {'eq': [bare, {'concat': [{'at': [parts, 0]}, "'", rest]}]}]}
        centimetres = {'text': {'round': [{'add': [{'mul': [feet, 30.48]}, {'mul': [inches, 2.54]}]}, 1]}}
        self.commands['toCentimetres'] = {'arguments': {'height': 'item'}, 'steps': [
            alert({'or': [{'not': readable}, {'missing': centimetres}]}, 'Enter the height in feet and inches, for example 5\'6", before converting it to centimetres.'),
            fits(centimetres, self.width('c_ppHt'), 'the height'),
            {'do': 'confirm', 'message': words('Are you sure you want to change ', {'text': feet}, ' feet ', {'text': inches}, ' inch(es) to ', centimetres, 'cm?')}, assign(height, centimetres)]}
        self.on_double_click('c_ppHt', 'toCentimetres', height='c_ppHt')

        metres = {'div': [number(item('c_ppHt')), 100]}
        index = lambda kilograms: {'text': {'round': [{'div': [kilograms, {'mul': [metres, metres]}]}, 1]}}
        unready = lambda kilograms: {'not': {'and': [{'gt': [kilograms, 0]}, {'gt': [metres, 0]}]}}
        message = 'Please input a valid weight and height (units must be metric)'
        before = number(item('c_ppWt'))
        self.requested('c_ppBMI', 'calculateBmi', index(before), alert(unready(before), message), check='weight and height')
        if 'pg2_bmi1' in self.fields:
            self.commands['visitBmi'] = {'arguments': {'answer': 'item', 'weight': 'item'}, 'steps': [
                {'do': 'confirm', 'message': 'Before calculating BMI be sure that both the height and weight units are metric.'},
                alert(unready(number(weight)), message), fits(index(number(weight)), self.width('pg2_bmi1'), 'weight and height'), assign(var('answer'), index(number(weight)))]}
            for page, visit, key in self.visits('bmi'):
                self.on_double_click(key, 'visitBmi', answer=key, weight=self.column(f'pg{page}_wt{visit}'))

    def pick(self, name, title, options, keys):
        """A list beside the box. The chosen word replaces what was there; anything else can be typed. A word that the column cannot hold is not cut."""
        room, chosen = min(self.width(key) for key in keys), var('chosen')
        steps = [{'do': 'choose', 'title': title, 'options': options, 'selected': var('answer'), 'as': 'chosen'}, assign(var('answer'), chosen)]
        if any(len(option) > room for option in options):
            steps.insert(1, alert({'gt': [{'length': chosen}, room]}, words('"', chosen, f'" is longer than the {room} characters that this record can keep here. Type a shorter form.')))
        self.commands[name] = {'arguments': {'answer': 'item'}, 'steps': steps}
        for key in keys:
            self.on_double_click(key, name, answer=key)

    def write(self, name, text, keys):
        self.commands[name] = {'arguments': {'answer': 'item'}, 'steps': [assign(var('answer'), text)]}
        for key in keys:
            self.on_double_click(key, name, answer=key)

    def lists(self, questions):
        births = [f'pg1_deliType{row}' for row in self.PREGNANCIES]
        for key in births:
            questions[key]['maxLength'] = max(questions[key]['maxLength'], self.width(key))  # the limit of the page held for typing only, not for its own list
        self.hospital()
        self.pick('chooseOrigin', 'Ethnic origin', self.ORIGINS, ['pg1_ethOrig', 'pg1_faEthOrig'])
        self.pick('chooseLanguage', 'Language preferred', self.LANGUAGES, ['pg1_langPref'])
        self.pick('chooseBirth', 'Type of birth', self.BIRTHS, births)
        if self.CONTRACEPTION:
            self.pick('chooseContraception', 'Contraception method', self.CONTRACEPTION, ['pg1_contrMethod'])
        self.pick('chooseBirthPlace', 'Intended place of birth', self.BIRTHPLACES, ['ar2_inBirthPlace'])
        self.pick('chooseUrine', 'Urine', self.URINE, [key for stem in ('urine', 'urineG') for _, _, key in self.visits(stem)])
        self.pick('choosePosition', 'Presentation and position', self.POSITIONS, [key for _, _, key in self.visits('pos')])
        if self.GROUP_B:
            self.pick('chooseGroupB', 'GBS screen: result', self.GROUP_B, ['ar2_labGBSRes'])
        self.write('writeWell', 'A&W', [f'pg1_presHealth{row}' for row in self.PREGNANCIES])
        self.write('writeNothingAbnormal', 'NAD', [f'pg1_{part}' for part in self.EXAMINED])

    def hospital(self):
        self.pick('chooseHospital', 'Hospital', self.HOSPITALS, ['c_hospital'])

    def width(self, key):
        return int(re.search(r'\((\d+)\)', self.mapping.column(key).type)[1])

    def fundus(self, questions):
        """checkAllNumber: the pages refused to save anything but digits and points here. The column is a text, so what is stored already stays."""
        for _, _, key in self.visits('ht'):
            self.checks.append({'id': 'number-' + key.replace('_', '-'), 'items': [key], 'valid': {'or': [{'missing': item(key)}, {'consistsOf': [item(key), '0123456789.']}]}, 'severity': 'error',
                                'on': ['change', 'save'], 'scope': 'edited', 'message': words(questions[key]['text'], ' takes only digits and a decimal point. "', item(key), '" was not accepted.')})


@form('bc-ar')
class Antenatal2003(AntenatalRecord):
    IDENTITY = {key: fact for key, fact in AntenatalRecord.IDENTITY.items() if not key.startswith('c_phoneAlt')}
    VISITS = 17
    LANGUAGES = AntenatalRecord.LANGUAGES[:10]  # up to Urdu (formbcarpg1.jsp 394-430)
    CONTRACEPTION = None  # the page has a list of its own
    URINE = ['-', '+', '++', '+++', '++++']
    GROUP_B = ['pos', 'neg']
    COPIED = {'ar2_lmpDate': 'pg1_lmp', 'ar2_age': 'pg1_ageAtEDD'}  # formbcarpg2.jsp 57-60; the third page copied nothing
    COPIED_ON = (2,)
    HOSPITAL = {'fact': 'site.setting.BCAR_hospital'}

    PREGNANCY_NAMES = {'obHistDate': 'date', 'birthOrAbort': 'hospital of birth or abortion', 'deliWeek': 'weeks at delivery', 'laboHr': 'hrs. in active labour', 'deliType': 'delivery type',
                       'periComp': 'perinatal complications', 'obHistSex': 'sex', 'birthWeit': 'birth weight', 'presHealth': 'present health'}
    VISIT_NAMES = {'date': 'date', 'wt': 'weight', 'bp': 'B.P.', 'urine': 'urine P', 'urineG': 'urine G', 'gest': 'gest. age in weeks', 'ht': 'fundal height (cm)', 'fhrAct': 'FHR & activity',
                   'pos': 'presentation & position', 'comment': 'comments', 'retIn': 'return in'}

    def scales(self):
        """This edition has none."""

    def birth_weights(self):
        """The birth weight had no unit."""

    def ages(self, due, birth):
        """Both ages were typed."""

    def hospital(self):
        """The hospital of the site setting. Without it the box was not shaded, and a double click did nothing (formbcarpg1.jsp 697)."""
        self.commands['writeHospital'] = {'steps': [{**assign('c_hospital', self.HOSPITAL), 'when': {'answered': self.HOSPITAL}}]}
        self.on_double_click('c_hospital', 'writeHospital')

    def after_layout(self, out):
        super().after_layout(out)
        for page in out['pages']:
            for node in walk(page['items']):
                if node.get('item') == 'c_hospital' and node['kind'] in ('field', 'mirror'):
                    node['styleWhen'] = [{'when': {'answered': self.HOSPITAL}, 'classes': ['calculated']}]
                if page['id'] != 'page-1' and 'items' in node:  # "Synchronize" stood on the first page only (formbcarpg1.jsp 783)
                    node['items'] = [child for child in node['items'] if not (isinstance(child, dict) and child.get('command') == 'refreshChart')]


@form('bc-ar-2007')
class Antenatal2007(AntenatalRecord):
    PERFORMED = 'pg1_eddByUsPerf'

    def after_translation(self, form, texts):
        super().after_translation(form, texts)
        form['release'] = '3.0.2'

    def rules(self, questions):
        super().rules(questions)
        questions[self.PERFORMED].pop('readOnly', None)

    def after_layout(self, out):
        """COR-38: the tag of the due date before it was never closed, so no browser showed this box, and nobody could tick it."""
        super().after_layout(out)
        page = out['pages'][0]
        page['items'] = [node for node in page['items'] if not (isinstance(node, dict) and node.get('item') == self.PERFORMED)]
        cell = next(node for node in walk(page['items']) if any(isinstance(child, dict) and child.get('item') == 'pg1_eddByUs' and child['kind'] == 'field' for child in node.get('items', [])))
        at = next(at for at, child in enumerate(cell['items']) if isinstance(child, str) and child.strip() == 'US performed')
        cell['items'].insert(at, {'kind': 'field', 'item': self.PERFORMED})
        next(node for node in walk(out['pages'][2]['items']) if node.get('item') == 'pg3_comment8')['attributes']['title'] = 'EPDS at 28 - 32 weeks'  # formbcar2007pg3.jsp 788
        out['controls'][self.PERFORMED] = {'control': 'checkbox'}


@form('bc-ar-2012')
class Antenatal2012(AntenatalRecord):
    def rules(self, questions):
        super().rules(questions)
        for key in self.IDENTITY:
            questions[key].pop('readOnly', None)  # formbcar2012pg1.jsp 1131-1171: everything could be typed
        self.flow['syncTargets'] = list(self.IDENTITY)
        # Only the box of page 1 had the double click (formbcar2012pg1.jsp 2376). On the other pages it selects the number, as in any box.
        self.events = [event for event in self.events if event.get('items') != ['c_ppHt']]
        self.link = self.special_sync(self.screen, {}, {}, {})

    def after_layout(self, out):
        """
        FrmBCAR2012Record replaced the name and address of a saved record with those of the chart each time it was opened, so its own "Synchronize" never appeared.
        Q-26: until it is decided the saved ones stay, and the link offers the new ones as in the other editions.
        """
        super().after_layout(out)
        converted = {'name': 'toCentimetres', 'with': {'height': 'c_ppHt'}}
        next(node for node in walk(out['pages'][0]['items']) if node.get('item') == 'c_ppHt')['commands'] = {'doubleClick': converted, 'key': {'Alt+Enter': converted}}
        for page in out['pages']:
            for node in walk(page['items']):
                if node.get('item') in self.IDENTITY and node['kind'] == 'mirror':
                    node['editable'] = True
            table = next(node for node in walk(page['items']) if node.get('tag') == 'tbody' and self.holds(node, 'c_surname', 3))
            place = table['items'][0]['items'][0]
            if place.get('items'):
                raise ValueError(f'{page["id"]}: the place of Synchronize is taken')
            place['items'] = [dict(self.link)]

    def holds(self, node, key, depth):
        return node.get('item') == key or depth > 0 and any(self.holds(child, key, depth - 1) for child in node.get('items', []) if isinstance(child, dict))


@form('bc-inr')
class InrRecord(Behaviour):
    """
    A saved sheet takes the final INR results of laboratory reports into its free rows, on a pink background, and stores them when the clinician saves
    (formbcinr.jsp 566-593, FrmBCINRRecord.getLastLabDate and getINRLabData).
    """
    ROWS = range(1, 21)
    NOTE = {'border': '1px solid #b45f06', 'background-color': '#fff4e5', 'padding': '4px 8px', 'margin': '4px auto', 'width': '80%', 'box-sizing': 'border-box', 'text-align': 'left',
            'font-family': 'Helvetica, Arial, sans-serif', 'font-size': '10pt'}
    ISSUES = {'unverified': 'the report names another patient as well', 'blocked': 'the laboratory has blocked it', 'date': 'its date cannot be right', 'value': 'it has no value'}

    def rules(self, questions):
        super().rules(questions)
        for key in ('c_givenName', 'c_surname', 'c_phone1', 'c_phone2'):
            questions[key]['maxLength'] = int(re.search(r'\((\d+)\)', self.mapping.column(key).type)[1])  # 30 was a limit for typing; the chart has longer names and numbers (G19)
        field, stored = lambda name: {'var': 'row', 'field': name}, [{'stored': f'date{row}'} for row in self.ROWS]
        # COR-06: only what is later than the latest date of the sheet is offered, whatever row holds that date. Without a date the page began at 20/04/2002.
        latest = {'first': [{'max': stored}, {'date': [2002, 4, 20]}]}
        # Read from the earliest date on: what is not offered and not on the sheet is named, never left out in silence (COR-106).
        self.operations['results'] = {'operation': 'lab.results@1', 'load': 'open', 'when': {'not': {'record': 'isNew'}},
                                      'input': {'codes': ['INR'], 'origin': 'reports', 'since': {'first': [{'min': stored}, {'date': [2002, 4, 21]}]}, 'limit': 1000},
                                      'unavailable': 'The INR results of the laboratory could not be read. Look at the laboratory reports.'}
        # Every row with a date and a result as one line of text, to look a result of the laboratory up on the sheet. 2.50 and 2.5 are the same result.
        same = lambda day, value: {'concat': ['\n', {'text': day}, '|', {'first': [{'text': {'add': [number(value), 0]}}, {'trim': value}]}, '\n']}
        line = lambda row: same(item(f'date{row}'), item(f'inr{row}'))
        entered = lambda row: {'and': [{'answered': item(f'date{row}')}, {'answered': item(f'inr{row}')}]}
        # A row with a date or a result belongs to the clinician. The page wrote over a result that had no date.
        self.free = {row: {'and': [{'missing': {'stored': f'date{row}'}}, {'missing': {'stored': f'inr{row}'}}]} for row in self.ROWS}
        self.derived['onSheet'] = {'type': 'text', 'value': {'concat': [{'if': [entered(row), line(row), None]} for row in self.ROWS]}}
        self.derived['notStored'] = {'type': 'text', 'value': {'concat': [{'if': [{'and': [self.free[row], entered(row)]}, line(row), None]} for row in self.ROWS]}}
        self.derived['latestDate'] = {'type': 'date', 'value': latest}
        self.found = lambda *conditions: {'where': [{'result': 'results'}, {'and': list(conditions)}]}
        result, fits = same(field('date'), field('value')), {'le': [{'length': field('value')}, questions['inr1']['maxLength']]}
        usable, later = {'missing': field('issue')}, {'gt': [field('date'), {'derived': 'latestDate'}]}
        off = {'not': {'contains': [{'derived': 'onSheet'}, result]}}
        # A date with a result of its own: the clinician has dealt with it.
        dealt = {'or': [{'and': [entered(row), {'eq': [field('date'), item(f'date{row}')]}]} for row in self.ROWS]}
        self.waiting, self.before = self.found(usable, fits, later, off), self.found(usable, fits, {'not': later}, off)
        self.long = self.found(usable, {'not': fits}, {'not': dealt})
        self.doubtful = self.found({'answered': field('issue')}, {'not': {'and': [{'in': [field('issue'), ['value', 'blocked']]}, dealt]}})
        self.pink = self.found(usable, fits, later, {'contains': [{'derived': 'notStored'}, result]})
        self.offered = lambda row: {'and': [self.free[row], entered(row), {'in': [line(row), {'each': [self.found(usable, fits, later), result]}]}]}
        # Row by row: the oldest waiting result goes into the next empty row. Its date first, and the result only beside its date: a box that holds something else than a
        # date (0000-00-00 of an old table) counts as missing here, but nothing is ever written over it, so such a row is passed over with both boxes.
        steps, oldest = [], lambda name: {'at': [{'each': [self.waiting, field(name)]}, 0]}
        for row in self.ROWS:
            date, inr = item(f'date{row}'), item(f'inr{row}')
            empty = {'and': [{'not': {'record': 'isReadOnly'}}, self.free[row], {'missing': inr}]}
            steps += [{'do': 'assign', 'when': {'and': [empty, {'missing': date}]}, 'assign': [{'item': f'date{row}', 'value': oldest('date'), 'ifEmpty': True}]},
                      {'do': 'assign', 'when': {'and': [empty, {'eq': [date, oldest('date')]}]}, 'assign': [{'item': f'inr{row}', 'value': oldest('value'), 'ifEmpty': True}]}]
        self.commands['takeResults'] = {'steps': steps}
        self.events.append({'on': 'open', 'command': 'takeResults'})
        for row in self.ROWS:
            self.checks.append({'id': f'future-{row}', 'items': [f'date{row}'], 'severity': 'warning', 'on': ['open', 'change'], 'scope': 'always', 'valid': {'le': [item(f'date{row}'), {'fact': 'today'}]},
                                'message': words(f'Row {row}: the date ', {'format': [item(f'date{row}'), 'dd/MM/yyyy']}, ' is after today. The sheet offers only laboratory results after its latest date, so no new result is offered before that day. Check the date.')})

    def after_layout(self, out):
        field = lambda name: {'var': 'row', 'field': name}
        nodes = out['pages'][0]['items']
        for node in walk(nodes):
            if node.get('attributes', {}).get('role') == 'button':
                # An address outside CARLOS, which a package cannot open. It is shown as text.
                del node['attributes'], node['style']
            if re.fullmatch(r'date\d+', node.get('item', '')):
                node.get('attributes', {}).pop('title', None)  # of the first conversion: neither page had it, and Delete does not clear a date that can be typed
            for row in self.ROWS if node.get('tag') == 'tr' else ():
                if any(child.get('item') == f'date{row}' for cell in node['items'] for child in cell['items'] if isinstance(child, dict)):
                    node['styleWhen'] = [{'when': self.offered(row), 'classes': ['laboratory-result']}]
        out['styles'] += [{'select': '.laboratory-result', 'set': {'background-color': 'pink'}}, {'select': '.laboratory-note', 'set': self.NOTE},
                          {'select': '.laboratory-note', 'set': {'display': 'none'}, 'media': 'print'}]
        day = {'format': [field('date'), 'dd/MM/yyyy']}
        some = lambda rows: {'gt': [{'countRows': [rows]}, 0]}
        single = lambda rows, *said, **values: {'kind': 'each', 'from': rows, 'as': 'row', 'items': [self.note(None, *said, **values)]}
        listed = lambda rows: {'kind': 'each', 'from': rows, 'as': 'row', 'items': [{'kind': 'element', 'tag': 'div', 'items': [{'kind': 'value', 'value': {'concat': [day, ': ', field('value')]}}]}]}
        full = {'and': [{'not': {'record': 'isReadOnly'}}, {'eq': [{'count': [{'and': [{'missing': item(f'date{row}')}, {'missing': item(f'inr{row}')}]} for row in self.ROWS]}, 0]}]}
        issue, dated = field('issue'), {'answered': field('date')}
        reason = {'cases': [[{'and': [{'eq': [issue, 'date']}, {'not': dated}]}, 'it has no readable date'], [{'and': [{'eq': [issue, 'date']}, {'gt': [field('date'), {'fact': 'today'}]}]}, 'its date is in the future'],
                            {'map': [issue, self.ISSUES, issue]}]}
        place = next(at for at, node in enumerate(nodes) if any(child.get('item') == 'date1' for child in walk([node])))
        nodes[place:place] = [
            self.note(some(self.pink), 'taken', 'The rows with a pink background are new INR results from the laboratory. They are stored when you save the sheet.'),
            self.note({'and': [some(self.waiting), full]}, 'full', 'The sheet has no free row for these INR results from the laboratory. Start a new sheet with the last row of this one, save it and open it again:', listed(self.waiting)),
            self.note({'and': [some(self.waiting), {'not': full}]}, 'waiting', 'These INR results from the laboratory are not on this sheet:', listed(self.waiting)),
            self.note(some(self.before), 'before', 'The sheet offers only laboratory results after its latest date. These INR results are not on it. Enter them yourself if they are missing:', listed(self.before)),
            single(self.long, 'long', 'The INR result of {day} from the laboratory is longer than the box: {value}. Enter it yourself.', day=day, value=field('value')),
            single(self.doubtful, 'doubtful', 'An INR result from the laboratory{day} (report {report}) is not on the sheet, because {reason}. Look at the laboratory report.',
                   day={'if': [dated, {'concat': [' of ', day]}, '']}, report=field('labId'), reason=reason)]

    def note(self, when, key, words, *more, **values):
        self.screen.messages['laboratory.' + key] = {'en': words}
        said = {'text': 'laboratory.' + key, **({'with': values} if values else {})}
        return {'kind': 'element', 'tag': 'div', 'classes': ['laboratory-note'], **({'when': when} if when else {}), 'items': [{'kind': 'text', 'text': said}, *more]}
