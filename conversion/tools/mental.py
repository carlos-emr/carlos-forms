#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
Mental health referral, assessment and outcome: formmhreferral.jsp, formmhassessment.jsp, formmhoutcome.jsp and their print pages. Counselling note:
formCounseling.jsp.

The mental health record stores the place of a line in its list (dataFiles/mhReferral, mhAssessment, mhOutcome), so the lines keep their order and their number,
also the heading and the doubled line of Q-42. Screen and paper read the same lists.
"""
from behaviour import Behaviour
from forms import form
from labs import notice


def item(key):
    return {'item': key}


def element(tag, *items, **more):
    return {'kind': 'element', 'tag': tag, **more, 'items': list(items)}


def value(expression, **more):
    return {'kind': 'value', 'value': expression, **more}


@form('mental-health')
class MentalHealth(Behaviour):
    SLOTS = (1, 2, 3)
    NOT_NUMERIC = 'This value must be numeric.'
    # What the print pages called the pages, and the caption that was misspelled there (COR-78).
    TITLES = ('MENTAL HEALTH REFERRAL', 'MENTAL HEALTH ASSESSMENT', 'MENTAL HEALTH OUTCOME')
    PATIENT = (('Name:', 'c_pName'), ('Sex:', 'c_sex'), ('Address:', 'c_address'), ('Home Phone:', 'c_homePhone'), ('Birth Date (yyyy/mm/dd):', 'c_birthDate'),
               ('Referral Date (yyyy/mm/dd):', 'c_referralDate'), ('Referred By:', 'c_referredBy'))
    # COR-50: with the captions of the screen
    DETAILS = ((), (('Assessment Date (yyyy/mm/dd):', 'a_formDate'), ('HSO Specialist:', 'a_specialist')),
               (('Number of Visits:', 'o_numVisits'), ('Termination Date (yyyy/mm/dd):', 'o_formDate'), ('HSO Specialist:', 'o_specialist')))
    LISTS = ((('r_rps', 'Psychiatric Symptoms:'), ('r_rpi', 'Psychosocial Issues:'), ('r_rmpi', 'Med/Phy Issues:'), ('r_ir', 'Interventions Requested:'), ('r_arm', 'Advice Regarding Management:')),
             (('a_aps', 'Psychiatric Symptoms:'), ('a_api', 'Psychosocial Issues:'), ('a_ampi', 'Med/Phy Issues:'), ('a_tp', 'Treatment Plan:')),
             (('o_sp', 'Services Provided:'), ('o_pe', 'Problems Encountered:'), ('o_d', 'Disposition:'), ('o_pns', 'Patient Not Seen:')))
    COMMENTS = ('r_refComments', 'a_assComments', 'o_outComments')
    PAGES = ('referral', 'assessment', 'outcome')  # c_lastVisited

    def setup(self):
        self.lines = {}  # {list: its lines in their order}
        for page in self.layout.capture:
            self.collect(page['screen']['trees'])
        wanted = [name for lists in self.LISTS for name, _ in lists]
        if sorted(self.lines) != sorted(wanted):
            raise ValueError(f'{self.id}: lists {sorted(self.lines)}')
        self.layout.reports = {'format': 1, 'reports': {'print': self.paper()}}

    def collect(self, nodes):
        for node in nodes:
            source = node.get('source') or {}
            if source.get('kind') == 'catalogue':
                lines = self.lines.setdefault(source['target'][:-1], [])
                lines.append(source['value'])
                if int(source['code']) != len(lines):
                    raise ValueError(f'{self.id}: line {source["code"]} of {source["target"]} is not at its place')
            self.collect(node.get('items', []))

    # ---- the page

    def special_catalogue(self, screen, node, paper, source):
        """insert(): the number of the line goes into the first of the three boxes that is empty, and nowhere when all are full."""
        first, second, third = ({'item': {'var': name}} for name in ('first', 'second', 'third'))
        full = lambda name: {'answered': {'var': name}}
        entry = lambda name, *before: {'item': {'var': name}, 'value': {'var': 'line'}, 'ifEmpty': True, **({'when': {'and': [full(one) for one in before]} if len(before) > 1 else full(before[0])} if before else {})}
        self.commands['chooseLine'] = {'arguments': {'first': 'item', 'second': 'item', 'third': 'item', 'line': 'text'}, 'steps': [
            {'do': 'assign', 'assign': [entry('first'), entry('second', 'first'), entry('third', 'first', 'second')]}]}
        name = source['target'][:-1]
        return screen.button(node, paper, {'name': 'chooseLine', 'with': {'first': name + '1', 'second': name + '2', 'third': name + '3', 'line': source['code']}}, 'link')

    def rules(self, questions):
        fact = lambda name: {'fact': name}
        # COR-35: the parts that the chart has
        self.prefills['c_address'] = {'item': 'c_address', 'value': {'join': [' ', {'join': [', ', fact('patient.address'), fact('patient.city'), fact('patient.province')]}, fact('patient.postal')]}}
        # getFormCustRecord: the person who opened the new form
        self.prefills['c_referredBy'] = {'item': 'c_referredBy', 'value': {'concat': [fact('provider.lastName'), ', ', fact('provider.firstName')]}, 'overflow': 'cut'}
        # formmhassessment.jsp 78: opening the assessment page dated it, for a saved referral as well
        self.prefills['a_formDate'] = {'item': 'a_formDate', 'value': fact('today'), 'record': 'page'}
        for name in self.lines:
            for slot in self.SLOTS:
                key = f'{name}{slot}'
                # isNaN() of the page took "1." and ".5" for numbers as well, but not a sign or a point alone
                numeric = lambda text: {'answered': {'number': text}}
                bare = {'in': [{'trim': item(key)}, ['+', '-', '.', '+.', '-.']]}
                self.checks.append({'id': f'numeric-{key}', 'items': [key], 'severity': 'error', 'on': ['save', 'print'], 'scope': 'edited', 'message': self.NOT_NUMERIC,
                                    'valid': {'or': [{'missing': item(key)}, numeric(item(key)), {'and': [{'not': bare}, {'or': [numeric({'concat': [item(key), '0']}), numeric({'concat': ['0', item(key)]})]}]}]}})

    def after_layout(self, out):
        for key in ('c_referralDate', 'a_formDate'):  # only checkAllDates() of the outcome page looked at a year, and only at that of o_formDate
            for limit in ('minYear', 'maxYear'):
                del out['controls'][key]['date'][limit]
        # formmhreferral.jsp 78: said whenever the referral page was opened, for a new form and for a saved one
        status = {'fact': 'patient.rosterStatus'}
        self.screen.messages['notRostered'] = {'en': 'Only rostered patients can be referred to Social Worker. (Roster Status: \u201c{status}\u201d)'}
        out['pages'][0]['items'].insert(1, notice({'not': {'eq': [{'upper': status}, 'RO']}}, {'kind': 'text', 'text': {'text': 'notRostered', 'with': {'status': status}}}, **{'text-align': 'left'}))
        # mhStyles.css: .mhList:first-line, which a copy of the elements cannot show
        captions = {caption for lists in self.LISTS for _, caption in lists} | {'Comments:', 'Assessment Comments:'}
        found = [caption for page in out['pages'] for caption in self.captions(page['items'], captions)]
        if len(found) != len(self.lines) + len(self.COMMENTS):
            raise ValueError(f'{self.id}: captions {found}')

    def captions(self, nodes, wanted):
        for index, node in enumerate(nodes):
            if isinstance(node, str) and node.strip() in wanted:
                nodes[index] = element('span', node.strip(), style={'font-size': '9pt', 'font-weight': 'bold', 'text-decoration': 'underline'})
                yield node.strip()
            elif isinstance(node, dict):
                yield from self.captions(node.get('items', []), wanted)

    # ---- the paper

    def chosen(self, name, slot):
        """
        The words of the line in one box. A number that no list has stands there itself, where the print page of the original stopped with an error.
        Two lines with the same words (Q-42) have their number behind them, so that the paper says which of them was recorded.
        """
        box, lines = item(f'{name}{slot}'), self.lines[name]
        words = {str(number): line if lines.count(line) == 1 else f'{line} ({number})' for number, line in enumerate(lines, 1)}
        is_listed = {'in': [box, list(words)]}
        parsed = {'map': [{'number': box}, words]}  # Integer.parseInt() of the page took "01" for 1 as well
        return element('b', value({'map': [box, words]}, when=is_listed),
                       value(parsed, when={'not': is_listed}),
                       element('span', value(box), ' (this number is not in the list)', when={'and': [{'answered': box}, {'not': is_listed}, {'missing': parsed}]}))

    def paper(self):
        """The print page of each page: the words of the lines, which the earlier package printed as bare numbers."""
        sheets, selections = [], {}
        for number, (title, details, lists, comments) in enumerate(zip(self.TITLES, self.DETAILS, self.LISTS, self.COMMENTS), 1):
            row = lambda caption, key: element('tr', element('td', caption, classes=['caption']), element('td', value(item(key)), classes=['answer']))
            body = [element('h1', title), element('table', element('tbody', *(row(*entry) for entry in (*self.PATIENT, *details))), classes=['patient'])]
            for name, caption in lists:
                body.append(element('div', element('h2', caption), *(element('div', f'{slot}. ', self.chosen(name, slot)) for slot in self.SLOTS),
                                    element('div', 'Other: ', element('b', value(item(name + 'Other'))), when={'answered': item(name + 'Other')}), classes=['list']))
            body.append(element('div', element('h2', 'Comments:'), value(item(comments), lines=True), classes=['list']))
            sheets.append({'id': f'page{number}', 'size': [612, 792], 'styles': self.STYLES, 'body': body})
            selections[f'page{number}'] = {'label': title.capitalize(), 'sheets': [f'page{number}']}
        return {'title': 'Mental Health', 'file': 'mental-health', 'shows': 'current', 'sheets': sheets, 'selections': selections,
                'continuation': {'header': [{'label': 'Name', 'value': item('c_pName')}]}}

    STYLES = [{'select': 'h1', 'set': {'font-size': '14pt', 'margin': '0 0 14pt 0'}}, {'select': 'h2', 'set': {'font-size': '10pt', 'margin': '0', 'text-decoration': 'underline'}},
              {'select': '.patient', 'set': {'border': '1px solid black'}}, {'select': '.patient td', 'set': {'padding': '3pt 6pt', 'vertical-align': 'top'}},
              {'select': '.list', 'set': {'margin-top': '10pt'}}]

    # ---- the companion files

    def storage(self, out):
        # formmentalhealth.jsp 66: a saved record opens on the page where it was saved last
        out['record']['page'] = {'column': 'c_lastVisited', 'codes': {f'page-{number}': name for number, name in enumerate(self.PAGES, 1)}}
        out['retained'] = [entry for entry in out['retained'] if entry['column'] != 'c_lastVisited']
        if not out['retained']:
            del out['retained']

    def registration(self, out):
        super().registration(out)
        out['access'] = {'denyWhenExcluded': ['_formMentalHealth']}  # formmentalhealth.jsp 50


@form('counseling')
class Counseling(Behaviour):
    def rules(self, questions):
        fact = lambda name: {'fact': name}
        # FrmCounselingRecord.getFormRecord: a new note has the date of today in its box
        self.prefills['visitCreated'] = {'item': 'visitCreated', 'value': fact('today')}
        # COR-41: the parts that the chart has
        for key, parts in (('p_address1', ('address', 'city')), ('p_address2', ('province', 'postal'))):
            self.prefills[key]['value'] = {'join': [', ', *(fact('patient.' + part) for part in parts)]}
        for key, prefill in self.prefills.items():
            if key.startswith('cl_'):
                prefill['overflow'] = 'cut'  # clinic settings can be longer than the columns, and nobody can shorten them here

    def after_layout(self, out):
        for limit in ('minYear', 'maxYear'):  # the page did not check the date
            del out['controls']['visitCreated']['date'][limit]
