#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""The physical tables of both provinces, as exported to build/contract_<province>.tsv from information_schema."""
import collections
import csv
import os

from package import BUILD

PROVINCES = {'ON': 'contract_on', 'BC': 'contract_bc'}
Column = collections.namedtuple('Column', 'name type nullable default extra key')


def rows(name):
    with open(f'{BUILD}/{name}.tsv', encoding='utf-8', newline='') as file:
        yield from csv.reader(file, delimiter='\t', quoting=csv.QUOTE_NONE)


def load(name):
    tables = collections.defaultdict(collections.OrderedDict)
    for table, column, kind, nullable, default, extra, key, _, _ in rows(name):
        tables[table][column] = Column(column, kind, nullable == 'YES', None if default in ('\\N', '\\\\N', 'NULL') else default.strip("'"), extra, key)
    return tables


TABLES = {province: load(name) for province, name in PROVINCES.items()}
ENGINES = {province: dict(rows(name + '.tables')) for province, name in PROVINCES.items()}
ENTRIES = {province: list(rows(name + '.forms')) for province, name in PROVINCES.items()}


def table(name):
    """The table by province; the stored name can differ in case from the one in the code."""
    found = {}
    for province, tables in TABLES.items():
        for actual, columns in tables.items():
            if actual.lower() == name.lower():
                found[province] = (actual, columns)
    return found


def names(name):
    """Every column of the table in any province, in lower case: the pages and the database do not always agree in case."""
    return {column.lower() for _, columns in table(name).values() for column in columns}
