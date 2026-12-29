#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
Forms 1, 14 and 42 of the Mental Health Act: formMentalHealthForm1.jsp, formMentalHealthForm14.jsp and formMentalHealthForm42.jsp.

The pages of OSCAR 19 checked two dates of a laboratory requisition, which are not on these forms: the check failed, and with it the question before
Save and Exit. Original CARLOS repaired both (COR-28), and its rules are the ones here.
"""
from behaviour import Behaviour
from forms import form

FIRST_YEAR, LAST_YEAR = 1900, 3100  # minYear and maxYear of the pages


class MentalHealthAct(Behaviour):
    DATES = {}  # {question: the words beside the box}
    ORDERS, WORDS = ('year-first', 'day-first'), 'dd/mm/yyyy or yyyy/mm/dd'  # Q-07: the captions ask for the day first, the old check for the year

    def rules(self, questions):
        super().rules(questions)
        for key, name in self.DATES.items():
            day = {'first': [{'toDate': [{'item': key}, order]} for order in self.ORDERS]}
            self.checks.append({
                'id': 'date-' + key, 'items': [key], 'severity': 'error', 'on': ['change', 'save'], 'scope': 'edited',
                'valid': {'or': [{'missing': {'item': key}}, {'and': [{'answered': day}, {'ge': [{'year': day}, FIRST_YEAR]}, {'le': [{'year': day}, LAST_YEAR]}]}]},
                'message': f'{name}: Enter a valid date ({self.WORDS}).'})
        if 'clientName' in self.prefills:
            self.prefills['clientName']['overflow'] = 'cut'  # Nobody can shorten the name on this page.


@form('mental-health-form1')
class ApplicationForAssessment(MentalHealthAct):
    DATES = {'onDate': 'Date of the examination', 'todayDate': 'Today\u2019s date'}
    ORDERS, WORDS = ('year-first',), 'yyyy/mm/dd or yyyy-mm-dd'

    def rules(self, questions):
        super().rules(questions)
        # COR-35: the parts that are there. CONCAT of the old query gave nothing at all when one of them was missing.
        self.prefills['clientAddress'] = {'item': 'clientAddress', 'overflow': 'cut', 'value': {'join': [' ', *({'fact': 'patient.' + part} for part in ('address', 'city', 'province', 'postal'))]}}


@form('mental-health-form14')
class ConsentToDisclosure(MentalHealthAct):
    DATES = {'signatureDate': 'Date'}


@form('mental-health-form42')
class NoticeToPerson(MentalHealthAct):
    DATES = {'dateOfExamination': 'Part I, date of examination', 'dateOfSign': 'Part I, date of the signature', 'dateOfOrder': 'Part II, date of order', 'dateOfSign2': 'Part II, date of the signature'}
