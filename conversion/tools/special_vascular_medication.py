#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
Vascular Tracker: formVTForm.jsp, VTForm.xml, FrmAction and FrmSetupFormAction of OSCAR 19.

A line number belongs to formVTForm.jsp of OSCAR 19 unless another file is named.
"""
import re
from xml.etree import ElementTree

from behaviour import Behaviour
from forms import form
from package import LOCAL
from translate import translate

TODAY = {'fact': 'today'}
TODAY_TEXT = {'format': [TODAY, 'yyyy-MM-dd']}
DIGITS = '0123456789'
# G25: words of VTForm.xml that the page showed with a misprint. The instruction that is stored with a reading keeps its bytes, or "Last Data" would not find it again.
SPELLING = {'Significan ': 'Significant ', 'Cholestorol': 'Cholesterol', 'Conronary': 'Coronary', 'abnomality': 'Abnormality', 'Abnomality': 'Abnormality', 'Refferal': 'Referral', 'Rnage': 'Range'}


def spelled(text):
    for wrong, right in SPELLING.items():
        text = text.replace(wrong, right)
    return text


def item(key):
    return {'item': key}


def row(field):
    return {'var': 'row', 'field': field}


def when_valid(key, *conditions):
    """A check of an answer that is there; blanks alone are none. A condition that cannot be decided would count as valid, so each one has to be answered."""
    return {'or': [{'missing': {'trim': item(key)}}, {'and': list(conditions)}]}


def changed(key):
    """Whether the clinician entered another answer than the one of the record. An answer that was only taken away does not count (G41)."""
    return {'and': [{'answered': item(key)}, {'not': {'eq': [item(key), {'stored': key}]}}]}


def day_of(value):
    """EctValidation.isDate: yyyy-MM-dd, a day of the calendar. "1026" is a slip that the chart would refuse later."""
    day = {'toDate': [value, 'year-first']}
    return [{'answered': day}, {'not': {'contains': [value, '/']}}, {'if': [{'answered': day}, {'ge': [{'year': day}, 1900]}, False]}]


@form('vascular-tracker')
class VascularTracker(Behaviour):
    # Boxes in two groups that the page shows as one line of ticks, 643-660, with the words below them.
    TICKS = {'DM': 'DM (diabetes)', 'HTN': 'HTN (hypertension)', 'Hchl': 'Hyperlipidemia', 'MI': 'MI (myocardial infarction)', 'Ang': 'Angina', 'ACS': 'ACS (acute coronary syndrome)',
             'RVTN': 'Revascularization', 'CVD': 'Stroke/TIA', 'PVD': 'PVD (peripheral vascular disease)'}
    COUNSELLING = ['NtrC', 'ExeC', 'SmCC', 'DiaC', 'PsyC', 'OthC']
    FEET, EYES = ['FTEx', 'FTNe', 'FTIs', 'FTUl', 'FTIn', 'FTOt', 'FTRe'], ['iDia', 'iHyp', 'iOth', 'iRef']
    LABS = ['HbA1', 'LDL', 'HDL', 'TCHL', 'TRIG', 'BG', 'UALB', '24UA']
    # One box for the date and one for the comments of a group: 251-293, 318-329 of the page of original CARLOS. The first type of an entry is where the page took its words from.
    SHARED = {'SmkDate': ('SmkS', 'Date', ['SmkS', 'SmkH', 'SmkC'], 'Cigarette Smoking: date'), 'SmkComments': ('SmkS', 'Comments', ['SmkS', 'SmkH', 'SmkC'], 'Cigarette Smoking: comments'),
              'FTDate': ('FTNe', 'Date', FEET, 'Foot Exam: date'), 'FTComments': ('FTEx', 'Comments', FEET, 'Foot Exam: comments'),
              'iDate': ('iDia', 'Date', EYES, 'Eye Exam: date'), 'iComments': ('iDia', 'Comments', EYES, 'Eye Exam: comments')}
    # html:hidden, 826-1990: the date was stored and not shown. WHRB, WC, HC, HR, HT and WT had no control for it at all (COR-11).
    CARRIED = ['WHRB', 'WC', 'HC', 'HR', 'HT', 'WT']
    HIDDEN_DATES = ['Exer', 'Diet', 'DpSc', 'StSc', 'LcCt', 'MedG', 'MedN', 'MedR', 'MedA', 'BP', *CARRIED, *COUNSELLING]
    NOTES = {'value_subjective_': 'Subjective', 'value_objective_': 'Objective', 'value_assessment_': 'Assessment', 'value_diagnosisVT_': 'Diagnosis', 'value_plan_': 'Plan'}
    VISIT = 'value_visitCod_'
    # showHideDetail 149-202. detailCounselling, which no element has, stopped the script of OSCAR 19 before the last four; original CARLOS repaired it (page 190-245).
    DETAILS = ('subjective showDetailTitle hideDetailTitle bigS historyLabel detailHistory psychHead1 psychHead2 psychHead3 psychHead4 medHead1 medHead2 medHead3 medHead4 bigO objective vitalsLabel '
               'vitalHead1 vitalHead2 vitalHead3 detailVital examLabel labsLabel detailFT detailEye bigA assessment bigP plan diagnosis detailDiag CounsellingLabel counselling detailLab '
               'medications medicationAllergies medAllergiesLabel medLabel').split()

    def __init__(self, layout):
        root = ElementTree.parse(LOCAL['originalPages'][1] + '/VTForm.xml').getroot()
        self.types = {entry.findtext('type'): entry for entry in root.iter('measurement')}
        # The two buttons of an answer were two questions, because the old format did not know that they are one column.
        columns = {**{key: kind + part for key, (kind, part, _, _) in self.SHARED.items()}, **self.NOTES, self.VISIT: 'visitCod'}
        controls = {}
        for page in layout.questionnaire['item']:
            for question in page['item']:
                key = question['linkId']
                found = re.fullmatch(r'value_(\w+?)_(_2)?', key)
                column = columns.get(key) or found[1]
                controls[key] = {'column': column, 'kind': 'TEXT', 'page': 1}
                if key + '_2' in layout.questions or found and found[2]:
                    controls[key] |= {'code': 'no' if found[2] else 'yes', 'kind': 'RADIO'}
        # The page stored an empty text for a comment and a note without words (FrmFormAction.java 199-257), and nothing for a value.
        blank = [entry['column'] for entry in controls.values() if entry['column'].endswith('Comments')] + list(self.NOTES.values())
        blank += [column for column in self.members() if column.endswith('Comments')]
        layout.rows = {'controls': controls, 'fresh': dict.fromkeys(blank, '')}
        super().__init__(layout)

    # ---- the readings

    def said(self, kind, part):
        return spelled(self.types[kind].findtext(part) or '')

    def instruction(self, kind):
        return self.types[kind].findtext('measuringInstrc')

    def named(self, kind):
        """Name of the question: the words of the page, with the exam that the reading belongs to."""
        return self.TICKS.get(kind) or {'FT': 'Foot Exam: ', 'i': 'Eye Exam: '}.get('FT' if kind in self.FEET else 'i' if kind in self.EYES else '', '') + self.said(kind, 'typeDesc')

    def value_of(self, kind):
        """The question that holds the value of a type."""
        return self.screen.link_id(f'value_{kind}Value_')

    @classmethod
    def members(cls):
        """G40. The columns of a group without a box of their own: {column: the question of the box}. storeSMKSupportData and its two sisters (251-293) wrote what is in the box into all of them at every save."""
        return {kind + part: key for key, (first, part, kinds, _) in cls.SHARED.items() for kind in kinds if kind != first}

    def own(self, kind, part):
        """The question of the column with the date or the comments of one type."""
        return kind + part if kind + part in self.members() else self.shared(kind, part)

    def shared(self, kind, part):
        """The question of the box for the date or the comments of a type, or None: the nine diseases have neither."""
        common = next((key for key, (_, name, kinds, _) in self.SHARED.items() if name == part and kind in kinds), None)
        if common or kind in self.TICKS:
            return common
        return f'value_{kind}{part}_' if part == 'Comments' or kind in self.LABS else kind + part

    def readings(self):
        """The types with a control on the page. iEx and WHR have none any more."""
        return [kind for kind in self.types if f'value_{kind}Value_' in self.layout.questions]

    # ---- the page

    def setup(self):
        kinds = self.readings()
        self.operations['lastData'] = {'operation': 'measurement.latest@1', 'load': 'open', 'input': {'types': kinds, 'instructions': [self.instruction(kind) for kind in kinds], 'by': 'entered'},
                                       'unavailable': 'The earlier measurements of the chart could not be read. "Last Data" is not known.'}
        self.operations['concerns'] = {'operation': 'note.byIssue@1', 'load': 'open', 'input': {'issues': ['CONCERNS']}, 'unavailable': 'The ongoing concerns of the chart could not be read.'}
        # COR-86: the claims of both provinces and of both billing pages.
        self.operations['fluShots'] = {'operation': 'billing.services@1', 'load': 'open', 'input': {'codes': ['G590A', 'G591A'], 'limit': 1},
                                       'unavailable': 'The claims of this patient could not be read. A flu shot that was billed is not in the list of medications.'}
        self.operations['medications'] = {'operation': 'medication.list@1', 'load': 'open', 'input': {'scope': 'all', 'order': 'newest'}, 'unavailable': 'The medications of the chart could not be read.'}
        self.operations['allergies'] = {'operation': 'allergy.list@1', 'load': 'open', 'unavailable': 'The allergies of the chart could not be read.'}
        diabetes, vessels = ({'eq': [item(f'value_{kind}Value_'), True]} for kind in ('DM', 'PVD'))
        self.derived['hasEyeExam'] = {'type': 'boolean', 'value': diabetes}
        self.derived['hasFootExam'] = {'type': 'boolean', 'value': {'or': [diabetes, vessels]}}

    def element(self, node, screen, source):
        if 'clip-path' in self.screen.styles[0][screen['style']]:
            # Words out of sight that named the boxes of the previous package. Every question has a name of its own now.
            self.screen.sheet.entries.pop()
            return lambda made: []
        if source.get('region'):
            node['region'] = source['region']
            if screen.get('hidden') or self.screen.styles[0][screen['style']].get('display') == 'none':
                node['collapsed'] = True

    def hidden(self, screen, node, paper):
        """Everything out of sight is a part that "Show Details" or a heading opens, or a list of last data, which is empty by itself."""
        return [screen.element(node, paper, node.get('source') or {})]

    def special_toggle(self, screen, node, paper, source):
        """showHideDetail and showHideItem 134-217: each part is turned over."""
        regions = source['section']
        name = 'details' if regions == ['details'] else 'show' + regions[0][0].upper() + regions[0][1:]
        return self.pressed(screen, node, paper, self.action(name, {'do': 'toggle', 'regions': self.DETAILS if name == 'details' else regions}, readOnly=True), 'link')

    def special_clearChoice(self, screen, node, paper, source):
        """clearAll 572-575. For WHRB the page of OSCAR 19 cleared MedA (1126); original CARLOS repaired it."""
        self.action('clearAnswer', {'do': 'clear', 'items': [{'var': 'answer'}]}, arguments={'answer': 'item'})
        (blank, button), (_, paper_button) = node['items'], paper['items']
        kind = re.fullmatch(r'value_(\w+)Value_', source['target'])[1]
        made = self.pressed(screen, button, paper_button, {'name': 'clearAnswer', 'with': {'answer': screen.link_id(source['target'])}}, 'link')
        made['attributes'] = {'aria-label': 'Clear ' + self.named(kind)}
        holder = {'kind': 'element', 'tag': 'span', 'classes': [], 'items': ['\u00a0', made]}
        screen.decorate(holder, node, paper, 'span')
        return screen.finish(holder)

    def special_fact(self, screen, node, paper, source):
        name = source['name']
        if name in ('patient', 'ongoingConcerns', 'drugs', 'allergies'):
            return getattr(self, 'show_' + name)()
        if name == 'SmkSLDDate':  # one date for the three values, 754-767
            return self.last('SmkS', 'LDDate')
        kind, part = re.fullmatch(r'(.+?)(Desc|Display|MeasuringInstrc|LDDate|LastData)', name).groups()
        if part in ('LDDate', 'LastData'):
            return self.last(kind, part)
        return self.said(kind, {'Desc': 'typeDesc', 'Display': 'typeDisplayName', 'MeasuringInstrc': 'measuringInstrc'}[part])

    def last(self, kind, part):
        """addLastData, FrmSetupFormAction.java 390-398: the reading that was entered last, and the day on which it was entered."""
        found = {'where': [{'result': 'lastData'}, {'eq': [{'upper': row('type')}, kind.upper()]}]}
        value = {'first': {'each': [found, row('value' if part == 'LastData' else 'entered')]}}
        name = ('last' if part == 'LastData' else 'lastDay') + kind
        self.derived[name] = {'type': 'text', 'value': value if part == 'LastData' else {'format': [value, 'yyyy-MM-dd']}}
        return {'kind': 'value', 'value': {'derived': name}}

    @staticmethod
    def show_patient():
        return {'kind': 'value', 'value': {'join': [' ', *({'fact': 'patient.' + part} for part in ('lastName', 'firstName', 'sex', 'ageText'))]}}

    @staticmethod
    def lines(rows, name, *words, empty=None):
        """One line for each row."""
        value = lambda word: word if isinstance(word, str) else {**word, 'var': name} if 'var' in word else {key: [value(part) for part in parts] for key, parts in word.items()}
        node = {'kind': 'each', 'from': rows, 'as': name, 'items': [{'kind': 'element', 'tag': 'div', 'items': [{'kind': 'value', 'value': {'join': [' ', *map(value, words)]}, 'lines': True}]}]}
        return {**node, 'empty': [empty]} if empty else node

    def show_ongoingConcerns(self):
        return self.lines({'where': [{'result': 'concerns'}, {'answered': row('text')}]}, 'concern', row('text'), empty='None')

    def show_drugs(self):
        """FrmSetupFormAction.java 261-275 and 1825-1832 of the page. The words are those of the prescription; the old line was put together from its parts."""
        none = {'and': [{'eq': [{'countRows': {'result': name}}, 0]} for name in ('fluShots', 'medications')]}
        return [self.lines({'result': 'fluShots'}, 'claim', {'format': [row('date'), 'yyyy-MM-dd']}, 'Flu Shot'),
                self.lines({'result': 'medications'}, 'medication', {'first': [row('startText'), {'format': [row('startDate'), 'yyyy-MM-dd']}]}, {'first': [row('summary'), row('name'), 'Unknown']}),
                {'kind': 'text', 'text': 'No Drug in the current drug profile', 'when': none}]

    def show_allergies(self):
        """FrmSetupFormAction.java 277-289, 1850-1857 of the page."""
        return self.lines({'result': 'allergies'}, 'allergy', {'format': [row('entered'), 'yyyy-MM-dd']}, row('description'), row('type'), empty='No Allergies in the current drug profile')

    def control(self, key, field, question, control):
        """The dates of the page were boxes of ten characters without a calendar. As plain texts they are checked, compared and kept as they were typed."""
        super().control(key, field, question, control)
        control.pop('date', None)

    def printed_columns(self, screen, look):
        """The dates that the page kept without showing them (Q-20), and the columns behind a common box (G40). Nobody can type them, so they are listed with the technical details."""
        for column in [*(kind + 'Date' for kind in self.HIDDEN_DATES), *self.members()]:
            self.recorded_column(screen, column, 'hidden')
            screen.controls[column]['group'] = 'details'
            screen.placed[column] = 1
            look['controls'][column] = screen.controls[column]
            look['pages'][0]['items'].append({'kind': 'field', 'item': column})

    def after_layout(self, out):
        super().after_layout(out)
        page = out['pages'][0]
        self.arrange(page['items'])
        translate(self, out, 'carlos', (page['id'], 'formVTForm.jsp'))

    def arrange(self, nodes):
        """The observation date beside a reading whose date the page did not show, and a part of the page around the box that was one itself."""
        for index, node in enumerate(nodes):
            if not isinstance(node, dict):
                continue
            if node.get('kind') == 'field':
                kind = next((kind for kind in self.HIDDEN_DATES if node['item'] == self.value_of(kind)), None)
                if kind and node.get('option') != 'yes':
                    nodes.append({'kind': 'element', 'tag': 'div', 'when': {'answered': item(node['item'])}, 'items': [
                        'Ob. Date', ' ', {'kind': 'value', 'value': {'first': [item(kind + 'Date'), TODAY_TEXT]}}]})
                    return
                if node['item'] in self.SHARED and node['item'].endswith('Comments'):
                    nodes.append(self.differing(node['item']))
                    return
                if node['item'] == 'value_assessment_':
                    nodes[index] = {'kind': 'element', 'tag': 'div', 'region': 'assessment', 'collapsed': True, 'items': [node]}
            else:
                self.arrange(node.get('items', []))

    # ---- the rules

    def rules(self, questions):
        super().rules(questions)
        self.name(questions)
        self.start()
        self.exams()
        self.groups()
        self.dates()
        self.check()
        self.file()
        # onSaveExit 93-103. FrmFormAction.java 146-150 saved without a change as well; its line in the encounter came with "Save and Exit" only (230-237).
        self.lifecycle.update({'saveWhen': 'always', 'enterSaves': True, 'encounterText': 'See Vascular Tracker Template',
                               'confirmSave': {'saveExit': self.message('Are you sure you wish to save and close this window?')}})

    def name(self, questions):
        def give(key, words):
            questions[key]['text'] = words
            self.screen.controls.get(key, {}).pop('label', None)
        for kind in self.readings():
            give(self.value_of(kind), self.named(kind))
            if questions[self.value_of(kind)]['type'] == 'choice':
                questions[self.value_of(kind)]['options'] = [{'code': 'yes', 'display': 'Yes'}, {'code': 'no', 'display': 'No'}]
            for part in ('Date', 'Comments'):
                key = self.shared(kind, part)
                if key and key not in self.SHARED:
                    give(key, f'{self.named(kind)}: {part.lower()}')
        for key, (_, _, _, words) in self.SHARED.items():
            give(key, words)
        for column, key in self.members().items():
            part = self.SHARED[key][1]
            give(column, f'{self.named(column.removesuffix(part))}: {part.lower()}')
        for key, words in self.NOTES.items():
            give(key, words)
        give(self.VISIT, 'FP Visit Date')

    def start(self):
        """FrmSetupFormAction.java 119, 139, 236-238."""
        for key in [self.VISIT, *self.seen_dates(), *(kind + 'Date' for kind in self.HIDDEN_DATES)]:
            self.prefills[key] = {'item': key, 'value': TODAY_TEXT, 'record': 'always'}

    def groups(self):
        """
        G40. The box of a group says something about a finding when the finding was entered or changed here, or when the clinician changed the box itself. Every other column keeps what
        is stored. A day that a command put into an empty box is no change of the box. A new record starts with today in the box, so a finding without an answer gets no day.
        """
        for column, box in self.members().items():
            part = self.SHARED[box][1]
            none = TODAY_TEXT if part == 'Date' else ''
            now, before = {'first': [item(box), none]}, {'first': [{'stored': box}, none]}
            anew = {'or': [changed(self.value_of(column.removesuffix(part))), {'not': {'eq': [now, before]}}]}
            self.calculations.append({'item': column, 'value': {'if': [anew, now, {'stored': column}]}})

    def differing(self, comments):
        """G40: names every finding of a group whose stored date or comment is another one than the box shows. The finding to which both boxes belong cannot differ."""
        kinds, lines = [kind for kind in self.SHARED[comments][2] if {kind + 'Date', kind + 'Comments'} & self.members().keys()], []
        for kind in kinds:
            parts = []
            for part, nothing in (('Date', 'no date'), ('Comments', 'no comment')):
                own, box = self.own(kind, part), self.shared(kind, part)
                if own == box:
                    continue
                differs = {'and': [{'anyAnswered': [item(own), item(self.value_of(kind))]}, {'not': {'eq': [{'first': [item(own), '']}, {'first': [item(box), '']}]}}]}
                parts.append({'if': [differs, {'first': [item(own), nothing]}, None]})
            name = f'differing{kind}'
            self.derived[name] = {'type': 'text', 'value': {'join': [', ', *parts]} if len(parts) > 1 else parts[0]}
            lines.append({'kind': 'element', 'tag': 'div', 'when': {'answered': {'derived': name}}, 'items': [self.said(kind, 'typeDesc') + ': ', {'kind': 'value', 'value': {'derived': name}, 'lines': True}]})
        some = {'anyAnswered': [{'derived': f'differing{kind}'} for kind in kinds]}
        return {'kind': 'element', 'tag': 'div', 'when': some, 'classes': ['notice'], 'attributes': {'role': 'note'}, 'items': ['Recorded with another date or comment:', *lines]}

    def seen_dates(self):
        return [key for key, (_, part, _, _) in self.SHARED.items() if part == 'Date'] + [f'value_{kind}Date_' for kind in self.LABS]

    def exams(self):
        """
        DMCheck 517-562, disableFTExam and disableEyeExam: a closed control was not sent, so its answer was not stored. The script of OSCAR 19 stopped before HbA1c and Diabetes
        Counselling; original CARLOS repaired it (page 585-624).
        """
        feet, eyes = [self.value_of(kind) for kind in self.FEET], [self.value_of(kind) for kind in self.EYES]
        diabetic = [*eyes, 'value_HbA1Value_', 'value_HbA1Comments_', 'value_DiaCValue_', 'value_DiaCComments_']
        self.dependencies += [{'items': feet, 'when': {'derived': 'hasFootExam'}, 'effect': 'enable', 'otherwise': 'clear'},
                              {'items': diabetic, 'when': {'derived': 'hasEyeExam'}, 'effect': 'enable', 'otherwise': 'clear'},
                              {'items': ['value_HbA1Date_'], 'when': {'derived': 'hasEyeExam'}, 'effect': 'enable', 'otherwise': 'keep'}]
        steps = [{'do': 'toggle', 'regions': [region], 'show': is_open, 'when': condition if is_open else {'not': condition}}
                 for region, condition in (('examinationFoot', {'derived': 'hasFootExam'}), ('examinationEye', {'derived': 'hasEyeExam'})) for is_open in (True, False)]
        self.action('showExams', *steps, readOnly=True)
        self.events += [{'on': 'open', 'command': 'showExams'}, {'on': 'change', 'items': ['value_DMValue_', 'value_PVDValue_'], 'command': 'showExams'}]

        # controlFTExam 299-342 closed the button "Yes" of six questions after "No", and did not look when the record was opened.
        whole, others, referral = self.value_of('FTEx'), [self.value_of(kind) for kind in self.FEET[1:-1]], self.value_of('FTRe')
        none = {'eq': [item(whole), 'no']}
        closed = {'and': [none, {'not': {'eq': [{'stored': whole}, 'no']}}]}
        # The day of the first finding is the box itself: an empty one gets today together with the answer.
        first = self.value_of(self.SHARED['FTDate'][0])
        self.action('answerFootExam', {'do': 'assign', 'when': none, 'assign': [*({'item': key, 'value': 'no'} for key in others),
                                                                                {'item': 'FTDate', 'value': TODAY_TEXT, 'ifEmpty': True, 'when': {'not': {'eq': [item(first), 'no']}}},
                                                                                {'item': referral, 'value': None, 'when': {'eq': [item(referral), 'yes']}}]})
        refused = {'and': [closed, {'eq': [{'var': 'answer'}, 'yes']}]}
        message = 'Significant Pathology of the foot exam is answered No. Change that answer first.'
        for name, value in (('keepNo', 'no'), ('keepOpen', None)):
            self.action(name, {'do': 'stop', 'when': {'not': refused}}, {'do': 'assign', 'assign': [{'item': {'var': 'answer'}, 'value': value}]}, {'do': 'alert', 'message': message},
                        arguments={'answer': 'item'})
        self.events += [{'on': 'change', 'items': [whole], 'command': 'answerFootExam'},
                        *({'on': 'change', 'items': [key], 'command': {'name': 'keepNo', 'with': {'answer': key}}} for key in others),
                        {'on': 'change', 'items': [referral], 'command': {'name': 'keepOpen', 'with': {'answer': referral}}}]

    def dates(self):
        """FrmFormAction.java 208-214 stored today for a date without words. COR-11: the date of a reading without a date box is the day on which its value or comment was changed."""
        self.action('dateToday', {'do': 'assign', 'assign': [{'item': {'var': 'date'}, 'value': TODAY_TEXT}]}, arguments={'date': 'item'})
        self.action('dateTodayIfEmpty', {'do': 'assign', 'assign': [{'item': {'var': 'date'}, 'value': TODAY_TEXT, 'ifEmpty': True}]}, arguments={'date': 'item'})
        self.events += [{'on': 'change', 'items': [key], 'command': {'name': 'dateTodayIfEmpty', 'with': {'date': key}}} for key in self.seen_dates()]
        self.events += [{'on': 'change', 'items': [self.value_of(kind), f'value_{kind}Comments_'], 'command': {'name': 'dateToday', 'with': {'date': kind + 'Date'}}} for kind in self.CARRIED]
        # The original wrote today for every empty date at every save. Here only a reading that is entered gets it, so an earlier one without a day is not made one of today (G40).
        self.action('dateOfAnswer', {'do': 'assign', 'when': {'answered': {'trim': {'text': {'var': 'answer'}}}}, 'assign': [{'item': {'var': 'date'}, 'value': TODAY_TEXT, 'ifEmpty': True}]},
                    arguments={'date': 'item', 'answer': 'item'})
        for kind in self.readings():
            date = self.own(kind, 'Date')
            if date and date not in self.members() and kind not in self.CARRIED:
                key = self.value_of(kind)
                self.events.append({'on': 'change', 'items': [key], 'command': {'name': 'dateOfAnswer', 'with': {'date': date, 'answer': key}}})

    def check(self):
        """
        FrmFormAction.java 146-164 and 312-371: each value that is there, and its date with it. COR-26: every fault refuses, not only the last one. "Update VT" keeps what an earlier
        version accepted, as long as nobody changes it; "Save and Exit" writes the readings to the chart and so has to know that they are right.
        """
        for kind in self.readings():
            key, rule = self.value_of(kind), self.types[kind].find('validationRule')
            name, value, least, most = self.said(kind, 'typeDesc'), {'trim': item(key)}, rule.findtext('minValue'), rule.findtext('maxValue')
            if rule.findtext('isNumeric') == '1':
                number = {'number': value}
                self.refuse('range-' + kind, [key], when_valid(key, {'answered': number}, {'if': [{'answered': number}, {'and': [{'ge': [number, float(least)]}, {'le': [number, float(most)]}]}, False]}),
                            f'{name} is not in the range {least} through {most}')
            elif rule.findtext('isDate') == '1':
                self.refuse('format-' + kind, [key], when_valid(key, *day_of(value)), f'The date of {name} is invalid')
            elif kind == 'BP':
                self.refuse('format-BP', [key], self.pressure(key, value), 'Blood Pressure must be in ###/### format')
            box, date = self.shared(kind, 'Date'), self.own(kind, 'Date')
            if box in self.seen_dates():
                self.refuse('date-' + kind, list(dict.fromkeys([key, box, date])), {'or': [{'missing': item(key)}, when_valid(date, *day_of(item(date)))]}, f'The date of {name} is invalid')
        # 164: the visit always needs its day. It stays in the record and is no reading of the chart, so "Save and Exit" takes the day of an earlier version too.
        visit = item(self.VISIT)
        self.checks.append({'id': 'visitDate', 'items': [self.VISIT], 'severity': 'error', 'on': ['save'], 'scope': 'always',
                            'valid': {'and': [{'answered': {'trim': visit}}, {'or': [{'eq': [{'stored': self.VISIT}, visit]}, {'and': day_of(visit)}]}]},
                            'message': 'The date of FP Visit Date is invalid'})

    @staticmethod
    def pressure(key, value):
        """[0-9]{2,3}/[0-9]{2,3}, the lower number not above the upper one and neither above 300 (EctValidation.isValidBloodPressure)."""
        upper, lower = ({'at': [{'split': [value, '/']}, place]} for place in (0, 1))
        numbers = [{'and': [{'consistsOf': [part, DIGITS]}, {'in': [{'length': part}, [2, 3]]}]} for part in (upper, lower)]
        whole = {'eq': [{'length': value}, {'add': [{'length': upper}, {'length': lower}, 1]}]}
        return when_valid(key, *numbers, whole, {'le': [{'number': lower}, {'number': upper}]}, {'le': [{'number': upper}, 300]})

    def refuse(self, name, keys, valid, message):
        old = {'and': [{'not': {'eq': [{'submission': True}, 'saveExit']}}, *({'eq': [{'stored': key}, item(key)]} for key in keys)]}
        self.checks.append({'id': name, 'items': keys, 'severity': 'error', 'on': ['save'], 'scope': 'always', 'valid': {'or': [valid, old]}, 'message': message})

    def file(self):
        """
        write2MeasurementTable, FrmFormAction.java 224-228 and 376-412: "Save and Exit" writes each value that is there to the chart, unless the same reading of that day is there.
        checkMeasurmentTypes, FrmSetupFormAction.java, gave the clinic a measurement that it did not have, with the limits of VTForm.xml.

        G40: a reading has the date and the comment of its own column, and an unrelated edit files nothing again. The chart knows a reading with a date again. One that is stored without
        a date is filed when it is entered or changed here, or gets a date. A diagnosis has no date: it is filed when it is ticked here, or when the chart does not have it as its last word.
        """
        for kind in self.readings():
            key, date, comments = self.value_of(kind), self.own(kind, 'Date'), self.own(kind, 'Comments')
            gate = 'hasFootExam' if kind in self.FEET else 'hasEyeExam' if kind in (*self.EYES, 'HbA1', 'DiaC') else None
            is_tick = kind in (*self.TICKS, *self.COUNSELLING)
            answered = {'eq': [item(key), True]} if is_tick else {'answered': {'trim': item(key)}}
            values = {'type': kind, 'value': 'yes' if is_tick else item(key) if key.endswith('Value') else {'trim': item(key)},
                      'date': {'first': [{'toDate': [item(date), 'year-first']}, TODAY]} if date else TODAY, 'instruction': self.instruction(kind)}
            if comments:
                values['comments'] = item(comments)
            if date:
                due = {'or': [changed(key), {'answered': {'trim': item(date)}}]}
            else:
                same = {'and': [{'eq': [{'upper': row('type')}, kind.upper()]}, {'eq': [{'lower': {'trim': row('value')}}, 'yes']}]}
                due = {'or': [changed(key), {'eq': [{'countRows': [{'result': 'lastData'}, same]}, 0]}]}
            self.effects.append({'id': 'reading' + kind, 'operation': 'measurement.append@1', 'on': ['saveExit'], 'when': {'and': [answered, *([{'derived': gate}] if gate else []), due]},
                                 'input': {**values, 'definitions': [self.definition(kind)]}})

    def definition(self, kind):
        """Counts where the clinic has no such measurement. The rules that the seeds give to BG (yes, no, NA) and TCHL (0 to 10) refuse values that this form always accepted."""
        rule = self.types[kind].find('validationRule')
        out = {'type': kind, 'instruction': self.instruction(kind), 'name': self.said(kind, 'typeDisplayName'), 'rule': rule.findtext('name')}
        if kind in ('BG', 'TCHL'):
            out['replaces'] = True
        if self.said(kind, 'typeDesc'):
            out['description'] = self.said(kind, 'typeDesc')
        if rule.findtext('isNumeric') == '1':
            return {**out, 'least': float(rule.findtext('minValue')), 'most': float(rule.findtext('maxValue'))}
        return {**out, **({'date': True} if rule.findtext('isDate') == '1' else {'pressure': True} if kind == 'BP' else {'words': rule.findtext('regularExp')})}

    # ---- the table and the address

    def registration(self, out):
        """SetupForm was the address of every form of this kind; its name says which one."""
        for path in out['aliases']['paths']:
            path['query'] = {'formName': 'VTForm'}

    def storage_field(self, key, question):
        if question['type'] == 'boolean':
            return {'column': self.mapping.column(key).name, 'codec': 'flagText', 'yes': 'yes', 'ignoreCase': True}
        return None


# ---- Best Possible Medication History: formBPMH.jsp, BpmhFormHandler and BpmhDrug of OSCAR 19 and the same page of original CARLOS

NEW, SAVED = {'record': 'isNew'}, {'not': {'record': 'isNew'}}


def result(name, field=None):
    return {'result': name, **({'field': field} if field else {})}


def rows_of(name, condition=None):
    return {'countRows': [name] if condition is None else [name, condition]}


def node(tag, *items, **more):
    return {'kind': 'element', 'tag': tag, **more, **({'items': list(items)} if items else {})}


def shown(value, **more):
    return {'kind': 'value', 'value': value, **more}


def answer(key, **more):
    return {'kind': 'field', 'item': key, **more}


@form('bpmh')
class MedicationHistory(Behaviour):
    """
    One list of the medicines that a patient takes, kept with the chart as it was that day. A saved list is never edited. The lists of the earlier program are rows of a table with
    the medicines and the allergies as JSON text in two columns; they are read and never written.
    """
    BUNDLE = 'colcamex.formBPMH.'
    # Properties of a medicine in the stored text: the getters of BpmhDrug. The page shows the first ones; the others are what HOW and WHAT were made of.
    SHOWN = {'id': 'Number of the medicine in the chart', 'what': 'What I take', 'how': 'How I take it', 'why': 'Why I take it', 'instruction': 'Special instructions',
             'reportedMedication': 'Patient-reported medicine', 'patientReportedUse': 'Patient-reported use', 'dispenseUnitUnconfirmed': 'The dispensing unit is not confirmed',
             'conflictingWrittenQuantity': 'Quantity, as written', 'conflictingChartQuantity': 'Quantity, in the chart', 'recordedMinimumOnly': 'Recorded least dose, without a greatest one',
             'recordedMaximumOnly': 'Recorded greatest dose, without a least one', 'special': 'Text of the prescription', 'repeat': 'Repeats'}
    PARTS = {'genericName': 'Generic name', 'customName': 'Name of a custom medicine', 'dosage': 'Strength', 'drugForm': 'Form', 'takeMin': 'Dose, least', 'takeMax': 'Dose, greatest', 'unit': 'Unit',
             'method': 'Method', 'route': 'Route', 'freqCode': 'Frequency', 'prn': 'As needed', 'duration': 'Duration', 'durUnit': 'Unit of the duration', 'quantity': 'Quantity',
             'special_instruction': 'Instruction of the prescription', 'customInstructions': 'Custom instructions', 'customNote': 'Custom note', 'comment': 'Comment', 'comments': 'Comments',
             'codingSystem': 'Coding system', 'code': 'Code', 'atc': 'Medication ATC code', 'position': 'Position in the medication list of the chart', 'demographicId': 'Patient number (medication)',
             'outsideProviderName': 'Outside provider', 'outsideProviderOhip': 'Outside provider: OHIP number'}
    # Only in a list of today. BpmhForm2Handler.IGNORE_METHODS and @JsonIgnore kept these properties out of the stored text, so no old list has one.
    REVIEWED = {'reviewedVersion': 'Version of the chart entry that was reviewed', 'reviewChanged': 'New or changed chart medication', 'conflictingWrittenRepeats': 'Repeats, as written',
                'conflictingChartRepeats': 'Repeats, in the chart'}
    TYPED = ('what', 'how', 'why', 'instruction', 'reportedMedication', 'patientReportedUse')
    ALLERGY = {'id': 'Number of the allergy in the chart', 'description': 'Allergy', 'reaction': 'Reaction'}
    ALLERGY_PARTS = {'severityOfReactionDesc': 'Severity', 'severityOfReaction': 'Severity: code', 'typeDesc': 'Type', 'typeCode': 'Type: code', 'onSetOfReactionDesc': 'Onset of the reaction',
                     'onsetOfReaction': 'Onset of the reaction: code', 'startDateFormatted': 'Start date', 'startDate': 'Start date (as stored)', 'startDateFormat': 'Precision of the start date',
                     'ageOfOnset': 'Age of onset', 'lifeStageDesc': 'Life stage', 'lifeStage': 'Life stage: code', 'entryDate': 'Entered on (as stored)', 'providerNo': 'Entered by: number',
                     'lastUpdateDate': 'Last changed on (as stored)', 'archived': 'Archived', 'position': 'Position in the allergy list of the chart', 'demographicNo': 'Patient number (allergy)',
                     'allergyId': 'Number of the allergy (second copy)', 'drugrefId': 'Drug reference number', 'hiclSeqno': 'HICL sequence number', 'hicSeqno': 'HIC sequence number',
                     'agcsp': 'AGCSP', 'agccs': 'AGCCS', 'regionalIdentifier': 'Regional identifier', 'integratorResult': 'From another clinic', 'auditString': 'Technical description',
                     'allergyDisp': 'Name for the list', 'nonDrug': 'Not a drug', 'reactionType': 'Type of the reaction', 'atc': 'Allergy ATC code', 'pharmacological': 'Pharmacological class',
                     'chemical': 'Chemical class', 'substance': 'Substance', 'persistent': 'Stored in the chart (technical)'}
    FAMILY = {'familyDrName': ('Family physician: full name', 'name'), 'familyDrPhone': ('Family physician: phone', 'phone'), 'familyDrFax': ('Family physician: fax', 'fax')}
    # Words before the number of repeats in the last line of a prescription, PrescriptionDispensingFooter.java 57-80.
    REPEATS = ['Répétitions:', 'Repite:', 'Repetições:', 'ponownie:']
    NUMBERED = 30  # allergies in the numbered line of the paper; a longer list is joined without numbers
    TEMPLATE = '/src/main/resources/oscar/form/prop/bpmh_template_marked.pdf'
    GONE = 'Not in the chart any more as it is shown here.'

    def __init__(self, layout):
        layout.reports = {'format': 1, 'reports': {'print': self.paper()}}
        super().__init__(layout)

    @classmethod
    def hidden_parts(cls):
        return [name for name in (*cls.SHOWN, *cls.REVIEWED, *cls.PARTS) if name not in cls.TYPED]

    @staticmethod
    def drug(name):
        return item('medicine.' + name)

    POLISH = ['preparedon', 'preparedby', 'notes', 'familyDr.name', 'familyDr.phone', 'familyDr.fax', *('patient.' + name for name in ('name', 'gender', 'insurance', 'phone', 'allergies'))]

    def words(self, name):
        """A message of the original page, in all its languages."""
        return {'text': self.screen.message(self.BUNDLE + name)}

    def required(self, name):
        return {'text': self.screen.message('form.bpmh.' + name)}

    def filled(self, name, *values):
        """A message with {0} and {1}, for which a package needs names."""
        said = self.words(name)
        for language, text in self.screen.messages[said['text']].items():
            self.screen.messages[said['text']][language] = text.replace('{0}', '{first}').replace('{1}', '{second}')
        return {**said, 'with': dict(zip(('first', 'second'), values))}

    # ---- questions

    def printed_columns(self, screen, look):
        """The captured page is a sample. Its questions are replaced by those of extra_questions, its tree in after_layout."""
        self.layout.questionnaire['item'][0]['item'] = []

    def extra_questions(self, page):
        long = {*self.TYPED, 'special', 'special_instruction', 'customInstructions', 'comment', 'comments', 'description', 'reaction', 'auditString'}

        def rows(prefix, names):
            return [{'id': prefix + name, 'type': 'text' if name in long else 'string', 'text': text} for name, text in names.items()]
        return [{'id': 'allergies', 'type': 'group', 'text': 'Known allergies and reactions', 'max': 1000, 'items': rows('allergy.', {**self.ALLERGY, **self.ALLERGY_PARTS})},
                *({'id': key, 'type': 'string', 'text': text} for key, (text, _) in self.FAMILY.items()),
                {'id': 'medicines', 'type': 'group', 'text': 'Medications I take', 'max': 1000, 'items': rows('medicine.', {**self.SHOWN, **self.REVIEWED, **self.PARTS})},
                {'id': 'form.confirm', 'type': 'boolean', 'text': 'Patient was asked and is taking the non-prescription or natural health products listed above, or otherwise not taking any at this time.'},
                {'id': 'form.note', 'type': 'text', 'text': 'Notes'}]

    # ---- behaviour

    def rules(self, questions):
        self.lookups()
        self.derived = {'preparedBy': {'type': 'text', 'value': self.prepared('formattedName')}, 'preparedNumber': {'type': 'text', 'value': self.prepared('ohipNumber')},
                        'chartMedicines': {'type': 'text', 'value': {'join': ['|', {'each': [result('medicines'), row('version')]}]}},
                        'chartAllergies': {'type': 'text', 'value': {'join': ['|', {'each': [result('allergies'), self.allergy_key(row)]}]}},
                        'listedAllergies': {'type': 'text', 'value': {'join': ['|', {'each': ['allergies', self.allergy_key(lambda name: row('allergy.' + name))]}]}},
                        'allergyLine': {'type': 'text', 'value': self.allergy_line()}}
        for key, (_, field) in self.FAMILY.items():
            self.prefills[key] = {'item': key, 'value': result('familyDoctor', field), 'record': 'always'}
        # CARLOS stored "no" for a box that nobody ticked. Without an answer the paper would say "not recorded", which is only true of an older list.
        self.prefills['form.confirm'] = {'item': 'form.confirm', 'value': False, 'record': 'always'}
        self.fill()
        self.refusals()
        self.action('printList', {'do': 'print', 'report': 'print', 'save': 'always'}, readOnly=True)
        # The chart is compared in the transaction of the save. The rows are compared, not the lookup: a lookup that failed leaves no rows, and that is refused where the chart has some.
        self.effects.append({'id': 'review', 'operation': 'medication.review@1', 'on': ['save', 'saveExit'], 'input': {
            'versions': {'column': 'medicine.reviewedVersion'}, 'products': {'column': 'medicine.what'}, 'directions': {'column': 'medicine.how'}, 'reasons': {'column': 'medicine.why'},
            'withAllergies': True, 'allergyVersion': result('allergies', 'listVersion')}})
        self.lifecycle = {'saveWhen': 'always', 'readOnlyAfterSave': True, 'completeOn': ['save', 'saveExit']}

    def lookups(self):
        self.operations = {
            # BpmhFormHandler.java 463 and 579: every medicine that is not archived, by position.
            'medicines': {'operation': 'medication.list@1', 'load': 'open', 'when': NEW, 'input': {'scope': 'current', 'order': 'position', 'review': True}},
            'allergies': {'operation': 'allergy.list@1', 'load': 'open', 'when': NEW},
            'familyDoctor': {'operation': 'careTeam.member@1', 'load': 'open', 'when': NEW, 'input': {'role': 'family physician', 'noteName': 'familyphysician', 'notePhone': 'p', 'noteFax': 'f'}},
            # BpmhForm2Handler.historicalProvider: the table has the number of the provider as an integer, which loses its zeros.
            'author': {'operation': 'directory.provider@1', 'load': 'open', 'when': SAVED, 'input': {'number': {'record': 'author'}, 'active': False}},
            'authorWithZeros': {'operation': 'directory.provider@1', 'load': 'open',
                                'when': {'and': [SAVED, {'record': 'savedBefore', 'release': '3.0.0'}, {'lt': [{'length': {'record': 'author'}}, 6]}]},
                                'input': {'number': {'padLeft': [{'record': 'author'}, 6, '0']}, 'active': False}}}

    @staticmethod
    def prepared(field):
        """The person who is signed in, or who saved the list. Two people behind one number are nobody."""
        found = {'eq': [{'add': [rows_of(result('author')), rows_of(result('authorWithZeros'))]}, 1]}
        return {'if': [NEW, {'fact': 'provider.' + field}, {'if': [found, {'first': [result('author', field), result('authorWithZeros', field)]}, None]}]}

    @staticmethod
    def allergy_key(source):
        """What the list says of an allergy. A changed reaction is another entry."""
        return {'concat': ['[', source('id'), '] ', source('description'), ' / ', source('reaction'), ';']}

    def allergy_line(self):
        """BpmhFormBean.java 258-280: "1. FAKECILLIN , RX: FAKE rash 2. ..." """
        said = {'concat': [{'first': [row('allergy.description'), 'Unknown']}, {'if': [{'answered': row('allergy.reaction')}, {'concat': [' , RX: ', row('allergy.reaction')]}, None]}]}
        every = {'each': ['allergies', said]}
        numbered = [{'if': [{'gt': [rows_of('allergies'), place]}, {'concat': [f'{place + 1}. ', {'at': [every, place]}]}, None]} for place in range(self.NUMBERED)]
        return {'if': [{'le': [rows_of('allergies'), self.NUMBERED]}, {'join': [' ', *numbered]}, {'join': ['; ', every]}]}

    def fill(self):
        """
        The rows of a new list. Read again, a row that is still the same in the chart stays with what was typed beside it, a new or changed one is added and marked, and one that is gone
        is marked and can be removed.
        """
        chart = {'reviewedVersion': 'version', 'id': 'id', 'what': 'product', 'how': 'directions', 'why': 'reason', 'recordedMinimumOnly': 'minimumOnly', 'recordedMaximumOnly': 'maximumOnly',
                 'conflictingWrittenQuantity': 'writtenQuantity', 'conflictingChartQuantity': 'chartQuantity', 'conflictingWrittenRepeats': 'writtenRepeats', 'conflictingChartRepeats': 'chartRepeats'}
        assign = {'medicine.' + name: row(field) for name, field in chart.items()}
        assign['medicine.dispenseUnitUnconfirmed'] = {'if': [row('unitUnconfirmed'), 'true', None]}
        medicines = {'do': 'rows', 'group': 'medicines', 'action': 'fill', 'assign': assign, 'when': NEW,
                     'from': {'where': [result('medicines'), {'not': {'in': [row('version'), {'column': 'medicine.reviewedVersion'}]}}]}}
        # The original loaded the whole form again when the window of the care team was closed, and everything typed was lost.
        doctor = [{'do': 'invoke', 'operation': 'familyDoctor'}, {'do': 'assign', 'assign': [{'item': key, 'value': result('familyDoctor', field)} for key, (_, field) in self.FAMILY.items()]}]
        self.links['careTeam'] = {'to': 'careTeam', 'width': 700, 'height': 400}
        self.action('editCareTeam', {'do': 'open', 'link': 'careTeam'},
                    {'do': 'confirm', 'message': 'When you have finished in the window of the care team: read the family physician from the chart again?'}, *doctor)
        added = {'where': [result('allergies'), {'not': {'contains': [{'derived': 'listedAllergies'}, self.allergy_key(row)]}}]}
        allergies = {'do': 'rows', 'group': 'allergies', 'action': 'fill', 'assign': {f'allergy.{name}': row(name) for name in ('id', 'description', 'reaction')}, 'when': NEW, 'from': added}
        # Two events, because a command ends where a list could not be read. The other list is still shown.
        self.events += [{'on': 'open', 'command': self.action('readMedicines', medicines)}, {'on': 'open', 'command': self.action('readAllergies', allergies)}]
        moved = {'or': [{'answered': row('medicine.reviewChanged')}, self.gone(row('medicine.reviewedVersion'))]}
        self.action('readAgain', {'do': 'invoke', 'operation': 'medicines'}, {**medicines, 'assign': {**assign, 'medicine.reviewChanged': 'true'}},
                    {'do': 'alert', 'when': {'gt': [rows_of('medicines', moved), 0]}, 'message': self.words('review.changed')},
                    {'do': 'invoke', 'operation': 'allergies'},
                    {'do': 'alert', 'when': {'or': [{'gt': [{'countRows': [added]}, 0]}, {'gt': [rows_of('allergies', self.gone_allergy(row)), 0]}]},
                     'message': 'The allergies in the chart changed during the review. Check the list of allergies again before saving or printing.'}, allergies, *doctor)

    @staticmethod
    def gone(version):
        """A row of the chart that the chart does not have any more in this form."""
        return {'and': [{'answered': version}, {'not': {'contains': [{'derived': 'chartMedicines'}, version]}}]}

    def gone_allergy(self, source=item):
        return {'and': [{'answered': source('allergy.id')}, {'not': {'contains': [{'derived': 'chartAllergies'}, self.allergy_key(lambda name: source('allergy.' + name))]}}]}

    @staticmethod
    def incomplete(source):
        """formBPMH.jsp 279-298: a medicine of the chart without HOW or WHY. A least or a greatest dose alone is an answer, because the page can say it."""
        how = {'anyAnswered': [source('medicine.' + name) for name in ('how', 'recordedMinimumOnly', 'recordedMaximumOnly')]}
        return {'and': [{'answered': source('medicine.reviewedVersion')}, {'or': [{'not': how}, {'missing': source('medicine.why')}]}]}

    def refusals(self):
        """formBPMH.jsp 353-366, and 398-405 of the page of CARLOS. The conditions are about the answers, so a lookup that failed cannot satisfy them."""
        def refuse(name, valid, message, *items):
            self.checks.append({'id': name, 'items': list(items), 'severity': 'error', 'on': ['save'], 'scope': 'always', 'valid': valid, 'message': message})
        refuse('medicationData', {'not': self.incomplete(item)}, self.required('missingMedicationData'), 'medicine.how', 'medicine.why')
        refuse('reportedName', {'or': [{'answered': self.drug('reviewedVersion')}, {'answered': {'trim': self.drug('reportedMedication')}}]}, self.words('reported.nameRequired'),
               'medicine.reportedMedication')
        chart = {'answered': row('medicine.reviewedVersion')}
        refuse('medicinesAgain', {'and': [{'eq': [rows_of('medicines', chart), rows_of(result('medicines'))]}, {'eq': [rows_of('medicines', self.gone(row('medicine.reviewedVersion'))), 0]}]},
               self.words('review.changed'))
        refuse('allergies', {'gt': [rows_of('allergies'), 0]}, self.required('allergyNotationRequired'))
        # Every allergy of the chart is in the list once, as the chart has it. The operation then compares the version of what was read here with the chart of that moment.
        refuse('allergiesAgain', {'and': [{'eq': [rows_of('allergies'), rows_of(result('allergies'))]}, {'eq': [rows_of('allergies', self.gone_allergy(row)), 0]}]},
               'The list of allergies is not the one of the chart. Reload the chart and check the allergies again.')
        refuse('provider', {'answered': {'fact': 'provider.formattedName'}}, self.words('error.missing.provider'))

    # ---- the page

    def after_layout(self, out):
        self.screen.media['bpmh.pdf'] = LOCAL['originalPages'][0].split('/src/main/')[0] + self.TEMPLATE
        read, kept = {'control': 'readout'}, {'control': 'hidden', 'group': 'details'}

        def typed(name, rows):
            return {'control': 'textarea', 'rows': rows, 'autoGrow': True, 'label': self.words(name)}
        out['controls'] = {**{'allergy.' + name: kept for name in ('id', *self.ALLERGY_PARTS)}, 'allergy.description': read, 'allergy.reaction': read, **{key: read for key in self.FAMILY},
                           **{'medicine.' + name: read for name in ('what', 'how', 'why')}, **{'medicine.' + name: kept for name in self.hidden_parts()},
                           'medicine.reportedMedication': typed('reported.medication', 1), 'medicine.patientReportedUse': typed('reported.use', 2), 'medicine.instruction': typed('drugs.instructions', 2),
                           'form.confirm': {'control': 'checkbox'}, 'form.note': typed('notes', 4)}
        out['styles'] += [{'select': 'textarea', 'set': {'width': '100%', 'box-sizing': 'border-box', 'font-family': 'inherit', 'font-size': 'inherit'}},
                          {'select': '.kept-lines', 'set': {'white-space': 'pre-wrap'}}, {'select': '.cell-missing', 'set': {'border': 'medium solid red'}},
                          {'select': '.allergy-list', 'set': {'margin': '0', 'padding-left': '1.5em'}}, {'select': '.line', 'set': {'display': 'block'}}]
        # Nothing of the captured tree is used, so none of its boxes is left over either.
        self.screen.open.clear()
        self.screen.placed.update(dict.fromkeys(self.screen.questions))
        page = out['pages'][0]
        top, foot = page['items'][0].get('style', {}), page['items'][-1].get('style', {})
        page['items'] = [self.heading(top), self.patient(), self.family_physician(), self.medicines(), self.confirmation(), self.notes(), self.buttons(), node('div', node('span', self.say('formowner')), style=foot)]
        # COR-135. A letter stands at the end of eleven Polish labels, in the place of the colon. Last, because every use reads the message again.
        for name in self.POLISH:
            label = self.screen.messages[self.words(name)['text']]
            label['pl'] = label['pl'].removesuffix('\u017a')

    def say(self, name):
        return {'kind': 'text', 'text': self.words(name)}

    @staticmethod
    def section(*rows, classes='table-ruled'):
        return node('div', node('table', *rows, classes=[classes]), classes=['div-wide'])

    def heading(self, style):
        """O 96-138. The words "Last saved on" of CARLOS are true; OSCAR 19 called the same date "Printed on"."""
        def day(value):
            return shown({'format': [value, 'dd/MM/yyyy']})
        name, prepared = {'derived': 'preparedBy'}, {'if': [NEW, TODAY, {'record': 'created'}]}
        by = node('span', self.say('preparedby'), ' ', node('span', shown(name), ' (', shown({'derived': 'preparedNumber'}, empty=self.words('error.unknown')), ')', when={'answered': name}),
                  node('span', self.say('error.unknown'), node('span', ' (', shown({'record': 'author'}), ')', when=SAVED), classes=['red'], when={'missing': name}), classes=['line'])
        return node('div', node('h1', self.say('title'), style={'float': 'left', 'font-size': '2.1em', 'font-weight': '500', 'line-height': '1.2', 'margin-bottom': '0', 'margin-top': '0'}),
                    node('div', by, node('span', self.say('preparedon'), ' ', day(prepared), classes=['line'], styleWhen=[{'when': {'missing': prepared}, 'classes': ['red']}]),
                         node('span', self.say('savedon'), ' ', day({'record': 'edited'}), classes=['line'], when={'answered': {'record': 'edited'}}),
                         style={'float': 'left', 'width': '33%', 'margin-left': '25px'}), style=style)

    @staticmethod
    def unread(name, place):
        """
        A chart that could not be read must not look like a patient without medicines or allergies. The entry never has a row; the engine says in its place what is not available.
        Of a stored list that cannot be read the repeated part says the same by itself.
        """
        return [{'kind': 'each', 'from': {'where': [result(name), False]}, 'items': [place]}]

    def patient(self):
        """O 147-186, with the chart of today also over a saved list: neither program kept these details."""
        def title(name, **more):
            return node('td', self.say(name), classes=['columntitle'], **more)

        def fact(value, **more):
            return node('td', shown(value), classes=['cell-ruled'], **more)
        # COR-130. The label ends with a note about the order of the date that was never true: the page and the paper write yyyy-MM-dd.
        birth = self.words('patient.dob')
        for language, text in self.screen.messages[birth['text']].items():
            self.screen.messages[birth['text']][language] = text.partition('<span')[0].strip()
        chart, two = lambda name: {'fact': 'patient.' + name}, {'attributes': {'rowspan': '2'}}
        gone = node('span', ' ', node('strong', self.GONE), ' ', {'kind': 'button', 'command': {'name': 'rowRemove', 'with': {'group': 'allergies'}}}, classes=['red'], when={'and': [NEW, self.gone_allergy()]})
        entry = node('li', answer('allergy.description'), node('span', ' , RX: ', answer('allergy.reaction'), when={'answered': item('allergy.reaction')}), gone,
                     *(answer('allergy.' + name) for name in ('id', *self.ALLERGY_PARTS)))
        lack = self.unread('allergies', '')
        known = node('tr', node('td', self.say('patient.allergies'), style={'width': '20%', 'border-style': 'solid', 'border-width': 'thin', 'font-weight': '500', 'text-align': 'right'}),
                     node('td', node('ol', {'kind': 'repeat', 'group': 'allergies', 'items': [entry]}, classes=['allergy-list']), *lack))
        return node('div', node('table', node('tr', node('th', self.say('patient'), classes=['head-ruled'], attributes={'colspan': '6'})),
                                node('tr', title('patient.name', **two), fact(chart('fullName'), **two), title('patient.insurance'), fact(chart('hin')), title('patient.gender'), fact(chart('sex'))),
                                node('tr', node('td', {'kind': 'text', 'text': birth}, classes=['columntitle']), fact({'format': [chart('birthDate'), 'yyyy-MM-dd']}), title('patient.phone'), fact(chart('phone'))),
                                classes=['table-ruled']),
                    node('table', known, style={'border-style': 'solid', 'border-width': 'thin', 'margin-top': '5px'}), classes=['div-wide'])

    def family_physician(self):
        """O 190-235. The button is there without a member too, because that is when somebody has to be added."""
        cells = []
        for label, key in zip(('familyDr.name', 'familyDr.phone', 'familyDr.fax'), self.FAMILY):
            # A lookup that failed is not "unknown": the condition then has no answer, and the page says so here.
            missing = {'and': [{'missing': item(key)}, {'or': [SAVED, {'ge': [rows_of(result('familyDoctor')), 0]}]}]}
            cells += [node('td', self.say(label), classes=['columntitle']), node('td', answer(key), node('span', self.say('error.unknown'), classes=['red'], when=missing), classes=['cell-ruled-2'])]
        edit = {'kind': 'button', 'command': 'editCareTeam', 'label': 'edit'}
        cells.append(node('td', edit, when=NEW, style={'width': '10%', 'background-color': '#cccccc', 'text-align': 'center'}))
        return self.section(node('tr', node('th', self.say('familyDr'), attributes={'colspan': '7'})), node('tr', *cells))

    def medicines(self):
        head = [node('td', self.say(f'drugs.{name}'), node('span', self.say(f'drugs.{name}.sub'), classes=['smalltext']), classes=['columntitle-2'])
                for name in ('what', 'how', 'why', 'instructions')]
        lack = self.unread('medicines', node('tr', node('td', attributes={'colspan': '4'})))
        table = node('table', node('tr', node('th', self.say('drugs'), classes=['head-ruled'], attributes={'colspan': '4'})), node('tr', *head),
                     node('tbody', {'kind': 'repeat', 'group': 'medicines', 'items': [self.medicine()]}, *lack), classes=['table-ruled'])
        add = {'kind': 'button', 'command': {'name': 'rowAdd', 'with': {'group': 'medicines'}}, 'label': self.words('reported.add'), 'when': NEW}
        return node('div', table, add, classes=['div-wide'])

    def medicine(self):
        """One row, O 262-319 and 385-498 of the page of CARLOS."""
        drug = self.drug

        def note(words, when):
            return node('div', node('strong', {'kind': 'text', 'text': words}), when=when, attributes={'role': 'note'})

        def both(*names):
            return {'allAnswered': [drug(name) for name in names]}

        def small(name, key):
            return node('span', {'kind': 'text', 'text': self.filled(name, drug(key))}, classes=['smalltext'], when=both(key))
        chart, gone = {'answered': drug('reviewedVersion')}, {'and': [NEW, self.gone(drug('reviewedVersion'))]}
        reported = {'or': [{'answered': drug('reportedMedication')}, {'and': [NEW, {'not': chart}]}]}
        without_how, without_why = {'not': {'anyAnswered': [drug('how'), drug('recordedMinimumOnly'), drug('recordedMaximumOnly')]}}, {'missing': drug('why')}

        def unavailable(missing):
            return node('div', self.say('review.unknown'), when={'and': [missing, {'not': reported}]})

        def red(missing):
            return [{'when': {'and': [NEW, chart, missing]}, 'classes': ['cell-missing']}]
        written = self.written_repeats()
        what = node('td', node('div', answer('medicine.what', classes=['kept-lines']), when={'answered': drug('what')}), unavailable({'missing': drug('what')}),
                    node('div', node('label', self.say('reported.medication'), **{'for': 'medicine.reportedMedication'}), answer('medicine.reportedMedication'), when=reported),
                    node('div', node('strong', self.say('review.rowChanged')), classes=['red'], when={'and': [NEW, {'answered': drug('reviewChanged')}, {'not': gone}]}),
                    node('div', node('strong', self.GONE), classes=['red'], when=gone), *(answer('medicine.' + name) for name in self.hidden_parts()), classes=['cell-ruled'])
        how = node('td', note(self.words('review.unconfirmedDispenseUnit'), {'eq': [drug('dispenseUnitUnconfirmed'), 'true']}),
                   note(self.filled('review.dispenseConflict', drug('conflictingWrittenQuantity'), drug('conflictingChartQuantity')), both('conflictingWrittenQuantity', 'conflictingChartQuantity')),
                   note(self.filled('review.repeatConflict', drug('conflictingWrittenRepeats'), drug('conflictingChartRepeats')), both('conflictingWrittenRepeats', 'conflictingChartRepeats')),
                   note(self.filled('review.repeatConflict', written, drug('repeat')), self.repeats_differ(written)),
                   node('div', answer('medicine.how', classes=['kept-lines']), when={'answered': drug('how')}),
                   node('div', self.say('review.directionsUnconfirmed'), small('review.minimumOnly', 'recordedMinimumOnly'), small('review.maximumOnly', 'recordedMaximumOnly'),
                        when={'and': [{'missing': drug('how')}, {'not': without_how}]}),
                   unavailable(without_how),
                   node('div', node('label', self.say('reported.use'), **{'for': 'medicine.patientReportedUse'}), answer('medicine.patientReportedUse'),
                        when={'or': [NEW, {'answered': drug('patientReportedUse')}]}), classes=['cell-ruled'], styleWhen=red(without_how))
        remove = {'kind': 'button', 'command': {'name': 'rowRemove', 'with': {'group': 'medicines'}}, 'label': self.words('reported.remove'), 'when': {'and': [NEW, {'or': [{'not': chart}, gone]}]}}
        why = node('td', node('div', answer('medicine.why', classes=['kept-lines']), when={'answered': drug('why')}), unavailable(without_why), remove, classes=['cell-ruled'], styleWhen=red(without_why))
        return node('tr', what, how, why, node('td', answer('medicine.instruction'), classes=['cell-ruled']))

    def written_repeats(self):
        """The number of repeats in the last line of a stored prescription. Both programs wrote that line themselves, once."""
        text = self.drug('special')
        for label in self.REPEATS:
            text = {'replace': [text, label, 'Repeats:']}
        parts = {'split': [text, 'Repeats:']}
        return {'if': [{'missing': {'at': [parts, 2]}}, {'at': [{'split': [{'trim': {'at': [{'lines': {'at': [parts, 1]}}, 0]}}, ' ']}, 0]}, None]}

    def repeats_differ(self, written):
        """BpmhDrug.getConflictingWrittenRepeats of CARLOS, which also looked at a saved list. A new row has the answer of the operation instead."""
        return {'and': [SAVED, {'answered': written}, {'answered': {'number': self.drug('repeat')}}, {'not': {'eq': [{'number': written}, {'number': self.drug('repeat')}]}}]}

    def confirmation(self):
        absent = node('span', ' (not recorded)', when={'and': [SAVED, {'missing': item('form.confirm')}]})
        return self.section(node('tr', node('td', node('label', answer('form.confirm'), ' ', self.say('confirm')), absent)), classes='table-shaded')

    def notes(self):
        return node('div', node('table', node('tr', node('td', self.say('notes'))), node('tr', node('td', answer('form.note')))), classes=['div-wide'])

    def buttons(self):
        """O 349-380. The buttons stay beside the reason why they refuse."""
        def red(text, when):
            return node('div', {'kind': 'text', 'text': text}, classes=['red'], when={'and': [NEW, when]})

        def press(name, command, **more):
            return {'kind': 'button', 'command': command, 'label': self.words(name), **more}
        return self.section(node('tr', node('td', red(self.required('missingMedicationData'), {'gt': [rows_of('medicines', self.incomplete(row)), 0]}),
                                            # "None" is only said of a list that could be read.
                                            red(self.required('allergyNotationRequired'), {'and': [{'eq': [rows_of('allergies'), 0]}, {'ge': [rows_of(result('allergies')), 0]}]}),
                                            red(self.words('error.missing.provider'), {'missing': {'fact': 'provider.formattedName'}}),
                                            press('print', 'printList'), ' ', press('save', 'save', when=NEW), ' ', press('review.retry', 'readAgain', when=NEW))), classes='table-shaded')

    # ---- the paper

    def paper(self):
        """
        The first page of the template of original CARLOS, at the places of its fields. Its other pages were never filled in. The template of OSCAR 19 has a printed "x" in the box
        "Patient was asked" (COR-112).
        """
        def top(y):
            return round(792 - y, 1)

        def box(value, left, bottom, right, upper, **more):
            return {'kind': 'text', 'value': value, 'x': round(left + 1, 1), 'y': top(upper), 'anchor': 'top', 'width': round(right - left - 2, 1), 'height': round(upper - bottom, 1), 'leading': 8,
                    'wrap': True, 'minSize': 5.5, 'overflow': 'continue', **more}
        fact, drug = lambda name: {'fact': 'patient.' + name}, self.drug

        def beside(name, before, after=''):
            return {'if': [{'answered': drug(name)}, {'concat': [before, drug(name), *([after] if after else [])]}, None]}

        def differs(what, one, other):
            return {'if': [{'allAnswered': [one, other]}, {'concat': [f'\nVerify {what}. Written: ', one, '. Chart: ', other, '.']}, None]}

        def unless_reported(value):
            return {'first': [value, {'if': [{'answered': drug('reportedMedication')}, None, 'Unavailable']}]}
        written = self.written_repeats()
        # BpmhDrug.getHowForPrint of CARLOS, with what the patient reports behind it as on its continuation page.
        how = {'concat': [{'first': [drug('how'), beside('recordedMinimumOnly', 'Directions unconfirmed. Recorded minimum: ', '. Maximum unconfirmed.'),
                                     beside('recordedMaximumOnly', 'Directions unconfirmed. Recorded maximum: ', '. Minimum unconfirmed.'), {'if': [{'answered': drug('reportedMedication')}, None, 'Unavailable']}]},
                          {'if': [{'eq': [drug('dispenseUnitUnconfirmed'), 'true']}, '\nVerify the dispensing unit against the original prescription.', None]},
                          differs('dispensing quantity', drug('conflictingWrittenQuantity'), drug('conflictingChartQuantity')),
                          differs('repeats', drug('conflictingWrittenRepeats'), drug('conflictingChartRepeats')),
                          {'if': [self.repeats_differ(written), {'concat': ['\nVerify repeats. Written: ', written, '. Chart: ', drug('repeat'), '.']}, None]},
                          beside('patientReportedUse', '\nPatient-reported use: ')]}
        what = {'join': ['\n', unless_reported(drug('what')), beside('reportedMedication', 'Patient-reported medicine: ')]}
        small = {'font': {'size': 7}, 'leading': 7.6, 'minSize': 5}
        cells = [box(what, 24.5, 504, 198.7, 520.6, **small), box(how, 201.6, 504, 375.8, 520.6, item=['medicine.how', 'medicine.patientReportedUse'], **small), box(unless_reported(drug('why')), 378, 504, 496.1, 520.6, **small),
                 box(drug('instruction'), 498.2, 504, 589.7, 520.6, **small)]

        def unknown(value):
            return {'first': [value, 'Unknown']}
        by = {'first': [{'derived': 'preparedBy'}, {'concat': ['Unknown (', {'record': 'author'}, ')']}]}
        marks = [box(by, 435, 742, 528, 754), box(unknown({'derived': 'preparedNumber'}), 530, 742, 589, 754), box({'format': [{'record': 'created'}, 'dd/MM/yyyy']}, 434.2, 727, 560.9, 738),
                 box(fact('fullName'), 83, 657, 258, 690), box(fact('hin'), 321.8, 679, 430.6, 691), box(fact('sex'), 498.2, 679, 588.2, 691),
                 box({'format': [fact('birthDate'), 'yyyy-MM-dd']}, 322.6, 657.4, 430.6, 674.6), box(fact('phone'), 499, 657.4, 588.2, 674.6),
                 box({'derived': 'allergyLine'}, 153, 638, 590, 654, item=['allergy.description', 'allergy.reaction'], **small),
                 box(unknown(item('familyDrName')), 79.9, 609, 259.9, 625), box(unknown(item('familyDrPhone')), 321.8, 609, 430.6, 625), box(unknown(item('familyDrFax')), 498.2, 609, 588.2, 625),
                 {'kind': 'rows', 'from': {'rows': 'medicines'}, 'step': 18.52, 'max': 17, 'overflow': 'continue', 'marks': cells},
                 {'kind': 'mark', 'when': {'eq': [item('form.confirm'), True]}, 'x': 50.4, 'y': top(202.7), 'size': 8, 'symbol': 'check', 'align': 'center', 'anchor': 'middle'},
                 {'kind': 'caption', 'text': '(not recorded)', 'x': 448, 'y': top(200), 'font': {'size': 7}, 'when': {'missing': item('form.confirm')}},
                 box(item('form.note'), 26.6, 135.4, 588.2, 187.2)]
        header = [{'label': 'Patient', 'value': fact('fullName')}, {'label': 'Date of birth', 'value': fact('birthDate')}, {'label': 'PHN', 'value': fact('hin')}]
        return {'title': 'Best Possible Medication History (BPMH)', 'file': 'bpmh', 'shows': 'saved', 'origin': 'top', 'font': {'size': 8}, 'continuation': {'header': header},
                'sheets': [{'id': 'page-1', 'size': [612, 792], 'background': {'asset': 'assets/bpmh.pdf', 'page': 1}, 'marks': marks}], 'unplaced': self.unprinted()}

    def unprinted(self):
        """Answers that no sheet repeats as they are."""
        def omit(key, reason, **more):
            return {'item': key, 'print': 'omit', 'reason': reason, **more}
        in_words = ('dispenseUnitUnconfirmed', 'conflictingWrittenQuantity', 'conflictingChartQuantity', 'recordedMinimumOnly', 'recordedMaximumOnly', 'conflictingWrittenRepeats', 'conflictingChartRepeats')
        technical = 'Neither program printed it: it says how the entry stands in the chart.'
        return [*(omit('allergy.' + key, 'It stands in the line of allergies.', when={'answered': {'derived': 'allergyLine'}}) for key in ('description', 'reaction')),
                *(omit('medicine.' + key, 'The words in the column HOW say it.' if key in in_words else technical if key in ('id', *self.REVIEWED) else
                       'Neither program printed it. The columns WHAT and HOW were made of it when the list was saved.') for key in self.hidden_parts()),
                *(omit('allergy.' + key, technical) for key in ('id', *self.ALLERGY_PARTS))]

    # ---- the table

    def storage_field(self, key, question):
        return {} if question['type'] == 'group' else {'column': {'form.confirm': 'otc_reviewed', 'form.note': 'note'}.get(key, key)}

    def storage(self, out):
        """The two columns of the lists have no other purpose. JsonUtil wrote every getter as one property of an object, and CARLOS put a list whose author has zeros into an envelope."""
        for group, prefix, names in (('medicines', 'medicine', (*self.SHOWN, *self.REVIEWED, *self.PARTS)), ('allergies', 'allergy', (*self.ALLERGY, *self.ALLERGY_PARTS))):
            del out['fields'][group]
            out['fields'].update({f'{prefix}.{name}': {'child': group, 'key': [name]} for name in names})
        out['children'] = {'medicines': {'kind': 'list', 'column': 'drugs', 'group': 'medicines', 'at': 'drugs'}, 'allergies': {'kind': 'list', 'column': 'allergies', 'group': 'allergies'}}
        out['record']['edited'] = {'column': 'formEdited', 'codec': 'date', 'set': 'revision'}
        del out['retained'], out['xmlArchive']
