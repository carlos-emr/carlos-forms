/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/* Satisfaction scale against formSatisfactionScale.jsp: node --test tests/satisfaction-scale.test.js */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {both, exclusive, opened, page, read, save, shared, turn} = require('./scores-page.cjs');

const ID = 'satisfaction-scale';
const FILE = 'formSatisfactionScale.jsp';
const SERVICES = ['receiveOT3Y', 'receiveP3Y', 'receiveB3Y'];

describe('ticks', () => {
    exclusive(ID, FILE);
    it('of two services are both kept, as in the original', async () => {
        const {old, form} = await both(ID, FILE, SERVICES.map(name => [name, true]));
        assert.deepEqual([old.press('Save').goesOn, SERVICES.map(form.isYes)], [true, [true, true, true]]);
    });
});

describe('page 1', () => {
    it('counts questions 1 and 2 only: a service does not answer them', async test => {
        for (const [names, isAsked] of [[['believe1Y', 'receiveOT3Y'], true], [SERVICES, true], [['believe1Y', 'receive2N'], false], [['believe1N', 'receive2Y', 'receiveP3Y'], false], [[], true]]) {
            const {old, form} = await both(ID, FILE, names.map(name => [name, true]));
            const [inOriginal, here] = [old.next(2).asked.length > 0, turn(form, 1, 2)[1].length > 0];
            test.diagnostic(`${names.join(', ') || 'nothing'}: original ${inOriginal ? 'asks' : 'goes on'}, CARLOS ${here ? 'asks' : 'goes on'}`);
            assert.deepEqual([inOriginal, here], [isAsked, isAsked]);
        }
    });
    it('is not asked about when page 3 is open and the form is saved and closed', async () => {
        const answers = page(FILE).all.filter(({type}) => type === 'text').slice(-9).map(({name}) => [name, '3']);
        const {old, form} = await both(ID, FILE, answers);
        for (const part of Object.keys(old.places)) old.places[part].style.display = part === 'page3' ? 'block' : 'none';
        assert.deepEqual([old.press('Save and Exit').asked.length, save(form, 3, 'saveExit')], [1, [[], []]]);
        assert.equal(save(form, 2, 'saveExit')[1].length, 2, 'from page 2 the others are examined');
    });
});

describe('print', () => it('prints the open page only', () => assert.equal(read(ID, 'layout').sheet.print.pages, 'current')));

describe('a new record', () => it('has no answer', async () => assert.deepEqual((await opened(ID)).changes(), {})));

shared(ID, FILE, {last: 3, values: (name, type, pick) => (type === 'checkbox' ? pick(2) > 0 || undefined : String(1 + pick(5)))});
