/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/** What both editions of the annual health review have in common, against formannual*.jsp and FrmAnnual*Record.java. */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {begin, browse, messages, open, originalPage, read, shown, untranslated} = require('./visits-form.cjs');

const [WOMEN, MEN] = ['Annual Female Health Review', 'Annual Male Health Review'];

/** Results of UtilDateUtilities.calcAgeAtDate of OSCAR 19, run in Java: birth, day of the visit, text. */
const AGES = require('./visits-ages.json');
/** Where the text is another one now: a birthday on 29 February falls on the 28th in other years (rule of all forms), and a leap year between two others has 366 days, not 365. */
const OTHER_AGES = {'1964-02-29 2026-02-28': '62 years', '2023-09-07 2025-05-29': '21 months'};

/**
 * @param pages the two original pages, women first
 * @param changed words that corrections change, by page
 * @param translated the edition that had the page in five languages, and its files
 * @param reworded messages of this edition whose words differ from OSCAR 19 or were corrected, by page
 * @param women one answer of each kind that only the page for women has, @param men the same for men
 */
function suite(id, {pages, changed = [[], []], translated = ['oscar', pages], reworded = [[], []], women, men}) {
    const layout = read(id, 'layout');
    const {initial} = layout.navigation;
    const [FEMALE, MALE] = layout.pages.map(page => page.id);
    const notice = number => layout.pages[number].items[0];

    describe('pages', () => {
        pages.forEach((file, number) => it(`${file} has the words and the boxes of OSCAR 19 in their order`, () => {
            const original = originalPage(file, 'oscar');
            const made = shown(layout.pages[number].items, messages(id, 'en'));
            assert.deepEqual(made.names.filter(name => layout.controls[name]?.control !== 'hidden'), original.names);
            let words = original.words.replace(/AnnualReviewPlanner|Risk\/CheckList/g, '');
            for (const [old, now] of changed[number]) {
                assert.ok(words.includes(old), `no "${old}" in ${file}`);
                words = words.replaceAll(old, now);
            }
            assert.equal(made.words.replace(/\{[^}]*\}/g, ''), words);
        }));

        translated[1].forEach((file, number) => it(`${file}: every translated text is there in every language`, () => {
            const lost = untranslated(id, number, file, translated[0], {places: reworded[number]});
            assert.deepEqual(lost, {en: [], fr: [], es: [], pl: [], 'pt-BR': []});
        }));

        it('are one form each: buttons, title and the open page on paper', () => {
            assert.deepEqual(layout.sheet.print, {pages: 'current'});
            assert.deepEqual(layout.pages.map(page => page.label), [WOMEN, MEN]);
            assert.ok(layout.styles.some(({select, set, media}) => select === '.actions' && set.display === 'none' && media === 'print'));
            assert.deepEqual(Object.keys(read(id, 'behaviour').lifecycle.confirmSave), ['save', 'saveExit']);
        });
    });

    describe('first page', () => {
        // formannual.jsp: if (gender.equals("F")) female page, else male page
        for (const [sex, page] of [['F', FEMALE], ['M', MALE], ['O', MALE], ['U', MALE], ['f', MALE], [null, MALE]]) it(`${sex ?? 'no sex in the chart'}: ${page === FEMALE ? WOMEN : MEN}`, async () => {
            assert.equal((await begin(id, {facts: {'patient.sex': sex}})).model.value(initial, {}), page);
            const saved = await open(id, {saved: {pName: 'FAKE'}, facts: sex ? {'patient.sex': sex} : {}});
            assert.equal(saved.model.value(initial, {}), page, 'a saved record too');
        });

        it('is the one that the address names', async () => {
            for (const [sex, page] of [['F', MALE], ['M', FEMALE]]) assert.equal((await begin(id, {facts: {'patient.sex': sex}, record: {page}})).model.value(initial, {}), page);
        });
    });

    describe('answers on the page that is not open (Q-44)', () => {
        const seen = async (number, sex, saved) => {
            const form = await open(id, {saved: {pName: 'FAKE', ...saved}, facts: {'patient.sex': sex}});
            const holds = node => !node.when || form.model.value(node.when, {}) === true;
            return holds(notice(number)) ? notice(number).items.filter(holds).map(node => node.label ?? node.items.join('')) : [];
        };
        // Every old record holds 0 in the columns of its tick boxes.
        const unticked = Object.fromEntries(Object.keys({...women, ...men}).map(key => [key, layout.controls[key]?.control === 'checkbox' ? 'false' : null]));

        it('are not claimed where there are none', async () => {
            assert.deepEqual(await seen(0, 'F', unticked), []);
            assert.deepEqual(await seen(1, 'M', unticked), []);
        });

        for (const [number, sex, answers, title] of [[1, 'M', women, WOMEN], [0, 'F', men, MEN]]) for (const [key, text] of Object.entries(answers)) it(`${key} is announced on the ${sex} page with a link`, async () => {
            assert.deepEqual(await seen(number, sex, {...unticked, [key]: text}), [`This record also has answers in the ${title}. `, `Open the ${title}`]);
            assert.deepEqual(await seen(1 - number, sex, {...unticked, [key]: text}).then(words => words.filter(word => word.startsWith('This'))), [], 'not on the page that has it');
        });

        it('can be left again: the page that the chart does not ask for leads back', async () => {
            assert.deepEqual(await seen(1, 'F', unticked), ['Open the ' + WOMEN]);
            assert.deepEqual(await seen(0, 'M', unticked), ['Open the ' + MEN]);
            for (const sex of ['O', 'U', 'X', 'f', null]) for (const [number, other] of [[0, MEN], [1, WOMEN]])
                assert.deepEqual(await seen(number, sex, unticked), ['Open the ' + other], `G47: ${sex ?? 'no sex in the chart'}, page ${number + 1}`);
            assert.deepEqual([0, 1].map(number => notice(number).items.at(-1).command), [{name: 'page', with: {page: MALE}}, {name: 'page', with: {page: FEMALE}}]);
        });
    });

    describe('new record', () => {
        it('has the name, the day and the age of getFormRecord', async () => {
            const form = await begin(id);
            assert.deepEqual(['pName', 'formDate', 'age'].map(form.text), ['FAKE-Moss, FAKE-Robin', '2026-06-15', '60 years']);
            assert.equal((await begin(id, {facts: {'patient.birthDate': null}})).text('age'), null);
        });

        for (const [birth, today, original] of AGES) {
            const age = OTHER_AGES[birth + ' ' + today] ?? original;
            it(`age of ${birth} on ${today}: ${age}`, async () => {
                assert.equal((await begin(id, {facts: {'patient.birthDate': birth, today}})).text('age'), age);
            });
        }
    });

    describe('in the browser', {skip: !process.env.FORM_BROWSER}, () => {
        it('opens the page of the chart, warns, turns the page and prints one review', async () => {
            const [key, text] = Object.entries(women).find(([, value]) => value !== 'true');
            const {page, field, faults, close} = await browse(id, {saved: {pName: 'FAKE-Moss, FAKE-Rob', formDate: '2026-06-15', ...women}, facts: {'patient.sex': 'M'}});
            const title = name => page.locator('#native-form').getByText(name.toUpperCase(), {exact: true});
            try {
                assert.deepEqual([await title(MEN).isVisible(), await title(WOMEN).isVisible()], [true, false]);
                await page.getByText(`This record also has answers in the ${WOMEN}.`).waitFor();
                await page.evaluate(() => { window.printed = 0; window.print = () => window.printed++; });
                const print = () => page.locator('#native-form').getByRole('button', {name: 'Print', exact: true}).first().click();
                await page.locator('#native-form [data-item="formDate"]:visible').fill('2026/02/30');
                await print();
                await page.locator('.nf-problems').getByText('Examination date').waitFor();
                assert.equal(await page.evaluate(() => window.printed), 0, 'a date that does not exist is not printed');
                await page.locator('#native-form [data-item="formDate"]:visible').fill('2026/02/28');
                await print();
                await page.waitForFunction(() => window.printed === 1);
                const out = process.env.FORM_BROWSER;
                if (out !== '1') {
                    await page.screenshot({path: `${out}-${id}-men.png`, fullPage: true});
                    await page.pdf({path: `${out}-${id}-men.pdf`, format: 'Letter'});
                }
                await page.getByRole('button', {name: 'Open the ' + WOMEN}).press('Enter');
                await title(WOMEN).waitFor();
                assert.equal(await field(key).inputValue(), text.replaceAll('-', '/'));
                if (out !== '1') await page.screenshot({path: `${out}-${id}-women.png`, fullPage: true});
                await page.getByRole('button', {name: 'Open the ' + MEN}).click();
                await title(MEN).waitFor();
                assert.deepEqual(faults, []);
            } finally {
                await close();
            }
        });
    });
}

module.exports = {MEN, WOMEN, suite};
