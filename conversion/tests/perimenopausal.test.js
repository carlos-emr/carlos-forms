/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Women's health chart aid against formperimenopausal.jsp of OSCAR 19 and of original CARLOS.
 *
 *   node --test tests/perimenopausal.test.js          FORMS=<directory> tests other packages, BROWSER=1 opens the page as well
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const {before, describe, it} = require('node:test');
const {names} = require('./original-page.cjs');
const {enter, pair, printWithWrongDate, typed} = require('./study-form.cjs');
const {begin, browse, directory, open, read, wrongDates} = require('./visits-form.cjs');

const ID = 'perimenopausal', FILE = 'formperimenopausal.jsp';
const {drawn, draw, page} = pair(ID, FILE, {});
const DATES = ['date1', 'date2', 'date3', 'date4', 'date5', 'date6', 'date7', 'date8', 'pneumovaxDate'];
const plain = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const questions = () => new Map(read(ID, 'form').pages.flatMap(({items}) => items).map(question => [question.id, question]));

before(draw);

describe('names', () => {
    // [what stands in the first column of the row, number of the box in its row]
    function expectations(edition) {
        const expected = new Map(), row = {title: '', count: 0};
        for (const {name, type, before: words, above} of drawn[edition]) {
            if (!name || !['checkbox', 'text', 'textarea'].includes(type)) continue;
            const free = /^other(\d)(\d?)$/.exec(name);
            if (free) expected.set(name, `Other item ${free[1]}${free[2] && ', ' + free[2]}`);
            else if (type === 'checkbox') {
                // YES stands right behind the caption, NO behind YES.
                if (/Yes$/.test(name) && words) row.title = words.replace(' Age:', '');
                else if (name === 'rh_hYes') row.title = 'Hysterectomy';
                else if (name === 'rh_oYes') row.title = 'Other';
                expected.set(name, `${row.title} ${/Yes$/.test(name) ? 'YES' : 'NO'}`);
                assert.equal(above.at(-1), /Yes$/.test(name) ? 'YES' : 'NO', name);
            } else if (type === 'textarea' && !/_comments$|^reason/.test(name)) {
                row.title = words || row.title;
                if (/^pneumovax/.test(name)) row.title = 'Pneumovax - 65+';
                expected.set(name, `${row.title.replace('400 mg/day', '400 IU/day')}, ${name.at(-1)}`);
            } else if (/_comments$/.test(name)) expected.set(name, 'comments');
            else if (words && !/^cm_/.test(name)) expected.set(name, words);
        }
        return expected;
    }

    it('contain the words beside each box of the original pages, with YES and NO, and are not used twice', () => {
        const given = names(process.env.FORMS ? path.join(process.env.FORMS, ID) : directory(ID)), wrong = [];
        for (const edition of ['oscar', 'carlos']) {
            const expected = expectations(edition);
            assert.ok(expected.size > 190, `${expected.size}`);
            for (const [name, words] of expected) if (!` ${plain(given.get(name).name)} `.includes(` ${plain(words)} `)) wrong.push(`${edition} ${name}: "${given.get(name).name}" instead of "${words}"`);
        }
        assert.deepEqual(wrong, []);
        assert.equal(new Set([...given.values()].map(({name}) => name)).size, given.size);
    });
});

describe('saving', () => {
    it('is asked about in the words of the original, and a wrong date is refused before', async () => {
        const words = read(ID, 'locale/en').messages, {confirmSave} = read(ID, 'behaviour').lifecycle;
        for (const edition of ['oscar', 'carlos']) for (const [button, call] of [['save', 'onSave()'], ['saveExit', 'onSaveExit()']]) {
            const first = page(edition);
            assert.equal(first.call(call), true);
            assert.deepEqual(first.said.asked, [words[confirmSave[button].text]], `${edition} ${button}`);
            for (const date of DATES) {
                const wrong = page(edition, undefined, {[date]: '2026/02/31'});
                assert.equal(wrong.call(call), false);
                assert.deepEqual([wrong.said.asked, wrong.said.alerted], [[], [`Invalid day in field ${date}`]]);
            }
        }
        for (const date of DATES) {
            const made = await open(ID);
            await enter(made, date, '2026/02/31');
            assert.deepEqual(made.findings(['save']), [{id: 'invalid', severity: 'error', items: [date]}]);
        }
    });

    it('takes the dates that the original took', async () => {
        const made = await open(ID);
        for (const [text, stored] of [['', null], ['2026/02/28', '2026-02-28'], ['2024/02/29', '2024-02-29'], ['1900/01/01', '1900-01-01'], ['3100/12/31', '3100-12-31'], ['2025/02/29'], ['2026/13/01'], ['2026/04/31'], ['1899/12/31'], ['3101/01/01'],
            ['26/01/01'], ['yesterday'], ['2026/01/0a']]) {
            for (const edition of ['oscar', 'carlos']) assert.equal(page(edition, undefined, {date1: text}).call('onSave()'), stored !== undefined, `${edition} ${text}`);
            const {text: given, problem} = await typed(made, 'date1', text);
            assert.equal(problem === undefined, stored !== undefined, `${text}: ${given} ${problem}`);
            if (stored) assert.equal(given, stored);
        }
    });

    it('says which text is longer than its column, before the server does', async () => {
        const limits = Object.fromEntries([...questions().values()].filter(({maxLength}) => maxLength).map(({id, maxLength}) => [id, maxLength]));
        const columns = {2: 2, 20: 1, 30: 9, 60: 1, 100: 81, 255: 5};
        const given = ['pName', 'age'];
        for (const [limit, count] of Object.entries(columns)) assert.equal(Object.entries(limits).filter(([id, length]) => length === Number(limit) && !given.includes(id)).length, count, `${limit} characters`);
        const made = await open(ID);
        for (const [id, text] of Object.entries({ageMenopause: '51 yrs', papSmear1: 'F'.repeat(101), papSmear2: 'F'.repeat(100), orf_comments: 'F'.repeat(256), cs_comments: 'F'.repeat(255)})) await made.type(id, text);
        const found = made.model.findings(['save']).map(({kind, cells, params}) => [kind, cells[0].id, params.limit]);
        assert.deepEqual(found, [['length', 'ageMenopause', 2], ['length', 'orf_comments', 255], ['length', 'papSmear1', 100]]);
    });

    it('asks for nothing else: the original had no other rule, and YES and NO can both be ticked', async () => {
        const {checks, choices, calculations, dependencies, commands} = read(ID, 'behaviour');
        assert.deepEqual([checks, choices, calculations, dependencies, commands], Array(5).fill(undefined));
        const made = await open(ID);
        for (const id of ['phrtYes', 'phrtNo']) await made.type(id, true);
        assert.deepEqual([made.isYes('phrtYes'), made.isYes('phrtNo')], [true, true]);
    });
});

it('starts with the name and the age of the chart', async () => {
    const made = await begin(ID, {facts: {today: '2026-06-15'}});
    assert.deepEqual([made.text('pName'), made.text('age')], ['FAKE-Moss, FAKE-Robin', '60 years']);
});

describe('page', {skip: !process.env.BROWSER && 'BROWSER=1 opens the page in Chromium'}, () => {
    it('lists each wrong date with its name and sends nothing', {timeout: 120000}, async () => {
        const found = await wrongDates(ID, ['date1', 'date8', 'pneumovaxDate']);
        for (const [id, words] of Object.entries(found)) assert.ok(words.includes(questions().get(id).text), words);
    });

    it('asks before Save, and names a text that is too long', {timeout: 120000}, async () => {
        const {page: tab, field, dialog, faults, close} = await browse(ID);
        try {
            const save = tab.locator('#native-form').getByRole('button', {name: 'Save', exact: true}).first();
            await field('estrogenNo').click();
            await save.click();
            await dialog().waitFor();
            assert.match(await dialog().innerText(), /Are you sure you want to save this form\?/);
            await dialog().getByRole('button').first().click();
            await field('orf_comments').fill('F'.repeat(256));
            await field('papSmear1').fill('F'.repeat(101));
            await save.click();
            const problems = tab.locator('.nf-problems');
            await problems.waitFor();
            const words = (await problems.innerText()).replace(/\s+/g, ' ');
            assert.match(words, /OSTEOPOROSIS RISK FACTORS, comments.*255/);
            assert.match(words, /Pap Smear, 1.*100/);
            assert.deepEqual(faults, []);
        } finally { await close(); }
    });

    it('asks before it prints a date that does not exist, which the original printed without a word', {timeout: 120000}, async () => {
        const {asked, ...rest} = await printWithWrongDate(ID, 'date1', '2026/02/30');
        assert.match(asked, /have to be corrected before the form can be saved\. You can print the form as it is\./);
        assert.deepEqual(rest, {printed: [0, 1], posts: [], shown: '2026/02/30', faults: []});
    });
});
