/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Letterhead against formConsultant.jsp, FrmConsultantRecord.java and searchRefDoc.jsp.
 *
 *   node --test tests/letterhead.test.js   with FORM_BROWSER=1 also the search and the paper, in Chromium (needs pdftotext)
 */
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {describe, it} = require('node:test');
const {begin, browse, messages, open, read, untranslated} = require('./visits-form.cjs');

const row = (number, firstName, lastName, more = {}) => ({id: '9001', number, firstName, lastName, formattedName: [lastName, firstName].filter(Boolean).join(', '), title: null, address: '3 FAKE Lane\nFAKE-Ville', phone: '555-0300', fax: '555-0301', specialty: 'Cardiology', more: null, ...more});
const BO = row('012345', 'FAKE-Bo', 'FAKE-Beispiel');
const results = rows => ({referring: {state: 'ok', rows}});
const LETTER = ['billingreferral_no', 't_name', 't_address1', 't_phone', 't_fax'];
const of = (form, keys) => keys.map(key => form.text(key));

describe('new letter', () => {
    it('comes from the signed-in practitioner', async () => {
        assert.equal((await begin('letterhead')).text('doc_name'), 'Dr. FAKE-Anna FAKE-Muster');
    });

    it('goes to the referring doctor of the chart, with the address (COR-36) and without the number, as getDocInfo did', async () => {
        const form = await begin('letterhead', {results: results([BO])});
        assert.deepEqual(of(form, LETTER), [null, 'Dr. FAKE-Bo FAKE-Beispiel', '3 FAKE Lane\nFAKE-Ville', '555-0300', '555-0301']);
        const {operations} = read('letterhead', 'behaviour');
        assert.deepEqual(operations.referring.input, {number: {fact: 'patient.familyDoctor.number'}});
        assert.deepEqual([true, false].map(isNew => form.model.value(operations.referring.when, {}) && isNew), [true, false]);
        const saved = await open('letterhead', {saved: {t_name: 'Dr. FAKE'}, facts: {'patient.familyDoctor.number': '012345'}});
        assert.equal(saved.model.value(operations.referring.when, {}), false, 'a saved letter is never looked up');
        const none = await begin('letterhead', {facts: {'patient.familyDoctor.number': null}});
        assert.equal(none.model.value(operations.referring.when, {}), false);
    });

    it('is blank without a referring doctor, an entry or a part of it', async () => {
        for (const given of [{}, results([]), {referring: {state: 'failed', rows: []}}]) assert.deepEqual(of(await begin('letterhead', {results: given}), LETTER), [null, null, null, null, null]);
        assert.deepEqual(of(await begin('letterhead', {results: results([row('7', null, 'FAKE-Solo', {address: null, fax: null})])}), LETTER), [null, 'Dr. FAKE-Solo', null, '555-0300', null]);
    });

    it('says that two entries share the number of the referring doctor, until a name is there', async () => {
        const {when, items} = read('letterhead', 'layout').pages[0].items.find(({classes}) => classes?.includes('notice'));
        const shared = results([{number: '012345', warning: 'sharedNumber'}]);
        const form = await begin('letterhead', {results: shared});
        assert.deepEqual(of(form, LETTER), [null, null, null, null, null]);
        assert.equal(form.model.value(when, {}), true);
        assert.match(form.model.value(items[0].text.value, {}), /012345. Choose the right one with "Search #"/);
        form.type('t_name', 'Dr. FAKE');
        assert.equal(form.model.value(when, {}), false);
        for (const given of [{}, results([]), results([BO])]) assert.equal((await begin('letterhead', {results: given})).model.value(when, {}), false);
    });

    it('joins only the parts that are there (COR-35)', async () => {
        const lines = async facts => of(await begin('letterhead', {facts}), ['p_healthcard', 'p_address2', 'cl_address2']);
        assert.deepEqual(await lines({}), ['1234567890 AB', 'FAKE-Ville, ON A1A 1A1', 'FAKE-Town, ON, B2B 2B2']);
        assert.deepEqual(await lines({'patient.hinVersion': null, 'patient.postal': null, 'clinic.postal': null}), ['1234567890', 'FAKE-Ville, ON', 'FAKE-Town, ON']);
        assert.deepEqual(await lines({'patient.province': null, 'patient.postal': null, 'clinic.province': null}), ['1234567890 AB', 'FAKE-Ville', 'FAKE-Town, B2B 2B2']);
        assert.deepEqual(await lines({'patient.city': null, 'patient.province': null, 'clinic.city': null}), ['1234567890 AB', 'A1A 1A1', 'ON, B2B 2B2']);
        assert.deepEqual(await lines(Object.fromEntries(['patient.hin', 'patient.hinVersion', 'patient.city', 'patient.province', 'patient.postal', 'clinic.city', 'clinic.province', 'clinic.postal'].map(name => [name, null]))), [null, null, null]);
    });

    it('has the other lines of getFormRecord', async () => {
        assert.deepEqual(of(await begin('letterhead'), ['p_name', 'p_address1', 'p_phone', 'p_birthdate', 'consultTime', 'cl_name', 'cl_address1', 'cl_phone', 'cl_fax', 'comments']),
            ['FAKE-Moss, FAKE-Robin', '1 FAKE Street', '555-0100', '1966/03/04', '2026-06-15', 'FAKE Clinic', '2 FAKE Road', '555-0200', '555-0201', null]);
    });
});

describe('Search #', () => {
    const search = async (options, ...replies) => {
        const asked = [];
        const form = await (options.saved ? open : begin)('letterhead', {...options, invoke: (operation, input) => { asked.push([operation, input]); return {rows: options.rows ?? [BO]}; }});
        form.reply(...replies);
        await form.run('findSpecialist');
        return {form, asked};
    };

    it('starts with the name in the box, but not with the "Dr. First Last" that the page writes itself', async () => {
        for (const [name, start] of [['FAKE-Bei', 'FAKE-Bei'], ['Dr. FAKE-Bo FAKE-Beispiel', null], ['', null]]) {
            let shown;
            const {asked} = await search({saved: {t_name: name}}, text => { shown = text; return 'FAKE-Beispiel, FAKE-B'; }, () => undefined);
            assert.equal(shown, start);
            assert.deepEqual(asked, [['specialists', {query: 'FAKE-Beispiel, FAKE-B'}]]);
        }
    });

    for (const saved of [undefined, {t_name: 'Dr. FAKE-Old', t_address1: 'FAKE old', t_phone: '1', t_fax: '2', billingreferral_no: '5', comments: 'FAKE text'}]) it(`fills the five answers of typeInData3 on a ${saved ? 'saved' : 'new'} letter`, async () => {
        let labels;
        const {form} = await search({saved, rows: [BO, row('77', 'FAKE-Cy', 'FAKE-Doe', {address: null, fax: null, specialty: null})]}, 'FAKE', choices => { labels = choices.map(({label}) => label); return choices[0].row; });
        assert.deepEqual(labels, ['FAKE-Beispiel, FAKE-Bo \u00b7 Cardiology \u00b7 555-0300 \u00b7 3 FAKE Lane\nFAKE-Ville \u00b7 012345', 'FAKE-Doe, FAKE-Cy \u00b7 555-0300 \u00b7 77']);
        assert.deepEqual(of(form, LETTER), ['12345', 'Dr. FAKE-Bo FAKE-Beispiel', '3 FAKE Lane\nFAKE-Ville', '555-0300', '555-0301']);
        form.reply('FAKE', choices => choices[1].row);
        await form.run('findSpecialist');
        assert.deepEqual(of(form, LETTER), ['77', 'Dr. FAKE-Cy FAKE-Doe', null, '555-0300', null], 'nothing of the first specialist stays');
        assert.equal(form.text('comments'), saved ? 'FAKE text' : null);
    });

    it('changes nothing when a window is closed or left empty', async () => {
        for (const replies of [[() => undefined], [null], ['FAKE', () => undefined]]) {
            const {form, asked} = await search({saved: {t_name: 'FAKE'}}, ...replies);
            assert.deepEqual(form.changes(), {});
            assert.equal(asked.length, replies.length - 1);
        }
    });
});

describe('page', () => {
    it('keeps the number out of sight and names every line', () => {
        const {controls, pages, styles} = read('letterhead', 'layout');
        assert.deepEqual(controls.billingreferral_no, {control: 'hidden', group: 'details'});
        assert.equal(JSON.stringify(pages).match(/"findSpecialist"/g).length, 1);
        assert.ok(styles.some(({select, set, media}) => select === 'textarea.letter' && set.border === '0' && media === 'print'));
        const names = read('letterhead', 'form').pages[0].items.map(({text}) => text);
        assert.equal(new Set(names).size, names.length);
        assert.deepEqual(Object.keys(read('letterhead', 'behaviour').lifecycle.confirmSave), ['save', 'saveExit']);
    });
});

it('has the words that original CARLOS had in five languages', () => {
    assert.deepEqual(untranslated('letterhead', 0, 'formConsultant.jsp', 'carlos'), {en: [], fr: [], es: [], pl: [], 'pt-BR': []});
    assert.ok(Object.values(messages('letterhead', 'fr')).includes('Num\u00e9ro de carte sant\u00e9 :'));
});

describe('in the browser', {skip: !process.env.FORM_BROWSER}, () => {
    const written = lines => Array.from({length: lines}, (_, index) => `FAKE line ${index + 1} of the letter.`).join('\n');

    it('searches, and the box grows with the letter', async () => {
        const letter = written(90);
        const {page, backend, field, dialog, faults, close} = await browse('letterhead', {saved: {doc_name: 'Dr. FAKE-Anna FAKE-Muster', t_name: 'FAKE-Bei', billingreferral_no: '5', comments: letter}});
        backend.invoked.specialists = {state: 'ok', rows: [{...BO, more: true}, row('77', 'FAKE-Cy', 'FAKE-Doe')], message: null};
        const press = name => dialog().getByRole('button', {name}).click();
        try {
            await page.getByRole('button', {name: 'Search #'}).click();
            assert.equal(await dialog().locator('input').inputValue(), 'FAKE-Bei');
            await press('OK');
            await dialog().getByText('There are more specialists').waitFor();
            await press(/OK|Close/);
            await press(/FAKE-Beispiel/);
            await page.waitForFunction(() => document.querySelector('[data-item="t_name"]').value === 'Dr. FAKE-Bo FAKE-Beispiel');
            assert.equal(await field('t_address1').inputValue(), '3 FAKE Lane\nFAKE-Ville');
            assert.equal(await field('comments').inputValue(), letter);
            assert.ok(await field('comments').evaluate(box => box.scrollHeight <= box.clientHeight + 2), 'the box grows with the letter');
            const out = process.env.FORM_BROWSER;
            if (out !== '1') {
                await page.screenshot({path: out + '-letterhead-screen.png'});
            }
            assert.deepEqual(faults, []);
        } finally {
            await close();
        }
    });

    for (const [lines, sheets] of [[3, 1], [60, 2], [120, 3]]) it(`prints a letter of ${lines} lines on ${sheets} sheets, from the first one on and with every line`, async () => {
        const {page, faults, close} = await browse('letterhead', {saved: {doc_name: 'Dr. FAKE-Anna FAKE-Muster', t_name: 'Dr. FAKE-Bo FAKE-Beispiel', billingreferral_no: '54321', comments: written(lines)}});
        try {
            const out = process.env.FORM_BROWSER;
            const margin = {top: '10mm', bottom: '10mm', left: '10mm', right: '10mm'};
            const paper = await page.pdf({format: 'Letter', margin, ...out !== '1' && {path: `${out}-letterhead-${lines}.pdf`}});
            const read = execFileSync('pdftotext', ['-layout', '-', '-'], {input: paper, encoding: 'utf8'}).split('\f').slice(0, -1);
            assert.equal(read.length, sheets);
            assert.deepEqual([...read.join('\n').matchAll(/FAKE line (\d+) of the letter\./g)].map(([, number]) => +number), Array.from({length: lines}, (_, index) => index + 1));
            assert.match(read[0], /FAKE line 1 of/);
            assert.doesNotMatch(read.join('\n'), /54321|Referral number/, 'the number of the specialist was never on the letter (G26)');
            assert.deepEqual(faults, []);
        } finally {
            await close();
        }
    });
});
