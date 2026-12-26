#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""The British Columbia antenatal record of 2020: js/formBCAR2020Record.js, formBCAR2020pg*.jsp, FrmBCAR2020Record and FrmBCAR2020Action."""
from behaviour import Behaviour
from forms import form

# FrmBCAR2020Record.globalFields: one value for every page, stored at page 0.
SHARED = set('t_patientSurname t_patientGivenName t_patientAddress t_patientCity t_patientProvince t_patientPostal t_patientPhone t_patientHIN '
             't_patientPhoneWork t_patientPhoneCell d_confirmedEDD'.split())
PASTE = {'fact': 'user.setting.consultation_req_paste_fmt'}


@form('bc-ar-2020')
class Antenatal2020(Behaviour):
    NOTES = {'SocHistory': 'socialHistory', 'FamHistory': 'familyHistory', 'MedHistory': 'medicalHistory', 'Concerns': 'ongoingConcerns', 'Reminders': 'reminders',
             'OMeds': 'otherMedications', 'RiskFactors': 'riskFactors'}
    SAME = 'biologicalFatherSameCheck'  # never stored: FrmBCAR2020Action.save takes only names with an underscore
    NAMES = {**Behaviour.NAMES, 't_patientsurname': 'Surname', 't_patientgivenname': 'Given name', 't_patienthin': 'Personal health number', 't_patientdob': 'Date of birth'}

    def setup(self):
        self.places = {control['key']: (0 if control['name'] in SHARED else number, control['name'])
                       for number, page in enumerate(self.flow['pages'], 1) for control in page['controls']}
        for page in self.layout.questionnaire['item']:
            page['item'] = [item for item in page.get('item', []) if item['linkId'] != self.SAME]

    def repeated(self):
        """The same stored value on several pages is one question: its first place is the field, the others show it again."""
        first = {}
        return {key: first[place] for key, place in self.places.items() if first.setdefault(place, key) != key}

    def control(self, key, field, question, control):
        if (question or {}).get('type') == 'date':
            control['date'] = {'order': 'day-first', 'separator': '/', **({} if field.get('readOnly') else {'minYear': 1900, 'maxYear': 9900})}

    # ---- storage

    def storage_field(self, key, question):
        if key.startswith('savedBy'):
            return {'child': 'short', 'key': [int(key.removeprefix('savedBy')), 'provider_no'], 'cleared': 'remove', 'unset': 'absent'}
        page, name = self.places[key]
        out = {'child': 'long' if name.startswith('mt_') else 'short', 'key': [page, name]}
        if question['type'] == 'boolean':
            out.update(codec='flagText', yes='X')
        elif question['type'] == 'date':
            out.update(codec='dateText', format='dd/MM/yyyy')
        return {**out, 'cleared': 'remove' if page else 'blank', 'unset': 'absent'}

    def storage(self, out):
        cells = {'kind': 'cells', 'owner': 'form_id', 'key': ['page_no', 'field'], 'value': 'val', 'author': 'provider_no', 'edited': 'field_edited'}
        out['children'] = {'short': {**cells, 'limit': {'characters': 255}, 'longer': 'long'}, 'long': {**cells, 'limit': {'bytes': 65535}}}

    def printed_columns(self, screen, look):
        super().printed_columns(screen, look)
        # Every page of the original also stored who saved it, under the name provider_no.
        for number, page in enumerate(look['pages'], 1):
            key = f'savedBy{number}'
            self.extra[key] = (number, {'id': key, 'type': 'string', 'text': f'Practitioner who saved page {number}', 'readOnly': True, 'maxLength': 255})
            screen.placed[key] = number
            screen.controls[key] = look['controls'][key] = {'control': 'hidden', 'group': 'details'}
            page['items'].append({'kind': 'field', 'item': key})

    # ---- rules

    def rules(self, questions):
        fact = lambda key, name: {'item': key, 'value': {'fact': name}}
        # G46: a date of birth that is not whole is shown as the chart has it, and a saved record keeps its own.
        part = lambda name: {'if': [{'answered': {'fact': f'patient.birth{name}'}}, {'fact': f'patient.birth{name}'}, '']}
        parts = {'if': [{'anyAnswered': [{'fact': f'patient.birth{name}'} for name in ('Year', 'Month', 'Day')]}, {'concat': [part('Day'), '/', part('Month'), '/', part('Year')]}, None]}
        self.live = [fact('t_patientSurname', 'patient.lastName'), fact('t_patientGivenName', 'patient.firstName'), fact('t_patientHIN', 'patient.hin'),
                     {'item': 't_patientDOB', 'value': {'first': [{'format': [{'fact': 'patient.birthDate'}, 'dd/MM/yyyy']}, {'item': 't_patientDOB'}, parts]}}]
        for key, name in {'t_primaryCareProvider': 'mrp.formattedName', 't_familyPhysician': 'patient.familyPhysician.name', 't_patientPreferredName': 'patient.preferredName',
                          't_patientAddress': 'patient.address', 't_patientCity': 'patient.city', 't_patientProvince': 'patient.province', 't_patientPostal': 'patient.postal',
                          't_patientPhone': 'patient.phone', 't_patientPhoneWork': 'patient.phoneWork', 't_patientPhoneCell': 'patient.phoneCell'}.items():
            self.prefills[key] = {**fact(key, name), 'record': 'page'}
        for key, code in self.flow['defaults'].items():
            self.prefills[key] = {'item': key, 'value': code, 'record': 'page'}
        for page in self.flow['pages']:
            for members in page.get('exclusiveGroups', []):
                # COR-19: hypertension, previous hypertension and another heart disease can be ticked together.
                if 'c_medicalHistoryCVHypert' not in members:
                    self.choices.append({'members': members, 'relation': 'exclusive'})
            self.depend(page)
            self.calculators(page, questions)

    def depend(self, page):
        """An answer opens its details. Taking it back, or answering No, clears them (toggleFieldRules and its variants)."""
        groups = {}
        for rule in page.get('dependencies', []):
            groups.setdefault((tuple(rule['all']), () if rule['all'] else tuple(rule['none'])), []).append(rule['target'])
        for needed, targets in page.get('dependentFields', {}).items():
            groups.setdefault(((needed,), ()), []).extend(targets)
        for (every, none), targets in groups.items():
            parts = [{'item': key} for key in every] + [{'not': {'item': key}} for key in none]
            self.dependencies.append({'items': targets, 'when': parts[0] if len(parts) == 1 else {'and': parts}, 'effect': 'enable', 'otherwise': 'clear'})

    def calculators(self, page, questions):
        for rule in page.get('calculations', []):
            getattr(self, 'calc_' + rule['operation'])(rule, questions)
        for key in page.get('toKilograms', []):
            self.on_double_click(key, 'toKilograms', weight=key)
        for key, kind in page.get('measurements', {}).items():
            self.on_double_click(key, 'measurement', answer=key, kind=kind)
        if page.get('toKilograms'):
            weight, metric = {'number': {'var': 'weight'}}, {'text': {'round': [{'mul': [{'number': {'var': 'weight'}}, 0.4536]}, 1]}}
            self.commands['toKilograms'] = {'arguments': {'weight': 'item'}, 'steps': [
                {'do': 'alert', 'when': {'missing': {'var': 'weight'}}, 'message': 'Enter a value in pounds.', 'stop': True},
                {'do': 'stop', 'when': {'missing': weight}},
                {'do': 'confirm', 'message': {'value': {'concat': ['Are you sure you want to change ', {'var': 'weight'}, ' pounds to ', metric, 'kg?']}}},
                {'do': 'assign', 'assign': [{'item': {'var': 'weight'}, 'value': metric}]}]}
        if page.get('measurements'):
            self.measurement_command(sorted(set(page['measurements'].values())))

    TITLES = {}

    def title(self, key):
        """What the original called a box in its messages."""
        field = self.fields[key]
        return field.get('title') or self.found_titles.get(key) or self.label(key)

    @property
    def found_titles(self):
        if not self.TITLES:
            def collect(node):
                source = node.get('source') or {}
                if source.get('kind') in ('field', 'mirror') and node['attributes'].get('title'):
                    self.TITLES.setdefault(source['key'], node['attributes']['title'])
                for child in node.get('items', []):
                    collect(child)
            for page in self.layout.capture:
                for tree in page['screen']['trees']:
                    collect(tree)
            self.TITLES.setdefault('', '')
        return self.TITLES

    def calc_gestationalAge(self, rule, questions):
        """COR-14: weeks and days since the first day of the pregnancy, which is 280 days before the due date. The first day is 0w/0d; an earlier day has no age."""
        due, day = rule['inputs']
        owner = self.repeated()
        self.on_double_click(rule['target'], 'gestation', due=owner.get(due, due), day=day, answer=rule['target'], dueName=self.title(due), dayName=self.title(day),
                             answerName=self.title(rule['target']))
        days = {'sub': [rule['days'], {'days': [{'var': 'day'}, {'var': 'due'}]}]}
        self.commands['gestation'] = {
            'arguments': {'due': 'item', 'day': 'item', 'answer': 'item', 'dueName': 'text', 'dayName': 'text', 'answerName': 'text'}, 'steps': [
                {'do': 'alert', 'when': {'or': [{'missing': {'var': 'due'}}, {'missing': {'var': 'day'}}]}, 'stop': True,
                 'message': {'value': {'concat': ["Please enter valid dates for '", {'var': 'dayName'}, "' and '", {'var': 'dueName'}, "' before calculating the '", {'var': 'answerName'}, "'."]}}},
                {'do': 'alert', 'when': {'lt': [days, 0]}, 'stop': True,
                 'message': {'value': {'concat': ["'", {'var': 'dayName'}, "' is before the first day of this pregnancy. Check it and '", {'var': 'dueName'}, "'."]}}},
                {'do': 'assign', 'assign': [{'item': {'var': 'answer'}, 'value': {'concat': [{'text': {'idiv': [days, 7]}}, 'w/', {'text': {'mod': [days, 7]}}, 'd']}}]}]}

    def calc_bmi(self, rule, questions):
        height, weight = ({'number': {'item': key}} for key in rule['inputs'])
        self.button_calculation(rule, {'text': {'round': [{'div': [{'mul': [weight, 10000]}, {'mul': [height, height]}]}, 1]}},
                                {'not': {'and': [{'gt': [height, 0]}, {'gt': [weight, 0]}]}}, 'Please enter a valid Height and Pre-preg. Wt before calculating BMI.')

    def calc_ageInYears(self, rule, questions):
        birth, due = {'toDate': [{'item': rule['inputs'][0]}, 'day-first']}, {'item': rule['inputs'][1]}
        self.button_calculation(rule, {'text': {'age': [birth, due, 'years']}}, {'or': [{'missing': due}, {'missing': birth}]}, {'value': {'if': [{'missing': due},
            "Please enter 'Confirmed EDD' in Section 12 of Part 2 (Page 1) before calculating the 'Age at EDD'.", 'The date of birth is not complete, so the age cannot be calculated. Correct it in the chart.']}})

    def calc_addDays(self, rule, questions):
        """COR-13: calendar days, so a change of the clock does not take one away."""
        day = {'item': rule['inputs'][0]}
        self.button_calculation(rule, {'addDays': [day, rule['days']]}, {'missing': day}, "Please enter a valid 'LMP' in Section 3 before calculating the 'EDD by LMP'.")

    def button_calculation(self, rule, value, unready, message):
        """A result that the clinician asks for with a double click and can change."""
        target = rule['target']
        self.calculations.append({'item': target, 'value': value, 'mode': 'command', 'override': 'allowed'})
        name = 'calculate' + target.split('_', 1)[1][:1].upper() + target.split('_', 1)[1][1:]
        self.commands[name] = {'steps': [{'do': 'alert', 'when': unready, 'message': message, 'stop': True}, {'do': 'calculate', 'items': [target]}]}
        self.on_double_click(target, name)

    def calc_setText(self, rule, questions):
        name = 'refer' + rule['target'].split('_', 1)[1].capitalize()
        self.commands[name] = {'steps': [{'do': 'assign', 'assign': [{'item': rule['target'], 'value': rule['text']}]}, {'do': 'alert', 'message': rule['prompt']}]}
        self.on_double_click(rule['target'], name)

    # Boxes that cut the last digit of the year (COR-133).
    NARROW = ('d_medicalHistoryImmunizationsTDAPDate', 'd_substanceQuitCannabisDate', 'd_investigationsGBSDate')

    def after_layout(self, out):
        # The page was captured before anything was changed, when its Save button was still switched off.
        look = next(rule['set'] for rule in out['styles'] if rule['select'] == '.btn-primary' and 'opacity' in rule['set'])
        del look['opacity']
        look.update({'background-color': '#0d6efd', 'border': '1px solid #0d6efd'})
        for key in self.NARROW:
            out['controls'][key]['size'] = 10

    # ---- asked by the layout converter

    def navigation(self, mode, geometry, pages):
        return {'style': 'custom', 'show': 'one'}

    def unasked(self, screen, key, node, paper):
        """
        The box "same as partner" is not an answer of the record. It shows whether both names are filled in and equal (COR-23), and pressing it copies or clears the name.
        See open-decisions.md, "An entry that is not stored".
        """
        if key != self.SAME:
            return None
        partner, father = {'item': 't_partnerName'}, {'item': 't_biologicalFatherName'}
        self.derived['fatherIsPartner'] = {'type': 'boolean', 'value': {'and': [{'answered': partner}, {'answered': father}, {'eq': [partner, father]}]}}
        self.commands['fatherIsPartner'] = {'steps': [
            {'do': 'alert', 'when': {'missing': partner}, 'message': 'Enter the name of the partner first.', 'stop': True},
            {'do': 'assign', 'assign': [{'item': father['item'], 'value': {'if': [{'derived': 'fatherIsPartner'}, None, partner]}}]}]}
        return {'kind': 'button', 'command': 'fatherIsPartner', 'label': 'Same as partner', 'appearance': 'plain', 'items': [
            {'kind': 'icon', 'icon': 'check-square-o', 'when': {'derived': 'fatherIsPartner'}}, {'kind': 'icon', 'icon': 'square-o', 'when': {'not': {'derived': 'fatherIsPartner'}}}]}

    def special_multi(self, screen, node, paper, source):
        rule = next(page['multiSelect'] for page in self.flow['pages'] if page.get('multiSelect'))
        answer = {'item': rule['key']}
        # Older records have a blank behind the comma, or words that are no choice of the list. The first are ticked, the others stay.
        stored = {'replace': [answer, ', ', ',']}
        other = {'concat': [',', stored, ',']}
        for option in rule['options']:
            other = {'replace': [other, f',{option["value"]},', ',']}
        self.commands['chooseEthnicity'] = {'steps': [
            {'do': 'choose', 'title': rule['label'], 'multiple': True, 'selected': {'split': [stored, ',']}, 'as': 'chosen',
             'options': [{'label': ' '.join(filter(None, (option['label'], option['hint']))), 'value': option['value']} for option in rule['options']]},
            {'do': 'assign', 'assign': [{**answer, 'value': {'join': [',', {'var': 'chosen'}, {'split': [other, ',']}]}}]}]}
        return self.pressed(screen, node, paper, 'chooseEthnicity')

    def special_imports(self, screen, node, paper, source):
        """The buttons that add chart information at the end of a text (formBCAR2020Attachments.jsp)."""
        self.buttons = [entry for entry in self.flow['pages'][screen.page - 1]['imports'][source['target']]]
        self.target = source['target']
        needed = next(key for key, targets in self.flow['pages'][screen.page - 1]['dependentFields'].items() if self.target in targets)
        made = screen.element({**node, 'source': {'kind': 'element'}}, paper, {})
        for child in screen.walk(made):
            if child.get('kind') == 'button':
                child['enabledWhen'] = {'item': needed}
        return made

    def button(self, screen, node, text):
        entry = next((entry for entry in getattr(self, 'buttons', []) if entry['label'] == text), None)
        if entry is None:
            return super().button(screen, node, text)
        method, name = entry.get('method'), 'add' + text.replace(' ', '')
        row = lambda field: {'var': 'row', 'field': field}
        gone = lambda what: f'{what} could not be read. Nothing was added.'
        if method in ('fetchMedications', 'fetchLongTermMedications'):
            operation, line = name[3].lower() + name[4:], row('instructions')
            self.operations[operation] = {'operation': 'medication.list@1', 'load': 'demand', 'unavailable': gone('The medications'),
                                          'input': {'scope': 'current' if method == 'fetchMedications' else 'longTerm', 'inEffect': True, 'capitals': True}}
        elif method == 'fetchAllergies':
            operation, line = 'allergies', {'concat': [row('description'), {'if': [{'answered': row('reaction')}, {'concat': [' Reaction: ', row('reaction')]}, None]}]}
            self.operations[operation] = {'operation': 'allergy.list@1', 'load': 'demand', 'input': {'capitals': True}, 'unavailable': gone('The allergies')}
        else:
            code = entry.get('code', 'RiskFactors')
            # Each note becomes one line, unless the clinician prefers its own lines (the setting is that of a consultation request).
            words = {'join': [' ', {'split': [{'join': [' ', {'lines': row('text')}]}, ' ']}]}
            own = {'and': [{'answered': PASTE}, {'ne': [{'lower': PASTE}, 'single']}]}
            operation, line = self.NOTES[code], {'if': [own, row('text'), words]}
            self.operations[operation] = {'operation': 'note.byIssue@1', 'load': 'demand', 'input': {'issues': [code]}, 'unavailable': gone('The notes')}
        old = {'item': self.target}
        self.commands[name] = {'steps': [
            {'do': 'invoke', 'operation': operation, 'as': 'found'},
            {'do': 'alert', 'when': {'eq': [{'countRows': {'var': 'found'}}, 0]}, 'message': 'The chart has no such entry.', 'stop': True},
            {'do': 'assign', 'assign': [{**old, 'value': {'join': ['\n', old, {'each': [{'var': 'found'}, line]}]}}]}]}
        return name

    def print_command(self, screen, selection=None):
        """The window that asked which pages to print, and reminded to save first."""
        return self.action('printForm', {'do': 'print', 'report': 'print', 'pages': 'choose', 'save': 'never'}, readOnly=True)
