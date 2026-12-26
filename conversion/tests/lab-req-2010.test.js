/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Laboratory requisition 2010 against formlabreq10.jsp and FrmLabReq10Record.java of OSCAR 19.
 *
 *   node --test tests/lab-req-2010.test.js          with LABS_BROWSER=1 also the dialogs and the page, in Chromium
 */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {browse, notices, open, originalPage, page, rows, runWith, wordsOf, nodes} = require('./labs-form.cjs');
const {CLINIC, LONG, chart, cites, requisition} = require('./requisition.cjs');

const ID = 'lab-req-2010';
const FILE = 'formlabreq10.jsp';
const {behaviour, fresh} = requisition(ID, {
    file: FILE, record: 'FrmLabReq10Record.java', print: 'labReqPrintEncounterForm2010.txt', payments: ['psa', 'vitd'], unnumbered: 'blank', confirms: ['saveExit'],
    dates: {b_dateSigned: 'Signature Date', o_specimenCollectionDate: 'Specimen Collection Date'},
    cutFields: {patientAddress: 60, patientCity: 40, patientFirstName: 40, patientLastName: 40, patientName: 40, patientPC: 10, phoneNumber: 40, provName: 60, clinicName: 60, clinicAddress: 100, clinicCity: 40, clinicPC: 10,
        healthNumber: 20, version: 6},
    // Everything else is the same as on the page, which took the last of two entries, "urine, micro", and ordered one culture on two lines.
    excepted: {
        AHEf: [{}, ['The preset “AHEf” has the entry “pap” for “Chlamydia”, which is not a tick. The box was not ticked. Tick it if you want to order it.']],
        Fatigue: [{o_otherTests1: ''}, ['The preset “Fatigue” has different entries for “Other Tests, line 1”: urine, routine / urine, micro. None of them was filled in. Enter what you want to order.']],
        Ibs: [{o_otherTests2: ''}, []]
    }
});

const LETTERHEADS = [
    {code: '-1', kind: 'clinic', name: 'FAKE Clinic', address: '2 FAKE Road', city: 'FAKE City', province: 'ON', postal: 'K1K 1K1'},
    {code: '101', kind: 'provider', name: 'Dr. Ada FAKE-Doc', address: '3 FAKE Lane', city: 'FAKE Village', province: 'QC', postal: 'J1J 1J1'},
    {code: '102', kind: 'provider', name: 'Dr. Bo FAKE-Doc', address: '4 FAKE Lane', city: '', province: '', postal: ''},
    {code: '103', kind: 'provider', name: 'Dr. Cy FAKE-Doc', address: LONG, city: LONG.slice(0, 60), province: 'ON', postal: 'K2K 2K2'},
    {code: 'prog_7', kind: 'program', name: 'FAKE Program', address: '5 FAKE Hall', city: '', province: '', postal: ''}
].map(row => Object.fromEntries(Object.entries(row).map(([name, value]) => [name, value || null])));

/** switchProvider of the page with these letterheads: what stands in the boxes that are saved, and what the page shows. */
function switched(code) {
    const boxes = {};
    const jquery = selector => ({val: value => { boxes[selector.replace(/.*name='(\w+)'.*/, '$1')] = value; }, html: value => { boxes[selector] = value; }});
    const clinic = LETTERHEADS[0];
    const fill = text => text.replace(/<%=\s*clinic\.getClinicCity\(\) \+ " " \+ clinic\.getClinicProvince\(\)\s*%>/g, `${clinic.city} ${clinic.province}`).replace(/<%=\s*clinic\.getClinic(\w+)\(\)\s*%>/g, (_, name) => clinic[name.toLowerCase()]);
    const providerData = Object.fromEntries(LETTERHEADS.slice(1).map(({code: key, ...row}) => [key.startsWith('prog_') ? key : 'prov_' + key, Object.fromEntries(Object.entries(row).map(([name, value]) => [name, value ?? '']))]));
    originalPage(FILE, ['switchProvider'], {}, {replace: fill, globals: {$: jquery, providerData}}).run.switchProvider(code);
    return boxes;
}

describe(ID + ': letterhead (2010-2, COR-54, COR-02)', () => {
    const letterheads = rows(...LETTERHEADS);
    it('puts the address of the choice into the order', async () => {
        const widths = {clinicName: 60, clinicAddress: 100, clinicCity: 40, clinicPC: 10};
        for (const {code} of LETTERHEADS) {
            const form = await fresh({results: {letterheads}});
            const labels = await runWith(form, 'chooseLetterhead', row => row.code === code);
            assert.deepEqual(labels, LETTERHEADS.map(({name}) => name));
            const then = switched(code);
            // COR-54: the page showed city and province with a blank between them and saved them without one. What it showed is right.
            if (code === '101') assert.deepEqual([then.clinicCity, then['#clinicCity']], ['FAKE VillageQC', 'FAKE Village QC']);
            for (const [item, width] of Object.entries(widths)) assert.equal(form.text(item) ?? '', then['#' + item].trim().slice(0, width), `${code}: ${item}`);
            assert.equal(form.text('letterhead'), code);
            assert.deepEqual(form.findings(['change', 'save'], 'save'), []);
        }
    });
    it('starts with the clinic', async () => {
        const form = await fresh({results: {letterheads}});
        const then = switched('-1');
        assert.equal(form.text('letterhead'), '-1');
        for (const item of ['clinicName', 'clinicAddress', 'clinicCity', 'clinicPC']) assert.equal(form.text(item), then[item], item);
        assert.equal(CLINIC['clinic.city'], LETTERHEADS[0].city);
    });
    it('a saved order says whose letterhead it has and changes only when the clinician chooses', async () => {
        const saved = {letterhead: '101', clinicName: '', clinicAddress: '1 FAKE Former Lane', clinicCity: 'FAKE VillageQC', clinicPC: 'J0J 0J0'};
        const words = async more => {
            const form = await open(ID, {saved: {...saved, ...more}, facts: chart(), results: {letterheads}});
            assert.deepEqual(form.changes(), {});
            const [{node}] = nodes(form.data.layout, ({items}) => items?.[0] === 'Letterhead: ');
            return wordsOf(form, node).trim();
        };
        assert.equal(await words({}), 'Letterhead: Dr. Ada FAKE-Doc');
        assert.equal(await words({letterhead: '999'}), 'Letterhead: 999');
        assert.equal(await words({letterhead: '-1', clinicName: 'FAKE Former Clinic'}), 'Letterhead: FAKE Former Clinic');
    });
});

describe(ID + ': chart number (2007-3, 2010-3)', () => {
    const shown = form => { const [{node}] = nodes(form.data.layout, ({kind, value}) => kind === 'value' && /patient\.chartNo.*patientChartNo/.test(JSON.stringify(value))); return wordsOf(form, node); };
    it('is stored with its caption only where the site prints it, and always shown', async () => {
        for (const [setting, number, stored] of [['true', '4711', 'Chart No.:4711'], ['false', '4711', null], [null, '4711', null], ['true', null, null]]) {
            const form = await fresh({facts: {'site.setting.lab_req_include_chartno': setting, 'patient.chartNo': number}});
            assert.equal(form.text('patientChartNo'), stored, String([setting, number]));
            assert.equal(shown(form), number ?? '');
        }
        assert.match(page(FILE), /lab_req_include_chartno/);
    });
    it('a saved order shows its own number once, without a second caption', async () => {
        cites('FrmLabReq10Record.java', 'chartNo = chartNo.substring(beginIdx + chartNoLbl.length())');
        for (const [stored, words] of [['Chart No.:123', '123'], ['123', '123'], ['', ''], [null, '']])
            assert.equal(shown(await open(ID, {saved: {patientChartNo: stored}, facts: chart()})), words, String(stored));
    });
});

describe(ID + ': payment of PSA (2010-4)', () => {
    const asks = form => form.findings(['print']).map(({id, severity}) => id + ' ' + severity);
    it('asks before a print when PSA is ordered without a declaration', async () => {
        for (const [ticked, expected] of [[[], []], [['psa_total'], ['psa-payment confirm']], [['psa_free'], ['psa-payment confirm']], [['psa_total', 'psa_insured'], []], [['psa_free', 'psa_uninsured'], []],
            [['psa_insured'], []], [['psa_total', 'psa_free', 'psa_insured', 'psa_uninsured'], []]]) {
            const form = await fresh();
            for (const item of ticked) await form.type(item, 'true');
            assert.deepEqual(asks(form), expected, ticked.join());
            assert.deepEqual(form.findings(['change', 'save'], 'save'), []);
            const said = notices(form);
            assert.equal(said.some(text => text.startsWith('Choose one: PSA')), expected.length > 0, ticked.join());
            assert.equal(said.some(text => text.startsWith('Choose only one')), ticked.length === 4, ticked.join());
        }
    });
    it('asks for a saved order too', async () => assert.deepEqual(asks(await open(ID, {saved: {psa_total: 'true'}, facts: chart()})), ['psa-payment confirm']));
});

describe(ID + ': defaults', () => {
    it('signs today and names the practitioner of the patient', async () => {
        const form = await fresh();
        assert.equal(form.text('b_dateSigned'), '2026-06-15');
        assert.equal(form.text('provName'), null);
        assert.equal((await fresh({facts: {'mrp.formattedName': 'FAKE-Family, Max'}})).text('provName'), 'MRP: FAKE-Family, Max');
        assert.equal(behaviour.format, 1);
    });
});

if (process.env.LABS_BROWSER) describe(ID + ' in Chromium', () => {
    const at = async (options, work) => {
        const opened = await browse(ID, options);
        try { await work(opened); assert.deepEqual(opened.faults, []); } finally { await opened.close(); }
    };
    it('changes the letterhead by its button', async () => {
        const {initial} = await fresh();
        await at({initial, facts: chart(), results: {letterheads: rows(...LETTERHEADS)}}, async ({page: shown, dialog}) => {
            await shown.getByRole('button', {name: 'Change letterhead'}).first().click();
            await dialog().getByRole('button', {name: 'Dr. Ada FAKE-Doc'}).click();
            await shown.waitForFunction(() => document.querySelector('#native-form').textContent.includes('Letterhead: Dr. Ada FAKE-Doc'));
            const text = await shown.locator('#native-form').innerText();
            assert.match(text, /3 FAKE Lane/);
            assert.match(text, /FAKE Village QC/);
            assert.doesNotMatch(text, /2 FAKE Road/);
        });
    });
    it('shows the notices of a preset', async () => {
        const preset = {state: 'ok', message: null, rows: [{question: 'o_otherTests1', issue: 'conflict', values: ['urine, routine', 'urine, micro']}]};
        const form = await fresh({preset: [], parameters: {labType: 'Fatigue'}});
        await at({initial: form.initial, facts: chart(), parameters: {labType: 'Fatigue'}, results: {preset, letterheads: rows(...LETTERHEADS)}}, async ({page: shown}) => {
            if (process.env.LABS_PICTURE) await shown.screenshot({path: process.env.LABS_PICTURE, fullPage: true});
            assert.match(await shown.locator('#native-form').innerText(), /has different entries for “Other Tests, line 1”: urine, routine \/ urine, micro\. None of them was filled in/);
        });
    });
});
