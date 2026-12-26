/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/** Form 14 of the Mental Health Act: Consent to the Disclosure, Transmittal or Examination of a Clinical Record. */
const {assert, common, describe, it, use} = require('./mental-act.cjs');

const {fresh} = common(14, {dates: {signatureDate: 'Date'}, dayFirst: true});

describe('the patient', () => {
    it('is filled from the chart: "last, first" and the date of birth with the year first', async () => {
        const form = await fresh({facts: {'patient.lastName': 'FAKE-LAST', 'patient.firstName': 'FAKE-FIRST', 'patient.birthDate': '1980-01-02'}});
        assert.equal(form.text('clientName'), 'FAKE-LAST, FAKE-FIRST');
        assert.equal(form.text('clientDOB'), '1980/01/02');
        for (const key of ['name', 'address', 'physicianName', 'witness', 'signature', 'signatureDate']) assert.equal(form.text(key), null, key);
    });
    it('has a name that is cut to 60 characters, so that the form can be saved (G2)', async () => {
        const form = await fresh({facts: {'patient.lastName': 'FAKE' + 'L'.repeat(56), 'patient.firstName': 'F'.repeat(30)}});
        assert.equal(form.text('clientName').length, 60);
        assert.deepEqual(form.problems('save').filter(([severity]) => severity === 'error'), []);
    });
    it('is never filled again', async () => {
        const form = await use('mental-health-form14', {saved: {clientName: 'FAKE-OLD, NAME'}});
        assert.equal(form.text('clientName'), 'FAKE-OLD, NAME');
        assert.equal(form.text('clientDOB'), null);
    });
});

describe('limits', () => {
    it('takes 60 characters for the person who consents, the length of its column', async () => {
        const form = await fresh();
        assert.equal(form.model.cell('name').question.maxLength, 60);
    });
});
