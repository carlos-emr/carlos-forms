/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Late Life FDI, disability component, against formlatelifeFDIdisability.jsp of OSCAR 19 and of original CARLOS.
 *
 *   node --test tests/fdi-disability.test.js          FORMS=<directory> tests other packages; BROWSER=1 also opens the form in Chromium
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const {before, describe, it} = require('node:test');
const {names} = require('./original-page.cjs');
const {controls, original} = require('./study-form.cjs');
const {browse, directory, open, read} = require('./visits-form.cjs');

const ID = 'fdi-disability';
const PAGE = 'formlatelifeFDIdisability.jsp';
const EDITIONS = ['oscar', 'carlos'];
const PARTS = ['instruction', 'page1', 'page2', 'page3'];
const HERE = {instruction: 'page-1', page1: 'page-2', page2: 'page-3', page3: 'page-4'};
const OFTEN = ['VeryOften', 'Often', 'OnceInAWhile', 'AlmostNever', 'Never'], LIMITED = ['Not', 'Little', 'Somewhat', 'Alot', 'Completely'];
const HEADINGS = {'How often Do you...?': 'how often', 'To what extent do you feel limit in...?': 'feels limited'};
/** An answer in both halves of the rows from..to. */
const rows = (from, to) => Array.from({length: to - from + 1}, (_, index) => [`D${from + index}${OFTEN[index % 5]}`, `D${from + index}${LIMITED[(index * 2) % 5]}`]).flat();
const behaviour = () => read(ID, 'behaviour');
const drawn = {};

before(async () => { const [oscar, carlos] = await controls([PAGE, 'oscar'], [PAGE, 'carlos']); Object.assign(drawn, {oscar, carlos}); });

const page = (edition, shown, chosen) => {
    const made = original(PAGE, edition, drawn[edition], {shown, parts: PARTS});
    for (const name of chosen) made.set(name);
    return made;
};
const form = async (shown, chosen) => {
    const made = await open(ID);
    for (const name of chosen) await made.type(name, true);
    made.model.setPage(HERE[shown]);
    return made;
};
const asked = (made, events) => made.findings(events).filter(({severity}) => severity === 'confirm').map(({id}) => id);

describe('names', () => {
    it('are the number, the activity, the heading of the half and the answer beside each box of the original pages', () => {
        const given = names(process.env.FORMS ? path.join(process.env.FORMS, ID) : directory(ID));
        const wrong = [];
        for (const edition of EDITIONS) {
            const boxes = drawn[edition].filter(({type}) => type === 'checkbox');
            assert.equal(boxes.length, 160);
            for (const {name, line: [number, activity], above: [answer, heading]} of boxes) {
                assert.ok(HEADINGS[heading], heading);
                const said = given.get(name).name, wanted = `${number} ${activity} - ${HEADINGS[heading]}: ${answer}`;
                if (said !== wanted) wrong.push(`${edition} ${name}: "${said}" instead of "${wanted}"`);
            }
        }
        assert.equal(wrong.length, 0, `${wrong.length} of 320 names are wrong, for example\n${wrong.slice(-1)}`);
        assert.equal(new Set([...given.values()].map(({name}) => name)).size, given.size, 'no two questions have the same name');
    });

    it('come from form.json in every language', () => {
        for (const language of ['en', 'fr', 'es', 'pl', 'pt-BR']) for (const [id, {label}] of names(directory(ID), language)) assert.equal(label, undefined, `${language} ${id}`);
    });
});

describe('menu', () => {
    const buttons = node => [...node.kind === 'button' ? [node] : [], ...(node.items ?? []).flatMap(buttons)];
    it('leads to the same places as the links of the original, on every page', () => {
        for (const {id, items} of read(ID, 'layout').pages) {
            const found = Object.fromEntries(items.flatMap(buttons).map(({label, command, attributes}) => [label, [command?.with?.page ?? command, attributes?.title]]));
            assert.deepEqual([found.Instructions, found.Questionnaire, found['Visual Aid 1'], found['Visual Aid 2']],
                [['page-1', undefined], ['page-2', undefined], ['aid1', 'for core questions'], ['aid2', 'for additional device questions']], id);
        }
        const {commands} = behaviour();
        for (const edition of EDITIONS) {
            const made = page(edition, 'instruction', []);
            for (const [name, part] of [['goToPage1()', 'page1'], ['goToInstructions()', 'instruction']]) {
                made.call(name);
                assert.deepEqual([made.shown(), made.said.asked], [[part], []]);
            }
            made.call('goToVisualAid1(); goToVisualAid2()');
            made.said.opened.forEach(({look}, index) => {
                const {window} = commands['aid' + (index + 1)].steps[0];
                assert.ok(look.startsWith(`height=${window.height},width=${window.width},`), look);
            });
        }
    });
});

describe('missing answers', () => {
    it('are asked for at Next when an answer of the page is missing in either half', async () => {
        for (const [shown, next, first, last] of [['page1', 'goToPage2()', 1, 6], ['page2', 'goToPage3()', 7, 11]]) {
            const all = rows(first, last);
            for (const chosen of [[], all.slice(0, 1), all.slice(0, -1), all.slice(1), all]) {
                const here = asked(await form(shown, chosen), ['leavePage', 'nextPage']).filter(id => id === HERE[shown] + '-complete');
                assert.equal(here.length, chosen.length < all.length ? 1 : 0);
                for (const edition of EDITIONS) {
                    const there = page(edition, shown, chosen);
                    there.call(next);
                    assert.equal(there.said.asked.length, here.length, `${edition} ${shown} ${chosen.length}`);
                    for (const words of there.said.asked) assert.equal(words, behaviour().checks[0].message);
                }
            }
        }
    });

    it('are not asked for when the page is left in another way', async () => {
        for (const [shown, back] of [['page2', 'backToPage1()'], ['page3', 'backToPage2()'], ['page3', 'goToPage1()'], ['page1', 'goToInstructions()']]) {
            assert.deepEqual(asked(await form(shown, ['D7Never']), ['leavePage']), []);
            for (const edition of EDITIONS) {
                const there = page(edition, shown, ['D7Never']);
                there.call(back);
                assert.deepEqual([there.said.asked, there.shown().length], [[], 1]);
            }
        }
    });

    it('are asked for at Save and Exit on page 3 only while it is shown, else on all three', async () => {
        for (const shown of PARTS) for (const chosen of [[], rows(12, 16), rows(1, 11), rows(1, 16), rows(1, 16).slice(1), rows(1, 16).slice(0, -1), rows(7, 16)]) {
            const here = asked(await form(shown, chosen), ['save', 'complete']);
            for (const edition of EDITIONS) {
                const there = page(edition, shown, chosen);
                assert.equal(there.call('checkBeforeSave()'), true);
                assert.equal(here.length, there.said.asked.length, `${edition} ${shown} ${chosen.length}: ${here}`);
            }
        }
    });

    it('never keeps a record from being saved', () => {
        for (const {severity, on} of behaviour().checks) assert.deepEqual([severity, on.includes('save')], ['confirm', false]);
    });
});

describe('page', () => {
    it('takes one answer in each half of a row', async () => {
        const made = await form('page1', ['D1Never', 'D1Often', 'D1Not', 'D1Completely']);
        assert.deepEqual(['D1Never', 'D1Often', 'D1Not', 'D1Completely'].map(made.isYes), [false, true, false, true]);
        const there = page('oscar', 'page1', ['D1Never', 'D1Often']);
        there.call('goToPage2()');
        assert.deepEqual([there.said.alerted, there.shown()], [['Please select one item only for each question'], ['page1']]);
        const old = await open(ID, {saved: {D1Never: 'true', D1Often: 'true'}});
        assert.deepEqual([old.isYes('D1Never'), old.isYes('D1Often'), old.changes()], [true, true, {}], 'an old record keeps what it has');
    });

    it('asks before both ways to save, in the words of the original', () => {
        const words = read(ID, 'locale/en').messages, {confirmSave} = behaviour().lifecycle;
        const there = page('oscar', 'page1', []);
        for (const [submission, name] of [['save', 'onSave()'], ['saveExit', 'onSaveExit()']]) {
            there.call(name);
            assert.deepEqual(there.said.asked, [words[confirmSave[submission].text]]);
        }
    });

    it('prints the page that is shown', () => assert.equal(read(ID, 'layout').sheet.print.pages, 'current'));
});

describe('in the browser', {skip: !process.env.BROWSER}, () => {
    it('reaches every page, asks only at Next, and the picture stays open beside the questions', async () => {
        const {page: window, context, field, dialog, faults, close} = await browse(ID, {record: {firstRelease: '3.0.0'}});
        const press = name => window.locator('#native-form').getByRole('button', {name, exact: true}).locator('visible=true').first().click();
        const at = () => window.evaluate(() => [...document.querySelectorAll('#native-form [data-item]')].find(node => node.checkVisibility() && /^D\d/.test(node.dataset.item))?.dataset.item ?? null);
        try {
            await press('Questionnaire');
            assert.equal(await at(), 'D1VeryOften');
            const [opened] = await Promise.all([context.waitForEvent('page'), press('Visual Aid 1')]);
            for (const name of rows(1, 6)) await field(name).check();
            await press('Next Page >>');
            assert.equal(await at(), 'D7VeryOften');
            await field('D7Never').check();
            await press('<< Previous Page');
            assert.equal(await at(), 'D1VeryOften');
            await press('Next Page >>');
            await press('Next Page >>');
            await dialog().getByText('You have not filled in all the question(s). Are you sure you want to continue?').waitFor();
            await dialog().getByRole('button').last().click();
            await window.waitForFunction(() => [...document.querySelectorAll('[data-item=D12VeryOften]')].some(node => node.checkVisibility()));
            if (process.env.BROWSER !== '1') await window.screenshot({path: process.env.BROWSER + '-fdi-disability.png', fullPage: true});
            assert.equal(opened.isClosed(), false);
            await press('Instructions');
            assert.deepEqual([await at(), await dialog().count(), faults], [null, 0, []]);
        } finally {
            await close();
        }
    });
});
