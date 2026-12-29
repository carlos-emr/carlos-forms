/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/* CES-D against formCESD.jsp: node --test tests/cesd.test.js. The output has the result of both sides for every case. */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {enter, exclusive, line, names, opened, page, random, read, save, shared, shows} = require('./scores-page.cjs');

const ID = 'cesd';
const FILE = 'formCESD.jsp';
const ANSWERS = ['Rare', 'Some', 'Occ', 'Most'];
/** Ticks from a text with one digit for each question: 0 Rare to 3 Most, "-" no answer. */
const ticks = text => [...text].map((digit, index) => (digit === '-' ? null : `Q${index + 1}${ANSWERS[digit]}`)).filter(Boolean);

/** Total after "Calculate Score" on both sides. */
async function totals(text, edition) {
    const [old, form] = [page(FILE, {edition}), await opened(ID)];
    for (const name of ticks(text)) { old.type(name, true); await form.type(name, true); }
    old.call('calScore()');
    await form.run('calculateScore');
    return {old, form, now: form.text('score') || null};
}

describe('total', () => {
    it('is that of the original for every kind of answers', async test => {
        for (const edition of ['oscar', 'carlos'])
            for (const [words, text, wanted] of [['all Rare', '0'.repeat(20), '12'], ['all Some', '1'.repeat(20), '24'], ['all Occ', '2'.repeat(20), '36'], ['all Most', '3'.repeat(20), '48'],
                ['highest', '33303330333033303333', '60'], ['lowest', '00030003000300030000', '0'], ['mixed', '01230123012301230123', '18'],
                ['one missing (Q-15: counts as 0)', '-1111111111111111111', '23'], ['reversed question missing', '111-1111111111111111', '22'], ['ten missing', '1111111111----------', '12'], ['one answer', '3-------------------', '3']]) {
                const {old, now} = await totals(text, edition);
                line(test, `${edition}, ${words} (${text})`, old.shows('score'), now);
                assert.deepEqual([now, old.shows('score')], [wanted, wanted], words);
            }
    });
    it('agrees for 80 made-up records', async test => {
        const pick = random(3);
        for (let round = 0; round < 80; round++) {
            const text = Array.from({length: 20}, () => '0123-'[pick(5)]).join('');
            const {old, now} = await totals(text);
            assert.equal(now, old.shows('score'), text);
        }
        test.diagnostic('80 totals equal');
    });
    it('is not made without any answer; the original wrote 0', async test => {
        const {old, now} = await totals('-'.repeat(20));
        line(test, 'button pressed on an untouched form', old.shows('score'), now);
        assert.deepEqual([old.shows('score'), now], ['0', null]);
        assert.equal((await opened(ID)).text('score') || null, null, 'nothing is calculated before the button is pressed');
    });
    it('is refused with the words of the original when an old record has two answers to one question', async () => {
        const saved = {Q1Rare: 'true', Q1Most: 'true', Q2Some: 'true', score: '9'};
        const [old, form] = [page(FILE, {saved}), await opened(ID, {saved})];
        old.call('calScore()');
        assert.deepEqual([old.shows('score'), old.said.alerted], ['9', ['Please select one item only for each question']]);
        const [alert, calculate] = read(ID, 'behaviour').commands.calculateScore.steps;
        assert.deepEqual([alert.message, alert.stop, form.model.value(alert.when), calculate.do], ['Please select one item only for each question', true, true, 'calculate']);
    });
    it('can be typed, and is saved although it differs from the answers, as in the original', async test => {
        for (const [words, steps] of [['25 from a paper form, no answer', [['score', '25']]], ['an answer changed after the calculation', [['Q1Some', true], 'calculate', ['Q1Some', false], ['Q1Most', true]]]]) {
            const [old, form] = [page(FILE), await opened(ID)];
            for (const step of steps) {
                if (step === 'calculate') { old.call('calScore()'); await form.run('calculateScore'); }
                else { old.type(...step); await enter(form, ...step); }
            }
            line(test, words, old.shows('score'), form.text('score'));
            assert.equal(form.text('score'), old.shows('score'));
            assert.deepEqual([old.press('Save').goesOn, save(form, 1, 'save')], [true, [[], []]]);
        }
    });
    it('of an old record without one stays empty', async () => {
        const form = await opened(ID, {saved: {Q1Rare: 'true', score: null}});
        assert.deepEqual([form.text('score') || null, form.changes()], [null, {}]);
    });
});

describe('ticks', () => exclusive(ID, FILE));

describe('words', () => {
    it('have COR-70 and COR-77 everywhere', () => {
        const all = JSON.stringify([names(ID), shows(ID), shows(ID, 'en', false)]);
        for (const wrong of ['Occationally', 'reserved', 'sympotomatology', 'you often you']) assert.ok(!all.includes(wrong), wrong);
        assert.equal(Object.values(names(ID)).filter(name => name.includes('Occasionally')).length, 20);
        assert.equal(new Set(Object.values(names(ID))).size, Object.keys(names(ID)).length);
    });
    it('print the open page only', () => assert.equal(read(ID, 'layout').sheet.print.pages, 'current'));
});

shared(ID, FILE, {last: 2, values: (name, type, pick, given) => {
    if (type !== 'checkbox') return String(pick(61));
    const question = /^Q\d+/.exec(name)[0];
    return ![...given].some(other => /^Q\d+/.exec(other)?.[0] === question) && pick(3) > 0 || undefined;
}});
