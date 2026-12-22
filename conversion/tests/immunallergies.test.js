/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Immunization record against formimmunallergy.jsp and FrmImmunAllergyRecord.java. The dates are compared by tests/dates.mjs.
 *
 *   node --test tests/immunallergies.test.js   with FORM_BROWSER=1 also in Chromium
 */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {begin, browse, messages, originalPage, read, shown, untranslated, wrongDates} = require('./visits-form.cjs');

const layout = read('immunallergies', 'layout');
const behaviour = read('immunallergies', 'behaviour');

it('a new record has the names of the chart and nothing else', async () => {
    const answered = form => read('immunallergies', 'form').pages[0].items.map(({id}) => [id, form.text(id)]).filter(([, text]) => text !== null);
    assert.deepEqual(Object.fromEntries(answered(await begin('immunallergies'))), {c_surname: 'FAKE-Moss', c_givenName: 'FAKE-Robin'});
    const long = await begin('immunallergies', {facts: {'patient.lastName': 'FAKE-' + 'x'.repeat(60)}});
    assert.equal(long.text('c_surname').length, 50, 'a name that is longer than its column does not make the form impossible to save');
    assert.deepEqual(long.findings(['save'], 'save'), []);
});

describe('page', () => {
    it('has the words and the boxes of both editions in their order', () => {
        const made = shown(layout.pages[0].items, messages('immunallergies', 'en'));
        for (const edition of ['oscar', 'carlos']) {
            const original = originalPage('formimmunallergy.jsp', edition);
            assert.deepEqual(made.names.filter(name => !['c_surname', 'c_givenName'].includes(name)), original.names.filter(name => !['c_surname', 'c_givenName'].includes(name)));
            // COR-122: the one misspelled caption. "VIEW PAGE:" of OSCAR 19 stands in a program, which this comparison leaves out.
            assert.equal(edition === 'oscar' ? made.words.replace('VIEWPAGE:', '') : made.words, original.words.replace('Exip.', 'Exp.'), edition);
            assert.ok(original.words.includes('Exip.date'), edition);
        }
    });

    it('is there in five languages', () => assert.deepEqual(untranslated('immunallergies', 0, 'formimmunallergy.jsp', 'carlos'), {en: ['form.immunAllergy.expiryDate'], fr: [], es: [], pl: [], 'pt-BR': []},
        'COR-122 changes one English caption; the other languages never had the mistake'));

    it('gives each box a name of its own', () => {
        const names = read('immunallergies', 'form').pages[0].items.map(({text}) => text);
        assert.equal(new Set(names).size, 20, names.join(', '));
    });

    it('asks the two questions of the original before saving', () => {
        const words = messages('immunallergies', 'en'), {save, saveExit} = behaviour.lifecycle.confirmSave;
        assert.deepEqual([words[save.text], words[saveExit.text]], ['Are you sure you want to save this form?', 'Are you sure you wish to save and close this window?']);
    });
});

it('ticks do not clear each other: onCheck stands in the original and nothing calls it', async () => {
    const form = await begin('immunallergies');
    const boxes = read('immunallergies', 'form').pages[0].items.filter(({type}) => type === 'boolean').map(({id}) => id);
    assert.equal(boxes.length, 12);
    for (const box of boxes) await form.type(box, 'true');
    assert.deepEqual(boxes.filter(box => !form.isYes(box)), []);
    assert.equal(behaviour.choices, undefined);
});

describe('in the browser', {skip: !process.env.FORM_BROWSER}, () => {
    const saved = {c_surname: 'FAKE-Moss', c_givenName: 'FAKE-Robin', tradeName: 'FAKE vaccine'};
    for (const [name, options, heading] of [
        ['a new record is no view page', {initial: saved}, 'Immunizations / Allergies (Patient: FAKE-Moss, FAKE-Robin )'],
        ['a saved record is none either', {saved}, 'Immunizations / Allergies (Patient: FAKE-Moss, FAKE-Robin )'],
        ['a record that can only be read says so', {saved, record: {isReadOnly: true}}, 'VIEW PAGE: Immunizations / Allergies (Patient: FAKE-Moss, FAKE-Robin )']
    ]) it(name, async () => {
        const {page, faults, close} = await browse('immunallergies', options);
        try {
            assert.equal((await page.locator('#native-form th').innerText()).replace(/\s+/g, ' ').replace(' ,', ',').trim(), heading);
            assert.equal(await page.getByRole('button', {name: 'Save', exact: true}).count() > 0, !options.record);
            if (process.env.FORM_BROWSER !== '1') await page.screenshot({path: `${process.env.FORM_BROWSER}-immunallergies-${options.record ? 'view' : options.saved ? 'saved' : 'new'}.png`});
            assert.deepEqual(faults, []);
        } finally {
            await close();
        }
    });

    // COR-121. The button of OSCAR 19 also sent the page after printing: a record more, without a question or a look at the dates, and the window was closed. Original CARLOS repaired it.
    it('Print prints and neither saves nor closes', async () => {
        const {page, field, faults, close} = await browse('immunallergies', {initial: saved});
        const posts = [];
        page.on('request', request => { if (request.method() === 'POST') posts.push(request.url()); });
        try {
            await page.evaluate(() => { window.printed = 0; window.print = () => { window.printed++; }; });
            await field('tradeName').fill('FAKE typed and not saved');
            await page.locator('#native-form').getByRole('button', {name: 'Print', exact: true}).click();
            await page.waitForFunction(() => window.printed === 1);
            await page.waitForTimeout(300);
            assert.deepEqual([posts, await field('tradeName').inputValue(), page.isClosed(), faults], [[], 'FAKE typed and not saved', false, []]);
        } finally {
            await close();
        }
    });

    it('a date that does not exist stops a save, as valDate', async () => {
        const found = await wrongDates('immunallergies', ['dateAdmin', 'expiDate'], {initial: saved});
        assert.match(found.dateAdmin, /Date of administration/);
        assert.match(found.expiDate, /Expiry date/);
        assert.doesNotMatch(found.expiDate, /Date of administration/);
    });
});
