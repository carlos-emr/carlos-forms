#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Rules of two charts that came out of the comparison with their original pages."""
from behaviour import Behaviour
from forms import form


def elements(nodes):
    """Every node of a page tree that is not plain text, parents first."""
    for node in nodes:
        if isinstance(node, dict):
            yield node
            yield from elements(node.get('items', []))


@form('chart-checklist')
class Checklist(Behaviour):
    """formbcclientchartchecklist.jsp"""

    def rules(self, questions):
        self.names = {key: question.get('text') for key, question in questions.items()}

    def after_layout(self, out):
        # The calendars of all free rows of one section had the same words.
        for node in elements([node for page in out['pages'] for node in page['items']]):
            if node['kind'] == 'icon' and 'calendar' in node:
                node['label'] = f'Set {self.names[node["calendar"]]}'


@form('pall-care')
class PalliativeCare(Behaviour):
    """formpalliativecare.jsp"""
    # popupPage(resource + 'PalliativeCare/' + topic); the clinic chooses the address in its property "resource"
    TOPICS = {'PAIN': 'pain', 'GI:': 'gi', 'GU:': 'gu', 'SKIN:': 'skin', 'PSYCH:': 'psych', 'RESP:': 'resp', 'Other Issues / FU Plan': 'other'}

    def rules(self, questions):
        self.opened = {caption: self.open_link(topic, 'reference', width=960, height=700, **{'with': {'name': 'clinical-resources', 'topic': f'PalliativeCare/{topic}'}})
                       for caption, topic in self.TOPICS.items()}

    def after_layout(self, out):
        found = {node['items'][0]: node for node in elements([node for page in out['pages'] for node in page['items']]) if 'ref-link' in node.get('classes', [])}
        for caption, command in self.opened.items():
            found.pop(caption)['command'] = command
        if found:
            raise KeyError(f'{self.id}: no topic for {sorted(found)}')
