#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Two forms whose save reaches beyond the form: the Rh immune globulin record (formRhImmuneGlobulin.jsp) and the physician's report to WorkSafeBC (formwcb.jsp)."""
import re

from behaviour import Behaviour
from forms import form
from package import LANGUAGES
from translate import resources
from visits import notice


def element(tag, *items, **more):
    return {'kind': 'element', 'tag': tag, **more, 'items': list(items)}


def value(expression, **more):
    return {'kind': 'value', 'value': expression, **more}


def row(field, name='row'):
    return {'var': name, 'field': field}


def words(node):
    return ''.join(item if isinstance(item, str) else words(item) for item in node.get('items', []))


@form('rh-immune-globulin')
class RhImmuneGlobulin(Behaviour):
    """
    The form belongs to a pregnancy on the Rh work list, an "episode" of the type RH. The work list names it in its link. Opened from the chart, the only open one is taken.
    With several open ones none is chosen (COR-111). The effects of the original are in FrmFormRHPreventionAction 118-158.
    """
    DATE_FORMAT = 'yyyy-MM-dd'
    NAMES = {'1': 'No Appt made', '2': 'Appt Booked', '3': 'Injection 28', '4': 'Requires Another Injection', '5': 'Missed Appt', 'C': 'Closed'}
    NUMBER = 'workflowId'
    UNSET = 'Not Set'  # the first entry of the lists had no value of its own, so its words were stored, cut to three or four characters
    LISTS = ('motherABO', 'motherRHtype', 'motherAntibodies', 'fatherABO', 'fatherRHtype')
    OPEN, INJECTIONS = {'result': 'pregnancies'}, {'result': 'injections'}
    PREGNANCY, STATE, DUE = {'derived': 'pregnancy'}, {'derived': 'pregnancyState'}, {'derived': 'pregnancyDue'}
    NONE = {'eq': [{'countRows': [{'result': 'pregnancies'}]}, 0]}

    def setup(self):
        # The window "Add Injection" and its list are no pages of this record.
        self.asides = {2: 'Add Rh Injection', 3: 'Rh Immune Globulin'}
        for page in self.layout.questionnaire['item']:
            for item in page.get('item', []):
                if item['linkId'] in self.LISTS:
                    item['answerOption'] = [option for option in item['answerOption'] if option['valueCoding']['code'] != self.UNSET]
                    self.fields[item['linkId']]['options'] = [['', self.UNSET], *(option for option in self.fields[item['linkId']]['options'] if option[0] != self.UNSET)]

    def exclusive(self, questions):
        """The boxes Yes and No were independent of each other on this page."""

    def asks(self):
        """This page saved without a question."""

    def printed_columns(self, screen, look):
        super().printed_columns(screen, look)
        # A hidden field of the page. The record is found by it, from the work list and for the list of injections.
        self.extra[self.NUMBER] = (1, {'id': self.NUMBER, 'type': 'decimal', 'text': 'Number of the pregnancy on the Rh work list', 'readOnly': True})
        screen.placed[self.NUMBER] = 1
        screen.controls[self.NUMBER] = look['controls'][self.NUMBER] = {'control': 'hidden', 'group': 'details'}
        look['pages'][0]['items'].append({'kind': 'field', 'item': self.NUMBER})

    @staticmethod
    def weeks(due, day):
        """COR-10: whole weeks since the first day of a pregnancy of 280 days. Before that day, and without a date, nobody knows them."""
        days = {'days': [{'addDays': [due, -280]}, day]}
        return value({'if': [{'ge': [days, 0]}, {'text': {'idiv': [days, 7]}}, None]}, empty='Unknown')

    # ---- rules

    def rules(self, questions):
        super().rules(questions)
        named, stored = {'parameter': 'workflowId'}, {'stored': 'workflowId'}
        self.operations['pregnancies'] = {'operation': 'episode.list@1', 'load': 'open', 'input': {'type': 'RH'},
                                          'unavailable': 'The Rh work list could not be read. The form can be saved, but the pregnancy on the work list is not changed.'}
        wanted = {'if': [{'answered': named}, named, {'if': [{'eq': [{'countRows': [self.OPEN]}, 1]}, {'at': [{'each': [self.OPEN, row('id')]}, 0]}, None]}]}
        self.derived['pregnancy'] = {'type': 'text', 'value': {'at': [{'each': [{'where': [self.OPEN, {'eq': [row('id'), wanted]}]}, row('id')]}, 0]}}
        for name, field, kind in (('pregnancyState', 'state', 'text'), ('pregnancyDue', 'dueDate', 'date')):
            self.derived[name] = {'type': kind, 'value': {'at': [{'each': [{'where': [self.OPEN, {'eq': [row('id'), self.PREGNANCY]}]}, row(field)]}, 0]}}
        self.derived['dueDateChanged'] = {'type': 'boolean', 'value': {'not': {'or': [
            {'eq': [{'item': 'edd'}, {'stored': 'edd'}]}, {'and': [{'missing': {'item': 'edd'}}, {'missing': {'stored': 'edd'}}]}]}}}
        # JSP 547-572: the injections of this pregnancy, or of the closed one that the record belongs to. Older records say -1 for none.
        self.derived['injectionsOf'] = {'type': 'text', 'value': {'first': [self.PREGNANCY, {'if': [{'gt': [stored, 0]}, {'text': stored}, None]}]}}
        self.screen.messages['injections.unreadable'] = {language: resources('carlos', language)['prevention.unreadable.injections'] for language in LANGUAGES}
        self.operations['injections'] = {'operation': 'prevention.list@1', 'load': 'open', 'when': {'answered': {'derived': 'injectionsOf'}},
                                         'input': {'types': ['RH'], 'withExtension': 'workflowId', 'extensionValue': {'derived': 'injectionsOf'}, 'order': 'oldest'},
                                         'unavailable': {'text': 'injections.unreadable'}}
        self.operations['deleteInjection'] = {'operation': 'prevention.retire@1', 'load': 'demand', 'unavailable': 'The injection was not deleted.',
                                              'input': {'types': ['RH'], 'withExtension': 'workflowId', 'episodeType': 'RH', 'extensionValue': self.PREGNANCY}}
        self.operations['colleagues'] = {'operation': 'directory.provider@1', 'load': 'open', 'input': {},
                                         'unavailable': 'The provider directory could not be read. Choose Other and enter the provider name.'}
        self.operations['addInjection'] = {'operation': 'prevention.append@1', 'load': 'demand', 'unavailable': 'The injection was not saved.',
                                           'input': {'type': 'RH', 'unlisted': True, 'withExtension': 'workflowId', 'episodeType': 'RH', 'extension.workflowId': self.PREGNANCY}}
        self.action('saveRecord', {'do': 'submit', 'submission': 'save'}, {'do': 'invoke', 'operation': 'pregnancies'},
                    {'do': 'invoke', 'when': {'answered': {'derived': 'injectionsOf'}}, 'operation': 'injections'})
        self.commands['deleteInjection'] = {'arguments': {'injection': 'text'}, 'steps': [
            {'do': 'confirm', 'message': 'Delete this injection from the chart?'},
            {'do': 'invoke', 'operation': 'deleteInjection', 'input': {'id': {'var': 'injection'}}}, {'do': 'invoke', 'operation': 'injections'}]}
        self.add_injection_command()
        self.from_chart()
        self.belongs(stored)
        self.effect_of_save()

    REASONS = (
        ('Antepartum', 'reason.antepartum'),
        ('Amniocentesis', 'amniocentesis'),
        ('Ectopic pregnancy', 'reason.ectopicPregnancy'),
        ('Antenatal bleeding (threatened abortion)', 'antenatalBleeding'),
        ('Spontaneous abortion', 'reason.spontaneousAbortion'),
        ('Therapeutic abortion', 'reason.therapeuticAbortion'),
        ('Platelet transfusion', 'reason.plateletTransfusion'),
        ('Postpartum', 'postpartum'),
        ('Other', 'reason.other'),
    )

    def add_injection_command(self):
        """addRhInjection.jsp: enter and save an Rh immune globulin injection as a prevention of the open pregnancy."""
        msg = lambda key: {'text': self.screen.message('form.addRhInjection.' + key)}
        entry = lambda field: {'var': 'injection', 'field': field}
        given = {'eq': [entry('status'), 'given']}
        self.commands['addInjection'] = {'steps': [
            {
                'do': 'enter',
                'title': msg('title'),
                'as': 'injection',
                'sections': [
                    {
                        'title': msg('legend'),
                        'fields': [
                            {'id': 'status', 'label': msg('legend'), 'type': 'choice', 'control': 'radio', 'value': 'given', 'required': True,
                             'options': [{'label': msg('completed'), 'value': 'given'}, {'label': msg('refused'), 'value': 'refused'}]},
                            {'id': 'date', 'label': msg('date'), 'type': 'date', 'value': {'fact': 'today'}, 'required': True},
                            {'id': 'provider', 'label': msg('provider'), 'type': 'choice', 'required': True, 'value': {'fact': 'provider.number'},
                             'from': {'rows': {'result': 'colleagues'}, 'label': row('formattedName'), 'value': row('number')},
                             'options': [{'label': msg('reason.other'), 'value': '-1'}]},
                            {'id': 'providerName', 'label': msg('provider'), 'type': 'text', 'maxLength': 100, 'required': True,
                             'when': {'eq': [entry('provider'), '-1']}},
                        ],
                    },
                    {
                        'title': msg('result'),
                        'fields': [
                            {'id': 'location', 'label': msg('hospitalClinic'), 'type': 'text', 'maxLength': 255, 'when': given},
                            {'id': 'route', 'label': msg('route'), 'type': 'text', 'maxLength': 100, 'when': given},
                            {'id': 'lot', 'label': msg('lotNo'), 'type': 'text', 'maxLength': 100, 'when': given},
                            {'id': 'product', 'label': msg('product'), 'type': 'text', 'maxLength': 100, 'when': given},
                            {'id': 'manufacture', 'label': msg('manufacture'), 'type': 'text', 'maxLength': 100, 'when': given},
                            {'id': 'dosage', 'label': msg('dosage'), 'type': 'text', 'maxLength': 50, 'unit': msg('unitsMcg'), 'when': given},
                        ],
                    },
                    {
                        'title': msg('reasonLegend'),
                        'fields': [
                            {'id': 'reason', 'label': msg('reasonLegend'), 'type': 'choice', 'control': 'radio', 'value': 'Antepartum', 'when': given,
                             'options': [{'label': msg(key), 'value': code} for code, key in self.REASONS]},
                            {'id': 'reasonOther', 'label': msg('reason.other'), 'type': 'text', 'maxLength': 255, 'required': True,
                             'when': {'and': [given, {'eq': [entry('reason'), 'Other']}]}},
                        ],
                    },
                ],
                'accept': msg('saveInjection'),
                'operation': 'addInjection',
                'input': {
                    'status': entry('status'),
                    'date': entry('date'),
                    'provider': entry('provider'),
                    'extension.providerName': {'if': [{'eq': [entry('provider'), '-1']}, entry('providerName'), None]},
                    'extension.location': {'if': [given, entry('location'), None]},
                    'extension.route': {'if': [given, entry('route'), None]},
                    'extension.lot': {'if': [given, entry('lot'), None]},
                    'extension.product': {'if': [given, entry('product'), None]},
                    'extension.manufacture': {'if': [given, entry('manufacture'), None]},
                    'extension.dosage': {'if': [given, entry('dosage'), None]},
                    'extension.reason': {'if': [given, {'if': [{'eq': [entry('reason'), 'Other']}, entry('reasonOther'), entry('reason')]}, None]},
                },
            },
            {'do': 'invoke', 'operation': 'injections'},
        ]}

    def from_chart(self):
        """FrmRhImmuneGlobulinRecord 45-108. The birth date is a complete date or nothing, and never stops a save."""
        for key, fact in {'dob': 'birthDate', 'motherSurname': 'lastName', 'motherFirstname': 'firstName', 'motherHIN': 'hin', 'motherVC': 'hinVersion', 'motherAddress': 'address',
                          'motherCity': 'city', 'motherProvince': 'province', 'motherPostalCode': 'postal'}.items():
            self.prefills[key] = {'item': key, 'value': {'fact': 'patient.' + fact}}
        # Lines 90-103: the last measurement, by the day it was taken. The page compared it with the choices without regard to case.
        for key, name, kind, codes in (('motherABO', 'bloodGroup', 'BLDT', {'a': 'A', 'b': 'B', 'o': 'o', 'ab': 'AB'}), ('motherRHtype', 'rhFactor', 'RHT', {'n': 'N', 'p': 'P'})):
            self.operations[name] = {'operation': 'measurement.latest@1', 'load': 'open', 'when': {'record': 'isNew'}, 'input': {'types': [kind], 'instructions': ['unitless'], 'by': 'observed'},
                                     'unavailable': 'The blood group and the Rh factor could not be read from the measurements of the chart.'}
            self.prefills[key] = {'item': key, 'value': {'map': [{'lower': {'trim': {'result': name, 'field': 'value'}}}, codes]}}

    def belongs(self, stored):
        """
        The state and the number of the pregnancy, which the record keeps. Without a pregnancy the page of OSCAR 19 had no state and stored none.
        So no later save can bring a pregnancy to a state that belonged to another one.
        """
        number = {'number': self.PREGNANCY}
        self.prefills.update(state={'item': 'state', 'value': self.STATE}, workflowId={'item': self.NUMBER, 'value': number})
        self.live += [{'item': 'state', 'value': self.STATE}, {'item': self.NUMBER, 'value': {'first': [number, stored]}}]
        # A pregnancy that the save has just opened is known only afterwards.
        self.calculations += [{'item': self.NUMBER, 'value': number, 'missing': 'keep'}, {'item': 'state', 'value': self.STATE, 'override': 'allowed', 'missing': 'keep'}]

    def effect_of_save(self):
        self.lifecycle.update(saveWhen='always')
        on, states = ['save', 'saveExit'], list(self.NAMES)
        advance = lambda name, when, **given: self.effects.append({'id': name, 'operation': 'episode.advance@1', 'on': on, 'when': when, 'input': {'type': 'RH', 'states': states, **given}})
        mine, changed = {'answered': self.PREGNANCY}, {'derived': 'dueDateChanged'}
        state = {'first': [{'item': 'state'}, self.STATE]}
        advance('openPregnancy', self.NONE, state='1', dueDate={'item': 'edd'})
        advance('keepDueDate', {'and': [mine, {'not': changed}]}, id=self.PREGNANCY, state=state)
        # Decided: another form of this pregnancy may hold an older date, so only a date that was changed here goes to the work list.
        advance('changeDueDate', {'and': [mine, changed]}, id=self.PREGNANCY, state=state, dueDate={'item': 'edd'}, setsDueDate=True)
        self.checks.append({'id': 'severalPregnancies', 'valid': {'or': [mine, self.NONE]}, 'severity': 'confirm', 'on': ['save'], 'scope': 'always',
                            'message': 'The form is saved, but the Rh work list is not changed, because this form is not tied to one of the open pregnancies. '
                                       'To change the work list, open the form from the Rh work list. Save only the form?'})

    # ---- page

    def special_button(self, screen, node, paper, source):
        """The calendars beside the three dates."""
        return self.special_icon(screen, node, paper, source) if 'event-calendar' in node.get('classes', []) else None

    def special_control(self, screen, node, paper, source):
        """Save and Add Injection, at the end of the page: after_layout."""
        return []

    def after_layout(self, out):
        sheet = out['pages'][0]['items'][0]
        frame = next(node for node in sheet['items'] if node.get('tag') == 'fieldset' and words(node).startswith('Current Pregnancy'))
        legend, at = frame['items'][0], next(at for at, node in enumerate(frame['items']) if isinstance(node, dict) and node.get('for') == 'state')
        mine = {'answered': self.PREGNANCY}
        day = lambda expression: {'format': [expression, 'yyyy-MM-dd']}
        said = lambda label, content: element('span', label, content, when=mine)
        due = {'item': 'edd'}
        frame['items'] = [
            legend,
            said('EDD: ', value(day(self.DUE))), said('Current State:', value({'map': [self.STATE, self.NAMES, self.STATE]})),
            said('Weeks: ', self.weeks(self.DUE, {'fact': 'today'})),
            element('span', 'No Current Pregnancy', when=self.NONE), element('br'),
            element('span', *frame['items'][at:], when=mine, style={'margin-right': '0'}),
            notice(self.NONE, 'No pregnancy of this patient is open on the Rh work list. Saving this form opens a new one there, with the EDD of this form. ',
                   element('span', 'The EDD of this form, ', value(day(due)), ', has passed and will be used.', when={'lt': [due, {'fact': 'today'}]}, style={'margin-right': '0'})),
            notice({'not': {'or': [mine, self.NONE]}}, 'This form is not tied to one of the open pregnancies of this patient, so a save does not change the Rh work list. Open the form from the Rh work list. Open pregnancies:',
                   element('ul', {'kind': 'each', 'from': self.OPEN, 'as': 'pregnancy', 'items': [
                       element('li', 'EDD: ', value(day(row('dueDate', 'pregnancy')), empty='Unknown'), ', ', value({'map': [row('state', 'pregnancy'), self.NAMES, row('state', 'pregnancy')]}))]})),
            notice({'and': [{'not': {'record': 'isNew'}}, mine, {'not': {'eq': [{'item': 'workflowId'}, {'stored': 'workflowId'}]}}]},
                   'The Rh work list does not open this form yet. Save it once more.')]
        self.measured(sheet)
        sheet['items'][-1:] = [{'kind': 'button', 'command': 'saveRecord', 'label': 'Save'},
                               {'kind': 'button', 'command': 'addInjection', 'label': {'text': self.screen.message('form.addRhInjection.title')}, 'when': mine},
                               element('div', self.injection(mine))]

    def measured(self, sheet):
        """A last measurement that is none of the choices was dropped without a word."""
        frame = next(node for node in sheet['items'] if node.get('tag') == 'fieldset' and words(node).startswith("Mother's Information"))
        found = lambda name, field='value': {'result': name, 'field': field}
        for key, name, called in (('motherABO', 'bloodGroup', 'blood group'), ('motherRHtype', 'rhFactor', 'Rh factor')):
            frame['items'].append(notice({'and': [{'record': 'isNew'}, {'answered': found(name)}, {'missing': {'item': key}}]}, f'The last {called} in the measurements of the chart is "', value(found(name)), '" (',
                                         value({'format': [found(name, 'date'), 'yyyy-MM-dd']}, empty='without a date'), '). It is none of the choices here. Choose it yourself.'))

    def injection(self, mine):
        """RhInjectionDisplay.jsp."""
        text = lambda name: {'kind': 'text', 'text': {'text': self.screen.message('form.rhInjectionDisplay.' + name)}}
        of = lambda field: row(field, 'injection')
        given = lambda name, field: [text(name), ' ', value(of(field)), ' ']
        same = lambda field: {'or': [{'eq': [row(field), of(field)]}, {'and': [{'missing': row(field)}, {'missing': of(field)}]}]}
        earlier = {'or': [{'lt': [row('date'), of('date')]}, {'and': [{'answered': row('date')}, {'missing': of('date')}]}, {'and': [same('date'), {'le': [{'number': row('id')}, {'number': of('id')}]}]}]}
        delete = {'kind': 'button', 'command': {'name': 'deleteInjection', 'with': {'injection': of('id')}}, 'label': text('delete')['text'], 'appearance': 'link', 'when': mine}
        refused, gap = {'eq': [of('status'), 'refused']}, '\u00a0 \u00a0 \u00a0 '
        due = {'if': [mine, self.DUE, {'stored': 'edd'}]}
        return {'kind': 'each', 'from': self.INJECTIONS, 'as': 'injection', 'items': [element(
            'fieldset',
            element('legend', text('legendTitle'), ' ', value({'text': {'countRows': [self.INJECTIONS, earlier]}}), gap, text('date'), ' ', value(of('dateText')), gap, text('weeks'), ' ', self.weeks(due, of('date'))),
            element('div', text('refused'), ' ', delete, when=refused),
            element('div', text('given'), ' ', *given('by', 'provider'), *given('location', 'extension.location'), *given('lotNumber', 'extension.lot'), *given('productNumber', 'extension.product'),
                    *given('dosage', 'extension.dosage'), delete, element('br'), text('reason'), ' ', value(of('extension.reason')), when={'not': refused}))]}

    # ---- companion files

    def storage(self, out):
        for key in ('state', *self.LISTS):
            out['fields'][key]['unset'] = 'null'  # no pregnancy, so no state; and the words "Not Set" of an untouched list are no answer

    def registration(self, out):
        """RHWorkFlow.getLink: the work list names the pregnancy."""
        out['parameters'] = {'workflowId': {'type': 'text', 'maxLength': 9}}


DIGITS = '0123456789'
ASCII = '\r\n' + ''.join(map(chr, range(32, 127)))
# What usually comes with a pasted text. The message names these; any other foreign character is refused without its name.
FOREIGN = '\u2018\u2019\u201c\u201d\u2013\u2014\u2026\u2022\u00b0\u00b1\u00bd\u00bc\u00b5\u00d7\u2264\u2265\u2192\u00e0\u00e2\u00e7\u00e8\u00e9\u00ea\u00eb\u00ee\u00ef\u00f4\u00f9\u00fb\u00c0\u00c7\u00c8\u00c9\u00ca\t\u00a0'
CALLED = {'\t': 'a tabulator', '\u00a0': 'a protected blank'}


@form('bc-wcb')
class WorkSafeReport(Behaviour):
    """
    The physician's report to WorkSafeBC. Every save of the original added one row to the table wcb and nothing else (WCBAction2 63-82), so the row is the record.
    A saved report is only read. Bills are made on the billing page, which the clinician opens with the button.
    """
    DATE_FORMAT = 'yyyy-MM-dd'
    CODES = {'w_reporttype': 'FC', 'w_rphysician': 'YN', 'w_duration': '129', 'w_work': 'YN', 'w_capability': 'YN', 'w_estimate': '01239', 'w_rehab': 'YN', 'w_rehabtype': 'CO',
             'w_wcbadvisor': 'YN', 'w_tofollow': 'YN'}
    CHOSEN = {'w_reporttype': 'F', 'w_rphysician': 'Y', 'w_duration': '1', 'w_work': 'Y', 'w_capability': 'Y', 'w_estimate': '0', 'w_rehab': 'N', 'w_tofollow': 'N', 'w_wcbadvisor': 'N'}  # WCBForm 80-103, Q-48
    PICKED = ('w_servicedate', 'w_doi', 'w_workdate', 'w_estimatedate')  # read-only boxes with a calendar
    BELONGS = {'w_duration': ('w_rphysician', 'Y'), 'w_workdate': ('w_work', 'Y'), 'w_capreason': ('w_capability', 'N'), 'w_rehabtype': ('w_rehab', 'Y')}
    SENT = {'w_problem': 'Prior/Other Problems', 'w_diagnosis': 'Diagnosis', 'w_clinicinfo': 'Clinical Information', 'w_capreason': 'Restrictions'}
    FEES = (('19937', 'WCB FIRST TELEPLAN E-FORM REPORT OF INJURY'), ('19938', "WCB TELEPLAN E-FORM REC'D WITHIN 6-7 DAYS"), ('19939', "WCB TELEPLAN E-FORM 8 REC'D WITHIN 10 DAYS OF FAX"),
            ('19940', "WCB TELEPLAN E-FORM 11 REC'D WITHIN 5 DAYS OF SERV"), ('19941', "WCB TELEPLAN E-FORM 11 REC'D WITHIN 6-7 DAYS"), ('19943', 'WCB E-FORM 8 RESUBMISSION, NO CHARGE'),
            ('19944', 'WCB E-FORM 11 SUBMISSION'))
    # Words of the answers in the order of the codes. The words of the page stay as they are.
    ANSWERS = {'w_reporttype': ("Physician's First Report", "The worker's condition or treatment has changed"), 'w_duration': ('0-6 months', '7-12 months', '> 12 months'),
               'w_estimate': ('At Work', '1-6 days', '7-13 days', '14-20 days', '> 20 days'), 'w_rehabtype': ('WCP', 'Other')}  # "> 20 days": COR-67
    # The four search windows: words of the question, code system, boxes.
    SEARCHES = {'searchFee': ('Billing Fee Items', 'fee', ('w_feeitem', 'w_extrafeeitem')), 'searchDiagnosis': ('Diagnostic Codes (ICD9)', 'diagnosis', ('w_icd9',)),
                'searchBodyPart': ('Body Parts', 'bodyPart', ('w_bp',)), 'searchInjury': ('Nature of Injury', 'natureOfInjury', ('w_noi',))}
    EMPLOYER = {'w_empname': 'employer', 'w_opaddress': 'employerAddress', 'w_opcity': 'employerCity', 'w_emparea': 'employerArea', 'w_empphone': 'employerPhone'}
    CLAIM = {'w_wcbno': 'number', 'w_icd9': 'diagnosis', 'w_bp': 'bodyPart', 'w_noi': 'natureOfInjury', 'w_doi': 'injuryDate', 'w_side': 'side'}
    NEW = {'record': 'isNew'}
    BILLED = {'missing': {'parameter': 'hideToBill'}}

    def setup(self):
        controls = {}
        for column, codes in self.CODES.items():
            for number, code in enumerate(codes, 1):
                controls[column if number == 1 else f'{column}_{number}'] = {'column': column, 'code': code, 'kind': 'RADIO', 'page': 1}
        # The form posted a blank text for every empty box. Only the radio buttons of the rehabilitation program had no answer at all.
        fresh = {key: '' for key, question in self.layout.questions.items() if question['type'] in ('string', 'text')}
        self.layout.rows = self.rows = {'controls': controls, 'fresh': {**fresh, 'w_side': 'N'}, 'maxYear': 3100}
        self.mapping.controls = controls
        self.picked.update(self.PICKED)
        self.fields['w_side'].pop('blank', None)

    def exclusive(self, questions):
        """The radio buttons are one question each."""

    def asks(self):
        """This page saved without a question."""

    # ---- the page

    @property
    def needed(self):
        """isformNeeded 183-242. OSCAR 19 stored every report as "not needed" (WCBForm 183), so a saved one is shown completely."""
        return {'or': [{'item': 'formNeeded'}, {'not': self.NEW}]}

    def keys(self, node):
        source = node.get('source') or {}
        return [source['key']] if source.get('kind') == 'field' else [key for child in node.get('items', []) for key in self.keys(child)]

    def element(self, node, screen, source):
        if 'wc-condition' in screen.get('classes', []):
            keys = self.keys(screen)
            owner = self.BELONGS.get(re.sub(r'_\d$', '', keys[0])) if keys else None
            node['when'] = {'and': [self.needed, {'eq': [{'item': owner[0]}, owner[1]]}]} if owner else self.needed
        return None

    def hidden(self, screen, node, paper):
        """The headings between the sections."""
        return screen.element(node, paper, {}) if 'wc-condition' in node.get('classes', []) else None

    def special_button(self, screen, node, paper, source):
        label = node['attributes'].get('aria-label', '')
        beside = next((key for key, field in screen.questions.items() if label.partition(' for ')[2] and field.get('text', '').rstrip(':') == label.partition(' for ')[2].rstrip(':')), None)
        if 'wcb-date' in node['classes']:
            return self.on_new(self.special_icon(screen, {**node, 'items': []}, paper, {}))
        if not label:  # the caption "WCB code:" itself
            return self.on_new(self.pressed(screen, node, paper, 'chooseFee', 'link'))
        name = next(name for name, (_, _, boxes) in self.SEARCHES.items() if beside in boxes)
        return self.on_new(self.pressed(screen, node, paper, {'name': name, 'with': {'box': beside}}, 'link'))

    def special_control(self, screen, node, paper, source):
        """The last line of the page, see after_layout, and the button without a caption that looked at the characters of the diagnosis alone: every save looks at them."""
        return []

    def on_new(self, node):
        return {**node, 'when': self.NEW}

    # ---- rules

    def rules(self, questions):
        super().rules(questions)
        item, found = lambda key: {'item': key}, lambda field: {'result': 'practitioner', 'field': field}
        named = {'parameter': 'provNo'}
        fill = lambda key, content, **more: self.prefills.__setitem__(key, {'item': key, 'value': content, **more})
        self.operations['practitioner'] = {'operation': 'directory.provider@1', 'load': 'open', 'when': {'and': [self.NEW, {'answered': named}]}, 'input': {'number': named},
                                           'unavailable': 'The payee number and the provider number could not be read.'}
        for key, content in self.CHOSEN.items():
            fill(key, content)
        fill('formNeeded', True)  # ViewWCBAction 79
        # ViewWCBAction 84-131
        for key, name in {'w_lname': 'lastName', 'w_fname': 'firstName', 'w_gender': 'sex', 'w_phn': 'hin', 'w_dob': 'birthDate', 'w_address': 'address', 'w_city': 'city', 'w_opcity': 'city'}.items():  # w_opcity: Q-49
            fill(key, {'fact': 'patient.' + name})
        fill('w_postal', {'replace': [{'fact': 'patient.postal'}, ' ', '']})
        fill('w_servicedate', {'fact': 'today'})
        for key, name in (('w_pracno', 'ohipNumber'), ('w_payeeno', 'billingNumber')):
            fill(key, {'if': [{'answered': named}, found(name), {'fact': 'provider.' + name}]})
        self.telephone(fill)

        self.checks += [{'id': 'missing-' + key.replace('_', '-'), 'valid': {'answered': item(key)}, 'items': [key], 'severity': 'error', 'on': ['save'], 'scope': 'always', 'message': message} for key, message in (
            ('w_doi', 'Enter the date of injury.'), ('w_servicedate', 'Enter the date of service.'),  # COR-100
            ('w_dob', 'The chart has no complete date of birth. The report cannot be saved without it. Correct it in the chart, then open a new report.'))]
        self.checks.append({'id': 'claim-number', 'valid': {'or': [{'missing': item('w_wcbno')}, {'consistsOf': [item('w_wcbno'), DIGITS]}]}, 'items': ['w_wcbno'], 'severity': 'error', 'on': ['save'], 'scope': 'always',
                            'message': 'Claim # has to be numeric'})
        for key, name in self.SENT.items():
            self.checks.append({'id': 'characters-' + key.replace('_', '-'), 'valid': self.sendable(key), 'items': [key], 'severity': 'error', 'on': ['save'], 'scope': 'always',
                                'message': f'{name}: this text contains a character that cannot be sent to WorkSafeBC. Only plain letters without accents, digits and ordinary signs are permitted.'})
        for key, codes in self.CODES.items():
            for option, name in zip(questions[key]['options'], self.ANSWERS.get(key, ('Yes', 'No')), strict=True):
                option['display'] = name
        self.pickers()
        # isformNeeded 236-239
        self.events.append({'on': 'change', 'items': ['formNeeded'], 'command': self.action('moveServiceCode', {'do': 'assign', 'when': {
            'and': [{'not': item('formNeeded')}, {'missing': item('w_feeitem')}, {'answered': item('w_extrafeeitem')}]}, 'assign': [{'item': 'w_feeitem', 'value': item('w_extrafeeitem')}, {'item': 'w_extrafeeitem', 'value': None}]})})
        # COR-100: a report that waits for its date is not lost, so this form keeps a draft.
        self.lifecycle.update(readOnlyAfterSave=True, saveWhen='always', autosave={'mode': 'draft'})
        self.links['bill'] = {'to': 'billing.new', 'with': {'claimReport': {'record': 'id'}}, 'width': 960, 'height': 700}
        self.action('bill', {'do': 'open', 'link': 'bill', 'saved': True}, readOnly=True)

    @staticmethod
    def sendable(key):
        """checkAskiiData 103-142"""
        return {'or': [{'missing': {'item': key}}, {'consistsOf': [{'item': key}, ASCII]}]}

    def telephone(self, fill):
        """
        The three digits of the area and the other seven. The original cut any number after its third digit: "1-250-555-0123" became (125) 05550123 and "555-0123" became (555) 0123.
        Such a number is left to the clinician, and the page shows it.
        """
        digits = {'fact': 'patient.phone'}
        for sign in ' -().+/':
            digits = {'replace': [digits, sign, '']}
        self.derived['phoneDigits'] = {'type': 'text', 'value': digits}
        self.derived['phoneNational'] = {'type': 'text', 'value': {'cases': [
            [{'not': {'consistsOf': [{'derived': 'phoneDigits'}, DIGITS]}}, None], [{'eq': [{'length': {'derived': 'phoneDigits'}}, 10]}, {'derived': 'phoneDigits'}],
            [{'and': [{'eq': [{'length': {'derived': 'phoneDigits'}}, 11]}, {'startsWith': [{'derived': 'phoneDigits'}, '1']}]}, {'part': [{'derived': 'phoneDigits'}, 1]}]]}}
        fill('w_area', {'part': [{'derived': 'phoneNational'}, 0, 3]})
        fill('w_phone', {'part': [{'derived': 'phoneNational'}, 3]})

    def pickers(self):
        box, chosen = {'var': 'box'}, lambda field: {'var': 'chosen', 'field': field}
        for name, (title, system, boxes) in self.SEARCHES.items():
            self.operations[name] = {'operation': 'code.search@1', 'load': 'demand', 'input': {'system': system}, 'unavailable': f'The list "{title}" is not available. Type the code.'}
            self.commands[name] = {'arguments': {'box': 'item'}, 'steps': [
                {'do': 'ask', 'when': {'missing': box}, 'message': title + ': a code or a word', 'type': 'text', 'as': 'typed'},
                {'do': 'invoke', 'operation': name, 'input': {'query': {'first': [box, {'var': 'typed'}]}}, 'as': 'found'},
                {'do': 'alert', 'when': {'eq': [{'countRows': [{'var': 'found'}]}, 0]}, 'message': title + ': nothing was found. Search with at least two characters of a code or of a word.', 'stop': True},
                {'do': 'alert', 'when': {'eq': [{'var': 'found', 'field': 'more'}, True]}, 'message': 'There are more codes than can be listed. Search again with more of the word if yours is missing.'},
                {'do': 'choose', 'title': title, 'from': {'var': 'found'}, 'label': {'join': [' \u00b7 ', row('code'), row('group'), row('description'), row('note')]}, 'as': 'chosen'},
                {'do': 'assign', 'assign': [{'item': {'var': 'box'}, 'value': chosen('code')}]}]}
            self.events += [{'on': 'key', 'key': 'Enter', 'items': [key], 'command': {'name': name, 'with': {'box': key}}} for key in boxes]  # grabEnter 390-404
        self.commands['chooseFee'] = {'steps': [{'do': 'choose', 'title': 'WCB code:', 'options': [{'label': f'{code} {name}', 'value': code} for code, name in self.FEES], 'as': 'code'},
                                                {'do': 'assign', 'assign': [{'item': 'w_feeitem', 'value': {'var': 'code'}}]}]}
        for name in ('claims', 'employers'):
            self.operations[name] = {'operation': f'billing.{name}@1', 'load': 'open', 'when': self.NEW, 'unavailable': 'The earlier reports of this patient could not be read.'}
        # setClaim 333-344, setEmployer 346-352: every box takes the value of the earlier report, also an empty one.
        write = lambda boxes: {'do': 'assign', 'assign': [{'item': key, 'value': chosen(field)} for key, field in boxes.items()]}
        self.commands['chooseClaim'] = {'steps': [
            {'do': 'choose', 'title': 'Claim #', 'from': {'result': 'claims'}, 'label': {'join': [' \u00b7 ', row('number'), {'format': [row('injuryDate'), 'yyyy-MM-dd']}, row('employer')]}, 'as': 'chosen'},
            write({**self.CLAIM, **self.EMPLOYER})]}
        self.commands['chooseEmployer'] = {'steps': [
            {'do': 'choose', 'title': "Employer's Name", 'from': {'result': 'employers'}, 'as': 'chosen',
             'label': {'join': [' \u00b7 ', row('name'), row('address'), row('city'), {'join': ['-', row('area'), row('phone')]}]}},
            write(dict(zip(self.EMPLOYER, ('name', 'address', 'city', 'area', 'phone'))))]}

    # ---- the page again, with the rules

    def after_layout(self, out):
        super().after_layout(out)
        sheet, controls = out['pages'][0], out['controls']
        for key in self.PICKED:
            controls[key]['date'].update(separator='-', picker=False)  # ifFormat "%Y-%m-%d", 771-780; the buttons of the page are the calendars
        for key in ('w_problem', 'w_clinicinfo', 'w_capreason'):
            del controls[key]['counter']['lines']  # checkTextLimit 324-331 counted characters
        box = self.cell(sheet, lambda node: any(isinstance(child, dict) and child.get('command') == 'chooseFee' for child in node.get('items', [])))['items']
        box.append(element('span', 'WCB code:', when={'not': self.NEW}))
        self.replace(sheet, 'WCB Claim Number:', 'chooseClaim', 'claims')
        self.replace(sheet, "Employer's Name:", 'chooseEmployer', 'employers')
        for key in self.SENT:
            named = [{'if': [{'contains': [{'item': key}, letter]}, CALLED.get(letter, letter), None]} for letter in FOREIGN]
            self.beside(sheet, key).append(notice({'and': [self.NEW, {'not': self.sendable(key)}]}, 'This text contains a character that cannot be sent to WorkSafeBC. ',
                                                  element('span', 'Remove or replace: ', value({'join': ['  ', *named]}), when={'anyAnswered': named})))
        self.beside(sheet, 'w_phone').append(notice({'and': [self.NEW, {'answered': {'fact': 'patient.phone'}}, {'missing': {'derived': 'phoneNational'}}, {'missing': {'item': 'w_phone'}}]},
                                                    'The telephone number in the chart, ', value({'fact': 'patient.phone'}), ', does not have ten digits. Enter it yourself.'))
        for key in ('w_servicedate', 'w_doi'):
            # COR-100: an old report can hold a date that is none.
            box = self.beside(sheet, key)
            box.insert(self.place(box, key) + 1, element('span', ' no valid date stored', when={'and': [{'not': self.NEW}, {'missing': {'item': key}}]}))
        box = self.beside(sheet, 'w_doi')
        box.append(element('div', element('small', 'If the injury came on gradually, choose the date that applies in your judgement.'), when=self.NEW))
        tick = self.beside(sheet, 'formNeeded')
        tick.append(notice({'and': [{'not': self.NEW}, {'not': {'item': 'formNeeded'}}]}, 'This report was stored without the tick. OSCAR 19 never stored it, so all parts of the report are shown.'))
        last = self.beside(sheet, 'w_pracno')
        last[:] = [node for node in last if node != '()']  # the place of a name that nothing filled in
        foot = self.cell(sheet, lambda node: words(node).replace(' ', '') == '||||')
        button = lambda command, label, when=self.NEW: {'kind': 'button', 'command': command, 'label': label, 'when': when}
        may_bill = {'and': [self.NEW, self.BILLED]}
        foot['items'] = [button('save', 'Save'), element('span', '| ', when=self.NEW), button('saveExit', 'Save and Close'), element('span', '| ', when=self.NEW),
                         button('save', 'Save and Bill', may_bill), element('span', '| ', when=may_bill),
                         button('bill', 'Bill', {'and': [{'not': self.NEW}, self.BILLED]}), element('span', '| ', when={'and': [{'not': self.NEW}, self.BILLED]}),
                         {'kind': 'button', 'command': 'exit', 'label': 'Cancel'}, ' | ', {'kind': 'button', 'command': 'print', 'label': 'Print'},
                         element('div', element('small', '"Save and Bill" saves the report. The saved report then has the button "Bill", which opens the new bill with its codes.'), when=may_bill)]

    def cell(self, node, matches):
        """The innermost table cell for which this holds."""
        for child in node.get('items', []):
            if isinstance(child, dict):
                inner = self.cell(child, matches)
                if inner:
                    return inner
        return node if node.get('tag') == 'td' and matches(node) else None

    @staticmethod
    def place(items, key):
        return next((at for at, node in enumerate(items) if isinstance(node, dict) and node.get('kind') == 'field' and node['item'] == key), None)

    def beside(self, sheet, key):
        return self.cell(sheet, lambda node: self.place(node.get('items', []), key) is not None)['items']

    def replace(self, sheet, caption, command, rows):
        """The caption was a link when the patient had an earlier report."""
        items = self.cell(sheet, lambda node: any(isinstance(child, dict) and child.get('tag') == 'label' and words(child) == caption for child in node.get('items', [])))['items']
        at = next(at for at, node in enumerate(items) if isinstance(node, dict) and node.get('tag') == 'label' and words(node) == caption)
        has = {'and': [self.NEW, {'gt': [{'countRows': [{'result': rows}]}, 0]}]}
        items[at]['when'] = {'not': has}
        items.insert(at, {'kind': 'button', 'command': command, 'label': caption, 'appearance': 'link', 'when': has})

    # ---- companion files

    def storage_columns(self):
        return {'status': {'set': 'create', 'value': 'W'}, 'w_servicelocation': {'set': 'create', 'value': ''}}  # WCBAction2 80, WCBForm 182

    def storage(self, out):
        del out['xmlArchive']  # the original archived the rows of the encounter forms only

    def registration(self, out):
        out['aliases']['classes'] = []
        out['access'] = {'require': [{'object': '_billing', 'read': True, 'write': True}]}
        out['parameters'] = {'provNo': {'type': 'text', 'maxLength': 6}, 'hideToBill': {'type': 'text', 'maxLength': 10}}
