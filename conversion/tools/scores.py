#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
Questionnaires with a score or with pages of answers: form/form*.jsp of OSCAR 19 and formScripts.js. The pages of original CARLOS have the same scripts.

An empty form has no score. The original wrote a score when an answer of that part was changed, so a result here asks for an answer of its part, and "No" is one.
"""
import re

import translate
from behaviour import Behaviour
from forms import answers, chosen, form
from package import BUNDLE, LANGUAGES
from questionnaires import Questionnaire, nodes


def touched(*keys, typed=()):
    """
    True as soon as one of these questions has an answer.

    @param typed those that can be emptied again. The original calculated then as well, and counted the empty box as "none"
    """
    given = {'anyAnswered': answers(keys)}
    return {'or': [given, {'anyAnswered': [{'stored': key} for key in typed]}]} if typed else given


def alone(value, *pairs):
    """No result while a stored record has Yes and No of one question. The page does not take both, but older records can have them, and nobody knows which one was meant."""
    return {'if': [{'or': [{'gt': [chosen(pair), 1]} for pair in pairs]}, None, value]}


def called(form, questions):
    """Names from the override file: what a message, a list, the history and a screen reader say."""
    for key, words in form.layout.override.get('labels', {}).items():
        questions[key]['text'] = words


class Scored(Questionnaire):
    RANGES = ()  # (least, most, questions) of allMatch: areInRange at Next and before a save, in both directions of the limits
    WHOLE = {}  # {digits: questions} that take only a whole number of so many digits, because of their box (maxLength) or their column
    PLAIN = ()  # questions of allNumericField whose column is a text: digits and a point
    TYPED = ()  # the same, but the box is too narrow for another spelling: ".5" stays ".5". Without a number control, whose value would be a number that has no characters to look at
    APART = ()  # ticks that the original did not compare with those beside them: both can be given (G24)

    def rules(self, questions):
        self.study_prefill(questions)
        called(self, questions)
        for choice in self.choices:
            choice['members'] = [key for key in choice['members'] if key not in self.APART]
        self.choices = [choice for choice in self.choices if len(choice['members']) > 1]
        self.completeness(questions)
        for least, most, keys in self.RANGES:
            for key in keys:
                value = {'item': key}
                self.checks.append({'id': f'{key}-range', 'valid': {'or': [{'missing': value}, {'and': [{'ge': [value, least]}, {'le': [value, most]}]}]}, 'items': [key], 'severity': 'error',
                                    'on': ['nextPage', 'save'], 'scope': 'edited', 'message': f'Enter a value between {least} and {most}.'})
        for key in self.TYPED:
            value = {'item': key}
            self.checks.append({'id': f'{key}-digits', 'valid': {'or': [{'missing': value}, {'consistsOf': [value, '0123456789.']}]}, 'items': [key], 'severity': 'error',
                                'on': ['change', 'save'], 'scope': 'edited', 'message': 'Enter a number with digits and a point only.'})
        self.scores(questions)

    def scores(self, questions):
        """Calculated answers of one form."""

    def score(self, item, value, override='locked', **more):
        self.calculations.append({'item': item, 'value': value, 'mode': 'automatic', 'override': override, **more})

    def mean(self, item, keys, missing):
        """
        COR-04: the mean of the answers given, with two decimals as round_decimals wrote them. The original divided by the number of questions.

        @param missing how many questions may be left out; with one more there is no score. The original wrote "missing" then
        """
        self.score(item, {'if': [{'ge': [chosen(keys), len(keys) - missing]}, {'fixed': [{'mean': answers(keys)}, 2]}, None]}, missing='blank')

    def after_layout(self, out):
        for digits, keys in self.WHOLE.items():
            for key in keys:
                out['controls'].setdefault(key, {})['number'] = {'integerDigits': digits, 'fractionDigits': 0, 'signed': False}
        for key in self.PLAIN:
            out['controls'].setdefault(key, {})['number'] = {'signed': False}
        for key in self.TYPED:
            out['controls'][key].pop('number', None)
        super().after_layout(out)


def numbered(name, last, first=1):
    return [f'{name}{number}' for number in range(first, last + 1)]


@form('self-efficacy')
class SelfEfficacy(Scored):
    """formselfefficacy.jsp"""
    # calScore 274-290 and its calls 293-331: questions and score of each scale, and how many answers may be missing. Q-04: one of the two social questions, as the text of the form says.
    SCALES = {'exerScore': (numbered('ex', 3), 1), 'diseaseScore': (['disease1'], 0), 'helpScore': (numbered('help', 4), 1), 'commScore': (numbered('communicateWithPhy', 3), 1),
              'manDiseaseScore': (numbered('manageDisease', 5), 2), 'choresScore': (numbered('doChore', 3), 1), 'socialScore': (numbered('social', 2), 1), 'breathScore': (['shortBreath1'], 0),
              'manSymScore': (numbered('manageSymptoms', 5), 2), 'manDprScore': (numbered('controlDepress', 6), 2)}
    PAGES = (('exerScore', 'diseaseScore'), ('helpScore',), ('commScore',), ('manDiseaseScore',), ('choresScore',), ('socialScore', 'breathScore'), ('manSymScore',), ('manDprScore',))
    ALONE = ('page-8',)
    ANSWERS = [key for keys, _ in SCALES.values() for key in keys]
    RANGES = ((1, 10, ANSWERS),)
    WHOLE = {2: ANSWERS}

    @property
    def LIMITS(self):
        """goToPage2 to goToPage8 and checkBeforeSave: every box of the page, the scores as well."""
        filled = {f'page-{number}': [key for score in scores for key in (*self.SCALES[score][0], score)] for number, scores in enumerate(self.PAGES, 1)}
        return {page: {'texts': (len(keys), keys)} for page, keys in filled.items()}

    def scores(self, questions):
        for score, (keys, missing) in self.SCALES.items():
            self.mean(score, keys, missing)


@form('self-management')
class SelfManagement(Scored):
    """formselfmanagement.jsp"""
    HELP = ('House', 'Yard', 'Home', 'Meal', 'Hygiene', 'Errands', 'Transport')
    EXERCISE, COGNITIVE, COMMUNICATION = numbered('ex', 6), numbered('cog', 6), numbered('communicate', 3)
    HOURS = ('healthEducationHours', 'exercisePrgmHours')
    LIMITS = {'page-1': {'texts': (6, [*numbered('ex', 5), 'ex6Spec', 'ex6', 'exTime1', 'exTime2To6'])},
              'page-2': {'texts': (7, [*COGNITIVE, 'cogScore'])},
              'page-3': {'texts': (3, ['mentalStressTimes', 'mentalStressToRelax', 'mentalStressScore'])},
              'page-4': {'ticks': 8, 'texts': (2, ['tangibleHelpScore', 'emotionalSupportScore'])},
              'page-5': {'ticks': 2, 'texts': (2, ['healthEducationHours', 'healthEducationScore', 'exercisePrgmHours', 'exercisePrgmScore'])},
              'page-6': {'texts': (4, [*COMMUNICATION, 'communicateScore'])}}
    ALONE = ('page-6',)
    RANGES = ((0, 4, EXERCISE), (0, 5, [*COGNITIVE, *COMMUNICATION]))
    WHOLE = {1: [*EXERCISE, *COGNITIVE, *COMMUNICATION], 9: ['mentalStressTimes', *HOURS]}  # the hours and the times are kept in columns of whole numbers
    PLAIN = ('mentalStressScore',)

    def rules(self, questions):
        # The text of the form asks the clinician to write 0, or the number of times, over the calculated score (653-682).
        questions['mentalStressScore'].pop('readOnly')
        super().rules(questions)

    def scores(self, questions):
        # exScore to exScore2, 212-242. Q-37: an empty line counts as "none" once a line of its part was answered.
        minutes = lambda key: {'if': [{'missing': {'item': key}}, 0, {'map': [{'text': {'item': key}}, {'0': 0, '1': 15, '2': 45, '3': 120, '4': 180}, 0]}]}
        first, others = self.EXERCISE[:1], self.EXERCISE[1:]
        self.score('exTime1', {'if': [touched(*first, typed=first), minutes(*first), None]})
        self.score('exTime2To6', {'if': [touched(*others, typed=others), {'add': [minutes(key) for key in others]}, None]})
        self.mean('cogScore', self.COGNITIVE, 2)
        # calMentalStressScore 244-255
        self.score('mentalStressScore', {'if': [touched('mentalStressTimes', typed=['mentalStressTimes']), {'text': self.steps('mentalStressTimes', 1, 8)}, None]}, 'allowed')
        help_ = [f'tangibleHelp{name}{answer}' for name in self.HELP for answer in 'NY']
        self.score('tangibleHelpScore', alone({'if': [touched(*help_), chosen(help_[1::2]), None]}, *zip(help_[::2], help_[1::2])))
        self.score('emotionalSupportScore', alone({'if': [touched('emotionalSupportN', 'emotionalSupportY'), chosen(['emotionalSupportY']), None]}, ('emotionalSupportN', 'emotionalSupportY')))
        for name, second, third, convert in (('healthEducation', 6, 11, lambda value: {'text': value}), ('exercisePrgm', 19, 48, lambda value: value)):
            hours, yes = name + 'Hours', name + 'Y'
            # 289-314. Q-38: the lower step for a part of an hour; the box takes whole hours.
            result = {'if': [{'item': yes}, self.steps(hours, 1, second, third), 1]}
            self.score(name + 'Score', alone({'if': [{'or': [touched(name + 'N', yes), touched(hours, typed=[hours])]}, convert(result), None]}, (name + 'N', yes)))
        self.mean('communicateScore', self.COMMUNICATION, 1)

    @staticmethod
    def steps(key, *minimums):
        """1 for none, one more from each of these numbers on."""
        return {'bands': [{'first': [{'item': key}, 0]}, [[0, 1], *([minimum, score] for score, minimum in enumerate(minimums, 2))]]}


@form('caregiver')
class Caregiver(Scored):
    """formcaregiver.jsp"""
    STRAIN = [f'Q{number}{answer}' for number in range(1, 14) for answer in 'YN']
    BORN = ['dobYear', 'dobMonth', 'dobDay']
    LIMITS = {'page-1': {'ticks': 4, 'texts': (3, [*BORN, 'otherRelation'])}, 'page-2': {'ticks': 13, 'texts': (1, ['score1'])}, 'page-3': {'texts': (1, ['SRBScore'])}}
    ALONE = ('page-3',)
    RANGES = ((0, 9999, ['dobYear']), (0, 12, ['dobMonth']), (0, 31, ['dobDay']), (0, 100, ['SRBScore']))
    WHOLE = {3: ['SRBScore']}
    PLAIN = BORN

    def rules(self, questions):
        # The total can be typed, for example from a paper form (480-482).
        questions['score1'].pop('readOnly')
        super().rules(questions)

    def scores(self, questions):
        # calScore 133-146. Q-36: "No" is an answer as well, so 13 times "No" gives 0.
        self.score('score1', alone({'if': [touched(*self.STRAIN), chosen(self.STRAIN[::2]), None]}, *zip(self.STRAIN[::2], self.STRAIN[1::2])), 'allowed')

    def after_layout(self, out):
        super().after_layout(out)
        out['controls']['score1']['number'] = {'integerDigits': 9, 'fractionDigits': 0}  # the column holds whole numbers


@form('cesd')
class Cesd(Scored):
    """formCESD.jsp: the clinician asks for the total, or types it, for example from a paper form."""
    ANSWERS = ('Rare', 'Some', 'Occ', 'Most')  # 0, 1, 2 and 3 points
    REVERSED = (4, 8, 12, 16)  # elements 18-21, 34-37, 50-53 and 66-69 of calScore, 110-165
    LIMITS = {'page-1': {'ticks': 12}, 'page-2': {'ticks': 8, 'texts': (1, ['score'])}}
    ALONE = ('page-2',)

    def scores(self, questions):
        groups = {number: [f'Q{number}{answer}' for answer in self.ANSWERS] for number in range(1, 21)}
        points = lambda number: [[{'item': key}, 3 - place if number in self.REVERSED else place] for place, key in enumerate(groups[number])]
        # Q-15: a question without an answer counts as 0, as in the original. Without any answer there is no total (G16); the original wrote 0.
        self.derived['total'] = {'type': 'decimal', 'value': {'if': [touched(*(key for keys in groups.values() for key in keys)), {'add': [{'cases': [*points(number), 0]} for number in groups]}, None]}}
        self.derived['conflict'] = {'type': 'boolean', 'value': {'or': [{'gt': [chosen(keys), 1]} for keys in groups.values()]}}
        self.score('score', {'derived': 'total'}, 'allowed', mode='command')
        self.commands['calculateScore'] = {'steps': [
            {'do': 'alert', 'when': {'derived': 'conflict'}, 'message': 'Please select one item only for each question', 'stop': True}, {'do': 'calculate', 'items': ['score']}]}

    def button(self, screen, node, text):
        return 'calculateScore' if 'calculate' in node.get('classes', []) else super().button(screen, node, text)

    def special_calculate(self, screen, node, paper, source):
        return screen.button({**node, 'data': {}}, paper)

    def after_layout(self, out):
        super().after_layout(out)
        out['controls'].setdefault('score', {})['number'] = {'integerDigits': 9, 'fractionDigits': 0}  # the column holds whole numbers


@form('sf36', 'caregiver-sf36')
class Sf36(Scored):
    """formSF36.jsp and formSF36caregiver.jsp, which have the same script and no score"""
    LIMITS = {f'page-{number}': {'ticks': ticks} for number, ticks in enumerate((2, 10, 7, 3, 9, 6), 1)}
    ALONE = ('page-6',)
    APART = ('Q12aNotAns',)  # choiceFormat ends with 201,204,208, and this box is element 203

    def rules(self, questions):
        super().rules(questions)
        # The box stands behind its own words, above question a. The name had the words of question a at its end.
        own = BUNDLE['en']['form.sf36.q12Prompt']
        questions['Q12aNotAns']['text'] = own
        self.screen.controls['Q12aNotAns']['label'] = {'text': self.screen.message('form.sf36.q12Prompt')} if self.screen.messages else own

    def after_layout(self, out):
        if self.id == 'sf36' and not self.layout.suffix:
            key = next(key for key in self.screen.messages if key.endswith('sf36.intro1'))
            words = self.screen.messages[key]
            self.reworded(out, key, words['en'].replace('and how you are able', 'and how well you are able'))
        super().after_layout(out)


@form('satisfaction-scale')
class Satisfaction(Scored):
    """formSatisfactionScale.jsp: choiceFormat is null, and the elements 1 to 4 that goToPage2 compares are hidden boxes, so that nothing excludes anything."""
    COUNTED = ('believe1Y', 'believe1N', 'receive2Y', 'receive2N')  # isFormCompleted(1,9,2,0)
    APART = (*COUNTED, 'receiveOT3Y', 'receiveP3Y', 'receiveB3Y')
    STATEMENTS = ('explaining1', 'everythingNeeded2', 'perfect3', 'wonder4', 'confident5', 'careful6', 'afford7', 'easyaccess8', 'toolong9', 'businesslike10', 'veryfriendly11',
                  'hurrytoomuch12', 'ignore13', 'doubtability14', 'plentyoftime15', 'hardtogetanappointment16', 'dissatisfied17', 'abletogetrehabilitation18')
    LIMITS = {'page-1': {'ticks': 2}, 'page-2': {'texts': (9, STATEMENTS[:9])}, 'page-3': {'texts': (9, STATEMENTS[9:])}}
    ALONE = ('page-3',)

    def completeness(self, questions):
        self.lifecycle['completeOn'] = ['save', 'saveExit']  # the only page of these whose Save calls checkBeforeSave as well
        super().completeness({key: question for key, question in questions.items() if question['type'] != 'boolean' or key in self.COUNTED})


@form('treatment-preference')
class Preference(Scored):
    """formtreatmentpref.jsp: choiceFormat is (7,9), and the box for the treatment group is element 6"""
    APART = ('treatmentGr',)


@form('internet-access')
class Internet(Scored):
    """formInternetAccess.jsp"""
    APART = ('infoY', 'infoN')  # elements 10 and 11 are not in choiceFormat
    TYPED = ('timeDaily', 'timeWeekly')

    def rules(self, questions):
        super().rules(questions)
        for key, words in (('timeDaily', 'a. Daily'), ('timeWeekly', 'b. Weekly')):
            message = f'internetAccess.q4.{key}'
            asked, hours = (next(text for name, text in self.screen.messages.items() if name == wanted) for wanted in ('internetAccess.q4', 'internetAccess.hours'))
            self.screen.messages[message] = {language: f'{asked[language]} {words}: {hours[language]}' for language in asked}
            self.screen.controls[key]['label'] = {'text': message}


@form('self-assessment')
class SelfAssessment(Behaviour):
    """
    formSelfAssessment.jsp: only boxes of text, no script but the questions before saving. Original CARLOS had the page in five languages; the general translation sees to the captions.
    """

    def rules(self, questions):
        called(self, questions)
        self.asked = questions

    def after_layout(self, out):
        messages = {}
        for key, words in translate.messages('carlos', 'formSelfAssessment.jsp'):
            if len(words['en']) == 1:
                messages.setdefault(words['en'][0].strip(' :'), {language: text[0].strip(' :') for language, text in words.items()})
        known = re.compile('|'.join(rf'(?<!\w){re.escape(words)}(?!\w)' for words in sorted(messages, key=len, reverse=True)))
        for key, question in self.asked.items():
            # A name is the part of the form and the caption, so it can have several messages. What has none stays English, as on the page.
            words = {language: known.sub(lambda found: messages[found[0]][language], question['text']) for language in LANGUAGES}
            if len(set(words.values())) > 1:
                self.screen.messages[f'selfAssessment.name.{key}'] = {**words, 'en': question['text']}
                out.setdefault('controls', {}).setdefault(key, {})['label'] = {'text': f'selfAssessment.name.{key}'}
        # Their corrected words (COR-99) are in no message file, but the translations never had the misprint.
        for resource in ('drinksPerOccasion', 'drinksPerWeek'):
            message = self.screen.message(f'form.selfAssessment.{resource}')
            english = self.screen.messages[message]['en']
            holder, index = next((holder, index) for holder, index in nodes([page for page in out['pages']]) if isinstance(holder[index], str) and holder[index].strip() == english)
            holder[index] = {'kind': 'text', 'text': {'text': message}}


@form('mmse')
class Mmse(Behaviour):
    """
    formmmse.jsp. The clinician types every score and the total. Original CARLOS had shorter words in five languages, OSCAR 19 the full instructions in English. A new visit gets those of
    OSCAR 19, and in the other languages the translation of CARLOS. A visit from before keeps the words that it was answered with (G25).
    """
    SEVENS = '100 - 93 - 86 - 79 - 72 - 65'
    WORDS = {'Mini-Mental State Examination': 'heading', 'Diagnosis': 'label.diagnosis', 'Medications': 'label.medications', 'Score': 'score', 'Max': 'max', 'Orientation': 'orientation',
             'Registration': 'registration', 'Attention and Calculation': 'attentionCalculation', 'Serial 7s': 'serial7s', 'Recall 3 objects': 'recallThreeObjects', 'Language Tests': 'languageTests',
             '3-stage command': 'threeStageCommand', 'Close your eyes': 'closeYourEyes', 'Write a sentence': 'writeSentence', 'Copy design': 'copyDesign',
             'Level of consciousness': 'levelOfConsciousness', 'Interpretation': 'interpretation', 'Depression, cognitive loss': 'depressionCognitiveLoss'}
    BEGIN = {'Name: ': 'label.name', 'Age: ': 'label.age', 'Sex: ': 'label.sex', 'Date: ': 'label.date'}
    OSCAR = {'heading': 'MINI - MENTAL STATE EXAM', 'serial7s': f"Serial 7's: {SEVENS}", 'recallThreeObjects': 'Name the 3 objects learned above.', 'threeStageCommand': 'Follow a 3 stage command:',
             'closeYourEyes': 'Read & obey: "CLOSE YOUR EYES"', 'copyDesign': 'Copy the design.', 'depressionCognitiveLoss': 'Depression/cognitive loss'}
    NAMES = {'r_objects': 'nameThreeObjects', 'a_serial': 'serial7s', 're_name': 'recallThreeObjects', 'l_name': 'namePencilWatch', 'l_follow': 'threeStageCommand', 'l_read': 'closeYourEyes',
             'l_write': 'writeSentence', 'l_copy': 'copyDesign', 'o_date': 'orientationDate', 'o_place': 'orientationPlace'}

    def rules(self, questions):
        called(self, questions)
        for key, resource in self.NAMES.items():
            # The English name is that of form.json. The others have the words of CARLOS.
            words = {language: f'{BUNDLE[language]["form.mmse.score"]}: {BUNDLE[language]["form.mmse." + resource]}' for language in BUNDLE}
            self.screen.messages[f'mmse.name.{resource}'] = {**words, 'en': questions[key]['text']}
            self.screen.controls.setdefault(key, {})['label'] = {'text': f'mmse.name.{resource}'}

    def originals(self, page, count):
        """None for the general translation. This class has every message of the page, and the instructions beside them were English in every language, though some have the same words."""
        return []

    def words(self, resource):
        return {'kind': 'text', 'text': {'text': self.screen.message('form.mmse.' + resource)}}

    def after_layout(self, out):
        places = [(holder, holder[index]) for holder, index in nodes([page for page in out['pages']])]
        found, repeated = set(), 0
        for holder, node in places:
            text = node if isinstance(node, str) else node.get('text') if node.get('kind') == 'text' else None
            if not isinstance(text, str):
                continue
            at = next(place for place, other in enumerate(holder) if other is node)
            if text == 'Ask patient to repeat all 3.':
                repeated += 1
                # Original CARLOS had this line twice, in place of the one before it.
                holder[at] = self.words('nameThreeObjects' if repeated == 1 else 'registrationInstructions')
            elif text in self.WORDS:
                resource = self.WORDS[text]
                found.add(text)
                holder[at] = old = self.words(resource)
                if resource in self.OSCAR:
                    known = self.screen.messages[old['text']['text']]
                    new = {**known, **({language: f'{words}: {self.SEVENS}' for language, words in known.items()} if resource == 'serial7s' else {}), 'en': self.OSCAR[resource]}
                    self.screen.messages[old['text']['text'] + '.oscar19'] = new
                    Questionnaire.either(holder, old, {'kind': 'text', 'text': {'text': old['text']['text'] + '.oscar19'}})
            else:
                begin = next((begin for begin in self.BEGIN if text.startswith(begin)), None)
                if begin:
                    found.add(begin)
                    holder[at:at + 1] = [self.words(self.BEGIN[begin]), ': ' + text[len(begin):]]
        lost = {*self.WORDS, *self.BEGIN} - found
        if lost or repeated != 2:
            raise KeyError(f'mmse: {lost or repeated}')
