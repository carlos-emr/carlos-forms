/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * The oldest laboratory requisition against formlabreq.jsp and FrmLabReqRecord.java of OSCAR 19.
 *
 *   node --test tests/lab-req.test.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {LOCAL, browse, nodes, open, page, read, wordsOf} = require('./labs-form.cjs');
const {chart, requisition} = require('./requisition.cjs');

const ID = 'lab-req';
const FILE = 'formlabreq.jsp';
const {fresh} = requisition(ID, {
    file: FILE, record: 'FrmLabReqRecord.java', print: 'labReqPrint.txt', unnumbered: 'user', confirms: ['save', 'saveExit'], sexMarks: false, clinicCode: false, birthParts: false, payments: [], strangePresets: 29,
    dates: {formDate: 'Date'},
    cutFields: {patientAddress: 20, patientCity: 20, patientName: 40, patientPC: 7, phoneNumber: 40, provName: 60, clinicAddress: 30, clinicCity: 20, clinicPC: 7, healthNumber: 10, version: 2},
    excepted: {},
    named: [['h', 'Hematology'], ['i', 'Immunology']].map(([key, section]) => [`${key}_otherC`, `${key}_other`,
        `${section}: \u201cFAKE test\u201d is written beside \u201cOther test\u201d, but its box is not ticked. It will not be on the order.`, `${section}: \u201cOther test\u201d is ticked, but no test is named.`])
});

describe(ID + ': paper of the other tests (COR-45)', () => {
    const {sheets, unplaced} = read(ID, 'reports').reports.print;
    const lines = sheets[0].marks.filter(({value}) => JSON.stringify(value ?? null).includes('"otherTest"'));
    it('prints a test that is named and ticked, and says nothing about half a pair, on the additional page either', async () => {
        assert.equal(lines.length, 1);
        for (const [key, section] of [['h', 'Hematology'], ['i', 'Immunology']]) for (const [tick, name] of [['true', 'FAKE test'], ['false', 'FAKE test'], [null, 'FAKE test'], ['true', null]]) {
            const form = await open(ID, {saved: {otherTest: 'FAKE first', [key + '_otherC']: tick, [key + '_other']: name}, facts: chart()});
            const isOrdered = tick === 'true' && name !== null;
            assert.equal(form.model.value(lines[0].value, {}), 'FAKE first' + (isOrdered ? `\n${section} \u2013 FAKE test` : ''), `${key} ${tick} ${name}`);
            const leftOut = item => unplaced.some(rule => rule.item === item && rule.print === 'omit' && (rule.when === undefined || form.model.holds(rule.when, {})));
            assert.ok(leftOut(key + '_otherC'), `${key} ${tick} ${name}: the box`);
            if (name !== null) assert.equal(leftOut(key + '_other'), !isOrdered, `${key} ${tick} ${name}: the name`);
        }
        const saved = {otherTest: 'FAKE first\nFAKE second', h_otherC: 'true', h_other: 'FAKE blood', i_otherC: 'true', i_other: 'FAKE serum'};
        const form = await open(ID, {saved, facts: chart()});
        assert.equal(form.model.value(lines[0].value, {}), 'FAKE first\nFAKE second\nHematology \u2013 FAKE blood\nImmunology \u2013 FAKE serum');
        assert.deepEqual([Object.keys(saved).map(item => form.isYes(item) || form.text(item)), form.model.patch().set], [['FAKE first\nFAKE second', true, 'FAKE blood', true, 'FAKE serum'], {}], 'the order itself is as before');
        assert.doesNotMatch(fs.readFileSync(path.join(LOCAL.originalPages[1], '../../resources/oscar/form/prop/labReqPrint.txt'), 'utf8'), /[hi]_other/, 'the original printed none of the four');
    });
});

describe(ID + ': header (lab-req-3, lab-req-4, lab-req-5)', () => {
    const today = form => [...nodes(form.data.layout, ({kind, value}) => kind === 'value' && /"clinic\./.test(JSON.stringify(value)))].map(({node}) => wordsOf(form, node));
    it('names the clinic of today only on a new order', async () => {
        assert.deepEqual(today(await fresh()), ['FAKE Clinic', ' ,ON']);
        assert.deepEqual(today(await open(ID, {saved: {clinicCity: 'FAKE Oldtown'}, facts: chart()})), ['', '']);
    });
    it('always has the caption of the family physician', async () => {
        const caption = form => { const [{node}] = nodes(form.data.layout, ({kind, value}) => kind === 'value' && JSON.stringify(value).includes('"1022"')); return wordsOf(form, node); };
        assert.equal(caption(await fresh()), 'Family Physician:');
        assert.equal(caption(await fresh({facts: {'site.setting.clinic_no': '1022'}})), 'Physician:');
        assert.equal((await fresh({facts: {'mrp.formattedName': 'FAKE-Family, Max'}})).text('provName'), 'FAKE-Family, Max');
        assert.match(page(FILE), /Family Physician:/);
    });
    it('has the province of the address, no signature date in advance and the corrected name of a test', async () => {
        const form = await fresh({facts: {'patient.hinType': 'QC'}});
        assert.deepEqual([form.text('province'), form.text('formDate')], ['ON', null]);
        const {controls, pages} = read(ID, 'layout');
        assert.equal(controls.h_wcbCount.label, 'W.B.C. count');
        assert.match(JSON.stringify(pages), /W\.B\.C\. count/);
        assert.doesNotMatch(JSON.stringify(pages), /W\.C\.B\. count/);
    });
});

if (process.env.LABS_BROWSER) describe(ID + ' in Chromium: Print Pdf with half a named test (COR-45)', () => {
    const saved = {patientName: 'FAKE-Moss, FAKE-Robin', h_other: 'FAKE test', h_otherC: 'false', i_otherC: 'true'};
    const printed = async (options, work) => {
        const {page: shown, dialog, faults, close} = await browse(ID, {facts: chart(), saved, ...options});
        const sent = [];
        shown.on('request', request => { if (request.method() === 'POST') sent.push(new URL(request.url()).pathname.split('/').pop()); });
        try {
            await shown.getByRole('button', {name: 'Print Pdf'}).first().click();
            await work({shown, dialog, sent});
            assert.deepEqual(faults, []);
        } finally { await close(); }
    };
    const report = shown => shown.waitForRequest(request => new URL(request.url()).pathname.endsWith('/nativeReport'), {timeout: 10000});
    it('asks once for both, prints nothing after Cancel and prints after Print anyway', () => printed({}, async ({shown, dialog, sent}) => {
        const text = await dialog().innerText();
        assert.match(text, /Hematology: \u201cFAKE test\u201d is written beside \u201cOther test\u201d, but its box is not ticked\. It will not be on the order\./);
        assert.match(text, /Immunology: \u201cOther test\u201d is ticked, but no test is named\./);
        await dialog().getByRole('button', {name: 'Cancel'}).click();
        await shown.waitForFunction(() => !document.querySelector('dialog.nf-dialog[open]'));
        assert.deepEqual(sent, []);
        await shown.getByRole('button', {name: 'Print Pdf'}).first().click();
        await Promise.all([report(shown), dialog().getByRole('button', {name: 'Print anyway'}).click()]);
        assert.deepEqual(sent, ['nativeReport']);
    }));
    it('prints a record that can only be read without a question', () => printed({change: made => { made.editor.token = null; }}, async ({shown, sent}) => {
        if (!sent.length) await report(shown);
        assert.deepEqual(sent, ['nativeReport']);
    }));
});
