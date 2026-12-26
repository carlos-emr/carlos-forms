#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""The antenatal psychosocial assessment (formalpha.jsp), the admission history (formadfv2.jsp) and the record of an immunization (formimmunallergy.jsp)."""
from behaviour import Behaviour
from forms import Alpha, form
from questionnaires import Questionnaire, nodes
from translate import resources, translate


@form('alpha')
class Assessment(Alpha):
    """
    COR-66. The section on abuse opened with the question about the partner that already stands above, and the service "prenatal education" had the caption of a refusal. A
    visit from before keeps both captions: its answer can be about the partner, and its tick can mean a refusal.

    COR-96. In French, Spanish and Polish it was the other way round: the upper of the two places had the question about the parents and the name of the service. The print
    page of original CARLOS has the right words. A visit from before keeps its captions here too.
    """
    # French, Spanish and Polish already asked about the parents and named a service. Nobody translated the corrected words into Portuguese, so they are English there.
    CORRECTED = {'formAlpha.msgRelationship': "What was your parents' relationship like?", 'formAlpha.formPrenatalEducation': 'Prenatal education services'}
    PRINTED = {'formAlpha.msgRelationship': 'coupleRelationship.q1', 'formAlpha.formPrenatalEducation': 'prenatalEducation'}

    def after_layout(self, out):
        super().after_layout(out)
        translate(self, out, 'oscar', (out['pages'][0]['id'], 'formalpha.jsp'))
        for key, words in self.CORRECTED.items():
            before = self.screen.messages[key]
            self.screen.messages[key + '.corrected'] = {**before, 'en': words, 'pt-BR': words}
            self.screen.messages[key + '.printed'] = {**before, **{language: resources('carlos', language)['provider.formALPHAprint.' + self.PRINTED[key]] for language in ('fr', 'es', 'pl')}}
            upper, lower = [(holder, holder[index]) for holder, index in nodes(out['pages']) if isinstance(holder[index], dict) and holder[index].get('text') == {'text': key}]
            for (holder, node), name in ((upper, '.printed'), (lower, '.corrected')):
                Questionnaire.either(holder, node, {'kind': 'text', 'text': {'text': key + name}})


@form('adfv2')
class Admission(Behaviour):
    def after_layout(self, out):
        super().after_layout(out)
        translate(self, out, 'carlos', (out['pages'][0]['id'], 'formadfv2.jsp'))


@form('immunallergies')
class Immunization(Behaviour):
    HEADING = 'VIEW PAGE: '

    def after_layout(self, out):
        """formimmunallergy.jsp 328-333 of OSCAR 19: "VIEW PAGE:" stood there in yellow, and only when the page was opened to be read. Yellow words cannot be read on light blue."""
        super().after_layout(out)
        holder, index = next((holder, index) for holder, index in nodes(out['pages']) if isinstance(holder[index], str) and holder[index].startswith(self.HEADING))
        title = holder[index].removeprefix(self.HEADING)
        holder[index:index + 1] = [{'kind': 'element', 'tag': 'span', 'when': {'record': 'isReadOnly'}, 'style': {'background-color': 'yellow'}, 'items': [self.HEADING]}, title]
        translate(self, out, 'carlos', (out['pages'][0]['id'], 'formimmunallergy.jsp'))
