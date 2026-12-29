/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/* MMSE against formmmse.jsp: node --test tests/mmse.test.js */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {asksBeforeSaving, enter, exclusive, messages, names, opened, page, read, save, shows} = require('./scores-page.cjs');

const ID = 'mmse';
const FILE = 'formmmse.jsp';
const SCORES = ['o_date', 'o_place', 'r_objects', 'a_serial', 're_name', 'l_name', 'l_repeat', 'l_follow', 'l_read', 'l_write', 'l_copy'];
const LANGUAGES = ['fr', 'es', 'pl', 'pt-BR'];

describe('instructions', () => {
    const source = page(FILE).source.replace(/<%[\s\S]*?%>/g, '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
    it('of a new visit are those of OSCAR 19', test => {
        for (const words of ['Name 3 objects (1 sec. for each). Ask patient to repeat all 3.', "Serial 7's: 100 - 93 - 86 - 79 - 72 - 65", 'Name the 3 objects learned above.', 'Follow a 3 stage command:', 'Read & obey: "CLOSE YOUR EYES"',
            'Copy the design.', 'Depression/cognitive loss']) {
            assert.ok(source.includes(words), `the original has: ${words}`);
            assert.ok(shows(ID).includes(words), words);
            test.diagnostic(`in both: ${words}`);
        }
    });
    it('of a visit from before are the words that it was answered with', () => {
        const old = shows(ID, 'en', false);
        for (const words of ['Mini-Mental State Examination', 'Serial 7s', 'Recall 3 objects', '3-stage command', 'Close your eyes', 'Copy design', 'Depression, cognitive loss']) assert.ok(old.includes(words), words);
        for (const words of ['MINI - MENTAL STATE EXAM', '86 - 79', 'Name the 3 objects learned above.', 'Follow a 3 stage command', 'Read & obey', 'Copy the design.', 'Depression/cognitive loss']) assert.ok(!old.includes(words), `new words on an old visit: ${words}`);
        for (const words of ['Mini-Mental State Examination', 'Serial 7s', 'Recall 3 objects', '3-stage command', 'Copy design', 'Depression, cognitive loss']) assert.ok(!shows(ID).includes(words), `old words on a new visit: ${words}`);
        for (const isNew of [true, false]) assert.equal(shows(ID, 'en', isNew).split('Ask patient to repeat all 3.').length, 2, 'the sentence stands there once');
    });
    it('are translated as in original CARLOS', () => {
        for (const language of LANGUAGES) {
            assert.ok(shows(ID, language).includes(': 100 - 93 - 86 - 79 - 72 - 65'), language);
            assert.ok(!shows(ID, language).includes('Copy the design'), language);
            assert.notEqual(shows(ID, language), shows(ID));
        }
        assert.ok(shows(ID, 'fr').includes('Nommez 3 objets (1 seconde par objet).') && shows(ID, 'fr').includes('Fermez les yeux'));
    });
    it('of the instructions beside the questions are English in every language, as in the original', () => {
        for (const language of ['en', ...LANGUAGES]) assert.ok(shows(ID, language).includes('3-Stage command') && shows(ID, language).includes('1 point for each part right.'), language);
    });
    it('keep COR-69', () => {
        for (const isNew of [true, false]) assert.ok(shows(ID, 'en', isNew).includes('NO IFS, ANDS OR BUTS') && shows(ID, 'en', isNew).includes('Ignore any tremor or rotation.'));
    });
});

describe('scores', () => {
    it('are typed, and nothing is calculated, as in the original', async () => {
        assert.deepEqual(read(ID, 'behaviour').calculations ?? [], []);
        const form = await opened(ID);
        for (const key of SCORES) assert.equal(await enter(form, key, '1'), null);
        await enter(form, 'total', '29');
        assert.deepEqual([form.text('total'), save(form, 1, 'saveExit')], ['29', [[], []]]);
    });
    it('have room for one character and the total for two, like their columns', async () => {
        const limits = Object.fromEntries(read(ID, 'form').pages[0].items.map(({id, maxLength}) => [id, maxLength]));
        for (const key of SCORES) assert.equal(limits[key], 1, key);
        assert.equal(limits.total, 2);
        const form = await opened(ID);
        await form.type('o_date', '12');
        assert.ok(form.findings(['save'], 'save').some(({severity, items}) => severity === 'error' && items.includes('o_date')), 'a longer score is said before the save');
    });
});

describe('names', () => {
    it('say the part of the test in every language', () => {
        const {controls} = read(ID, 'layout');
        for (const key of ['r_objects', 'a_serial', 're_name', 'l_follow', 'l_read']) {
            assert.equal(messages(ID)[controls[key].label.text], names(ID)[key]);
            for (const language of LANGUAGES) {
                const words = {...messages(ID), ...messages(ID, language)}, part = controls[key].label.text.replace('.name.', '.');
                assert.equal(words[controls[key].label.text], `${words['mmse.score']}: ${words[part]}`, `${language} ${key}`);
                assert.notEqual(words[part], messages(ID)[part], `${language} ${key} is translated`);
            }
        }
        assert.equal(new Set(Object.values(names(ID))).size, Object.keys(names(ID)).length);
    });
});

describe('ticks', () => exclusive(ID, FILE));

describe('a new visit', () => {
    const {begin} = require('./visits-form.cjs');
    const started = (birth, today) => begin(ID, {facts: {'patient.birthDate': birth, today}});
    it('has today as its date and the age in the words of OSCAR 19', async () => {
        for (const [birth, today, age] of require('./visits-ages.json')) {
            // A birthday on 29 February falls on the 28th in other years, and months are counted by the calendar: rules of all forms, see visits-annual.cjs.
            const now = {'1964-02-29 2026-02-28': '62 years', '2023-09-07 2025-05-29': '21 months'}[`${birth} ${today}`] ?? age;
            const form = await started(birth, today);
            assert.deepEqual([form.text('age'), form.text('formDate')], [now, today], `${birth} ${today}`);
        }
    });
    it('has no age without a whole birth date in the chart', async () => assert.equal((await started(null, '2026-06-15')).text('age'), null));
});

describe('saving', () => asksBeforeSaving(ID, FILE));
