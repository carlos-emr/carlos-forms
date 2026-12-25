#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
The rules of the three laboratory requisitions that came out of the comparison with formlabreq.jsp, formlabreq07.jsp and formlabreq10.jsp.

No text or number of an order may be guessed or lost without a word: whatever a preset, the site or the chart could not give is said on the page.
"""
from forms import Lab, form

NOTICE = {'border': '1px solid #b45f06', 'background-color': '#fff4e5', 'padding': '4px 8px', 'margin': '4px 0'}
CHART_NUMBER = 'Chart No.:'  # encounter.form.labreq.patientChartNo and the colon of the page


def notice(when, *items, tag='div', **style):
    return {'kind': 'element', 'tag': tag, 'style': {**NOTICE, **style}, **({'when': when} if when else {}), 'items': list(items)}


def yes(key):
    return {'eq': [{'item': key}, True]}


def replaced(nodes, key, made):
    """Puts the nodes "made" in the place of the field of a question."""
    for index, node in enumerate(nodes):
        if isinstance(node, dict):
            if node['kind'] == 'field' and node['item'] == key:
                nodes[index:index + 1] = made
                return True
            if replaced(node.get('items', []), key, made):
                return True
    return False


def around(nodes, key, tag):
    """The innermost element with this tag that contains the field of a question."""
    for node in nodes:
        if isinstance(node, dict):
            inside = node.get('items', [])
            inner = around(inside, key, tag)
            if inner is not None:
                return inner
            if node.get('tag') == tag and has_field(inside, key):
                return node
    return None


def has_field(nodes, key):
    return any(isinstance(node, dict) and (node['kind'] == 'field' and node['item'] == key or has_field(node.get('items', []), key)) for node in nodes)


class Requisition(Lab):
    CHECKED = ['checked', "checked='checked'", 'checked="checked"', 'checked=checked']  # the page wrote the value into the tag of the box
    NO_NUMBER = 'Neither you nor the patient\u2019s practitioner has a practitioner number. The order has no number.'
    # A test that the clinician names: box, name, section, and what is asked before the print when one of the two is missing. The paper is the original's.
    BLANK_LINE = ('m_blank', 'm_blankText', 'Microbiology', '\u201c{name}\u201d is written beside a box that is not ticked. The order will show the name without a tick.',
                  'the box beside the empty line is ticked, but no test is named.')
    NAMED = [BLANK_LINE]
    # G43: who pays for a test is a decision of the patient. {test: (name, the words of its two boxes, what is missing without a choice)}
    PAYMENT = {'psa': ('PSA', '\u201cUninsured test\u201d or \u201cInsured test\u201d', ''),
               # its two boxes are the order as well: the paper has no other box for vitamin D
               'vitd': ('vitamin D', '\u201cUninsured\u201d or \u201cInsured\u201d', ' Without a choice vitamin D is not ordered.')}
    BIRTH = {'patientBirthYear': 'yyyy', 'patientBirthMth': 'MM', 'patientBirthDay': 'dd'}

    def setup(self):
        super().setup()
        # The oldest page left clinician and number empty when the patient has no practitioner, without a word.
        self.operations['practitioner']['input'].pop('requireChartProvider', None)
        self.operations['preset'] = {'operation': 'preset.answers@1', 'load': 'open', 'when': {'and': [{'record': 'isNew'}, {'answered': {'parameter': 'labType'}}]},
                                     'input': {'name': {'parameter': 'labType'}}, 'unavailable': 'The preset tests could not be read. Select the required tests by hand.'}

    def details(self):
        told = super().details()
        # COR-02: a saved order has the address of its clinic. Name and province of the clinic as it is today do not belong beside it.
        for name in ('clinicCity', 'clinicName'):
            for part in told[name]:
                if isinstance(part, dict):
                    part['when'] = {'and': [{'record': 'isNew'}, part['when']]} if 'when' in part else {'record': 'isNew'}
        return told

    # ---- presets

    def rules(self, questions):
        super().rules(questions)
        if not self.edition:
            self.presets(questions)
        if 'patientChartNo' in questions:
            # The page posted the number with its caption where the site prints it, otherwise an empty value.
            number = {'fact': 'patient.chartNo'}
            self.prefills['patientChartNo'] = {'item': 'patientChartNo', 'value': {'if': [
                {'and': [{'eq': [{'fact': 'site.setting.lab_req_include_chartno'}, 'true']}, {'answered': number}]}, {'concat': [CHART_NUMBER, number]}, None]}}
        for key, prefill in self.prefills.items():
            if questions[key].get('readOnly') and questions[key].get('maxLength'):
                # A part of a number or code is another number or code.
                prefill['overflow'] = 'blank' if key in {'practitionerNo', 'patientChartNo', 'phoneNumber', 'healthNumber', 'version'} else 'cut'
        self.questions = questions
        self.contradictions = []
        for box, name, section, unticked, unnamed in self.NAMED:
            self.ask(box + '-unticked', {'and': [{'answered': {'item': name}}, {'not': yes(box)}]}, self.said(box + '.unticked', f'{section}: {unticked}', name={'item': name}), name, box)
            self.ask(box + '-unnamed', {'and': [yes(box), {'missing': {'item': name}}]}, self.said(box + '.unnamed', f'{section}: {unnamed}'), name, box)
        if 'psa_insured' in questions:
            ordered = {'or': [yes('psa_total'), yes('psa_free')]}
            self.undeclared = {'and': [ordered, {'not': {'or': [yes('psa_insured'), yes('psa_uninsured')]}}]}
            self.ask('psa-payment', self.undeclared, 'PSA is ordered, but neither \u201cUninsured test\u201d nor \u201cInsured test\u201d is chosen. Print the order without it?',
                     'psa_uninsured', 'psa_insured', 'psa_total', 'psa_free')
        # What contradicts itself on a saved order cannot be corrected here, because the chart gave it. The paper is not refused: the page tells it and asks.
        if 'patientBirthYear' in questions:
            date, part = {'item': 'birthDate'}, lambda key: {'trim': {'item': key}}
            differs = lambda key, pattern: {'and': [{'answered': part(key)}, {'not': {'eq': [{'number': part(key)}, {'number': {'format': [date, pattern]}}]}}]}
            boxes = {'join': ['/', *({'first': [part(key), '\u2013']} for key in self.BIRTH)]}
            self.contradict('birthDate', {'and': [{'answered': date}, {'or': [differs(key, pattern) for key, pattern in self.BIRTH.items()]}]},
                            'This saved order has two dates of birth: {date}, and {boxes} in the boxes of the paper. The boxes are printed as they are, and the other date stands on an additional page. '
                            'Compare them with the chart.', *self.BIRTH, date={'format': [date, 'yyyy/MM/dd']}, boxes=boxes)
            # Parts without the date beside them. A missing part is taken as one that allows every other part: a leap year, a month of 31 days.
            year, month, day = ({'if': [{'answered': part(key)}, {'number': part(key)}, usual]} for key, usual in zip(self.BIRTH, (2000, 1, 1)))
            self.contradict('birthParts', {'and': [{'missing': date}, {'or': [{'missing': {'date': [year, month, day]}}, {'lt': [year, 1000]}]}]},
                            'This saved order has a date of birth that is not in the calendar: {boxes}. The boxes are printed as they are. Compare it with the chart.', *self.BIRTH, boxes=boxes)
        if 'male' in questions:
            sex, both = {'item': 'sex'}, {'and': [yes('female'), yes('male')]}
            self.contradict('sex-both', both, 'This saved order has a tick at F and a tick at M. The paper has both. Compare them with the chart.', 'female', 'male')
            for key, letter in (('female', 'F'), ('male', 'M')):  # the original ticked male for everything that is not F
                self.contradict('sex-' + key, {'and': [{'answered': sex}, yes(key), {'not': both}, {'not': {'startsWith': [{'lower': sex}, letter.lower()]}}]},
                                f'This saved order has the tick at {letter}, although the sex is {{sex}}. The paper has this tick. Compare it with the chart.', key, sex=sex)
                # Nothing contradicts this tick, so the print does not ask.
                self.contradictions.append({'kind': 'text', 'when': {'and': [{'missing': sex}, yes(key), {'not': both}]}, 'text': self.said(
                    'contradiction.sex-only-' + key, f'This saved order has the tick at {letter}, but no sex is recorded with it, so the tick cannot be verified. The paper has it. Compare it with the chart.')})

    def ask(self, name, wrong, message, *items):
        self.checks.append({'id': name, 'items': list(items), 'valid': {'not': wrong}, 'severity': 'confirm', 'on': ['print'], 'scope': 'always', 'message': message})

    def contradict(self, name, wrong, words, *items, **values):
        said = self.said('contradiction.' + name, words, **values)
        self.contradictions.append({'kind': 'text', 'text': said, 'when': wrong})
        self.ask(name, wrong, said, *items)

    def presets(self, questions):
        """
        Entries of formLabReqPreSet, as the page used them: the last word for a new order, and a box is ticked only by a value that the
        browser reads as "checked". A value that cannot be used is told by the notices of the page.
        """
        self.payment = [test for test in self.PAYMENT if test + '_insured' in questions]
        self.paid = [test + end for test in self.payment for end in ('_uninsured', '_insured')]
        self.preset = [key for key, question in questions.items() if not question.get('readOnly') and key not in ('letterhead', *self.paid) and question['type'] in ('boolean', 'string', 'text')]
        entry = lambda *keys: {'each': [{'where': [{'result': 'preset'}, {'in': [{'var': 'row', 'field': 'question'}, list(keys)]}]}, {'var': 'row', 'field': 'value'}]}
        lines = [key for key in self.preset if key.startswith('o_otherTests')]
        for key in self.preset:
            value, usual = {'at': [entry(key), 0]}, self.prefills.get(key, {}).get('value')
            if questions[key]['type'] == 'boolean':
                value = {'if': [{'in': [{'lower': value}, self.CHECKED]}, True, None]}
            elif key in lines[1:]:
                # "Ibs" names one culture twice. A test is ordered once.
                value = {'if': [{'in': [value, entry(*lines[:lines.index(key)])]}, None, value]}
            self.prefills[key] = {'item': key, 'value': {'first': [value, usual]} if usual else value}

    def print_command(self, screen, selection=None):
        """FrmAction saved with every "printall", so an order that was only opened from a preset could be printed at once. A saved order without a change gets no copy of itself."""
        paper = {'do': 'print', 'report': 'print'}
        return self.action('printForm', {**paper, 'save': 'changed', 'when': {'not': {'record': 'isNew'}}}, {**paper, 'save': 'always', 'when': {'record': 'isNew'}}, readOnly=True)

    def said(self, key, words, **values):
        """A sentence of the package with values in it."""
        self.screen.messages[key] = {'en': words}
        return {'text': key, **({'with': values} if values else {})}

    def wants_payment(self, test):
        """The preset names a payment for this test, and the clinician has not chosen one yet."""
        row = lambda field: {'var': 'row', 'field': field}
        boxes = [test + '_uninsured', test + '_insured']
        named = {'where': [{'result': 'preset'}, {'and': [{'in': [row('question'), boxes]}, {'or': [{'eq': [row('issue'), 'conflict']}, {'and': [{'answered': row('value')}, {'not': {'eq': [row('checked'), False]}}]}]}]}]}
        return {'and': [{'record': 'isNew'}, {'gt': [{'countRows': [named]}, 0]}, *({'not': yes(box)} for box in boxes)]}

    def preset_notices(self, controls):
        row = lambda field: {'var': 'row', 'field': field}
        asked = {'parameter': 'labType'}
        name = {'map': [row('question'), {key: controls.get(key, {}).get('label') or self.questions[key]['text'] for key in self.preset}, row('question')]}
        ticks = [key for key in self.preset if self.questions[key]['type'] == 'boolean']
        known = {'in': [row('question'), self.preset]}
        unclear = {'and': [{'in': [row('question'), ticks]}, {'answered': row('value')}, {'not': {'in': [{'lower': row('value')}, self.CHECKED]}}, {'not': {'eq': [row('checked'), False]}}]}
        strange = {'where': [{'result': 'preset'}, {'not': {'in': [row('question'), self.preset + self.paid]}}]}
        text = lambda key, words, **values: {'kind': 'text', 'text': self.said('preset.' + key, words, name=asked, **values)}
        each = lambda condition, *said, **values: {'kind': 'each', 'from': {'where': [{'result': 'preset'}, condition]}, 'as': 'row', 'items': [
            {'kind': 'element', 'tag': 'div', 'style': NOTICE, 'items': [text(*said, **values)]}]}
        paid = [notice(self.wants_payment(test), text('payment.' + test, f'The preset \u201c{{name}}\u201d has an entry about who pays for {title}. It was not used, because this is a decision of the patient. '
                                                              f'Choose {boxes} yourself.{missing}')) for test, (title, boxes, missing) in self.PAYMENT.items() if test in self.payment]
        return [*paid,
            notice({'and': [{'record': 'isNew'}, {'answered': asked}, {'eq': [{'countRows': [{'result': 'preset'}]}, 0]}]},
                   text('unknown', 'The clinic keeps no preset with the name \u201c{name}\u201d. The order starts without tests.')),
            each({'and': [known, {'eq': [row('issue'), 'conflict']}]}, 'conflict', 'The preset \u201c{name}\u201d has different entries for \u201c{question}\u201d: {values}. None of them was filled in. '
                 'Enter what you want to order.', question=name, values={'join': [' / ', row('values')]}),
            each(unclear, 'unclear', 'The preset \u201c{name}\u201d has the entry \u201c{value}\u201d for \u201c{question}\u201d, which is not a tick. The box was not ticked. Tick it if you want to order it.',
                 question=name, value=row('value')),
            notice({'gt': [{'countRows': [strange]}, 0]}, text('strange', 'The preset \u201c{name}\u201d has entries that this form cannot take. They were not used: {questions}.',
                                                              questions={'join': [', ', {'each': [strange, row('question')]}]}))]

    # ---- page

    def after_layout(self, out):
        warned = lambda field, code: {'eq': [{'result': 'practitioner', 'field': field}, code]}
        first = out['pages'][0]['items']
        first[:0] = [
            notice(warned('siteWarning', 'siteSettingIncomplete'), 'The settings of this site name only one of the two, the clinician or the number, for requisitions (lab_req_provider, lab_req_billing_no). '
                   'Neither of them was used.'),
            notice(warned('warning', 'chartProviderNumber'), 'You have no practitioner number. The order is in the name of the patient\u2019s practitioner.'),
            notice(warned('warning', 'noNumber'), self.NO_NUMBER), *self.preset_notices(out['controls'])]
        if 'patientChartNo' in self.questions:
            self.chart_number(out)
        for test in self.payment:
            wrong = [notice({'and': [yes(test + '_insured'), yes(test + '_uninsured')]}, 'Choose only one. The order cannot be printed with both.', tag='span', display='block')]
            if test == 'psa':
                # A preset that names a payment has said it already.
                wrong.insert(0, notice({'and': [self.undeclared, {'not': self.wants_payment(test)}]}, 'Choose one: PSA is ordered without \u201cUninsured test\u201d or \u201cInsured test\u201d.', tag='span', display='block'))
            around(first, test + '_insured', 'td')['items'] += wrong
        if 'patientBirthYear' in self.questions:
            self.chart_notices(first)

    def chart_notices(self, items):
        """
        Contradictions of a saved order, and what the two boxes of the paper cannot say (COR-22). Sex and date of birth come from the chart, and
        nobody can type them here. Their cells are 70 and 80 pixels wide: the sentences get a row of their own right under them.
        """
        told = [notice(one['when'], {'kind': 'text', 'text': one['text']}) for one in self.contradictions]
        if 'male' in self.questions:
            sex = {'item': 'sex'}
            told.append(notice({'and': [{'answered': sex}, {'not': {'or': [yes('female'), yes('male')]}}]},
                               {'kind': 'text', 'text': self.said('sex.none', 'The paper has boxes only for F and M. Nothing is ticked for {sex}.', sex=sex)}))
        table = around(items, 'birthDate', 'tbody')['items']
        row = next(index for index, one in enumerate(table) if isinstance(one, dict) and has_field([one], 'birthDate'))
        table[row + 1:row + 1] = [{'kind': 'element', 'tag': 'tr', 'when': one.pop('when'), 'items': [{'kind': 'element', 'tag': 'td', 'attributes': {'colspan': '4'}, 'items': [one]}]} for one in told]

    def chart_number(self, out):
        """The page always showed the number of a new order and took the caption out of a stored one."""
        stored = {'item': 'patientChartNo'}
        shown = {'if': [{'record': 'isNew'}, {'fact': 'patient.chartNo'}, {'replace': [stored, CHART_NUMBER, '']}]}
        replaced(out['pages'][0]['items'], 'patientChartNo', [{'kind': 'value', 'value': shown}])
        self.aside(out, 'patientChartNo', 'Chart number as saved')

    @staticmethod
    def aside(out, key, label):
        """The stored text of something that the page shows in other words. It is listed with the details of the record."""
        out['controls'][key] = {'control': 'hidden', 'label': label, 'group': 'details'}
        out['pages'][0]['items'].append({'kind': 'field', 'item': key})

    # ---- addresses

    def registration(self, out):
        super().registration(out)
        # Presets are entries of the clinic's own table. The page looked up whatever name the address had.
        out['parameters'] = {'labType': {'type': 'text', 'maxLength': 255}}
        # LabReqReport.jsp opened an order without its Save buttons.
        paths = out['aliases']['paths']
        paths.insert(len(paths) - 1, {'path': paths[-1]['path'], 'query': {'readOnly': 'true'}, 'view': 'print'})


@form('lab-req-2010')
class Requisition2010(Requisition):
    NO_NUMBER = 'Neither you nor the patient\u2019s practitioner has a practitioner number. The order names no clinician and has no number.'

    def setup(self):
        super().setup()
        self.operations['letterheads'] = {'operation': 'directory.letterhead@1', 'load': 'open', 'unavailable': 'The list of letterheads could not be read. The order keeps the address that it shows.'}

    def rules(self, questions):
        super().rules(questions)
        letter = lambda field: {'var': 'letter', 'field': field}
        cut = lambda key, value: {'item': key, 'value': {'slice': [value, 0, questions[key]['maxLength']]}}
        # switchProvider: the clinic with its name, a provider or a program without one. Only when the clinician chooses (COR-02).
        # COR-54: a blank between city and province.
        self.commands['chooseLetterhead'] = {'steps': [
            {'do': 'choose', 'title': 'Letterhead', 'from': {'result': 'letterheads'}, 'label': {'var': 'row', 'field': 'name'}, 'as': 'letter'},
            {'do': 'assign', 'assign': [
                {'item': 'letterhead', 'value': letter('code')}, cut('clinicName', {'if': [{'eq': [letter('kind'), 'clinic']}, letter('name'), None]}), cut('clinicAddress', letter('address')),
                cut('clinicCity', {'join': [' ', letter('city'), letter('province')]}), cut('clinicPC', letter('postal'))]}]}

    def after_layout(self, out):
        super().after_layout(out)
        code = {'item': 'letterhead'}
        named = {'at': [{'each': [{'where': [{'result': 'letterheads'}, {'eq': [{'var': 'row', 'field': 'code'}, code]}]}, {'var': 'row', 'field': 'name'}]}, 0]}
        # The name that the clinic has today would stand above the address of a saved order.
        clinic = {'first': [{'item': 'clinicName'}, 'Clinic']}
        shown = {'if': [{'or': [{'missing': code}, {'eq': [code, '-1']}]}, clinic, {'first': [named, code]}]}
        replaced(out['pages'][0]['items'], 'letterhead', [
            {'kind': 'element', 'tag': 'span', 'style': {'margin-left': '8px'}, 'items': ['Letterhead: ', {'kind': 'value', 'value': shown}, ' ']},
            {'kind': 'button', 'command': 'chooseLetterhead', 'label': 'Change letterhead'}])
        self.aside(out, 'letterhead', 'Letterhead (number of the provider or program, -1 for the clinic)')


@form('lab-req-2007')
class Requisition2007(Requisition):
    pass


@form('lab-req')
class RequisitionOldest(Requisition):
    # The original printed neither the tick nor the name. COR-45: a test with both is printed.
    NAMED = [(f'{key}_otherC', f'{key}_other', section, '\u201c{name}\u201d is written beside \u201cOther test\u201d, but its box is not ticked. It will not be on the order.',
              '\u201cOther test\u201d is ticked, but no test is named.') for key, section in (('h', 'Hematology'), ('i', 'Immunology'))]
