#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Papers with the name of the clinic: the letterhead (formConsultant.jsp) and the personal invoice (formInvoice.jsp)."""
from behaviour import Behaviour
from forms import form
from translate import translate
from visits import notice


def fact(name):
    return {'fact': name}


def joined(separator, *parts):
    """The parts that are there, with no separator for a missing one (COR-35)."""
    return {'join': [separator, *parts]}


@form('letterhead')
class Letterhead(Behaviour):
    NUMBER = 'billingreferral_no'

    def setup(self):
        # The column holds a whole number. A referral number of another kind never fitted into it.
        for page in self.layout.questionnaire['item']:
            for item in page['item']:
                if item['linkId'] == self.NUMBER:
                    item['type'] = 'decimal'
                    item.pop('maxLength', None)

    def unasked(self, screen, key, node, paper):
        """search(): "Search #" stood where the previous package showed the number. The number itself was never on the page."""
        if key != self.NUMBER:
            return None
        screen.placed[key] = screen.page
        screen.controls[key] = {'control': 'hidden', 'group': 'details'}
        return {'kind': 'button', 'command': self.search(), 'label': 'Search #'}

    def search(self):
        """searchRefDoc.jsp looked for the name in the box, by last name or by "last, first", each a part of it."""
        name, chosen = {'item': 't_name'}, lambda field: {'var': 'chosen', 'field': field}
        row = lambda field: {'var': 'row', 'field': field}
        self.operations['specialists'] = {'operation': 'directory.specialist@1', 'load': 'demand', 'unavailable': 'The list of specialists is not available. Type the name and the address.'}
        return self.action(
            'findSpecialist',
            {'do': 'ask', 'message': 'Last name of the specialist, or "Last, First". A part of the name is enough.', 'type': 'text',
             # The page put "Dr. First Last" into the box, which its own search never found.
             'value': {'if': [{'startsWith': [name, 'Dr. ']}, None, name]}, 'as': 'wanted'},
            {'do': 'stop', 'when': {'missing': {'var': 'wanted'}}},
            {'do': 'invoke', 'operation': 'specialists', 'input': {'query': {'var': 'wanted'}}, 'as': 'found'},
            {'do': 'alert', 'when': {'eq': [{'var': 'found', 'field': 'more'}, True]}, 'message': 'There are more specialists with this name than can be listed. Search again with more of the name if yours is missing.'},
            {'do': 'choose', 'title': 'Choose a Specialist', 'from': {'var': 'found'}, 'as': 'chosen',
             'label': joined(' \u00b7 ', *(row(field) for field in ('formattedName', 'specialty', 'phone', 'address', 'number')))},
            {'do': 'assign', 'assign': [{'item': self.NUMBER, 'value': {'number': chosen('number')}}, {'item': 't_name', 'value': self.doctor(chosen)}, {'item': 't_address1', 'value': chosen('address')},
                                        {'item': 't_phone', 'value': chosen('phone')}, {'item': 't_fax', 'value': chosen('fax')}]})

    @staticmethod
    def doctor(field):
        """Q-50: everybody is "Dr." until it is decided otherwise."""
        return {'if': [{'anyAnswered': [field('firstName'), field('lastName')]}, joined(' ', 'Dr.', field('firstName'), field('lastName')), None]}

    def rules(self, questions):
        super().rules(questions)
        for key, name in {'p_address1': 'Patient: Address, street', 'p_address2': 'Patient: Address, city, province and postal code', self.NUMBER: 'Referral number of the specialist'}.items():
            questions[key]['text'] = name
        prefill = lambda key, value, **more: self.prefills.__setitem__(key, {'item': key, 'value': value, **more})
        prefill('doc_name', self.doctor(lambda name: fact('provider.' + name)))
        prefill('p_healthcard', joined(' ', fact('patient.hin'), fact('patient.hinVersion')))
        prefill('p_address2', joined(', ', fact('patient.city'), joined(' ', fact('patient.province'), fact('patient.postal'))))
        prefill('cl_address2', joined(', ', fact('clinic.city'), fact('clinic.province'), fact('clinic.postal')))
        # getInitRefDoc, getDocInfo: a new letter goes to the referring doctor of the chart. COR-36 adds the address.
        number = fact('patient.familyDoctor.number')
        self.operations['referring'] = {'operation': 'directory.specialist@1', 'load': 'open', 'when': {'and': [{'record': 'isNew'}, {'answered': number}]}, 'input': {'number': number},
                                        'unavailable': 'The referring doctor of the chart could not be looked up. Search for the specialist.'}
        found = lambda field: {'result': 'referring', 'field': field}
        prefill('t_name', self.doctor(found))
        for key, field in (('t_address1', 'address'), ('t_phone', 'phone'), ('t_fax', 'fax')):
            prefill(key, found(field))

    def after_layout(self, out):
        """The number is kept beside the page. The frame of the letter is for typing: onPrint showed the text without one."""
        super().after_layout(out)
        translate(self, out, 'carlos', (out['pages'][0]['id'], 'formConsultant.jsp'))
        page = out['pages'][0]['items']
        page.append({'kind': 'field', 'item': self.NUMBER})
        # The original took the first of them by last name, which could be the wrong doctor.
        shared = {'and': [{'eq': [{'result': 'referring', 'field': 'warning'}, 'sharedNumber']}, {'missing': {'item': 't_name'}}]}
        place = next(index for index, node in enumerate(page) if 't_name' in (inner.get('item') for inner in nodes(node)))
        page.insert(place, notice(shared, {'kind': 'text', 'text': {'value': {'concat': [
            'More than one specialist in the directory has the referral number of the referring doctor in the chart, ', fact('patient.familyDoctor.number'), '. Choose the right one with "Search #".']}}}))
        out['styles'].append({'select': '.notice', 'set': {'display': 'none'}, 'media': 'print'})
        for node in nodes(out['pages'][0]):
            if node.get('kind') == 'field' and node['item'].startswith('p_'):
                # 99% on the page of OSCAR 19. The full width covered the frame around the patient.
                node.setdefault('style', {})['width'] = '99%'
            if node.get('kind') == 'field' and node['item'] == 'comments':
                frame = {name: node['style'].pop(name) for name in list(node['style']) if name.startswith('border')}
                node.setdefault('classes', []).append('letter')
                out['styles'] += [{'select': 'textarea.letter', 'set': frame}, {'select': 'textarea.letter', 'set': {'border': '0'}, 'media': 'print'}]


def nodes(node):
    """Every node below a page."""
    for child in node.get('items', ()):
        if isinstance(child, dict):
            yield child
            yield from nodes(child)


@form('invoice')
class Invoice(Behaviour):
    """A new invoice carries the name of the provider who writes it, and only that provider opened it again."""

    def registration(self, out):
        super().registration(out)
        # formInvoice.jsp stopped with an empty page when provider_no of the record was not the person who opened it.
        out['access'] = {'authorOnly': True}

    def rules(self, questions):
        super().rules(questions)
        # providerBean holds "Last,First"; the page turned it round.
        self.prefills['signature'] = {'item': 'signature', 'value': joined(' ', fact('provider.firstName'), fact('provider.lastName'))}
        self.lifecycle['initialFocus'] = 'invoiceTo'

    def after_layout(self, out):
        super().after_layout(out)
        translate(self, out, 'carlos', (out['pages'][0]['id'], 'formInvoice.jsp'))
