/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/* Self-efficacy against formselfefficacy.jsp: node --test tests/self-efficacy.test.js. The output has the result of both sides for every case. */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {both, elements, enter, limits, line, opened, page, random, save, shared} = require('./scores-page.cjs');

const ID = 'self-efficacy';
const FILE = 'formselfefficacy.jsp';
/** Element numbers of each scale as the calls of calScore have them, read from the page. */
const boxes = elements(FILE);
const SCALES = [...page(FILE).source.matchAll(/calScore\("(\d+)","(\d+)","(\d+)","(\d+)"\)/g)].map(([, ...numbers]) => numbers.map(Number))
    .map(([first, last, score, missing]) => ({score: boxes[score].name, keys: boxes.slice(first, last + 1).map(({name}) => name), missing}));

/** COR-04 in the original itself: the only change is the number that the sum is divided by. */
const CORRECTED = 'calScore = eval("(" + String(calScore).replace("score/nbItems", "score/(nbItems-missing)") + ")")';
const number = text => (text === null ? null : Number(text));

/** The same answers in the original, in the original with COR-04, and in CARLOS. */
async function results(scale, texts, saved) {
    const answers = scale.keys.map((key, index) => [key, texts[index]]).filter(([, text]) => text !== undefined);
    const {old, score, form} = await both(ID, FILE, answers, {saved});
    const corrected = page(FILE);
    corrected.call(CORRECTED);
    for (const [key, text] of answers) corrected.type(key, text);
    return {old: old.shows(scale.score), corrected: corrected.score(scale.score), now: score(scale.score), form};
}

describe('scales, COR-04 and Q-04', () => {
    it('are the ten of the original', () => assert.deepEqual(SCALES.map(({keys, missing}) => [keys.length, missing]), [[3, 1], [1, 0], [4, 1], [3, 1], [5, 2], [3, 1], [2, 1], [1, 0], [5, 2], [6, 2]]));

    for (const scale of SCALES) {
        const {keys, missing} = scale, all = keys.length;
        const some = given => keys.map((_, index) => (index < given ? String(10 - index * 3 % 9) : undefined));
        const cases = [
            ['all answered', some(all)], ['all 10', keys.map(() => '10')], ['all 1', keys.map(() => '1')], ['05 as typed', keys.map(() => '05')],
            [`${missing} missing, the greatest number allowed`, some(all - missing)], [`${missing + 1} missing, one too many`, some(all - missing - 1)],
            ['emptied again', keys.map(() => null)]];
        it(`${scale.score}: ${all} questions, ${missing} may be missing`, async test => {
            for (const [words, texts] of cases) {
                const {old, corrected, now} = await results(scale, texts);
                line(test, `${words} (${texts.map(text => text ?? '-').join(' ')})`, old, now);
                assert.equal(now, corrected, words);
                if (texts.every(text => text)) assert.equal(now, old, `${words}: without a missing answer nothing differs from the original`);
            }
            const [enough, tooFew] = [await results(scale, some(all - missing)), await results(scale, some(all - missing - 1))];
            assert.match(enough.now, /^\d+\.\d\d$/);
            assert.equal(tooFew.now, null);
        });
        it(`${scale.score}: a saved record without a score`, async test => {
            const saved = Object.fromEntries([...keys.map((key, index) => [key, index ? '4' : null]), [scale.score, null]]);
            const {old, score} = await both(ID, FILE, [[keys[0], '8']], {saved});
            line(test, `${keys[0]} answered, ${all - 1} saved answers of 4`, old.shows(scale.score), score(scale.score));
            assert.equal(score(scale.score), old.score(scale.score));
            assert.equal((await opened(ID, {saved})).text(scale.score) || null, null, 'opening it calculates nothing');
        });
    }

    it('agree for 150 made-up records with any number of missing answers', async test => {
        const pick = random(7);
        let without = 0;
        for (let round = 0; round < 150; round++) {
            const scale = SCALES[round % SCALES.length];
            const texts = scale.keys.map(() => (pick(3) ? String(1 + pick(10)) : undefined));
            const {corrected, now} = await results(scale, texts);
            assert.equal(now, corrected, `${scale.score} ${texts}`);
            without += now === null;
        }
        test.diagnostic(`${150 - without} scores and ${without} times no score, equal on both sides`);
        assert.ok(without > 10 && without < 140);
    });

    it('have the numbers of the finding', async test => {
        const wanted = [['exerScore', ['10'], null], ['helpScore', ['9'], null], ['manDiseaseScore', ['2'], null], ['manDprScore', ['3', '4'], null], ['exerScore', ['10', '10', '10'], '10.00'],
            ['exerScore', ['7', '8', '8'], '7.67'], ['exerScore', ['1', '1'], '1.00'], ['breathScore', ['4'], '4.00'], ['socialScore', ['6'], '6.00']];
        for (const [name, texts, score] of wanted) {
            const {old, now} = await results(SCALES.find(scale => scale.score === name), texts);
            line(test, `${name} ${texts.join(' ')}`, old, now);
            assert.equal(now, score);
        }
    });

    it('are empty in a new record, as in the original', async () => {
        const [old, form] = [page(FILE), await opened(ID)];
        for (const {score} of SCALES) assert.deepEqual([old.shows(score), form.text(score) || null], ['', null]);
        assert.deepEqual(save(form, 1, 'save'), [[], []]);
    });
});

describe('answers', () => {
    limits(ID, FILE, SCALES.flatMap(({keys}) => keys).map(key => [key, 1, 10]));
    it('are whole numbers from 1 to 10, and the box says so at once', async test => {
        for (const [text, kept, isRefused] of [['1', '1', false], ['10', '10', false], ['05', '05', false], ['0', '0', true], ['11', '11', true], ['7.5', null, true], ['-3', null, true], ['ab', null, true]]) {
            const form = await opened(ID);
            const said = await enter(form, 'ex1', text);
            assert.equal(said === null, kept !== null, `${text}: ${said}`);
            if (kept !== null) assert.equal(form.text('ex1'), kept);
            assert.equal(save(form, 1, 'save')[0].length > 0, isRefused, text);
            const old = page(FILE);
            old.type('ex1', text);
            const inOriginal = text.length > old.all.find(({name}) => name === 'ex1').length || old.press('Save').alerted.length > 0;
            assert.equal(inOriginal, isRefused, `original: ${text}`);
            test.diagnostic(`${text}: ${said ?? (isRefused ? 'refused at Next and Save' : 'kept as typed')}`);
        }
    });
    it('of an old record are never refused', async () => {
        const form = await opened(ID, {saved: {ex1: 'x', ex2: '55', exerScore: 'missi'}});
        assert.deepEqual([form.text('ex1'), form.text('ex2'), form.text('exerScore'), save(form, 1, 'save')], ['x', '55', 'missi', [[], []]]);
    });
});

shared(ID, FILE, {last: 8, values: (name, type, pick, given, isRight) => (isRight || pick(40) ? String(1 + pick(10)) : ['0', '11', '99'][pick(3)])});
