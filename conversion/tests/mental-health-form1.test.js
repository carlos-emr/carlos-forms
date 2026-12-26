/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/** Form 1 of the Mental Health Act: Application by Physician for Psychiatric Assessment. */
const {assert, common, describe, it, use} = require('./mental-act.cjs');

const {fresh} = common(1, {dates: {onDate: 'Date of the examination', todayDate: 'Today\u2019s date'}, dayFirst: false});

describe('the patient', () => {
    it('is filled from the chart: "last, first", and the address in one line', async () => {
        const form = await fresh({facts: {'patient.lastName': 'FAKE-LAST', 'patient.firstName': 'FAKE-FIRST', 'patient.address': '1 FAKE Street', 'patient.city': 'FAKE-Ville', 'patient.province': 'ON', 'patient.postal': 'A1A 1A1'}});
        assert.equal(form.text('clientName'), 'FAKE-LAST, FAKE-FIRST');
        assert.equal(form.text('clientAddress'), '1 FAKE Street FAKE-Ville ON A1A 1A1');
    });
    it('keeps the parts of the address that are there when one is missing (COR-35)', async () => {
        const all = {'patient.address': '1 FAKE Street', 'patient.city': 'FAKE-Ville', 'patient.province': 'ON', 'patient.postal': 'A1A 1A1'};
        for (const missing of Object.keys(all)) {
            const form = await fresh({facts: {...all, [missing]: null}});
            assert.equal(form.text('clientAddress'), Object.entries(all).filter(([key]) => key !== missing).map(([, text]) => text).join(' '));
        }
    });
    it('is cut to its box when the chart has more, so that the form can be saved (G2)', async () => {
        const form = await fresh({facts: {'patient.lastName': 'FAKE' + 'L'.repeat(56), 'patient.firstName': 'F'.repeat(30), 'patient.address': 'A'.repeat(255)}});
        assert.equal(form.text('clientName').length, 60);
        assert.ok(form.text('clientName').startsWith('FAKELLL'));
        assert.equal(form.text('clientAddress').length, 250);
        assert.deepEqual(form.problems('save').filter(([severity]) => severity === 'error'), []);
    });
    it('is never filled again', async () => {
        const form = await use('mental-health-form1', {saved: {clientName: 'FAKE-OLD, NAME'}, facts: {'patient.address': '2 FAKE Street'}});
        assert.equal(form.text('clientName'), 'FAKE-OLD, NAME');
        assert.equal(form.text('clientAddress'), null);
    });
    it('starts with nothing else', async () => {
        const form = await fresh();
        for (const key of ['physicianName', 'physicianAddress', 'telephoneNumber', 'faxNumber', 'onDate', 'todayDate', 'todayTime', 'signature', 'observation2']) assert.equal(form.text(key), null, key);
    });
});

describe('date and time of the detention and of Form 42', () => {
    it('takes any words, as both originals do', async () => {
        const form = await fresh();
        await form.fill({datetimeOfDetention: '2026/02/31 25:99', datetimeOfDelivered: 'at noon', todayTime: 'noon'});
        assert.deepEqual(form.problems('save'), []);
    });
});
