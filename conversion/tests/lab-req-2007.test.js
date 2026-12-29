/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Laboratory requisition 2007 against formlabreq07.jsp and FrmLabReq07Record.java of OSCAR 19.
 *
 *   node --test tests/lab-req-2007.test.js
 */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {nodes, notices, open, page, read, wordsOf} = require('./labs-form.cjs');
const {chart, cites, requisition} = require('./requisition.cjs');

const ID = 'lab-req-2007';
const FILE = 'formlabreq07.jsp';
const {fresh} = requisition(ID, {
    file: FILE, record: 'FrmLabReq07Record.java', print: 'labReqPrint07.txt', unnumbered: 'user', confirms: ['saveExit'], sexMarks: false,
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
const value = (form, contains) => { const [{node}] = nodes(form.data.layout, ({kind, value: given}) => kind === 'value' && contains.test(JSON.stringify(given))); return wordsOf(form, node); };

describe(ID + ': header', () => {
    it('has the type of the health card in the column "province" (COR-32)', async () => {
        for (const [type, stored] of [['ON', 'ON'], ['BC', 'BC'], ['QC', 'QC'], [null, null]]) assert.equal((await fresh({facts: {'patient.hinType': type}})).text('province'), stored);
        cites('FrmLabReq07Record.java', 'props.setProperty("hcType"');
    });
    it('names the clinic of today only on a new order (lab-req-3)', async () => {
        const shown = form => value(form, /"clinic\.province"/);
        assert.equal(shown(await fresh()), ',ON');
        assert.equal(shown(await open(ID, {saved: {clinicCity: 'FAKE Oldtown'}, facts: chart()})), '');
    });
    it('shows the practitioner of the patient only where the site does not override it', async () => {
        const [{node}] = nodes(read(ID, 'layout'), ({kind, item}) => kind === 'mirror' && item === 'provName');
        for (const [setting, isShown] of [['true', false], [null, false], ['false', true]]) {
            const form = await fresh({facts: {'site.setting.lab_req_override': setting, 'mrp.formattedName': 'FAKE-Family, Max'}});
            assert.equal(form.text('provName'), 'FAKE-Family, Max');
            assert.equal(form.model.holds(node.when), isShown, String(setting));
        }
        assert.match(page(FILE), /getProperty\("lab_req_override",\s*"true"\)/);
    });
    it('calls that practitioner "Physician:" for clinic numbers that start with 1022', async () => {
        for (const [number, words] of [['1022', 'Physician:'], ['10221', 'Physician:'], ['2022', 'Family Physician:'], [null, 'Family Physician:']])
            assert.equal(value(await fresh({facts: {'site.setting.clinic_no': number, 'site.setting.lab_req_override': 'false'}}), /"1022"/), words, String(number));
        assert.match(page(FILE), /startsWith\("1022"\)/);
    });
});

describe(ID + ': chart number (2007-3, 2010-3)', () => {
    const shown = form => value(form, /patient\.chartNo.*patientChartNo/);
    it('is stored with its caption only where the site prints it, and always shown', async () => {
        for (const [setting, number, stored] of [['true', '4711', 'Chart No.:4711'], ['false', '4711', null], [null, '4711', null], ['true', null, null]]) {
            const form = await fresh({facts: {'site.setting.lab_req_include_chartno': setting, 'patient.chartNo': number}});
            assert.deepEqual([form.text('patientChartNo'), shown(form)], [stored, number ?? ''], String([setting, number]));
        }
    });
    it('a saved order shows its own number once', async () => {
        for (const [stored, words] of [['Chart No.:123', '123'], ['123', '123'], ['', ''], [null, '']]) assert.equal(shown(await open(ID, {saved: {patientChartNo: stored}, facts: chart()})), words, String(stored));
    });
});

describe(ID + ': payment of PSA (2010-4)', () => {
    it('asks before a print when PSA is ordered without a declaration', async () => {
        for (const [ticked, expected] of [[[], 0], [['psa_total'], 1], [['psa_free'], 1], [['psa_total', 'psa_insured'], 0], [['psa_free', 'psa_uninsured'], 0], [['psa_insured'], 0]]) {
            const form = await fresh();
            for (const item of ticked) await form.type(item, 'true');
            assert.equal(form.findings(['print']).length, expected, ticked.join());
            assert.equal(notices(form).some(text => text.startsWith('Choose one: PSA')), expected > 0, ticked.join());
        }
    });
});
