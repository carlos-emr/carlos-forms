#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Rules that belong to one form or one family of forms and cannot be derived from its old files. Each names the source it was taken from."""
import glob
import importlib
import os
import re
import sys

from behaviour import Behaviour
from package import HERE, JOBS, alternate, read

FORMS = {}


def form(*names):
    def register(kind):
        FORMS.update({name: kind for name in names})
        return kind
    return register


def rules_of(layout):
    """
    The class of one form: from another file of this directory, or of conversion/ of a repository with its own licence, that says @form('<id>'), else from this file.
    Only that file is loaded, so work on another form cannot break this one.
    """
    own = [file for file in sorted(glob.glob(f'{HERE}/tools/*.py') + glob.glob(f'{HERE}/*/conversion/*.py')) if file != os.path.abspath(__file__) and layout.id in named(file)]
    if len(own) > 1:
        raise ValueError(f'{layout.id} has rules in {" and ".join(map(os.path.basename, own))}')
    for file in own:
        sys.path.insert(0, os.path.dirname(file))
        importlib.import_module(os.path.basename(file)[:-3])
    return FORMS.get(layout.id, Behaviour)(layout)


def named(file):
    with open(file, encoding='utf-8') as source:
        return {name for names in re.findall(r"^@form\(([^)]*)\)", source.read(), re.M) for name in re.findall(r"'([^']+)'", names)}


def answers(keys):
    return {'items': list(keys)}


def chosen(keys):
    """How many of these yes/no answers are yes."""
    return {'count': answers(keys)}


def filled(keys):
    """How many of these boxes have an answer. Numbers, dates and texts stand together: a list of answers has one type, "has an answer" suits every type."""
    return {'count': [{'answered': {'item': key}} for key in keys]}


INCOMPLETE = 'You have not filled in all the question(s). Are you sure you want to continue?'  # native-forms/native.js 205


class Study(Behaviour):
    """The eighteen questionnaires of the 2004 rehabilitation study: workflow.json and native-forms/rehab.js."""
    # RehabStudyForms: the lowest enrolment number when the record is made, "N/A" without one, kept when it is reopened.
    STUDY = {'first': [{'result': 'study', 'field': 'id'}, 'N/A']}

    def setup(self):
        self.operations['study'] = {'operation': 'form.recorded@1', 'load': 'open', 'when': {'record': 'isNew'}, 'input': {'source': 'rehabStudy2004', 'order': 'oldest'},
                                    'unavailable': 'The study number could not be read.'}

    def storage_columns(self):
        return {} if 'studyID' in self.extra else {'studyID': {'set': 'create', 'value': self.STUDY}}

    def routes(self):
        return {}

    def rules(self, questions):
        self.study_prefill(questions)
        self.completeness(questions)
        self.ranges()
        for number, rule in enumerate(self.flow.get('calculations', []), 1):
            getattr(self, 'calc_' + rule['operation'])(rule, questions)

    def study_prefill(self, questions):
        if 'studyID' in self.extra:
            self.prefills['studyID'] = {'item': 'studyID', 'value': self.STUDY, 'record': 'always', 'overflow': 'blank'}  # a study number that is cut would be another study
        for name, key, value in (('birthDate', 'dob', {'fact': 'patient.birthDate'}), ('sex', 'sex', {'fact': 'patient.sex'}), ('phone', 'phone', {'fact': 'patient.phone'})):
            if name in self.flow.get('demographicPrefill', []) and key in questions:
                self.prefills[key] = {'item': key, 'value': value}

    def completeness(self, questions):
        actions = self.flow.get('completionActions', ['saveExit'])
        if not actions:
            return
        if 'save' in actions:
            self.lifecycle['completeOn'] = actions
        pages = [(number, page.get('completion')) for number, page in enumerate(self.layout.form['pages'], 1)]
        if self.layout.form.get('completion'):
            pages.append((None, self.layout.form['completion']))
        for number, rule in pages:
            if not rule:
                continue
            on_page = {key: question for key, question in questions.items() if number is None or self.fields.get(key, {}).get('page') == number}
            parts = []
            if rule['minimumChecks']:
                parts.append({'ge': [chosen(key for key, question in on_page.items() if question['type'] == 'boolean'), rule['minimumChecks']]})
            if rule['minimumTexts']:
                parts.append({'ge': [filled(key for key, question in on_page.items() if question['type'] != 'boolean'), rule['minimumTexts']]})
            if rule.get('expectedTextKeys'):
                parts.append({'and': [{'answered': {'item': key}} for key in rule['expectedTextKeys']]})
            if parts:
                self.checks.append({'id': f'page-{number}-complete' if number else 'complete', 'valid': parts[0] if len(parts) == 1 else {'and': parts}, 'severity': 'confirm',
                                    'on': ['nextPage', 'complete'] if self.flow.get('forwardNavigationPrompts') and number else ['complete'], 'scope': 'always',
                                    'items': [key for key in on_page if questions[key]['type'] != 'boolean'][:1] + [key for key in on_page if questions[key]['type'] == 'boolean'][:1],
                                    'message': INCOMPLETE})

    def ranges(self):
        for rule in self.flow.get('ranges', []):
            for key in rule['fields']:
                value, low, high = {'item': key}, rule['minimum'], rule['maximum']
                message = f'Enter a value between {low} and {high}.'
                if rule.get('confirmation'):
                    self.check(f'{key}-low', {'ge': [value, low]}, key, message)
                    self.check(f'{key}-high', {'le': [value, high]}, key, rule['confirmation'], 'confirm')
                else:
                    self.check(f'{key}-range', {'and': [{'ge': [value, low]}, {'le': [value, high]}]}, key, message)

    def check(self, name, valid, key, message, severity='error'):
        self.checks.append({'id': name, 'valid': {'or': [{'missing': {'item': key}}, valid]}, 'items': [key], 'severity': severity, 'on': ['nextPage', 'save'], 'scope': 'edited',
                            'message': message})

    def calculation(self, rule, value, questions, is_text=False):
        output = rule['output']
        if questions[output]['type'] in ('string', 'text') and not is_text:
            value = {'text': value}
        entry = {'item': output, 'value': value, 'mode': 'automatic', 'override': 'locked' if questions[output].get('readOnly') else 'allowed'}
        if rule.get('missingValue') == 'blank' and questions[output]['type'] in ('string', 'text'):
            entry['missing'] = 'blank'
        self.calculations.append(entry)

    def calc_countChecked(self, rule, questions):
        self.calculation(rule, chosen(rule['inputs']), questions)

    def calc_mean(self, rule, questions):
        """
        COR-04: the mean of the answers given. The original divided by the number of questions, and wrote "missing" where too few were answered. COR-90: with a missing trial
        of the grip strength there is no average.
        """
        given, inputs, output = answers(rule['inputs']), [questions[key] for key in rule['inputs']], rule['output']
        mean, least = {'mean': given}, len(inputs) - rule['maximumMissing']
        if least > 1:
            mean = {'if': [{'ge': [{'count': given}, least]}, mean, None]}
        longest = max(len(str(option['code'])) if question.get('options') else question.get('maxLength', 3) for question in inputs for option in question.get('options') or [None])
        width = questions[output].get('maxLength')
        if not width or questions[output]['type'] == 'decimal' or longest + 1 + rule['digits'] <= width:
            return self.calculation(rule, {'round': [mean, rule['digits']]}, questions)
        # An average from 100 on has fewer decimals, because the column holds only so many characters.
        self.derived[output + 'Mean'] = {'type': 'decimal', 'value': mean}
        self.calculation(rule, self.fitted(width, *({'text': {'round': [{'derived': output + 'Mean'}, digits]}} for digits in range(rule['digits'], -1, -1))), questions, True)

    def calc_mappedSum(self, rule, questions):
        values = {str(category): value for category, value in enumerate(rule['values'])}
        parts = [{'if': [{'missing': {'item': key}}, 0, {'map': [{'text': {'item': key}}, values]}]} for key in rule['inputs']]
        self.calculation(rule, parts[0] if len(parts) == 1 else {'add': parts}, questions)

    def calc_bands(self, rule, questions):
        value = {'item': rule['inputs'][0]}
        value = {'bands': [value if questions[rule['inputs'][0]]['type'] == 'decimal' else {'number': value}, [list(band) for band in zip(rule['minimums'], rule['values'])]]}
        if rule.get('whenChecked'):
            value = {'if': [{'item': rule['whenChecked']}, value, rule['otherwise']]}
        self.calculation(rule, value, questions)

    def calc_round(self, rule, questions):
        # The typed amount itself is rounded once it is entered (rehab.js 217).
        self.commands['roundAmount'] = {'arguments': {'amount': 'item'}, 'steps': [
            {'do': 'assign', 'assign': [{'item': {'var': 'amount'}, 'value': {'round': [{'var': 'amount'}, 0]}}]}]}
        self.events.append({'on': 'change', 'items': [rule['output']], 'command': {'name': 'roundAmount', 'with': {'amount': rule['output']}}})

    def calc_weightedSum(self, rule, questions):
        if rule.get('transient'):
            groups = {}
            for key in rule['inputs']:
                groups.setdefault(self.fields[key]['group'], []).append(key)
            self.derived['total'] = {'type': 'decimal', 'value': {'if': [{'derived': 'conflict'}, None, {'add': [
                {'cases': [[{'item': key}, weight] for key, weight in zip(rule['inputs'], rule['weights']) if self.fields[key]['group'] == group] + [0]} for group in groups]}]}}
            # An old record can hold two answers to one question. It is kept, and never counted.
            self.derived['conflict'] = {'type': 'boolean', 'value': {'or': [{'gt': [chosen(keys), 1]} for keys in groups.values()]}}

    def registration(self, out):
        # Nobody knows which edition of the original asked an old visit, so it keeps the neutral words, also when it is corrected later (G39).
        old = [job['suffix'] for job in JOBS.values() if job['id'] == self.id and job['suffix']]
        if old:
            out['presentations'] = [{'alternate': alternate(suffix), 'origins': ['oscar19', 'unknown']} for suffix in old]


form('2minwalk', 'caregiver', 'caregiver-sf36', 'cost-questionnaire', 'falls-history', 'home-fast', 'intake-information', 'internet-access',
     'risk-assessment', 'satisfaction-scale', 'self-efficacy', 'self-management', 'sf36', 'treatment-preference')(Study)


@form('grip-strength')
class GripStrength(Study):
    """The six readings take digits and a point; an average that is stored with more is shown as it is (allAreNumeric of formScripts.js)."""

    def after_layout(self, out):
        for side in ('dom', 'nonDom'):
            for number in (1, 2, 3):
                out['controls'][f'{side}{number}']['number'] = {'signed': False}


@form('fdi-disability', 'fdi-function')
class Guide(Study):
    """Late Life FDI: a menu beside the questions and visual aids in a window of their own (rehab.js 323-478)."""

    def setup(self):
        super().setup()
        self.guide = self.flow['guide']
        self.asides = {aid['page']: self.layout.form['pages'][aid['page'] - 1]['label'] for aid in self.guide['aids']}

    def button(self, screen, node, text):
        aid = node.get('data', {}).get('aid')
        if aid:
            name = f'aid{self.guide["aids"].index(next(entry for entry in self.guide["aids"] if str(entry["page"]) == str(aid))) + 1}'
            if name not in self.commands:
                self.commands[name] = {'readOnly': True, 'steps': [{'do': 'help', 'title': text, 'items': screen.aside(int(aid))}]}
            return name
        step = node.get('data', {}).get('step')
        if step:
            return super().button(screen, node, text)
        if 'guide-link' in node.get('classes', []):
            text = text.removeprefix('\\u2022').strip()
            if text == self.layout.form['pages'][self.guide['intro'] - 1]['label']:
                return self.jump(screen, self.guide['intro'])
            if len(self.guide['sections']) == 1:
                return self.jump(screen, self.guide['sections'][0]['pages'][0])
            for section in self.guide['sections']:
                if section['label'] == text:
                    return self.jump(screen, section['pages'][0])
            self.commands['sections'] = {'readOnly': True, 'steps': [{'do': 'toggle', 'regions': ['sections']}]}
            return 'sections'
        return super().button(screen, node, text)

    @staticmethod
    def jump(screen, number):
        return {'name': 'page', 'with': {'page': screen.page_id(number)}}

    def hidden(self, screen, node, paper):
        if 'guide-sections' in node.get('classes', []):
            made = screen.element({**node, 'hidden': False}, paper, {})
            return {**made, 'region': f'sections', 'collapsed': True}
        if 'guide-warning' in node.get('classes', []):
            made = screen.element({**node, 'hidden': False}, paper, {})
            return {**made, 'when': {'derived': 'conflict'}}
        return None

    def special_control(self, screen, node, paper, source):
        if 'guide-total' in node.get('classes', []):
            made = {'kind': 'value', 'value': {'derived': 'total'}, 'classes': []}
            screen.decorate(made, node, paper, 'span')
            return screen.finish(made)
        return None


@form('cesd')
class Cesd(Study):
    """The clinician asks for the total. A total that was typed or stored has to agree with the answers (changes.js 246-274)."""

    def rules(self, questions):
        super().rules(questions)
        rule = read(f'{self.layout.path}/assets/scoring.json')
        groups, output = {}, rule['output']
        for key, weight in zip(rule['inputs'], rule['weights']):
            groups.setdefault(self.fields[key]['group'], []).append([{'item': key}, weight])
        self.derived['total'] = {'type': 'decimal', 'value': {'add': [{'cases': members + [0]} for members in groups.values()]}}
        self.derived['conflict'] = {'type': 'boolean', 'value': {'or': [{'gt': [chosen(member['item'] for member, _ in members), 1]} for members in groups.values()]}}
        self.calculations.append({'item': output, 'value': {'derived': 'total'}, 'mode': 'command', 'override': 'allowed'})
        self.commands['calculateScore'] = {'steps': [
            {'do': 'alert', 'when': {'derived': 'conflict'}, 'message': 'Please select one item only for each question', 'stop': True}, {'do': 'calculate', 'items': [output]}]}
        self.checks.append({'id': 'score-agrees', 'valid': {'or': [{'missing': {'item': output}}, {'eq': [{'item': output}, {'derived': 'total'}]}]}, 'items': [output, *rule['inputs']],
                            'severity': 'error', 'on': ['save'], 'scope': 'edited', 'message': 'The score differs from the answers. Recalculate or clear it before saving.'})

    def button(self, screen, node, text):
        return 'calculateScore' if 'calculate' in node.get('classes', []) else super().button(screen, node, text)

    def special_calculate(self, screen, node, paper, source):
        return screen.button({**node, 'data': {}}, paper)


@form('alpha')
class Alpha(Behaviour):
    def element(self, node, screen, source):
        if node['tag'] == 'li':
            # The bullet kept the normal line height although the list is set tighter.
            def mark(made):
                made['items'].insert(0, {'kind': 'element', 'tag': 'span', 'style': {'font-size': '16px', 'line-height': 'normal'}})
                return made
            return mark
        return None


@form('lab-req', 'lab-req-2007', 'lab-req-2010')
class Lab(Behaviour):
    """The three laboratory requisitions: FrmLabReqRecord, FrmLabReq07Record, FrmLabReq10Record and formlabreq*.jsp."""
    SAMPLES = {'clinic.name': 'Zclinic', 'clinic.province': 'Zprov', 'site.setting.lab_req_override': 'false', 'site.setting.clinic_no': '1022'}
    CHECKED = ['checked', "checked='checked'", 'checked="checked"', 'on', '1']  # spellings in the preset table

    def setup(self):
        self.edition = self.id.removeprefix('lab-req').lstrip('-')
        flag = 'no' if not self.edition else None
        # The patient's own practitioner stands on the oldest edition always, on the others only where the site asks for it.
        self.family = None if flag else {'ne': [{'first': [{'fact': 'site.setting.lab_req_override'}, 'true']}, 'true']}
        self.operations['practitioner'] = {
            'operation': 'directory.orderingPractitioner@1', 'load': 'open', 'when': {'record': 'isNew'},
            # COR-01, COR-02: name and number of one person, and only for a new order.
            'input': {'': {'siteOverride': 'none', 'unnumbered': 'user', 'requireChartProvider': True}, '2007': {'siteOverride': 'pair', 'unnumbered': 'user'},
                      '2010': {'siteOverride': 'pair', 'unnumbered': 'blank'}}[self.edition],
            'unavailable': 'The ordering practitioner could not be read. Check name and number before the order is used.'}
        if self.edition:
            self.operations['preset'] = {'operation': 'preset.answers@1', 'load': 'open', 'when': {'and': [{'record': 'isNew'}, {'answered': {'parameter': 'labType'}}]},
                                         'input': {'name': {'parameter': 'labType'}}, 'unavailable': 'The preset tests could not be read. Select the required tests by hand.'}

    def details(self):
        same = 'reqProvName clinicAddress clinicPC practitionerNo healthNumber version province phoneNumber patientAddress patientCity patientPC patientChartNo'.split()
        column = lambda name: ['\u27e6' + name + '\u27e7']
        province = {'fact': 'clinic.province'}
        after_city = [] if self.edition == '2010' else [{'kind': 'value', 'value': {'concat': [',' if self.edition else ' ,', province]}, 'when': {'answered': province},
                                                         'sample': (',' if self.edition else ' ,') + self.SAMPLES['clinic.province']}]
        shown = {'when': self.family} if self.family else {}
        title = {'if': [{'startsWith': [{'fact': 'site.setting.clinic_no'}, '1022']}, 'Physician:', 'Family Physician:']}
        return {**{name: column(name) for name in same}, 'clientName': column('patientName'), 'clientDOB': column('birthDate'), 'clientSex': column('sex'),
                'hcType': column('province' if self.edition == '2007' else 'hcType'), 'clinicCity': column('clinicCity') + after_city,
                'clinicName': column('clinicName') if self.edition else [{'kind': 'value', 'value': {'fact': 'clinic.name'}, 'sample': self.SAMPLES['clinic.name']}],
                'familyTitle': [{'kind': 'value', 'value': title, **shown, 'sample': 'Physician:'}],
                'familyProvider': column('provName') if not self.family else [{'kind': 'mirror', 'item': 'provName', **shown, 'sample': '\u27e6provName\u27e7'}]}

    def rules(self, questions):
        new = lambda key, value: self.prefills.update({key: {'item': key, 'value': value}}) if key in questions else None
        person = lambda name: {'result': 'practitioner', 'field': name}
        family = {'fact': 'mrp.formattedName'}
        new('reqProvName', person('name'))
        # PractitionerNumber.ohipRequisition: the number as the site wrote it, or group 0000, billing number and specialty, 00 without one.
        new('practitionerNo', {'first': [person('siteNumber'), {'if': [{'answered': person('billingNumber')},
                                                                      {'concat': ['0000-', person('billingNumber'), '-', {'first': [person('specialty'), '00']}]}, None]}]})
        new('provName', {'if': [{'answered': family}, {'concat': ['MRP: ', family]}, None]} if self.edition == '2010' else family)
        for name, fact in (('clinicName', 'name'), ('clinicAddress', 'address'), ('clinicCity', 'city'), ('clinicPC', 'postal')):
            new(name, {'fact': 'clinic.' + fact})
        if self.edition == '2010':
            new('clinicCity', {'join': [' ', {'fact': 'clinic.city'}, {'fact': 'clinic.province'}]})
        hin, version = {'fact': 'patient.hin'}, {'fact': 'patient.hinVersion'}
        if self.edition:
            university = {'eq': [{'fact': 'patient.rosterStatus'}, {'fact': 'site.setting.demo_uhip_status'}]}
            hin, version = {'if': [university, {'concat': [UHIP, {'fact': 'patient.chartNo'}]}, hin]}, {'if': [university, None, version]}
        new('healthNumber', hin)
        new('version', version)
        new('province', {'fact': 'patient.hinType'} if self.edition else {'fact': 'patient.province'})
        new('hcType', {'fact': 'patient.hinType'})
        birth = {'fact': 'patient.birthDate'}
        new('birthDate', birth)
        for name, pattern in (('patientBirthYear', 'yyyy'), ('patientBirthMth', 'MM'), ('patientBirthDay', 'dd')):
            new(name, {'format': [birth, pattern]})
        if self.edition == '2010':
            # COR-22: a mark only for a sex that the chart says. The original ticked male for everything that is not F.
            for name, code in (('female', 'F'), ('male', 'M')):
                new(name, {'if': [{'startsWith': [{'fact': 'patient.sex'}, code]}, True, None]})
        if self.edition:
            code = {'fact': 'site.setting.clinic_code'}
            new('aci', {'if': [{'answered': code}, {'concat': [' \n', code]}, None]})
            self.presets(questions)

    def presets(self, questions):
        """A named entry in Select Forms starts the order with the tests that the clinic keeps for it (formLabReqPreSet)."""
        for key, question in questions.items():
            if question.get('readOnly') or key == 'letterhead' or question['type'] not in ('boolean', 'string', 'text'):
                continue
            row = {'at': [{'each': [{'where': [{'result': 'preset'}, {'eq': [{'var': 'row', 'field': 'question'}, key]}]}, {'var': 'row', 'field': 'value'}]}, 0]}
            usual = self.prefills.get(key, {}).get('value')
            value = {'if': [{'in': [row, self.CHECKED]}, True, None]} if question['type'] == 'boolean' else {'first': [row, usual]} if usual else row
            self.prefills[key] = {'item': key, 'value': value}

    def after_layout(self, out):
        notice = {'border': '1px solid #b45f06', 'background-color': '#fff4e5', 'padding': '4px 8px', 'margin': '4px 0'}
        texts = {'chartProviderNumber': 'You have no practitioner number. The order is in the name of the patient\u2019s practitioner.',
                 'noNumber': 'Neither you nor the patient\u2019s practitioner has a practitioner number. The order has no number.'}
        out['pages'][0]['items'][:0] = [
            {'kind': 'element', 'tag': 'div', 'style': notice, 'when': {'eq': [{'result': 'practitioner', 'field': 'warning'}, code]}, 'items': [text]} for code, text in texts.items()]


UHIP = 'UHIP#:WO'  # encounter.form.uhipLbl
