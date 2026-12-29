#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Heart failure record: formchf.jsp, chf.html."""
import re
from html.parser import HTMLParser
from pathlib import Path

from behaviour import Behaviour
from forms import form
from package import LOCAL
from translate import translate

DIGITS = '0123456789'


def visits(name):
    """The three visits of the page have a column each, with the number of the visit at its end."""
    return [name + number for number in '123']


def digits(value, least, most=None):
    """^\\d{least,most}$ of the original."""
    return [{'consistsOf': [value, DIGITS]}, {'ge': [{'length': value}, least]}, {'le': [{'length': value}, most or least]}]


def number_like(key, least, most):
    """^\\d{least,most}(\\.\\d)?$ of the original."""
    value = {'item': key}
    whole, rest = ({'at': [{'split': [value, '.']}, index]} for index in (0, 1))
    return {'and': [*digits(whole, least, most), {'or': [{'eq': [value, whole]}, {'and': [{'consistsOf': [rest, DIGITS]}, {'eq': [{'length': value}, {'add': [{'length': whole}, 2]}]}]}]}]}


def notice(when, *items):
    """Words of the page that the original did not have, for the case in which it was wrong without a word."""
    return {'kind': 'element', 'tag': 'div', 'classes': ['notice'], 'attributes': {'role': 'note'}, 'when': when, 'items': list(items),
            'style': {'border': '1px solid #b45f06', 'background-color': '#fff4e5', 'padding': '4px 8px', 'margin': '4px 0', 'font-family': 'Arial, Helvetica, sans-serif', 'font-size': '13px', 'text-align': 'start'}}


class PageNodes(HTMLParser):
    """A plain page of the original as layout nodes for a help window: its tags, its words and the attributes that a node can have."""
    KEPT = {'width', 'colspan', 'valign', 'align', 'border', 'cellspacing', 'bgcolor', 'size', 'face'}

    def __init__(self, path):
        super().__init__(convert_charrefs=True)
        self.items = []
        self.open = [('body', self.items)]
        self.is_shown = False
        self.feed(Path(path).read_text(encoding='utf-8'))

    def handle_starttag(self, tag, attributes):
        self.is_shown |= tag == 'body'
        if not self.is_shown or tag in ('body', 'a'):
            return
        node = {'kind': 'element', 'tag': tag}
        kept = {name: value for name, value in attributes if name in self.KEPT and (name, value) != ('width', '0')}
        if kept:
            node['attributes'] = kept
        self.open[-1][1].append(node)
        if tag != 'br':
            node['items'] = []
            self.open.append((tag, node['items']))

    def handle_endtag(self, tag):
        if tag == 'body':
            self.is_shown = False
        elif any(name == tag for name, _ in self.open[1:]):
            while self.open.pop()[0] != tag:
                pass

    def handle_data(self, words):
        tag, items = self.open[-1]
        words = re.sub(r'\s+', ' ', words)
        if not items:
            words = words.lstrip()
        if self.is_shown and words and not (words == ' ' and tag in ('body', 'div', 'table', 'tr', 'td', 'ul')):
            items.append(words)


@form('chf')
class HeartFailure(Behaviour):
    # setTarget 429-447. The last entry of a pair says whether the original counted the dose as the target (Q-12 keeps this list).
    # The third carvedilol dose is changed by COR-03, see corrections/chf.json.
    DOSES = {
        'ACE': [('Captopril 12.5mg tid', False), ('Captopril 25mg tid', True), ('Captopril 50mg tid', True), ('Enalapril 1.25mg bid', False), ('Enalapril 2.5mg bid', False),
                ('Enalapril 5mg bid', True), ('Enalapril 10mg bid', True), ('Ramipril 1.25mg bid', False), ('Ramipril 2.5mg bid', False), ('Ramipril 5mg bid', True),
                ('Lisinopril 2.5mg od', False), ('Lisinopril 5mg od', False), ('Lisinopril 10mg od', False), ('Lisinopril 20mg od', True)],
        'bb': [('Metoprolol 12.5mg bid', False), ('Metoprolol 25mg bid', False), ('Metoprolol 50mg bid', True), ('Metoprolol 100mg bid', True), ('Bisoprolol 2.5mg od', False),
               ('Bisoprolol 5mg od', False), ('Bisoprolol 10mg od', True), ('Carvedilol 3.125mg bid', False), ('Carvedilol 6.125mg bid', False), ('Carvedilol 12.5mg bid', False),
               ('Carvedilol 25mg bid', True)],
        'ARB': [('Candesartan 4mg od', False), ('Candesartan 8mg od', False), ('Candesartan 16mg od', False), ('Candesartan 32mg od', True), ('Valsartan 40mg bid', False),
                ('Valsartan 80mg bid', False), ('Valsartan 160mg bid', True)]}
    SYMPTOMS = ('fatigue', 'dizzy', 'SOBOE', 'SOBresting', 'orthopnea', 'PND')
    CLASSES = ('NYHAI', 'NYHAII', 'NYHAIII', 'NYHAIV')
    PAIRS = [('JVPyes', 'JVPno'), ('edemayes', 'edemano'), ('cracklesyes', 'cracklesno'), ('ACEtargetY', 'ACEtargetN'), ('bbtargetY', 'bbtargetN'), ('ARBtargetY', 'ARBtargetN')]
    DATES = ['dateFlu', 'datePneumo', 'dateEcho', 'dateCXR', 'dateEKG', 'date1', 'date2', 'date3']  # checkAllDates 320-350

    # ---- the page

    def special_button(self, screen, node, paper, source):
        """Tips and LAB of the action bar, 506-511."""
        name = {'Tips': self.tips, 'LAB': self.requisition}[node['items'][0]['text']]()
        return self.pressed(screen, node, paper, name, 'link')

    def tips(self):
        return self.action('showTips', {'do': 'help', 'title': 'Tips', 'items': PageNodes(LOCAL['originalPages'][1] + '/chf.html').items}, readOnly=True)

    def requisition(self):
        """Q-19: the original asked for the tests of the shortcut "CHF", which never existed."""
        self.links['requisition'] = {'to': 'form', 'with': {'name': 'Lab Req 2007'}}
        return self.action('openRequisition', {'do': 'alert', 'message': 'There is no list of tests for heart failure yet. The laboratory requisition opens empty.'},
                           {'do': 'open', 'link': 'requisition'}, readOnly=True)

    def special_convert(self, screen, node, paper, source):
        """wtEnglish2Metric 361-371. The pounds were never stored, so they are asked for and not kept."""
        self.action('enterPounds', {'do': 'ask', 'message': 'Weight in pounds', 'type': 'decimal', 'as': 'pounds'},
                    {'do': 'stop', 'when': {'missing': {'var': 'pounds'}}},
                    {'do': 'alert', 'when': {'le': [{'var': 'pounds'}, 5]}, 'message': 'Type a weight of more than 5 pounds. The weight in kilograms is unchanged.', 'stop': True},
                    {'do': 'assign', 'assign': [{'item': {'var': 'weight'}, 'value': {'text': {'div': [{'round': [{'mul': [{'var': 'pounds'}, 10, 0.4536]}, 0]}, 10]}}}]},
                    arguments={'weight': 'item'})
        made = {'kind': 'button', 'command': {'name': 'enterPounds', 'with': {'weight': source['target']}}, 'label': 'Enter', 'classes': [],
                'attributes': {'tabindex': node['attributes']['tabindex'], 'aria-label': f'Enter weight in pounds, visit {source["target"][-1]}'}}
        screen.decorate(made, node, paper, 'button')
        return screen.finish(made)

    def special_picker(self, screen, node, paper, source):
        """The lists of drug, dose and frequency. A choice also answers "At Target Dose?"."""
        drug, visit = source['target'][:-1], source['target'][-1]
        title = node['attributes']['aria-label']
        name = {'ACE': 'pickAceInhibitor', 'bb': 'pickBetaBlocker', 'ARB': 'pickArb'}[drug]
        reached = {'in': [{'var': 'dose'}, [dose for dose, is_target in self.DOSES[drug] if is_target]]}
        self.action(name, {'do': 'choose', 'title': title, 'options': [dose for dose, _ in self.DOSES[drug]], 'as': 'dose'},
                    {'do': 'assign', 'assign': [{'item': {'var': 'drug'}, 'value': {'var': 'dose'}}, {'item': {'var': 'reached'}, 'value': True, 'when': reached},
                                                {'item': {'var': 'missed'}, 'value': True, 'when': {'not': reached}}]},
                    arguments={'drug': 'item', 'reached': 'item', 'missed': 'item'})
        made = {'kind': 'button', 'command': {'name': name, 'with': {'drug': source['target'], 'reached': f'{drug}targetY{visit}', 'missed': f'{drug}targetN{visit}'}},
                'label': title, 'classes': [], 'attributes': {'aria-label': f'{title}, visit {visit}'}}
        screen.decorate(made, node, paper, 'button')
        return screen.finish(made)

    def after_layout(self, out):
        """The page has three columns without a word for the visit, and "Intolerant" stands there for two kinds of drugs."""
        super().after_layout(out)
        translate(self, out, 'carlos', (out['pages'][0]['id'], 'formchf.jsp'))
        for key, control in out['controls'].items():
            name = {'ACE': 'ACE inhibitor: ', 'bb': 'Beta-blocker: '}.get(re.sub('(intolerant|contraindicated)$', '', key), 'NYHA ' if key[:4] == 'NYHA' else '')
            if isinstance(control.get('label'), str):
                control['label'] = name + re.sub(r', ([123])$', r', visit \1', control['label'][0].lower() + control['label'][1:] if name else control['label'])

    # ---- the rules

    def rules(self, questions):
        super().rules(questions)
        for number in '123':
            self.classify(number)
            self.pair_answers(number)
            self.estimate(number)
        self.hints()
        year = {'year': {'fact': 'today'}}
        for key in self.DATES:
            self.checks.append({'id': 'year-' + key, 'items': [key], 'severity': 'error', 'on': ['save'], 'scope': 'edited',
                                'valid': {'and': [{'ge': [{'year': {'item': key}}, {'sub': [year, 20]}]}, {'le': [{'year': {'item': key}}, year]}]},
                                'message': {'value': {'concat': ['The year has to be between ', {'text': {'sub': [year, 20]}}, ' and ', {'text': year}, '. Type the date as YYYY/MM/DD.']}}})

    def classify(self, number):
        """setNYHA 387-427: the worst symptom decides, and a class that the clinician ticks clears the other three (746-793)."""
        self.choices.append({'members': [name + number for name in self.CLASSES], 'relation': 'exclusive', 'clearable': True})
        said = lambda *names: {'or': [{'eq': [{'var': name}, True]} for name in names]}
        worst, onExertion, ordinary = said('SOBresting', 'orthopnea', 'PND'), said('SOBOE'), said('fatigue', 'dizzy')
        none = {'not': {'or': [worst, onExertion, ordinary]}}
        assign = [{'item': {'var': name}, 'value': True, 'when': when} for name, when in zip(self.CLASSES, (
            none, {'and': [ordinary, {'not': {'or': [worst, onExertion]}}]}, {'and': [onExertion, {'not': worst}]}, worst))]
        names = (*self.SYMPTOMS, *self.CLASSES)
        self.action('classify', {'do': 'assign', 'assign': assign}, arguments=dict.fromkeys(names, 'item'))
        self.events.append({'on': 'change', 'items': [name + number for name in self.SYMPTOMS], 'command': {'name': 'classify', 'with': {name: name + number for name in names}}})

    def pair_answers(self, number):
        """Yes and no are two boxes, of which one is ticked as soon as either was touched: 824-843 and the five pairs below."""
        self.action('answerOther', {'do': 'assign', 'assign': [{'item': {'var': 'other'}, 'value': True, 'when': {'not': {'eq': [{'var': 'box'}, True]}}}]}, arguments={'box': 'item', 'other': 'item'})
        for pair in self.PAIRS:
            keys = [name + number for name in pair]
            self.choices.append({'members': keys, 'relation': 'exclusive', 'clearable': True})
            for box, other in (keys, keys[::-1]):
                self.events.append({'on': 'change', 'items': [box], 'command': {'name': 'answerOther', 'with': {'box': box, 'other': other}}})

    def estimate(self, number):
        """
        geteGFR 450-476. COR-07: the factor for women is for women only, and the sex is that of the chart. COR-09: no result without a creatinine.
        Q-02: the factor 186, the limit of 90, the ages 18 to 85 and the age by calendar year are those of the original.
        """
        self.derived['egfrAge'] = {'value': {'sub': [{'year': {'fact': 'today'}}, {'number': {'slice': [{'item': 'birthDate'}, 0, 4]}}]}, 'type': 'decimal'}
        key, creatinine, age = 'creat' + number, {'number': {'item': 'creat' + number}}, {'derived': 'egfrAge'}
        factor = {'map': [{'fact': 'patient.sex'}, {'F': 0.742, 'M': 1}]}
        measured = {'and': [*digits({'item': key}, 2, 3), {'gt': [creatinine, 0]}]}
        result = {'text': {'round': [{'min2': [{'mul': [186, {'pow': [{'div': [creatinine, 88.4]}, -1.154]}, {'pow': [age, -0.203]}, factor]}, 90]}, 0]}}
        self.calculations.append({'item': 'eGFR' + number, 'value': {'if': [{'and': [measured, {'ge': [age, 18]}, {'le': [age, 85]}]}, result, None]}, 'mode': 'automatic', 'override': 'allowed', 'missing': 'clear'})
        self.hint(key, measured, 'Creatinine is usually between 62-115! Please use just numbers in the format NN or NNN')
        self.checks.append({'id': 'sex-' + key, 'items': [key], 'severity': 'warning', 'on': ['change'], 'scope': 'edited', 'valid': {'or': [{'not': measured}, {'in': [{'fact': 'patient.sex'}, ['F', 'M']]}]},
                            'message': "The eGFR is not calculated, because the sex in the patient's chart is neither F nor M."})

    def hint(self, key, valid, message):
        """checkIt 373-385: it said what is usual and left the answer as it was."""
        self.checks.append({'id': 'format-' + key, 'items': [key], 'severity': 'warning', 'on': ['change'], 'scope': 'edited', 'valid': {'or': [{'missing': {'item': key}}, valid]}, 'message': message})

    def hints(self):
        for key, first, last, words in (('dateFlu', 2000, 2099, 'The immunisation date should be in the format 20YY/MM/DD'),
                                        ('dateEcho', 1900, 2099, 'The echocardiography date should be in the format YYYY/MM/DD'),
                                        ('dateCXR', 1900, 2099, 'The radiography date should be in the format YYYY/MM/DD'),
                                        ('dateEKG', 1900, 2099, 'The electrocardiography date should be in the format YYYY/MM/DD')):
            self.hint(key, {'and': [{'ge': [{'year': {'item': key}}, first]}, {'le': [{'year': {'item': key}}, last]}]}, words)
        for key in visits('weight'):
            self.hint(key, number_like(key, 2, 3), 'Adult weight in kilograms is usually between 40 and 150 (enter just the number)')
        for key in visits('BP'):
            upper, lower = ({'at': [{'split': [{'item': key}, '/']}, index]} for index in (0, 1))
            self.hint(key, {'and': [*digits(upper, 2, 3), *digits(lower, 2, 3), {'eq': [{'length': {'item': key}}, {'add': [{'length': upper}, {'length': lower}, 1]}]}]}, 'BPs should be numbers in the format NNN/NN')
        for key in visits('Na'):
            self.hint(key, number_like(key, 2, 3), 'Sodium normal range is 137-145! Please use just numbers in the format NNN')
        for key in visits('K'):
            self.hint(key, number_like(key, 1, 1), 'Potassium is usually between 3.5-5.1! Please use just numbers in the format N or N.N')
        for key in visits('eGFR'):
            self.hint(key, {'and': digits({'item': key}, 2, 3)}, 'The glomerular filtration rate is usually between 30-100! Please type just numbers')
        for key in visits('spironolactone'):
            self.hint(key, number_like(key, 2, 3), 'The daily Spironolactone dose usually is between 12.5 and 200 (enter just the number)')
        for key in visits('digoxin'):
            self.hint(key, {'and': [{'startsWith': [{'item': key}, '0.']}, *digits({'slice': [{'item': key}, 2]}, 3, 4)]}, 'The daily Digoxin dose usually is between 0.0625 and 0.250 (enter just the number)')
        for key in visits('ASA'):
            self.hint(key, {'and': digits({'item': key}, 2, 4)}, 'The daily aspirin dose usually is between 80 and 325 (enter just the number)')
