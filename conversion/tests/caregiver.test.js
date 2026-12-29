/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/* Caregiver questionnaire against formcaregiver.jsp: node --test tests/caregiver.test.js. The output has the result of both sides for every case. */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {both, enter, exclusive, line, names, opened, page, random, read, save, shared, turn} = require('./scores-page.cjs');

const ID = 'caregiver';
const FILE = 'formcaregiver.jsp';
const GROUPS = [['sexM', 'sexF'], ['spouseY', 'childY', 'grandchildY', 'siblingY', 'friendY', 'otherY'], ['resideY', 'resideN'], ['healthEx', 'healthVG', 'healthG', 'healthF', 'healthP'],
    ...Array.from({length: 13}, (_, index) => ['Y', 'N'].map(answer => `Q${index + 1}${answer}`))];
/** Ticks for the 13 questions from a text of Y, N and "-". */
const ticks = text => [...text].map((answer, index) => [`Q${index + 1}${answer}`, true]).filter(([name]) => !name.endsWith('-'));

describe('strain index, Q-36', () => {
    it('counts Yes; "No" is an answer', async test => {
        for (const [words, text, wanted, inOriginal] of [
            ['all Yes', 'YYYYYYYYYYYYY', '13'], ['Yes and No', 'YNYNYNYNYNYNY', '7'], ['one Yes, 12 without an answer', 'Y------------', '1'], ['12 Yes, one without an answer', 'YYYYYYYYYYYY-', '12'],
            ['one Yes, 12 No', 'NNNNNNNNNNNNY', '1'], ['only No', 'NNNNNNNNNNNNN', '0', ''], ['one No', 'N------------', '0', ''], ['nothing', '-------------', null]]) {
            const {old, score} = await both(ID, FILE, ticks(text));
            line(test, `${words} (${text})`, old.shows('score1'), score('score1'));
            assert.equal(score('score1'), wanted, words);
            // Only the boxes for Yes calculated (onchange): with "No" alone the original left the total empty.
            assert.equal(old.shows('score1'), inOriginal ?? wanted ?? '', words);
        }
    });
    it('gives 0 when the only Yes is taken back, as in the original', async test => {
        const {old, score} = await both(ID, FILE, [['Q3Y', true], ['Q3Y', false], ['Q3N', true]]);
        line(test, 'Yes, then No', old.shows('score1'), score('score1'));
        assert.deepEqual([old.shows('score1'), score('score1')], ['0', '0']);
    });
    it('is empty in a new record and in an old one without a total', async () => {
        assert.equal((await opened(ID)).text('score1') || null, null);
        const saved = {...Object.fromEntries(ticks('NNNNNNNNNNNNN').map(([name]) => [name, 'true'])), score1: null};
        const form = await opened(ID, {saved});
        assert.deepEqual([form.text('score1') || null, form.changes()], [null, {}]);
        const {old, score} = await both(ID, FILE, [['Q1N', false], ['Q1Y', true]], {saved});
        assert.deepEqual([old.shows('score1'), score('score1')], ['1', '1']);
    });
    it('can be typed, for example from a paper form, and stays until an answer changes', async () => {
        const old = page(FILE), form = await opened(ID);
        for (const [name, value, wanted] of [['score1', '9', '9'], ['SRBScore', '40', '9'], ['Q1Y', true, '1'], ['score1', '11', '11'], ['Q2Y', true, '2']]) {
            old.type(name, value);
            await enter(form, name, value);
            assert.deepEqual([old.shows('score1'), form.text('score1')], [wanted, wanted], `${name} ${value}`);
        }
        assert.ok(!read(ID, 'form').pages.flatMap(({items}) => items).find(({id}) => id === 'score1').readOnly);
    });
    it('agrees for 80 made-up records', async test => {
        const pick = random(5);
        for (let round = 0; round < 80; round++) {
            const text = Array.from({length: 13}, () => 'YN-'[pick(3)]).join('');
            const {old, score} = await both(ID, FILE, ticks(text));
            assert.equal(score('score1'), text.includes('Y') ? old.shows('score1') : /N/.test(text) ? '0' : null, text);
        }
        test.diagnostic('80 totals equal');
    });
});

describe('ticks', () => exclusive(ID, FILE));

describe('a saved record with Yes and No of one question', () => {
    it('keeps its total until an answer changes, has none while both are ticked, and gets one again when one of them is taken away', async () => {
        const form = await opened(ID, {saved: {Q1Y: 'true', Q1N: 'true', score1: '9'}});
        const seen = [form.text('score1')];
        for (const [name, value] of [['Q2Y', true], ['Q1N', false]]) { await enter(form, name, value); seen.push(form.text('score1')); }
        assert.deepEqual([seen, form.isYes('Q1Y')], [['9', null, '2'], true]);
    });
    it('takes a total that is typed', async () => {
        const form = await opened(ID, {saved: {Q1Y: 'true', Q1N: 'true', score1: '9'}});
        await enter(form, 'Q2Y', true);
        assert.deepEqual([await enter(form, 'score1', '5'), form.text('score1')], [null, '5']);
    });
});

describe('answers', () => {
    it('take one tick of each group; the original refused two at Next and at Save', async () => {
        for (const group of GROUPS) {
            const [one, two] = [group[0], group.at(-1)];
            const {old, form} = await both(ID, FILE, [[one, true], [two, true]]);
            assert.deepEqual([form.isYes(one), form.isYes(two)], [false, true], one);
            assert.ok(old.press('Save').alerted.includes('Please select one item only for each question'), one);
        }
        const {old, form} = await both(ID, FILE, [['sexM', true], ['healthG', true], ['Q1Y', true]]);
        assert.deepEqual([old.press('Save').alerted, ['sexM', 'healthG', 'Q1Y'].map(form.isYes)], [[], [true, true, true]]);
    });
    it('have the limits of the original', async test => {
        for (const [name, good, bad] of [['dobYear', ['0', '1950', '9999'], ['19a']], ['dobMonth', ['0', '12', '05'], ['13', 'x']], ['dobDay', ['1', '31', '07'], ['32', '3-']], ['SRBScore', ['0', '100'], ['101', 'abc']]]) {
            for (const text of [...good, ...bad]) {
                const old = page(FILE), form = await opened(ID);
                old.type(name, text);
                const said = await enter(form, name, text);
                const refused = said !== null || save(form, 1, 'save')[0].length > 0;
                assert.deepEqual([refused, old.press('Save').alerted.length > 0], [bad.includes(text), bad.includes(text)], `${name} ${text}`);
                if (!refused) assert.equal(form.text(name), text, 'kept as typed');
                test.diagnostic(`${name} ${text}: ${refused ? said ?? 'refused at Next and Save' : 'accepted'}, the same in the original`);
            }
        }
    });
    it('SRB score takes whole numbers only, because its column does', async test => {
        const said = await enter(await opened(ID), 'SRBScore', '7.5');
        test.diagnostic(`7.5: ${said}`);
        assert.ok(said);
    });
    it('typed in an old record stay as they are', async () => {
        const form = await opened(ID, {saved: {dobYear: "'50", dobMonth: 'May', dobDay: '45', SRBScore: '250'}});
        assert.deepEqual([['dobYear', 'dobMonth', 'dobDay', 'SRBScore'].map(form.text), save(form, 1, 'save'), turn(form, 1, 2)[0]], [["'50", 'May', '45', '250'], [[], []], []]);
    });
});

describe('names', () => {
    it('say the meaning of every answer', () => {
        const all = names(ID);
        for (const [id, words] of [['sexM', /Sex: M$/], ['sexF', /Sex: F$/], ['dobYear', /Birth: year$/], ['dobMonth', /Birth: month$/], ['dobDay', /Birth: day$/], ['healthEx', /your health is: Excellent$/], ['healthP', /your health is: Poor$/],
            ['Q1N', /^1\. .* No \(0\)$/], ['score1', /total score/], ['SRBScore', /0 to 100/]]) assert.match(all[id], words);
        assert.equal(new Set(Object.values(all)).size, Object.keys(all).length, 'no two questions have the same name');
    });
});

shared(ID, FILE, {last: 3, rounds: 60, values: (name, type, pick, given, isRight) => {
    if (type === 'checkbox') return pick(3) && !GROUPS.find(group => group.includes(name)).some(other => given.has(other)) || undefined;
    return {dobYear: String(1900 + pick(100)), dobMonth: String(1 + pick(isRight || pick(20) ? 12 : 20)), dobDay: String(1 + pick(28)), SRBScore: String(pick(isRight || pick(20) ? 101 : 200)), score1: String(pick(14))}[name] ?? 'FAKE';
}});
