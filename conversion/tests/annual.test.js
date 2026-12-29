/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Annual against formannual.jsp, formannualfemale.jsp, formannualmale.jsp, formannualfemaleprint.jsp and FrmAnnualRecord.java.
 *
 *   node --test tests/annual.test.js   with FORM_BROWSER=1 also in Chromium
 */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {suite} = require('./visits-annual.cjs');
const {messages, originalPage, read, shown, untranslated} = require('./visits-form.cjs');
const {markup} = require('./original-page.cjs');
const fs = require('node:fs');
const path = require('node:path');
const {LOCAL} = require('./visits-form.cjs');

suite('annual', {
    pages: ['formannualfemale.jsp', 'formannualmale.jsp'],
    women: {lmp: '2026-05-01', menopause: '51', papSmears: 'FAKE', frontSheet: 'true', noGtpalRevisions: 'true', papSmearsAbN: 'true'},
    men: {}
});

describe('Print Page', () => {
    const {sheets: [sheet], ...report} = read('annual', 'reports').reports.femaleReview;
    const made = shown(sheet.body, messages('annual', 'en'));
    const {controls, pages} = read('annual', 'layout');

    it('is a button of the page for women only and prints without saving', () => {
        assert.deepEqual(pages.map(page => JSON.stringify(page).split('"printPage"').length - 1), [1, 0]);
        assert.deepEqual(read('annual', 'behaviour').commands.printPage, {readOnly: true, steps: [{do: 'print', report: 'femaleReview', save: 'never'}]});
        assert.equal(report.shows, 'current');
    });

    it('has the words of formannualfemaleprint.jsp in their order', () => {
        assert.equal(made.words, originalPage('formannualfemaleprint.jsp', 'oscar').words.replace('Councelling', 'Counselling'));
    });

    it('is printed in five languages', () => {
        assert.deepEqual(untranslated('annual', 0, 'formannualfemaleprint.jsp', 'oscar', {items: sheet.body, places: ['oscarEncounter.formFemaleAnnualPrint.msgprecontraceptive']}), {en: [], fr: [], es: [], pl: [], 'pt-BR': []});
        assert.match(shown(sheet.body, messages('annual', 'fr')).words, /Visitepr\u00e9conception/);
    });

    it('has its answers in their order', () => {
        const source = fs.readFileSync(path.join(LOCAL.originalPages[1], 'formannualfemaleprint.jsp'), 'utf8').replace(/^[^]*?<table class="Header">/, '');
        assert.deepEqual(made.names, [...source.matchAll(/getProperty\("(\w+)"/g)].map(([, name]) => name));
    });

    it('prints the old screening ticks, which are not claimed where nobody ticked them (Q-45)', () => {
        const old = ['mammogram', 'breast', 'pap', 'femaleImmunization', 'precontraceptive', 'femaleCardiac', 'osteoporosis', 'femaleOther1c', 'femaleOther2c'];
        for (const key of old) assert.deepEqual([controls[key].control, controls[key].default], ['hidden', false], key);
        assert.ok(old.every(key => made.names.includes(key)));
        const kept = read('annual', 'storage').retained.map(({column}) => column);
        assert.deepEqual(kept, ['rectal', 'maleCardiac', 'maleImmunization', 'maleOther1c', 'maleOther1', 'maleOther2c', 'maleOther2'], 'the page for men had no paper of its own');
        const texts = Object.fromEntries(read('annual', 'form').pages[0].items.map(({id, text}) => [id, text]));
        assert.equal(texts.mammogram, 'Screening: mammogram');
    });
});
