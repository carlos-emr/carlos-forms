/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * BC newborn records: answers that stand on two pages, the chart values of "Synchronize", and the places of the stillbirth answers on paper.
 *
 *   node --test tests/newborn-pages.test.js          with BROWSER=1 also the edit on page 3 in Chromium
 *
 * The answers are made up (FAKE).
 */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {browse, read, use} = require('./pressed-form.cjs');

const FORMS = ['bc-newborn', 'bc-newborn-2008'];
/** Every place of every question: {item: [[page, node]]}. */
function placesOf(id) {
    const places = {};
    const walk = (node, page) => { if (node.item) (places[node.item] ??= []).push([page, node]); (node.items ?? []).forEach(child => walk(child, page)); };
    read(id, 'layout').pages.forEach(page => walk(page, page.id));
    return places;
}
const sheets = id => Object.values(read(id, 'reports').reports)[0].sheets;
const crosses = async (id, sheet, saved) => {
    const {model} = await use(id, {saved});
    return sheets(id).find(entry => entry.id === sheet).marks.filter(({kind, when}) => kind === 'mark' && model.holds(when, {})).map(({x, y}) => [x, y]);
};

describe('the stillbirth answers on the paper of bc-newborn-2008', () => {
    // The words are part of the picture of the paper (bcNewBorn2008pg1.pdf), section 7, from top to bottom, with the box "No" left of the box "Yes".
    const LINES = [['Macerated', 657], ['IUGR', 666], ['RetroplacentalClot', 676], ['EvidenceofAnemia', 685], ['AutopsyConsented', 694], ['ObviousAnomaly', 704]], NO = 197, YES = 214;
    const answered = (question, no, yes) => ({[`Section7${question}No`]: String(no), [`Section7${question}Yes`]: String(yes)});
    const section = marks => marks.filter(([x, y]) => x >= 190 && x <= 225 && y >= 651 && y <= 709);

    it('stand on the line of their question, in the box of the answer', async () => {
        for (const [question, y] of LINES) for (const [no, yes] of [[false, false], [true, false], [false, true], [true, true]]) {
            const wanted = [...yes ? [[YES, y]] : [], ...no ? [[NO, y]] : []];
            assert.deepEqual(section(await crosses('bc-newborn-2008', 'page1', answered(question, no, yes))), wanted, `${question}: No ${no}, Yes ${yes}`);
        }
    });

    it('are all printed when an old record has both ticks, and opening it changes neither', async () => {
        const saved = Object.assign({}, ...LINES.map(([question]) => answered(question, true, true)));
        assert.deepEqual(section(await crosses('bc-newborn-2008', 'page1', saved)).sort(), LINES.flatMap(([, y]) => [[NO, y], [YES, y]]).sort());
        assert.deepEqual((await use('bc-newborn-2008', {saved})).changes(), {});
    });
});

it('each of the two ticks of a test has one cross of its own on the pages 2 and 3', async () => {
    const both = marks => marks.filter(([x, y]) => x === 109 && y >= 40 && y <= 58);
    for (const sheet of ['page2', 'page3']) for (const [saved, wanted] of [[{}, []], [{ar2_9Test1a: 'true'}, [[109, 43]]], [{ar2_9Test1: 'true'}, [[109, 54]]], [{ar2_9Test1: 'true', ar2_9Test1a: 'true'}, [[109, 43], [109, 54]]]])
        assert.deepEqual(both(await crosses('bc-newborn', sheet, saved)), wanted, sheet + JSON.stringify(saved));
});

describe('"Synchronize"', () => {
    const SEVEN = {c_surname: 'patient.lastName', c_givenName: 'patient.firstName', c_address: 'patient.address', c_city: 'patient.city', c_province: 'patient.province', c_postal: 'patient.postal', c_phone: 'patient.phone'};
    const chart = Object.fromEntries(Object.entries(SEVEN).map(([item, fact]) => [fact, `FAKE-${item}`]));
    const saved = Object.fromEntries(Object.keys(SEVEN).map(item => [item, `FAKE-${item}`]));
    for (const id of FORMS) it(`${id}: takes seven values of the chart, and only when it is pressed`, async () => {
        const {chartRefresh} = read(id, 'behaviour');
        assert.equal(chartRefresh.mode, 'command');
        assert.deepEqual(Object.fromEntries(chartRefresh.items.map(({item, value}) => [item, value.fact])), SEVEN);
        const buttons = [];
        const walk = node => { if (node.command === 'refreshChart') buttons.push(node); (node.items ?? []).forEach(walk); };
        read(id, 'layout').pages.forEach(walk);
        assert.equal(buttons.length, 3, 'one on each page');
        for (const {when} of buttons) assert.equal((await use(id, {saved, facts: chart})).model.holds(when, {}), false, 'nothing differs');
        for (const [item, fact] of Object.entries(SEVEN)) {
            const form = await use(id, {saved, facts: {...chart, [fact]: 'FAKE-New'}});
            for (const {when} of buttons) assert.equal(form.model.holds(when, {}), true, item);
            assert.deepEqual([form.text(item), form.changes()], [`FAKE-${item}`, {}], 'the saved value stays until then');
        }
    });
});

describe('findings of page 2 that stand on page 3 too', () => {
    it('are one answer with two boxes, but the notes of each page are its own', () => {
        const places = placesOf('bc-newborn'), {fields} = read('bc-newborn', 'storage');
        const shared = Object.entries(places).filter(([item, at]) => item.startsWith('ar2_') && at.length > 1);
        assert.ok(shared.length > 80, String(shared.length));
        for (const [item, at] of shared) {
            assert.deepEqual(at.map(([page]) => page), ['page-2', 'page-3'], item);
            assert.ok(at[1][1].kind === 'mirror' && at[1][1].editable, `${item} can be answered on page 3`);
        }
        const notes = Object.keys(places).filter(item => /^pg[23]_11List/.test(item));
        assert.equal(notes.length, 26);
        for (const item of notes) assert.deepEqual(places[item].map(([page]) => page), ['page-' + item[2]], item);
        assert.equal(new Set(notes.map(item => fields[item].column.toLowerCase())).size, 26, 'each with a column of its own');
    });

    it('an edit on page 3 changes the finding of page 2, is sent once, and leaves the notes of page 2 alone', {skip: !process.env.BROWSER}, async () => {
        const {page, faults, dialog, close} = await browse('bc-newborn', {saved: {c_surname: 'FAKE-Newborn', ar2_13Comment1: 'FAKE old', pg2_11List1: 'FAKE note 2', pg3_11List1: 'FAKE note 3'}, record: {page: 'page-3'}});
        const sent = [];
        page.on('request', request => { if (request.method() === 'POST') sent.push(request.postData() ?? ''); });
        try {
            const box = (item, visible = true) => page.locator(`#native-form [data-item="${item}"]${visible ? ':visible' : ''}`).first();
            const all = item => page.locator(`#native-form [data-item="${item}"]`).evaluateAll(nodes => nodes.map(node => node.type === 'checkbox' ? node.checked : node.value));
            await box('ar2_13Comment1').fill('FAKE new');
            await box('ar2_9Test1a').check();
            await box('pg3_11List1').fill('FAKE changed');
            await box('pg3_11List1').blur();
            assert.deepEqual([await all('ar2_13Comment1'), await all('ar2_9Test1a')], [['FAKE new', 'FAKE new'], [true, true]]);
            assert.deepEqual([await all('pg2_11List1'), await all('pg3_11List1')], [['FAKE note 2'], ['FAKE changed']]);
            await page.locator('#native-form').getByRole('button', {name: 'Save', exact: true}).locator('visible=true').first().click();
            await dialog().getByRole('button').last().click();
            await page.waitForTimeout(800);
            const saves = sent.filter(body => body.includes('FAKE new'));
            assert.ok(saves.length > 0, JSON.stringify(sent).slice(0, 300));
            const last = saves.at(-1);
            assert.deepEqual(['ar2_13Comment1', 'pg3_11List1', 'pg2_11List1'].map(item => last.split(`"${item}"`).length - 1), [1, 1, 0], last.slice(0, 600));
            assert.deepEqual(faults, []);
        } finally {
            await close();
        }
    });
});
