#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Expressions for the initial values that the previous engine wrote in Java, recognised from the dumped values."""
import re

TODAY = {'1987-06-05': None, '05/06/1987': 'dd/MM/yyyy'}  # the clinic day of the dump, see DumpRows
BIRTH = re.compile('\u27e6patient.birthYear\u27e7([-/])\u27e6patient.birthMonth\u27e7[-/]\u27e6patient.birthDay\u27e7')
PART = re.compile('(\u27e6[^\u27e7]*\u27e7)')
FACT = {'fact': 'patient.birthDate'}


def fact(name):
    # The original took the province as it is in the chart. Capitals were an idea of the first native version.
    return {'fact': 'patient.province' if name == 'PATIENT.PROVINCE' else name}


def initial(value, is_date):
    """The expression for one dumped initial value of a new record, or None for "not answered"."""
    if value in (None, ''):
        return None
    if value in TODAY:
        return {'fact': 'today'} if is_date or not TODAY[value] else {'format': [{'fact': 'today'}, TODAY[value]]}
    birth = BIRTH.fullmatch(value)
    if birth:
        return FACT if is_date else {'format': [FACT, birth.group(1).join(('yyyy', 'MM', 'dd'))]}
    parts = [fact(part[1:-1]) if part[0] == '\u27e6' else part for part in PART.split(value) if part]
    if len(parts) == 3 and isinstance(parts[1], str) and not any(isinstance(parts[at], str) for at in (0, 2)):
        return {'join': [parts[1], parts[0], parts[2]]}  # a name of which the chart has one part gets no comma
    return parts[0] if len(parts) == 1 else {'concat': parts}


def no_birth_date(advice='Correct it in the chart, then open this form again.'):
    """What the clinician reads when the chart has no whole date of birth: its parts as the chart has them (G46), and what to do."""
    parts = {name: {'fact': f'patient.birth{name}'} for name in ('Year', 'Month', 'Day')}
    known = {'join': [', ', *({'if': [{'answered': part}, {'concat': [name.lower() + ' ', part]}, None]} for name, part in parts.items())]}
    return {'value': {'concat': ['The chart has no complete date of birth', {'if': [{'anyAnswered': [*parts.values()]}, {'concat': [' (', known, ')']}, None]}, '. ' + advice]}}


def age_text(on=None):
    """Age in words as the original pages stored it: years from the second birthday, before it months, weeks or days."""
    on = on or {'fact': 'today'}
    # COR-05: real days. The original counted 365 days for a leap year between the year of birth and this year.
    years, days = {'age': [FACT, on, 'years']}, {'age': [FACT, on, 'days']}
    return {'cases': [[{'ge': [years, 2]}, {'concat': [{'text': years}, ' years']}],
                      [{'ge': [days, 70]}, {'concat': [{'text': {'idiv': [days, 30]}}, ' months']}],
                      [{'ge': [days, 14]}, {'concat': [{'text': {'idiv': [days, 7]}}, ' weeks']}],
                      [{'ge': [days, 0]}, {'concat': [{'text': days}, ' days']}]]}
