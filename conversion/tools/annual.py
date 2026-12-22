#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""The two editions of the annual health review, each with a page for women and one for men: formannual.jsp and formannualV2.jsp."""
import re
from html.parser import HTMLParser
from pathlib import Path

from behaviour import Behaviour
from forms import form
from translate import reword, translate
from visits import notice


class PaperNodes(HTMLParser):
    """A paper page written as HTML with {name} for the text of an answer and [name] for its tick, as the page tree of a document sheet."""
    PART = re.compile(r'\{(\w+)\}|\[(\w+)\]')

    def __init__(self, path, dates):
        super().__init__(convert_charrefs=True)
        self.items, self.dates = [], dates
        self.open = [self.items]
        self.feed(re.sub(r'\s*\n\s*', '', Path(path).read_text(encoding='utf-8')))

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        node = {'kind': 'element', 'tag': tag}
        if classes := attributes.pop('class', '').split():
            node['classes'] = classes
        if attributes:
            node['attributes'] = attributes
        self.open[-1].append(node)
        if tag != 'br':
            self.open.append(node.setdefault('items', []))

    def handle_endtag(self, tag):
        if not self.open.pop():
            del self.open[-1][-1]['items']

    def handle_data(self, words):
        at = 0
        for found in self.PART.finditer(words):
            self.words(words[at:found.start()])
            name, tick = found.groups()
            self.open[-1].append({'kind': 'field', 'item': tick} if tick else
                                 {'kind': 'value', 'value': {'format': [{'item': name}, 'yyyy/MM/dd']} if name in self.dates else {'item': name}, 'lines': True})
            at = found.end()
        self.words(words[at:])

    def words(self, words):
        if words:
            self.open[-1].append(words)


class AnnualReview(Behaviour):
    """formannual.jsp opened the page for women when the chart says F, and the page for men for everybody else."""
    TITLES = 'Annual Female Health Review', 'Annual Male Health Review'
    ORIGINALS = 'oscar', 'formannualfemale.jsp', 'formannualmale.jsp'
    WOMAN, MAN = ({'eq': [{'fact': 'patient.sex'}, sex]} for sex in 'FM')

    def setup(self):
        for page, title in zip(self.layout.questionnaire['item'], self.TITLES):
            page['text'] = title

    def navigation(self, mode, geometry, pages):
        # /form/formannualfemale and /form/formannualmale are addresses of their own, whatever the chart says.
        return {**super().navigation(mode, geometry, pages), 'initial': {'first': [{'record': 'page'}, {'if': [self.WOMAN, 'page-1', 'page-2']}]}}

    def after_layout(self, out):
        """
        Print printed the open page. A review with answers on the page that is not open says so and leads there (Q-44), and the page that the
        chart does not ask for leads back. For a patient whose sex is neither F nor M each page offers the other one (G47).
        """
        original, *files = self.ORIGINALS
        translate(self, out, original, *zip([page['id'] for page in out['pages']], files))
        out['sheet']['print'] = {'pages': 'current'}
        out['styles'].append({'select': '.notice', 'set': {'display': 'none'}, 'media': 'print'})
        kinds = {key: control.get('control') for key, control in out['controls'].items()}
        order = [[key for kind in ('field', 'mirror') for key in items(page, kind) if kinds.get(key) != 'hidden'] for page in out['pages']]
        found = []
        for number, page in enumerate(out['pages']):
            other = 1 - number
            only = [key for key in order[other] if key not in order[number]]
            texts, boxes = [key for key in only if kinds.get(key) != 'checkbox'], [key for key in only if kinds.get(key) == 'checkbox']
            # A box without a tick was stored as "no", so only a tick is an answer here.
            has_more = {'or': [{'anyAnswered': [{'item': key} for key in texts]}, {'gt': [{'count': [{'item': key} for key in boxes]}, 0]}]} if only else None
            is_other = {'not': (self.WOMAN, self.MAN)[number]}  # G47: the only page without a way to the other one is the page that the chart asks for
            link = {'kind': 'button', 'command': {'name': 'page', 'with': {'page': out['pages'][other]['id']}}, 'label': f'Open the {self.TITLES[other]}', 'appearance': 'link'}
            words = f'This record also has answers in the {self.TITLES[other]}. '
            found.append(notice({'or': [has_more, is_other]} if has_more else is_other,
                                *([{'kind': 'element', 'tag': 'span', 'when': has_more, 'items': [words]}] if has_more else []), link))
        for page, node in zip(out['pages'], found):
            page['items'].insert(0, node)


def items(node, kind):
    for child in node.get('items', ()):
        if isinstance(child, dict):
            if child.get('kind') == kind:
                yield child['item']
            yield from items(child, kind)


@form('annual')
class Annual(AnnualReview):
    def setup(self):
        """
        "Print Page" of the page for women opened a page of its own, formannualfemaleprint.jsp. Its "Screening Review" is printed always, as there (Q-45),
        with the ticks of the versions that still asked it. On both original pages that list stands in a comment.
        """
        super().setup()
        self.paper = PaperNodes(Path(__file__).with_name('annual-female-print.html'), {'formDate', 'lmp'})
        self.layout.reports = {'format': 1, 'reports': {'femaleReview': {
            'title': self.TITLES[0], 'file': 'annual-female-health-review', 'shows': 'current', 'continuation': {'header': [{'label': 'Patient', 'value': {'item': 'pName'}}]},
            'sheets': [{'id': 'review', 'size': [612, 792], 'body': self.paper.items, 'styles': self.paper_styles()}]}}}

    def after_layout(self, out):
        super().after_layout(out)
        paper = {'id': 'review', 'items': self.paper.items}
        if lost := translate(self, {'pages': [paper]}, 'oscar', ('review', 'formannualfemaleprint.jsp')):
            raise ValueError(f'{self.id}: the paper has no {lost}')
        reword(self, paper, 'Precontraceptive Councelling (Rubella, Folate)', 'Precontraceptive Counselling (Rubella, Folate)', 'corrected')

    @staticmethod
    def paper_styles():
        rules = {'table': {'font-family': 'Arial, Helvetica, sans-serif', 'font-size': '8pt'}, 'td': {'padding': '1px 2px', 'vertical-align': 'top'}, 'small': {'font-size': '6.5pt'},
                 '.title': {'font-size': '10pt'}, '.wide': {'width': '100%'}, '.spaced td': {'padding': '3px'}, '.half': {'width': '50%'}, '.concerns': {'width': '50%'}, '.line': {'white-space': 'nowrap'},
                 '.mark': {'width': '14px'}, '.dashed': {'border': '1px dashed #000000'}, '.solid': {'border': '1px solid #000000'}, '.tall': {'height': '300px'}, '.signs': {'height': '225px'},
                 '.next-page': {'break-before': 'page'}}
        return [{'select': select, 'set': made} for select, made in rules.items()]

    def button(self, screen, node, text):
        if text == 'Print Page':
            return self.action('printPage', {'do': 'print', 'report': 'femaleReview', 'save': 'never'}, readOnly=True)
        return super().button(screen, node, text)

    def rules(self, questions):
        super().rules(questions)
        for key, stored in self.layout.override['stored'].items():
            if key in questions:
                questions[key]['text'] = stored['label']


@form('annual-v2')
class SecondEdition(AnnualReview):
    """The two references say the same with other words. These are the words of OSCAR 19 (G14), as the text of original CARLOS: the text of OSCAR 19."""
    WORDS = [{'Allergies & Drug Reactions': 'Allergies:', 'Medications': 'Medications:', 'Weight*': 'Wt:*', 'Height*': 'Ht:*', 'B.P*': 'BP:*', 'LIFESTYLE REVIEW:': 'Lifestyle Review:',
              'Smoking*': 'Smoking:*', 'Alcohol*': 'ETOH:*', 'OTC/Illicit Drugs*': 'OTC/Illicit Drugs:*'},
             {'Allergies & Drug Reactions': 'Allergies:', 'Medications': 'Medications:', 'Weight:*': 'Wt:*', 'Height:*': 'Ht:*', 'B.P:*': 'BP:*', 'Alcohol:*': 'ETOH:*',
              'Exercise/Sports': 'Exercise/Sports:', 'Nutrition': 'Nutrition:', 'Dental Hygiene': 'Dental Hygiene:', 'Occupational Risks': 'Occupational Risks:',
              # Original CARLOS took the words of the page for women, so the numbers went 7, 6, 7, 9.
              '7. Colorectal CA:': '5. Colorectal CA:', '9.Immunization': '8.Immunization'}]

    ORIGINALS = 'carlos', 'formannualfemaleV2.jsp', 'formannualmaleV2.jsp'

    def after_layout(self, out):
        super().after_layout(out)
        for page, words in zip(out['pages'], self.WORDS):
            if missing := [old for old, new in words.items() if not reword(self, page, old, new)]:
                raise ValueError(f'{self.id}: no text {missing} on {page["id"]}')
