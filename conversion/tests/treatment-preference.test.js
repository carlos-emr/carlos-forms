/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/* Treatment preference against formtreatmentpref.jsp: node --test tests/treatment-preference.test.js */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {asksBeforeSaving, both, exclusive, names, save} = require('./scores-page.cjs');

const ID = 'treatment-preference';
const FILE = 'formtreatmentpref.jsp';

describe('ticks', () => {
    exclusive(ID, FILE);
    it('for the treatment group and another choice are both kept, as in the original', async () => {
        for (const other of ['controlGr', 'eitherGr']) {
            const {old, form} = await both(ID, FILE, [['treatmentGr', true], [other, true]]);
            assert.deepEqual([old.press('Save').goesOn, form.isYes('treatmentGr'), form.isYes(other), save(form, 1, 'save')], [true, true, true, [[], []]]);
        }
    });
    it('are named by their own words', () => assert.deepEqual(['treatmentGr', 'controlGr', 'eitherGr'].map(key => names(ID)[key]),
        ['I would prefer to be assigned to the treatment group', 'I would prefer to be assigned to the control group', 'I have no preference for either group']));
});

describe('saving', () => {
    asksBeforeSaving(ID, FILE);
    it('asks nothing about missing answers, as the original', async () => {
        const {old, form} = await both(ID, FILE, []);
        assert.deepEqual([old.press('Save and Exit').asked.length, save(form, 1, 'saveExit')], [1, [[], []]]);
    });
});
