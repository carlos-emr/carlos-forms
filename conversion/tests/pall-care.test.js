/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Palliative care flowsheet against formpalliativecare.jsp of OSCAR 19 and of original CARLOS.
 *
 *   node --test tests/pall-care.test.js          FORMS=<directory> tests other packages, BROWSER=1 opens the page as well
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {before, describe, it} = require('node:test');
const {names} = require('./original-page.cjs');
const {ROOTS, enter, pair, printWithWrongDate, typed} = require('./study-form.cjs');
const {LOCAL, begin, browse, directory, open, read} = require('./visits-form.cjs');

const ID = 'pall-care', FILE = 'formpalliativecare.jsp';
const {drawn, draw, page} = pair(ID, FILE, {});
const DATES = ['date1', 'date2', 'date3', 'date4'];
const plain = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

before(draw);

/** Captions of the original that open a page of the clinic's reference: {caption: end of the address}. */
const captions = edition => Object.fromEntries([...fs.readFileSync(path.join(LOCAL.originalPages[ROOTS[edition]], FILE), 'utf8')
    .matchAll(/href="javascript: popupPage\('<(?:%=resource%|carlos:encode value='<%= StringUtils\.noNull\(resource\) %>' context="javaScriptAttribute"\/)>(\w+)'\);">([^<]*)<\/a>/g)].map(([, topic, words]) => [words.replace(/\s+/g, ' ').trim(), topic]));

/** The same captions of the package with their commands. */
function links() {
    const found = {}, visit = node => { if (node?.classes?.includes('ref-link')) found[node.items.join('')] = node; (node?.items ?? []).forEach(visit); };
    read(ID, 'layout').pages.forEach(visit);
    return found;
}

it('names each box by the words before it and the number of its date', () => {
    const given = names(process.env.FORMS ? path.join(process.env.FORMS, ID) : directory(ID)), wrong = [];
    for (const edition of ['oscar', 'carlos']) {
        let title = '';
        for (const {name, type, before: words} of drawn[edition]) {
            if (!name || !['text', 'textarea'].includes(type)) continue;
            if (words) title = name.startsWith('date') ? 'DATE' : words.replace('Pruritis', 'Pruritus');
            const expected = name === 'diagnosis' ? title : `${title} ${name.at(-1)}`;
            if (!` ${plain(given.get(name).name)}`.endsWith(` ${plain(expected)}`) && !(name.startsWith('date') && plain(given.get(name).name) === `date yyyy mm dd ${name.at(-1)}`)) wrong.push(`${edition} ${name}: "${given.get(name).name}" instead of "${expected}"`);
        }
    }
    assert.deepEqual(wrong, []);
    assert.equal(new Set([...given.values()].map(({name}) => name)).size, given.size);
});

describe('references', () => {
    it('open the pages that the original opened, below the address of the clinic', () => {
        const {links: targets, commands} = read(ID, 'behaviour'), shown = links();
        for (const edition of ['oscar', 'carlos']) {
            const expected = captions(edition);
            assert.equal(Object.keys(expected).length, 7);
            assert.deepEqual(Object.keys(shown).sort(), Object.keys(expected).sort());
            // resource = getResource() + "PalliativeCare/"
            assert.match(fs.readFileSync(path.join(LOCAL.originalPages[ROOTS[edition]], FILE), 'utf8'), /resource = resource \+ "PalliativeCare\/"/);
            const opened = page(edition);
            for (const [caption, topic] of Object.entries(expected)) {
                const {steps, readOnly} = commands[shown[caption].command];
                assert.equal(readOnly, true, 'a saved visit that is only read has its references too');
                assert.equal(steps.length, 1);
                const {to, with: given, width, height} = targets[steps[0].link];
                assert.deepEqual([to, given], ['reference', {name: 'clinical-resources', topic: `PalliativeCare/${topic}`}]);
                opened.said.opened.length = 0;
                opened.call(`popupPage('https://reference.invalid/PalliativeCare/${topic}')`);
                const [{url, look}] = opened.said.opened;
                assert.equal(url, `https://reference.invalid/${given.topic}`);
                assert.match(look, new RegExp(`^height=${height},width=${width},`));
            }
        }
    });
});

describe('saving', () => {
    it('is asked about in the words of the original, and a wrong date is refused before, also at Print', async () => {
        const words = read(ID, 'locale/en').messages, {confirmSave} = read(ID, 'behaviour').lifecycle;
        for (const edition of ['oscar', 'carlos']) {
            for (const [button, call] of [['save', 'onSave()'], ['saveExit', 'onSaveExit()'], ['print', 'onPrint()']]) {
                const first = page(edition);
                assert.equal(first.call(call), true);
                assert.deepEqual([first.said.asked, first.said.printed], confirmSave[button] ? [[words[confirmSave[button].text]], 0] : [[], 1], `${edition} ${button}`);
                for (const date of DATES) {
                    const wrong = page(edition, undefined, {[date]: '2026/02/31'});
                    assert.equal(wrong.call(call), false);
                    assert.deepEqual([wrong.said.asked, wrong.said.alerted, wrong.said.printed], [[], [`Invalid day in field ${date}`], 0]);
                }
            }
        }
        for (const date of DATES) {
            const made = await open(ID);
            await enter(made, date, '2026/02/31');
            for (const event of ['save', 'print']) assert.deepEqual(made.findings([event]), [{id: 'invalid', severity: 'error', items: [date]}]);
        }
    });

    it('takes the dates that the original took', async () => {
        const made = await open(ID);
        for (const [text, stored] of [['', null], ['2026/02/28', '2026-02-28'], ['2024/02/29', '2024-02-29'], ['1900/01/01', '1900-01-01'], ['3100/12/31', '3100-12-31'], ['2025/02/29'], ['2026/13/01'], ['1899/12/31'], ['3101/01/01'], ['26/01/01'], ['today']]) {
            for (const edition of ['oscar', 'carlos']) assert.equal(page(edition, undefined, {date1: text}).call('onSave()'), stored !== undefined, `${edition} ${text}`);
            const {text: given, problem} = await typed(made, 'date1', text);
            assert.equal(problem === undefined, stored !== undefined, `${text}: ${given} ${problem}`);
            if (stored) assert.equal(given, stored);
        }
    });

    it('has no other rule, and no limit that is shorter than what CARLOS can keep', () => {
        const {checks, choices, calculations, dependencies} = read(ID, 'behaviour');
        assert.deepEqual([checks, choices, calculations, dependencies], Array(4).fill(undefined));
        for (const {items} of read(ID, 'form').pages) for (const {id, maxLength} of items) assert.equal(maxLength, undefined, id);
    });
});

it('starts with the name of the chart', async () => assert.equal((await begin(ID)).text('pName'), 'FAKE-Moss, FAKE-Robin'));

describe('page', {skip: !process.env.BROWSER && 'BROWSER=1 opens the page in Chromium'}, () => {
    it('opens a reference by mouse and by key, and shows plain words when the clinic has none', {timeout: 120000}, async () => {
        const address = topic => `http://carlos.invalid/FAKE-reference/PalliativeCare/${topic}`;
        // The server puts the addresses into the page data. "gi" has none, as in a clinic without the property.
        const change = made => { made.links = Object.fromEntries(Object.entries(read(ID, 'behaviour').links).filter(([topic]) => topic !== 'gi').map(([topic, {width, height}]) => [topic, {url: address(topic), width, height}])); };
        const {page: tab, context, dialog, faults, close} = await browse(ID, {change});
        try {
            const caption = words => tab.locator('#native-form').getByRole('button', {name: words, exact: true});
            for (const [words, topic, press] of [['PAIN', 'pain', link => link.click()], ['Other Issues / FU Plan', 'other', link => link.press('Enter')], ['SKIN:', 'skin', link => link.press('Space')]]) {
                const [popup] = await Promise.all([context.waitForEvent('page'), press(caption(words))]);
                assert.equal(popup.url() === 'about:blank' ? (await popup.waitForURL(/PalliativeCare/), popup.url()) : popup.url(), address(topic));
                await popup.close();
            }
            assert.equal(await caption('GI:').count(), 0);
            const plain = tab.locator('#native-form').getByText('GI:', {exact: true});
            assert.equal(await plain.getAttribute('tabindex'), null);
            await plain.click();
            assert.equal(await dialog().count(), 0);
            assert.equal(context.pages().length, 1);
            assert.deepEqual(faults, []);
        } finally { await close(); }
    });

    it('names a date that does not exist before Print; the original refused, CARLOS lets the clinician print it as it is', {timeout: 120000}, async () => {
        const {asked, ...rest} = await printWithWrongDate(ID, 'date1', '2026/02/30');
        assert.match(asked, /have to be corrected before the form can be saved\. You can print the form as it is\./);
        assert.deepEqual(rest, {printed: [0, 1], posts: [], shown: '2026/02/30', faults: []});
    });
});
