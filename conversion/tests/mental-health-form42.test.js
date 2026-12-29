/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/** Form 42 of the Mental Health Act: Notice to Person under Subsection 38.1. */
const {assert, common, describe, it} = require('./mental-act.cjs');

const {fresh, questions} = common(42, {dates: {dateOfExamination: 'Part I, date of examination', dateOfSign: 'Part I, date of the signature', dateOfOrder: 'Part II, date of order', dateOfSign2: 'Part II, date of the signature'}, dayFirst: true});

describe('a new notice', () => {
    it('starts empty, as in both originals: they read the patient, but no box shows the name', async () => {
        const form = await fresh();
        for (const {id} of questions) assert.equal(form.text(id), null, id);
    });
});

describe('names', () => {
    it('say the part and the clause of every tick', () => {
        const part = Object.fromEntries(questions.map(({id, text}) => [id, text]));
        for (const [id, text] of Object.entries(part)) assert.match(text, /A$/.test(id) ? /^Part I, A/ : /B2?$/.test(id) ? /^Part I, B/ : /2$|^nameOfMinister|^dateOfOrder$/.test(id) ? /^Part II:/ : /^Part I:/, id);
        assert.equal(part.chkHarmYourselfA, 'Part I, A, likely result of the disorder: serious bodily harm to yourself');
        assert.equal(part.chkHarmYourselfB, 'Part I, B, likely result of the disorder when not treated: serious bodily harm to yourself');
        assert.equal(part.chkHarmYourselfB2, 'Part I, B, likely to: cause serious bodily harm to yourself');
        assert.equal(part.chkHarmYourself2, 'Part II: serious bodily harm to yourself');
    });
});
