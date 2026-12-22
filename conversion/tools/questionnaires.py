#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
Rules of the questionnaires of the 2004 rehabilitation study that came out of the comparison with their original pages, form/form*.jsp of OSCAR 19 and formScripts.js.

A page asked for missing answers at its own Next, and at Save and Exit. Going back, the menu and Save asked for nothing.
"""
import json
import re

from forms import INCOMPLETE, Guide, Study, chosen, filled, form
from package import BUNDLE

RELEASE = '3.0.0'  # the first release with the words of OSCAR 19 for new visits
BEFORE = {'record': 'savedBefore', 'release': RELEASE}
LANGUAGES = ('en', 'fr', 'es', 'pl', 'pt-BR')
RANGE = 'The highlighted field(s) is(are) out of Range!'  # formScripts.js areInRange


def told(*choices):
    """Number of questions with an answer, where each question has a tick for each of its answers."""
    return {'add': [{'if': [{'ge': [chosen(keys), 1]}, 1, 0]} for keys in choices]}


def nodes(items):
    """Every (list, position) of a page tree, parents first."""
    for index, node in enumerate(items):
        yield items, index
        if isinstance(node, dict):
            yield from nodes(node.get('items', []))


class Questionnaire(Study):
    """What the paged questionnaires share. LIMITS gives for each page {'ticks': n, 'texts': (n, keys)}, the last arguments of isFormCompleted on that page."""
    LIMITS = {}
    TURN = {'Previous Page': ('form.homeFalls.previousPage', '<< {}'), 'Next Page': ('form.homeFalls.nextPage', '{} >>')}
    ALONE = ()  # pages that Save and Exit examined alone while they were shown (checkBeforeSave)

    # ---- names

    def unlabelled(self, questions, *keys):
        """
        The words of form.json are the only name of these questions. Their labels came from message keys that several controls shared, so each control had the words of the last one.

        @param keys all ticks if none is given
        """
        for key in keys or [key for key, question in questions.items() if question['type'] == 'boolean']:
            self.screen.controls.get(key, {}).pop('label', None)

    def setup(self):
        super().setup()
        self.number_rules = {}

    def after_layout(self, out):
        for key, rule in self.number_rules.items():
            out['controls'].setdefault(key, {})['number'] = rule
        for key in [key for key, control in out['controls'].items() if not control]:
            del out['controls'][key]
        if len(out['pages']) > 1:
            # window.print() of a page that keeps its other pages out of sight
            out['sheet'].setdefault('print', {})['pages'] = 'current'
        for holder, index in nodes([node for page in out['pages'] for node in page['items']]):
            node = holder[index]
            if isinstance(node, dict) and node['kind'] == 'button' and isinstance(node.get('label'), str) and node['label'].strip('<> ') in self.TURN:
                resource, words = self.TURN[node['label'].strip('<> ')]
                key = self.screen.message(resource) + '.turn'
                self.screen.messages[key] = {language: words.format(BUNDLE[language][resource]) for language in LANGUAGES}
                node['label'] = {'text': key}
        for holder, index in nodes([*out['actions'].get('items', []), *(node for page in out['pages'] for node in page['items'])]):
            node = holder[index]
            if isinstance(node, dict) and [part if isinstance(part, str) else part['kind'] for part in node.get('items', [])] == ['text', ' ', 'value']:
                # "Study ID: 123". The message of CARLOS has no colon.
                node['items'].insert(1, ':')
        self.unused(out)

    def unused(self, out):
        """Drops messages that nothing shows any more."""
        shown = json.dumps([out, self.commands, self.checks, self.derived, self.operations, self.lifecycle])
        for key in [key for key in self.screen.messages if json.dumps({'text': key}) not in shown]:
            del self.screen.messages[key]

    def reworded(self, out, key, words, name='oscar19', pages=slice(None), languages=('en',)):
        """
        New visits get other words than visits that were begun before this release, whose answers were given to the words that stand there now (G25).

        @param words in English. The other languages keep the words of the message files, because OSCAR 19 had these pages in English only and nobody translates anything new (G27)
        @param name of the new words: they are those of OSCAR 19, or corrected ones
        @param pages on which the words change
        @param languages that get the new words
        """
        if not isinstance(words, str):
            raise TypeError(f'{self.id}: {key} needs one English text, not {words!r}')
        self.screen.messages[f'{key}.{name}'] = {**self.screen.messages[key], **dict.fromkeys(languages, words)}
        found = 0
        for holder, node in [(holder, holder[index]) for holder, index in nodes([node for page in out['pages'][pages] for node in page['items']])]:
            if isinstance(node, dict) and node.get('kind') == 'text' and node['text'] == {'text': key} and 'when' not in node:
                self.either(holder, node, {'kind': 'text', 'text': {'text': f'{key}.{name}'}})
                found += 1
        if not found:
            raise KeyError(f'{self.id}: no text {key}')

    def translated(self, out, file):
        """Words that original CARLOS had in every language and that the captured page gives in English only (G27). Called last: it knows no arrows beside "Next Page"."""
        from translate import translate  # which needs this module
        translate(self, out, 'carlos', *((page['id'], file) for page in out['pages']))

    @staticmethod
    def either(holder, node, words):
        """New visits get the words, visits from before get what stands there now."""
        at = next(place for place, other in enumerate(holder) if other is node)
        old = {'kind': 'text', 'text': node} if isinstance(node, str) else node
        holder[at:at + 1] = [{**words, 'when': {'not': BEFORE}}, {**old, 'when': BEFORE}]

    # ---- checks

    def numbers(self, *keys, fraction=0):
        """Boxes that take only digits (allAreNumeric). A whole number has at most the nine digits that the column can hold."""
        for key in keys:
            self.number_rules[key] = {'signed': False, 'fractionDigits': fraction} if fraction else {'signed': False, 'integerDigits': 9, 'fractionDigits': 0}

    def unlikely(self, name, keys, limit, message):
        """A number above the limit is asked about at Next of its page, and at Save and Exit while this page is shown (confirmRange)."""
        page = self.screen.page_id(self.screen.placed[keys[0]])
        within = [{'or': [{'missing': {'item': key}}, {'le': [{'item': key}, limit]}]} for key in keys]
        self.checks.append({'id': name, 'valid': {'or': [{'ne': [{'record': 'page'}, page]}, within[0] if len(within) == 1 else {'and': within}]}, 'severity': 'confirm',
                            'on': ['nextPage', 'complete'], 'scope': 'always', 'items': list(keys), 'message': message})

    def completeness(self, questions):
        placed = {key: self.screen.page_id(self.screen.placed[key]) for key in questions}
        for page, limit in self.LIMITS.items():
            on_page = [key for key in questions if placed[key] == page or not page]
            parts, items = [], []
            for given, (count, keys) in ((chosen, (limit.get('ticks'), [key for key in on_page if questions[key]['type'] == 'boolean'])), (filled, limit.get('texts', (0, [])))):
                if count:
                    parts.append({'ge': [given(keys), count]})
                    items.append(keys[0])
            valid = parts[0] if len(parts) == 1 else {'and': parts}
            others = [{'eq': [{'record': 'page'}, other]} for other in self.ALONE if other != page]
            self.checks.append({'id': f'{page or "form"}-complete', 'valid': {'or': [*others, valid]} if others else valid, 'severity': 'confirm',
                                'on': ['nextPage', 'complete'] if limit.get('next', True) and page else ['complete'], 'scope': 'always', 'items': items, 'message': INCOMPLETE})


class LateLife(Guide, Questionnaire):
    """Late Life FDI: a menu beside the questions, and pictures for the patient in a window that stays open."""
    AIDS = {}  # height of the window; its width is 640
    TITLES = {}

    def button(self, screen, node, text):
        if 'guide-link' in node.get('classes', []):
            label = text.replace('\\u2022', '').strip(' \u2022')
            for section in self.guide['sections']:
                if section['label'] == label and len(self.guide['sections']) > 1:
                    node['attributes'] = {**node['attributes'], 'title': self.TITLES[label]}
                    return self.jump(screen, section['pages'][0])
        name = super().button(screen, node, text)
        if isinstance(name, str) and name in self.AIDS:
            self.commands[name]['steps'][0]['window'] = {'width': 640, 'height': self.AIDS[name]}
        return name

    def after_layout(self, out):
        for holder, index in nodes([node for page in out['pages'] for node in page['items']]):
            if isinstance(holder[index], dict) and holder[index]['kind'] == 'button' and 'items' in holder[index]:
                # The runtime shows both. The words of the items are enough.
                holder[index].pop('label', None)
        super().after_layout(out)


@form('fdi-function')
class Function(LateLife):
    """formlatelifeFDIfunction.jsp"""
    AIDS = {'aid1': 768, 'aid2': 768}
    TITLES = {'Core': 'Core questions', 'Additional': 'Additional questions for users of assistive devices'}
    ANSWERS = {'None': ('None', 5), 'ALittle': ('A little', 4), 'Some': ('Some', 3), 'ALot': ('Quite a lot', 2), 'Cannot': ('Cannot do', 1)}  # calculateScore 249-267
    LIMITS = {'page-2': {'ticks': 8}, 'page-3': {'ticks': 8}, 'page-4': {'ticks': 8}, 'page-5': {'ticks': 8}, 'page-7': {'ticks': 8, 'next': False}}
    ALONE = ('page-7',)

    def rules(self, questions):
        self.study_prefill(questions)
        self.completeness(questions)
        core = {}
        for key, question in questions.items():
            asked = re.fullmatch(r'(FD?)(\d+)(None|ALittle|Some|ALot|Cannot)', key)
            if not asked:
                continue
            answer, points = self.ANSWERS[asked.group(3)]
            activity = re.sub(r'\s*(?:' + '|'.join(re.escape(words) for words, _ in self.ANSWERS.values()) + r')$', '', question['text'], flags=re.I)
            question['text'] = f'{activity} - {"with walking device - " if asked.group(1) == "FD" else ""}difficulty: {answer}'
            if asked.group(1) == 'F':
                core.setdefault(asked.group(2), []).append((key, points))
        self.unlabelled(questions)
        ticks = [key for members in core.values() for key, _ in members]
        # An old record can hold two answers to one question. It is kept, and never counted.
        self.derived['conflict'] = {'type': 'boolean', 'value': {'or': [{'gt': [chosen(key for key, _ in members), 1]} for members in core.values()]}}
        self.derived['total'] = {'type': 'decimal', 'value': {'if': [
            {'or': [{'derived': 'conflict'}, {'eq': [chosen(ticks), 0]}]}, None, {'add': [{'cases': [[{'item': key}, points] for key, points in members] + [0]} for members in core.values()]}]}}

    def after_layout(self, out):
        words = {'questionPrompt': 'How much difficulty do you have...?', 'instructions': 'Instruction for Function Questions', 'chooseAnswers': 'Please choose from these answers:', 'letsBegin': "Let's begin..."}
        for key, texts in words.items():
            self.reworded(out, 'lateLifeFDI.function.' + key, texts)
        # Original CARLOS had these buttons in every language, those of the disability page only in English.
        translated = {'Instructions': 'instructions', 'Questionnaire': 'questionnaire', 'Calculate Total Score': 'calculateTotalScore'}
        for holder, index in nodes([node for page in out['pages'] for node in page['items']]):
            node = holder[index]
            if isinstance(node, dict) and node['kind'] == 'button' and node.get('label') in translated:
                node['label'] = {'text': self.screen.message('form.lateLifeFDI.function.' + translated[node['label']])}
        super().after_layout(out)


@form('fdi-disability')
class Disability(LateLife):
    """formlatelifeFDIdisability.jsp"""
    AIDS = {'aid1': 500, 'aid2': 768}
    OFTEN = {'VeryOften': 'Very Often', 'Often': 'Often', 'OnceInAWhile': 'Once in a while', 'AlmostNever': 'Almost never', 'Never': 'Never'}
    LIMITED = {'Not': 'Not at all', 'Little': 'A little', 'Somewhat': 'Somewhat', 'Alot': 'A lot', 'Completely': 'Completely'}
    LIMITS = {'page-2': {'ticks': 12}, 'page-3': {'ticks': 10}, 'page-4': {'ticks': 10, 'next': False}}
    ALONE = ('page-4',)

    def rules(self, questions):
        self.study_prefill(questions)
        self.completeness(questions)
        for key, question in questions.items():
            answer = re.sub(r'^D\d+', '', key)
            for heading, answers_of in (('how often', self.OFTEN), ('feels limited', self.LIMITED)):
                if answer in answers_of:
                    question['text'] = f'{question["text"].removesuffix(" " + answers_of[answer])} - {heading}: {answers_of[answer]}'
        self.unlabelled(questions)


@form('intake-information')
class Intake(Questionnaire):
    """formintakeinfo.jsp"""
    ACTIVITIES = ('ActPaidWk', 'ActUnpaidWk', 'ActVolunteering', 'ActCaregiving')
    # Page 3 has seven questions. checkBeforeSave asked for eight, so that it always asked. goToPage4 has the right number.
    LIMITS = {'page-1': {'ticks': 5, 'texts': (1, ['nbpplInHousehold'])}, 'page-2': {'ticks': 3, 'texts': (4, ACTIVITIES)}, 'page-3': {'ticks': 7, 'texts': (1, ['anyHealthPb'])},
              'page-4': {'ticks': 9}, 'page-5': {'ticks': 8, 'texts': (2, ['weight', 'height']), 'next': False}}
    # Page 1 alone was examined only after coming back to it: when the form opens, its style is '' and not 'block', and all pages were examined.
    ALONE = ('page-2', 'page-5')

    def rules(self, questions):
        self.study_prefill(questions)
        self.unlikely('household-large', ['nbpplInHousehold'], 5, 'Are you sure that there are more than 5 people living in your household?')
        self.unlikely('activity-long', self.ACTIVITIES, 50, 'Are you sure that you work more than 50 hours for any of the listed activity?')
        self.completeness(questions)
        self.numbers('nbpplInHousehold', *self.ACTIVITIES, 'nbCigarettes', 'didNbCigarettes')
        self.number_rules.update(dict.fromkeys(('weight', 'height'), {'signed': False}))
        before = {'eduCompletedSec': 'What is the highest grade or level of education you ever completed?', **dict.fromkeys(self.ACTIVITIES, 'How many hours per week are you involved in each activity?'),
                  **dict.fromkeys(('nbCigarettes', 'howLongSmk'), 'Do you smoke cigarettes?'), **dict.fromkeys(('didNbCigarettes', 'didHowLongSmk'), 'Did you ever smoke cigarettes regularly?')}
        for key, words in before.items():
            questions[key]['text'] = f'{words} {questions[key]["text"]}'
        questions['incomeDoNotKnow']['text'] = questions['incomeDoNotKnow']['text'].replace("Don't Know", 'Do not know')
        self.unlabelled(questions, *questions)

    def after_layout(self, out):
        super().after_layout(out)
        self.translated(out, 'formintakeinfo.jsp')
        self.reworded(out, 'global.dontKnow', 'Do not know', pages=slice(1, 2))


@form('home-fast')
class HomeFast(Questionnaire):
    """formhomefalls.jsp"""
    LIMITS = {'page-1': {'ticks': 4}, 'page-2': {'ticks': 5}, 'page-3': {'ticks': 6}, 'page-4': {'ticks': 5}, 'page-5': {'ticks': 5, 'next': False}}
    ALONE = ('page-5',)

    def rules(self, questions):
        self.study_prefill(questions)
        self.completeness(questions)

    def after_layout(self, out):
        if not self.layout.suffix:
            self.corrected(out)
        super().after_layout(out)

    def corrected(self, out):
        """COR-65: two sentences of item 3 had run together and asked for a "no" where the floors are not slippery. Item 1 had "of" for "or" in English only."""
        self.reworded(out, 'homeFalls.d1', self.screen.messages['homeFalls.d1']['en'].replace('No cords of clutter', 'No cords or clutter'), 'corrected')
        # The message files have a shorter sentence, which leaves out the floors of the other rooms. The other languages never had the mistake.
        self.reworded(out, 'homeFalls.d3', "Score 'no' if lino or tiles are in the kitchen, bathroom or laundry, in addition to any polished floors or tiled/lino surfaces elsewhere. "
                      "Can only score 'yes' if, in addition to other rooms, the kitchen, bathroom and laundry have non slip or slip resistant floor surfaces.", 'corrected')


@form('cost-questionnaire')
class Cost(Questionnaire):
    """formcostquestionnaire.jsp"""
    VISITS = {'visitNurse': 'Visiting Nurse (VON, Para med)', 'homeMaker': 'Home maker (Home care)', 'physiotherapist': 'Physiotherapist', 'therapist': 'Occupational therapist', 'psychologist': 'Psychologist',
              'socialWorker': 'Social worker', 'supportGroup': 'Support Group', 'mealOnWheels': 'Meals on Wheels'}
    # The box "Other" and the paid services stand after the ten numbers that goToPage2 counts.
    LIMITS = {'page-1': {'ticks': 2, 'texts': (8, ['familyPhyVisits', 'specialistVisits', *VISITS])}, 'page-2': {'ticks': 4}, 'page-3': {'ticks': 1, 'next': False}}
    ALONE = ('page-3',)
    STATUS = {'employedFullTime': 'Employed', 'employedPartTime': 'Employed', 'selfEmployedFullTime': 'Self-employed', 'selfEmployedPartTime': 'Self-employed', 'unemployedAble': 'Unemployed',
              'unemployedUnable': 'Unemployed', 'disabilityShortTerm': 'On Disability', 'disabilityLongTerm': 'On Disability'}
    # Words of OSCAR 19 where original CARLOS shortened them. "Meal on Wheels" and the missing question mark after "knee surgery)" are misprints and are not taken over.
    WORDS = {'providerVisits': 'Health and social service provider visits', 'question.otherHealthSocialProvidersLastMonths': 'Have you seen any other Health and Social Service providers in the last months?',
             'visitingNurse': 'Visiting Nurse (VON, Para med)', 'homeMaker': 'Home maker (Home care)', 'occupationalTherapist': 'Occupational therapist', 'socialWorker': 'Social worker',
             'hospitalsEmergency': 'Use of hospitals and emergency services', 'totalDaysInHospital': 'Total number of days in the hospital?', 'totalDays': 'Total number of days?',
             'howManyTimesEmergency': 'How many times did you go to Emergency?',
             'instruction.currentEmploymentStatus': 'Please provide your current employment status by checking all of the options that apply to you.'}

    def rules(self, questions):
        self.study_prefill(questions)
        self.completeness(questions)
        for key in [key for key in questions if key.startswith('paidServiceCost')]:
            # Tested at Next only. Save took any amount.
            self.checks.append({'id': f'{key}-range', 'valid': {'or': [{'missing': {'item': key}}, {'and': [{'ge': [{'item': key}, 0]}, {'le': [{'item': key}, 9999]}]}]}, 'items': [key], 'severity': 'error',
                                'on': ['nextPage'], 'scope': 'edited', 'message': RANGE})
            self.calc_round({'output': key}, questions)
        self.names(questions)
        self.numbers(*[key for key, question in questions.items() if question['type'] == 'decimal' and 'Cost' not in key])
        self.number_rules.update({key: {'signed': False} for key in questions if 'Cost' in key})

    def names(self, questions):
        names = {'familyPhyVisits': 'Family Physician: Number of Visits', 'specialistVisits': 'Specialist: Number of Visits', **{key: f'{words}: Number of visits' for key, words in self.VISITS.items()},
                 'other': 'Other: Number of visits', 'plannedHospAdmitted': 'Planned Hospitalizations: How many times were you admitted?', 'plannedHospDays': 'Planned Hospitalizations: Total number of days in the hospital?',
                 'nursingHomeDays': 'Nursing Home: Total number of days?', 'emergency911': 'Emergency Services: How many times did you call 911?',
                 'emergency': 'Emergency Services: How many times did you go to Emergency?', 'emergencyAmbulance': 'Emergency Services: How many times did you need to go by ambulance?',
                 'walkin': 'Walk-In Clinics: Total number of days?'}
        for row in '123':
            names.update({f'paidService{row}': f'Paid service {row}', f'paidServiceHour{row}': f'Paid service {row}: # of hours', f'paidServiceCost{row}': f'Paid service {row}: Cost $',
                          f'itemPurchased{row}': f'Item Purchased {row}', f'itemCost{row}': f'Item Purchased {row}: Cost $'})
        for key, name in names.items():
            questions[key]['text'] = name
        for key, status in self.STATUS.items():
            questions[key]['text'] = f'{status}: {questions[key]["text"].removeprefix(status + ": ")}'
        self.unlabelled(questions, *questions)

    def after_layout(self, out):
        self.reworded(out, 'costQuestionnaire.ifYes', 'If YES', pages=slice(1))
        for key, words in self.WORDS.items():
            self.reworded(out, 'costQuestionnaire.' + key, words)
        for key in ('employed', 'selfEmployed', 'unemployed', 'onDisability'):
            self.reworded(out, f'costQuestionnaire.label.{key}', self.screen.messages[f'costQuestionnaire.label.{key}']['en'] + ':')
        super().after_layout(out)
        self.translated(out, 'formcostquestionnaire.jsp')


@form('2minwalk')
class Walk(Questionnaire):
    """form2minwalk.jsp"""
    FORMAT = 'The input distance must be in ####.# format'
    DIGITS = '0123456789'

    def setup(self):
        super().setup()
        # The check reads each character, and nothing is calculated with the distance.
        self.number_text.discard('distance')

    def printed_columns(self, screen, look):
        """The number in the study stood beside the buttons, on the page and on paper."""
        screen.placed['studyID'] = screen.page = 1
        self.recorded_column(screen, 'studyID', 'hidden')
        look['controls']['studyID'] = {**screen.controls['studyID'], 'group': 'details'}
        look['pages'][0]['items'].append({'kind': 'field', 'item': 'studyID'})
        look['actions']['items'].append({'kind': 'element', 'tag': 'span', 'classes': ['study-id'],
                                         'items': [{'kind': 'text', 'text': {'text': screen.message('form.common.studyId')}}, ': ', {'kind': 'value', 'value': {'item': 'studyID'}}]})
        look['styles'].append({'select': '.study-id', 'set': {'font-family': 'Verdana, helvetica, sans-serif', 'font-size': '12pt', 'margin-left': '9px'}})
        super().printed_columns(screen, look)

    def rules(self, questions):
        self.study_prefill(questions)
        # Both buttons asked: checkBeforeSave.
        self.lifecycle['completeOn'] = ['save', 'saveExit']
        distance = {'item': 'distance'}
        part = lambda start, end=None: {'slice': [distance, {'sub': [{'length': distance}, start]}, *([] if end is None else [{'sub': [{'length': distance}, end]}])]}
        # One to four digits, a point and one digit. An empty box did not have this format either.
        questions['distance'].pop('required', None)
        self.dependencies.append({'items': ['distance'], 'when': True, 'effect': 'require', 'on': ['complete'], 'message': self.FORMAT})
        self.checks.append({'id': 'distance-format', 'valid': {'or': [{'missing': distance}, {'and': [
            {'ge': [{'length': distance}, 3]}, {'le': [{'length': distance}, 6]}, {'consistsOf': [{'slice': [distance, 0, {'sub': [{'length': distance}, 2]}]}, self.DIGITS]}, {'eq': [part(2, 1), '.']},
            {'consistsOf': [part(1), self.DIGITS]}]}]}, 'items': ['distance'], 'severity': 'error', 'on': ['complete'], 'scope': 'edited', 'message': self.FORMAT})
        ticks = [key for key, question in questions.items() if question['type'] == 'boolean']
        # The box of the distance is one of the six texts that were counted.
        texts = ['distance', 'Q1Cmt', 'Q2time1', 'Q2time2', 'Q2Cmt', 'Q3Cmt']
        self.checks.append({'id': 'complete', 'valid': {'and': [{'ge': [chosen(ticks), 2]}, {'ge': [filled(texts), 3]}]}, 'severity': 'confirm', 'on': ['complete'], 'scope': 'always',
                            'items': [ticks[0], 'Q2time1'], 'message': INCOMPLETE})


@form('risk-assessment')
class Risk(Questionnaire):
    """formselfadministered.jsp"""
    LIMITS = {'page-1': {'ticks': 9, 'next': False}}

    def rules(self, questions):
        self.study_prefill(questions)
        self.completeness(questions)
