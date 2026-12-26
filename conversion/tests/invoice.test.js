/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Personal invoice against formInvoice.jsp, FrmInvoiceRecord.java and invoice.txt.
 *
 *   node --test tests/invoice.test.js   with FORM_BROWSER=1 also in Chromium
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {describe, it} = require('node:test');
const {CHART, LOCAL, begin, browse, open, originalPage, originalScript, read, shown} = require('./visits-form.cjs');

const layout = read('invoice', 'layout');

describe('new invoice', () => {
    /** getFormRecord and lines 40 to 44 of the page, with "" for a missing value as Misc.getString. */
    const original = facts => {
        const of = name => ({...CHART, ...facts})[name] ?? '';
        const temp = `${of('provider.lastName')},${of('provider.firstName')}`.split(',');
        return {
            patientName: of('patient.firstName') + ' ' + of('patient.lastName'), patientSex: of('patient.sex'), dateOfBirth: of('patient.birthDate').replaceAll('-', '/'), c_address: of('patient.address'),
            c_address2: of('patient.city') + ',' + of('patient.province') + '   ' + of('patient.postal'), c_phn: of('patient.hin') + of('patient.hinVersion') + '(' + of('patient.hinType') + ')',
            c_phone: of('patient.phone') + '  ' + of('patient.phoneWork'), date_invoice: '2026-06-15', date_signature: '2026-06-15', signature: temp[1] + ' ' + temp[0],
            invoiceTo: '', invoiceRef: '', date_service: '', serviceType: '', amountBilled: '', comments: ''};
    };
    for (const [name, facts] of Object.entries({
        'a full chart': {}, 'a province in small letters': {'patient.province': 'on'}, 'no health number': {'patient.hin': null, 'patient.hinVersion': null, 'patient.hinType': null},
        'no address': {'patient.address': null, 'patient.city': null, 'patient.province': null, 'patient.postal': null}, 'one telephone': {'patient.phoneWork': null}, 'accents and quotation marks': {'patient.lastName': 'FAKE-"Élan"', 'provider.firstName': "FAKE-O'Né"}
    })) it('has what getFormRecord filled in: ' + name, async () => {
        const form = await begin('invoice', {facts});
        const wanted = original(facts);
        assert.deepEqual(Object.fromEntries(Object.keys(wanted).map(item => [item, form.text(item) ?? ''])), wanted);
    });

    it('is the only one that is filled in: a saved blank signature stays blank', async () => {
        const saved = await open('invoice', {saved: {signature: '', invoiceTo: 'FAKE Payer'}, facts: CHART});
        assert.deepEqual(['signature', 'patientName', 'date_invoice'].map(item => saved.text(item) ?? ''), ['', '', '']);
    });
});

describe('page', () => {
    it('has the words and the boxes of the original in their order', () => {
        const [made, original] = [shown(layout.pages[0].items), originalPage('formInvoice.jsp', 'oscar')];
        assert.deepEqual(made.names, original.names);
        assert.equal(made.words, original.words);
    });

    it('starts in "To", as setfocus()', () => {
        assert.match(originalScript('formInvoice.jsp', ['setfocus']), /document\.forms\[0\]\.invoiceTo\.focus/);
        assert.equal(read('invoice', 'behaviour').lifecycle.initialFocus, 'invoiceTo');
    });

    it('gives each box a name of its own', () => {
        const names = read('invoice', 'form').pages[0].items.map(({text}) => text);
        assert.equal(new Set(names).size, 16, names.join(', '));
    });

    it('opens a saved invoice only for the provider who saved it', () => {
        assert.deepEqual(read('invoice', 'registration').access, {authorOnly: true});
        assert.deepEqual(read('invoice', 'storage').record.author, {column: 'provider_no', set: 'revision'});
    });
});

describe('amount', () => {
    it('is any text of 10 characters: the check of the original never ran', async () => {
        // onChange called checkTypeIn() without the box, and checkAllDates looks at names with "age_" only.
        const source = originalScript('formInvoice.jsp', ['isNumber', 'checkTypeIn', 'checkAllDates']);
        const said = [];
        const page = vm.createContext({alert: text => said.push(text), document: {forms: [{elements: ['invoiceTo', 'amountBilled'].map(name => ({name, value: 'waived', focus() {}}))}]}});
        vm.runInContext(source, page);
        assert.throws(() => vm.runInContext('checkTypeIn()', page), {name: 'TypeError'});
        assert.equal(vm.runInContext('checkAllDates()', page), true);
        assert.deepEqual(said, []);
        for (const text of ['waived', '1,200.00', '45.00 +tax', '0', '45', '-5.00', '12.345']) {
            const form = await begin('invoice');
            await form.type('amountBilled', text);
            assert.equal(form.text('amountBilled'), text);
            assert.deepEqual(form.findings(['save'], 'save'), [], text);
        }
        const {type, maxLength} = read('invoice', 'form').pages[0].items.find(({id}) => id === 'amountBilled');
        assert.deepEqual([type, maxLength], ['string', 10]);
    });
});

describe('paper', () => {
    const {reports: {print}} = read('invoice', 'reports');
    const lines = fs.readFileSync(path.join(LOCAL.originalPages[1], '../../resources/oscar/form/prop/invoice.txt'), 'utf8').split(/\r?\n/).filter(line => line.trim())
        .map(line => /^(\w+)\s*:\s*(.*)$/.exec(line)).map(([, name, rest]) => [name, rest.replaceAll('\\:', ':').split(',').map(part => part.trim())]);

    it('has every entry of invoice.txt at its place', () => {
        const wanted = lines.map(([name, [, x, y, , , , text]]) => [name.startsWith('__') ? text : name, +x, name === 'comments' ? null : +y]);
        assert.deepEqual(print.sheets[0].marks.map(({kind, text, value, x, y}) => [kind === 'caption' ? text : value.item, x, value?.item === 'comments' ? null : y]), wanted);
    });

    it('shows what is on the screen and saves nothing', () => {
        assert.equal(print.shows, 'current');
        assert.deepEqual(read('invoice', 'behaviour').commands.printForm, {readOnly: true, steps: [{do: 'print', report: 'print', save: 'never'}]});
        for (const item of ['date_invoice', 'date_service', 'date_signature']) assert.deepEqual([layout.controls[item].date.order, layout.controls[item].date.separator], ['year-first', '/']);
    });
});

describe('in the browser', {skip: !process.env.FORM_BROWSER}, () => {
    it('types into "To" at once, asks before saving and keeps the invoice when the answer is no', async () => {
        const form = await begin('invoice');
        const initial = Object.fromEntries(['patientName', 'c_address', 'c_address2', 'signature', 'c_phn', 'dateOfBirth', 'patientSex'].map(item => [item, form.text(item)]));
        const {page, field, dialog, faults, close} = await browse('invoice', {initial: {...initial, date_invoice: '2026-06-15', date_signature: '2026-06-15'}});
        const posts = [];
        page.on('request', request => { if (request.method() === 'POST') posts.push(new URL(request.url()).pathname); });
        try {
            await page.waitForFunction(() => document.activeElement?.closest('[data-item]')?.dataset.item === 'invoiceTo');
            await page.keyboard.type('FAKE Payer');
            assert.equal(await field('invoiceTo').inputValue(), 'FAKE Payer');
            await field('amountBilled').fill('waived');
            if (process.env.FORM_BROWSER !== '1') await page.screenshot({path: process.env.FORM_BROWSER + '-invoice.png', fullPage: true});
            await page.locator('#native-form').getByRole('button', {name: 'Save', exact: true}).first().click();
            await dialog().getByText('Are you sure you want to save this form?').waitFor();
            await dialog().getByRole('button', {name: 'Cancel'}).click();
            assert.deepEqual(posts.filter(name => /save/i.test(name)), []);
            assert.equal(await field('amountBilled').inputValue(), 'waived');
            assert.deepEqual(faults, []);
        } finally {
            await close();
        }
    });
});
