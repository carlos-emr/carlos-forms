/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/* Self-management behaviours against formselfmanagement.jsp: node --test tests/self-management.test.js. The output has the result of both sides for every case. */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {both, enter, exclusive, limits, line, opened, page, random, read, save, shared} = require('./scores-page.cjs');

const ID = 'self-management';
const FILE = 'formselfmanagement.jsp';
const list = (name, last, first = 1) => Array.from({length: last - first + 1}, (_, index) => name + (index + first));
const HELP = ['House', 'Yard', 'Home', 'Meal', 'Hygiene', 'Errands', 'Transport'].map(name => 'tangibleHelp' + name);
const SCORES = ['exTime1', 'exTime2To6', 'cogScore', 'mentalStressScore', 'tangibleHelpScore', 'emotionalSupportScore', 'healthEducationScore', 'exercisePrgmScore', 'communicateScore'];

/** One case: the same answers in both, and the wanted score. Without "changed" it has to be what the original wrote. */
async function compare(test, score, words, answers, wanted, {changed, saved} = {}) {
    const {old, score: now} = await both(ID, FILE, answers, {saved});
    line(test, words, old.shows(score), now(score));
    assert.equal(now(score), wanted, words);
    assert[changed ? 'notEqual' : 'equal'](old.score(score), wanted, `${words}: ${changed ?? 'the original'}`);
}
const zip = (keys, texts) => keys.map((key, index) => [key, texts[index]]).filter(([, text]) => text !== undefined);

describe('time spent in exercise, Q-37', () => {
    const others = list('ex', 6, 2);
    it('is the time of the first line', async test => {
        for (const [answer, minutes] of [['0', '0'], ['1', '15'], ['2', '45'], ['3', '120'], ['4', '180']]) await compare(test, 'exTime1', `ex1 ${answer}`, [['ex1', answer]], minutes);
        await compare(test, 'exTime1', 'emptied again', [['ex1', '3'], ['ex1', null]], null, {changed: 'the original wrote 0 for a line that is empty again'});
    });
    it('is the sum of the other lines, and an empty line counts as none', async test => {
        await compare(test, 'exTime2To6', 'all answered 4 3 2 1 0', zip(others, ['4', '3', '2', '1', '0']), '360');
        await compare(test, 'exTime2To6', 'all 4', zip(others, ['4', '4', '4', '4', '4']), '900');
        await compare(test, 'exTime2To6', 'one of five answered', [['ex3', '2']], '45');
        await compare(test, 'exTime2To6', 'only 0', zip(others, ['0', '0', '0', '0', '0']), '0');
        await compare(test, 'exTime2To6', 'four of five answered', zip(others, ['1', '1', '1', '1']), '60');
        await compare(test, 'exTime2To6', 'ex1 alone does not touch this part', [['ex1', '4']], null);
    });
});

describe('scales with a limit for missing answers, COR-04', () => {
    for (const [score, keys, missing] of [['cogScore', list('cog', 6), 2], ['communicateScore', list('communicate', 3), 1]]) {
        const all = keys.length;
        it(`${score}: ${all} questions, ${missing} may be missing`, async test => {
            const texts = given => keys.map((_, index) => (index < given ? String((5 - index * 2 % 6 + 6) % 6) : undefined));
            const mean = given => (texts(given).slice(0, given).reduce((sum, text) => sum + Number(text), 0) / given).toFixed(2);
            await compare(test, score, `all answered (${texts(all).join(' ')})`, zip(keys, texts(all)), mean(all));
            await compare(test, score, 'all 5', keys.map(key => [key, '5']), '5.00');
            await compare(test, score, 'all 0', keys.map(key => [key, '0']), '0.00');
            for (let gone = 1; gone <= missing; gone++)
                await compare(test, score, `${gone} missing${gone === missing ? ', the greatest number allowed' : ''}`, zip(keys, texts(all - gone)), mean(all - gone), {changed: 'divided by the number of questions'});
            await compare(test, score, `${missing + 1} missing, one too many`, zip(keys, texts(all - missing - 1)), null);
            await compare(test, score, 'all emptied again', [[keys[0], '3'], [keys[0], null]], null);
        });
    }
});

describe('one of the three communication answers, COR-04', () => {
    it('can be saved; the original wrote "missing" into its score and then refused that word as no number', async test => {
        for (const edition of ['oscar', 'carlos']) {
            const {old, form, score} = await both(ID, FILE, [['communicate1', '3']], {edition});
            const said = old.press('Save');
            assert.deepEqual([old.shows('communicateScore'), said.goesOn, said.alerted], ['missing', false, ['Only numeric value is valid in the highlighted field(s)']]);
            assert.deepEqual([score('communicateScore'), save(form, 6, 'save')], [null, [[], []]]);
            test.diagnostic(`${edition}: original "missing" and not saved, CARLOS no score and saved`);
        }
    });
});

describe('mental stress', () => {
    it('has the steps of the original', async test => {
        for (const [times, score] of [['0', '1'], ['1', '2'], ['7', '2'], ['8', '3'], ['20', '3'], ['999', '3']]) await compare(test, 'mentalStressScore', `${times} times`, [['mentalStressTimes', times]], score);
        await compare(test, 'mentalStressScore', 'emptied again', [['mentalStressTimes', '5'], ['mentalStressTimes', null]], null, {changed: 'the original wrote 1 for a box that is empty again'});
    });
    it('can be typed over, as the text of the form asks, and stays until the times change', async () => {
        const old = page(FILE), form = await opened(ID);
        for (const [name, value, wanted] of [['mentalStressTimes', '5', '2'], ['mentalStressScore', '0', '0'], ['tangibleHelpHouseY', true, '0'], ['mentalStressScore', '12', '12'], ['mentalStressTimes', '9', '3']]) {
            old.type(name, value);
            await enter(form, name, value);
            assert.deepEqual([old.shows('mentalStressScore'), form.text('mentalStressScore')], [wanted, wanted], `${name} ${value}`);
        }
        assert.ok(!read(ID, 'form').pages.flatMap(({items}) => items).find(({id}) => id === 'mentalStressScore').readOnly);
        assert.match(await enter(form, 'mentalStressScore', 'many'), /number/);
    });
});

describe('help and support', () => {
    it('count Yes, and "No" is an answer', async test => {
        const ticks = answers => HELP.map((name, index) => [name + answers[index], true]).filter(([name]) => /[NY]$/.test(name) && !name.endsWith('undefined'));
        for (const [words, answers, score] of [['7 times Yes', 'YYYYYYY', '7'], ['only No', 'NNNNNNN', '0'], ['Yes and No', 'YNYNYNY', '4'], ['one No', 'N', '0'], ['one Yes', 'Y', '1'], ['Yes, six without an answer', 'Y', '1']])
            await compare(test, 'tangibleHelpScore', words, ticks(answers), score);
        await compare(test, 'emotionalSupportScore', 'Yes', [['emotionalSupportY', true]], '1');
        await compare(test, 'emotionalSupportScore', 'only No', [['emotionalSupportN', true]], '0');
        await compare(test, 'emotionalSupportScore', 'other part answered', [['tangibleHelpHouseN', true]], null);
    });
    it('follow a changed answer', async test => {
        await compare(test, 'tangibleHelpScore', 'Yes, then taken back', [['tangibleHelpHouseY', true], ['tangibleHelpMealY', true], ['tangibleHelpHouseY', false]], '1');
        await compare(test, 'tangibleHelpScore', 'Yes, then No', [['tangibleHelpHouseY', true], ['tangibleHelpHouseY', false], ['tangibleHelpHouseN', true]], '0');
    });
});

describe('education and exercise programs, Q-38', () => {
    for (const [name, steps] of [['healthEducation', [['0', '1'], ['1', '2'], ['5', '2'], ['6', '3'], ['10', '3'], ['11', '4'], ['250', '4']]], ['exercisePrgm', [['0', '1'], ['1', '2'], ['18', '2'], ['19', '3'], ['47', '3'], ['48', '4'], ['300', '4']]]]) {
        const [no, yes, hours, score] = ['N', 'Y', 'Hours', 'Score'].map(end => name + end);
        it(`${score} has the steps of the original`, async test => {
            for (const [text, result] of steps) await compare(test, score, `Yes, ${text} hours`, [[yes, true], [hours, text]], result);
            await compare(test, score, 'Yes without hours', [[yes, true]], '1');
            await compare(test, score, 'only No', [[no, true]], '1');
            await compare(test, score, 'No with hours', [[no, true], [hours, '30']], '1');
            await compare(test, score, 'hours without Yes or No', [[hours, '30']], '1');
            await compare(test, score, 'hours emptied again', [[yes, true], [hours, '30'], [hours, null]], '1');
        });
        it(`${hours} takes whole hours only, and says so at the box`, async test => {
            const form = await opened(ID);
            await form.type(yes, true);
            for (const text of ['5.5', '18.5', '1,5', 'two', '-1']) {
                const said = await enter(form, hours, text);
                assert.ok(said, text);
                assert.ok(save(form, 5, 'save')[0].length === 0 && form.findings(['save'], 'save').length > 0 || save(form, 5, 'save')[0].length > 0, 'not saved');
                test.diagnostic(`${text}: ${said}`);
            }
            assert.equal(await enter(form, hours, '6'), null);
        });
    }
});

describe('records', () => {
    it('have no score before the first answer, as in the original', async () => {
        const [old, form] = [page(FILE), await opened(ID)];
        for (const score of SCORES) assert.deepEqual([old.shows(score), form.text(score) || null], ['', null], score);
    });
    it('without a score keep it empty until an answer of that part is changed', async test => {
        const saved = {...Object.fromEntries(SCORES.map(score => [score, null])), ...Object.fromEntries(HELP.map(name => [name + 'N', 'true'])), emotionalSupportN: 'true', healthEducationN: 'true', exercisePrgmN: 'true', ex1: null};
        const form = await opened(ID, {saved});
        for (const score of SCORES) assert.equal(form.text(score) || null, null, score);
        const {old, score} = await both(ID, FILE, [['emotionalSupportN', false], ['emotionalSupportY', true]], {saved});
        line(test, 'support changed from No to Yes', old.shows('emotionalSupportScore'), score('emotionalSupportScore'));
        for (const name of SCORES) assert.equal(score(name), old.score(name), name);
        assert.equal(score('emotionalSupportScore'), '1');
    });
    it('of a saved visit keep scores that the formula would not give', async () => {
        const form = await opened(ID, {saved: {cog1: '5', cogScore: '0.83', tangibleHelpScore: '6', exTime1: '99', mentalStressScore: '0', mentalStressTimes: '4'}});
        assert.deepEqual(['cogScore', 'tangibleHelpScore', 'exTime1', 'mentalStressScore'].map(form.text), ['0.83', '6', '99', '0']);
        assert.deepEqual(form.changes(), {});
    });
    it('agree for 120 made-up records', async test => {
        const pick = random(11);
        let differences = 0;
        for (let round = 0; round < 120; round++) {
            const answers = [];
            for (const key of list('ex', 6)) if (pick(3)) answers.push([key, String(pick(5))]);
            for (const key of [...list('cog', 6), ...list('communicate', 3)]) if (pick(4)) answers.push([key, String(pick(6))]);
            if (pick(2)) answers.push(['mentalStressTimes', String(pick(12))]);
            for (const name of [...HELP, 'emotionalSupport', 'healthEducation', 'exercisePrgm']) if (pick(3)) answers.push([name + 'NY'[pick(2)], true]);
            for (const name of ['healthEducationHours', 'exercisePrgmHours']) if (pick(2)) answers.push([name, String(pick(60))]);
            const {old, score} = await both(ID, FILE, answers);
            for (const name of SCORES) {
                let wanted = old.score(name);
                for (const [scale, keys] of [['cogScore', list('cog', 6)], ['communicateScore', list('communicate', 3)]]) if (name === scale && wanted !== null) {
                    const given = answers.filter(([key]) => keys.includes(key)).map(([, text]) => Number(text));
                    if (given.length < keys.length) { wanted = (given.reduce((sum, value) => sum + value, 0) / given.length).toFixed(2); differences++; }
                }
                assert.equal(score(name), wanted, `round ${round}, ${name}: ${JSON.stringify(answers)}`);
            }
        }
        test.diagnostic(`1080 scores equal, ${differences} of them divided by the number answered (COR-04)`);
        assert.ok(differences > 10);
    });
});

describe('ticks', () => exclusive(ID, FILE));

describe('a saved record', () => {
    for (const [no, yes, score, stored, other, result] of [['tangibleHelpHouseN', 'tangibleHelpHouseY', 'tangibleHelpScore', '4', 'tangibleHelpYardY', '2'], ['emotionalSupportN', 'emotionalSupportY', 'emotionalSupportScore', '1', null, '1'],
        ['healthEducationN', 'healthEducationY', 'healthEducationScore', '3', 'healthEducationHours', '2'], ['exercisePrgmN', 'exercisePrgmY', 'exercisePrgmScore', '3', 'exercisePrgmHours', '2']])
        it(`with Yes and No of one question keeps ${score} until an answer changes, and has none while both are ticked`, async () => {
            const form = await opened(ID, {saved: {[no]: 'true', [yes]: 'true', [score]: stored}});
            const seen = [form.text(score)];
            if (other) { await enter(form, other, other.endsWith('Hours') ? '2' : true); seen.push(form.text(score)); }
            await enter(form, no, false);
            assert.deepEqual([...seen, form.text(score)], [stored, ...(other ? [null] : []), result]);
        });
    it('with a word instead of the hours: Yes taken back gives 1, and the word stays', async () => {
        const form = await opened(ID, {saved: {healthEducationY: 'true', healthEducationHours: 'n/a', healthEducationScore: '3'}});
        const [old, seen] = [page(FILE, {saved: {healthEducationY: 'true', healthEducationHours: 'n/a', healthEducationScore: '3'}}), [form.text('healthEducationScore')]];
        old.type('healthEducationY', false);
        await enter(form, 'healthEducationY', false);
        assert.deepEqual([...seen, form.text('healthEducationScore'), form.text('healthEducationHours'), save(form, 5, 'save')], ['3', '1', 'n/a', [[], []]]);
        assert.deepEqual([old.score('healthEducationScore'), old.shows('healthEducationHours')], ['1', 'n/a']);
    });
});

describe('answers', () => {
    limits(ID, FILE, [...[1, 2, 3, 4, 5, 6].flatMap(number => [[`ex${number}`, 0, 4], [`cog${number}`, 0, 5]]), ...[1, 2, 3].map(number => [`communicate${number}`, 0, 5, [1, 2, 3].filter(other => other !== number).map(other => `communicate${other}`)])]); // with one answer of three the original refuses its own word "missing"
    it('have one digit where the box has room for one, and no minus sign, as in the original', async test => {
        for (const [name, text, isKept, isRefused] of [['ex1', '4', true, false], ['ex1', '0', true, false], ['ex1', '5', true, true], ['ex1', '4.5', false, true], ['ex6', '12', false, true], ['cog1', '5', true, false], ['cog1', '6', true, true],
            ['communicate1', '4.5', false, true], ['mentalStressTimes', '7', true, false], ['mentalStressTimes', '-3', false, true], ['mentalStressScore', '12', true, false], ['mentalStressScore', '-1', false, true]]) {
            const old = page(FILE), form = await opened(ID), {length} = old.all.find(box => box.name === name);
            old.type(name, text);
            const said = await enter(form, name, text);
            assert.equal(said === null, isKept, `${name} ${text}: ${said}`);
            const inOriginal = length > 0 && text.length > length || old.press('Save').alerted.length > 0;
            assert.deepEqual([said !== null || save(form, 1, 'save')[0].length > 0, inOriginal], [isRefused, isRefused], `${name} ${text}`);
            test.diagnostic(`${name} ${text}: ${said ?? (isRefused ? 'refused at Save' : 'kept')}, original ${isRefused ? 'refuses it or has no room for it' : 'keeps it'}`);
        }
    });
});

shared(ID, FILE, {last: 6, corrected: old => { if (old.shows('communicateScore') === 'missing') old.set('communicateScore', ''); }, values: (name, type, pick, given, isRight) => {
    if (type === 'checkbox') return !given.has(name.replace(/.$/, end => (end === 'N' ? 'Y' : 'N'))) || undefined;
    if (/^ex\d$/.test(name)) return String(isRight || pick(30) ? pick(5) : 5 + pick(5));
    if (/^(cog|communicate)\d$/.test(name)) return String(isRight || pick(30) ? pick(6) : 6 + pick(4));
    return /Times$|Hours$|Score$/.test(name) ? String(pick(60)) : 'FAKE';
}});
