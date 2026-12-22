/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/* Internet access against formInternetAccess.jsp: node --test tests/internet-access.test.js */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {asksBeforeSaving, both, enter, exclusive, messages, names, opened, page, read, save, shows} = require('./scores-page.cjs');

const ID = 'internet-access';
const FILE = 'formInternetAccess.jsp';

describe('ticks', () => {
    exclusive(ID, FILE);
    it('for the information website are both kept, as in the original', async () => {
        const {old, form} = await both(ID, FILE, [['infoY', true], ['infoN', true], ['internetHome', true], ['internetWork', true], ['internetOther', true]]);
        assert.deepEqual([old.press('Save').goesOn, ['infoY', 'infoN', 'internetHome', 'internetWork', 'internetOther'].map(form.isYes)], [true, Array(5).fill(true)]);
    });
});

describe('words', () => {
    it('beside the box for another place are those of the original', () => {
        assert.match(shows(ID), /Other ?; Specify where:/);
        assert.match(names(ID).internetOtherTx, /Specify where/);
    });
});

describe('hours', () => {
    it('take digits and a point, and what the original refused', async test => {
        for (const [name, text, wanted] of [['timeDaily', '5', true], ['timeDaily', '05', true], ['timeDaily', '0', true], ['timeDaily', '.5', true], ['timeDaily', '-5', false], ['timeDaily', '2h', false],
            ['timeWeekly', '10', true], ['timeWeekly', '7.5', true], ['timeWeekly', '-10', false], ['timeWeekly', 'ten', false]]) {
            const old = page(FILE), form = await opened(ID);
            old.type(name, text);
            const said = await enter(form, name, text);
            const accepted = said === null && form.findings(['save'], 'save').filter(({severity}) => severity === 'error').length === 0;
            test.diagnostic(`${name} ${text}: original ${old.press('Save').goesOn ? 'saves' : 'refuses'}, CARLOS ${accepted ? 'saves' : `refuses${said ? `: ${said}` : ''}`}`);
            assert.deepEqual([accepted, old.press('Save').goesOn], [wanted, wanted], `${name} ${text}`);
            if (accepted) assert.equal(form.text(name), text, 'kept as typed');
        }
    });
    it('have room for as many characters as the column holds (COR-89)', () => {
        const limits = Object.fromEntries(read(ID, 'form').pages[0].items.map(({id, maxLength}) => [id, maxLength]));
        assert.deepEqual([limits.timeDaily, limits.timeWeekly, limits.internetOtherTx], [2, 3, 255]);
    });
    it('are named daily and weekly in every language', () => {
        const {controls} = read(ID, 'layout');
        for (const language of ['en', 'fr', 'es', 'pl', 'pt-BR']) {
            const [daily, weekly] = ['timeDaily', 'timeWeekly'].map(key => messages(ID, language)[controls[key].label.text]);
            assert.match(daily, /a\. Daily: /);
            assert.match(weekly, /b\. Weekly: /);
        }
    });
});

describe('saving', () => {
    asksBeforeSaving(ID, FILE);
    it('asks nothing about missing answers, as the original', async () => assert.deepEqual(save(await opened(ID), 1, 'saveExit'), [[], []]));
});
