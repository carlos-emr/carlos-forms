/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Medical history and admission examination, version 2, against formadfv2.jsp and FrmAdfV2Record.java. The dates are compared by tests/dates.mjs.
 *
 *   node --test tests/adfv2.test.js   with FORM_BROWSER=1 also in Chromium
 */
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {describe, it} = require('node:test');
const {begin, browse, messages, open, originalPage, originalScript, read, shown, untranslated, wrongDates} = require('./visits-form.cjs');

const layout = read('adfv2', 'layout');
const behaviour = read('adfv2', 'behaviour');
const questions = read('adfv2', 'form').pages[0].items;

describe('new record', () => {
    const answered = form => Object.fromEntries(questions.map(({id}) => [id, form.text(id)]).filter(([, text]) => text !== null));

    it('has the name of the chart and the day', async () => {
        assert.deepEqual(answered(await begin('adfv2')), {c_patientname: 'FAKE-Moss, FAKE-Robin', sigDate: '2026-06-15'});
        assert.equal((await open('adfv2', {saved: {c_patientname: 'FAKE-Old, FAKE-Name'}})).text('sigDate'), null, 'a saved record gets no date');
    });

    it('can be saved with the longest name of a chart, which has two characters more than its column', async () => {
        const form = await begin('adfv2', {facts: {'patient.lastName': 'FAKE-' + 'x'.repeat(25), 'patient.firstName': 'FAKE-' + 'y'.repeat(25)}});
        assert.equal(form.text('c_patientname').length, 60);
        assert.deepEqual(form.findings(['save'], 'save'), []);
    });
});

describe('page', () => {
    it('has the words and the boxes of both editions in their order', () => {
        const made = shown(layout.pages[0].items, messages('adfv2', 'en'));
        const links = [...layout.actions?.items ?? []].filter(({command}) => command === 'openPlanner');
        for (const edition of ['oscar', 'carlos']) {
            const original = originalPage('formadfv2.jsp', edition);
            assert.deepEqual(made.names.filter(name => name !== 'c_patientname'), original.names.filter(name => name !== 'c_patientname'));
            // Links stand in the text of the original and in {} here; they are looked at below.
            assert.equal(made.words.replace(/\{[^}]*\}/g, ''), original.words.replace(/Planner/g, ''), edition);
        }
        assert.ok(links.length || made.words.includes('{Planner}'));
    });

    it('opens the planner of the annual review', () => assert.deepEqual(behaviour.links, {planner: {to: 'prevention.planner'}}));

    it('has the buttons in five languages', () => assert.deepEqual(untranslated('adfv2', 0, 'formadfv2.jsp', 'carlos'), {en: [], fr: [], es: [], pl: [], 'pt-BR': []}));

    it('gives each box a name of its own', () => {
        const names = questions.map(({text}) => text);
        assert.equal(new Set(names).size, 63, names.join(', '));
    });

    it('asks the two questions of the original before saving', () => {
        const words = messages('adfv2', 'en'), {save, saveExit} = behaviour.lifecycle.confirmSave;
        assert.deepEqual([words[save.text], words[saveExit.text]], ['Are you sure you want to save this form?', 'Are you sure you wish to save and close this window?']);
    });
});

describe('capable for treatment decisions', () => {
    const YES = 'capTreatDecY', NO = 'capTreatDecN';
    const source = originalScript('formadfv2.jsp', ['onCheck', 'unCheck']);

    /** Two radio buttons with a name each, as in the original: only onCheck takes the other mark away. */
    function press(marked, sequence) {
        const elements = [YES, NO, 'sendFacility'].map(name => ({name, checked: marked.includes(name)}));
        const page = vm.createContext({document: {forms: [{elements}]}, elements});
        vm.runInContext(source, page);
        for (const name of sequence) vm.runInContext(`var a = elements.find(box => box.name === '${name}'); a.checked = true; onCheck(a, 'capTreatDec')`, page);
        return elements.filter(({checked}) => checked).map(({name}) => name);
    }

    for (const [marked, ...sequence] of [[[], YES], [[], NO], [[], YES, NO], [[], NO, YES, YES], [[YES], NO], [[NO], YES], [[YES, NO]]]) it(`${marked.join('+') || 'nothing'}, then ${sequence.join(', ') || 'nothing'}`, async () => {
        const form = await open('adfv2', {saved: Object.fromEntries([YES, NO].map(name => [name, String(marked.includes(name))]))});
        for (const name of sequence) await form.type(name, 'true');
        assert.deepEqual([YES, NO].filter(form.isYes), press(marked, sequence));
    });
});

describe('in the browser', {skip: !process.env.FORM_BROWSER}, () => {
    it('one press moves the mark', async () => {
        const {page, field, faults, close} = await browse('adfv2', {initial: {c_patientname: 'FAKE-Moss, FAKE-Robin', sigDate: '2026-06-15'}});
        const marked = () => page.locator('#native-form input[type=radio]:checked').evaluateAll(boxes => boxes.map(box => (box.closest('[data-item]') ?? box).dataset.item));
        try {
            await field('capTreatDecY').click();
            assert.deepEqual(await marked(), ['capTreatDecY']);
            await field('capTreatDecN').click();
            assert.deepEqual(await marked(), ['capTreatDecN']);
            assert.deepEqual(faults, []);
        } finally {
            await close();
        }
    });

    it('a date that does not exist stops a save, as valDate', async () => {
        const found = await wrongDates('adfv2', ['sigDate', 'influDate', 'pneuDate'], {initial: {sigDate: '2026-06-15'}});
        assert.match(found.sigDate, /Date of assessment/i);
        assert.match(found.influDate, /Influenza immunization, date/);
        assert.match(found.pneuDate, /Pneumococcal immunization, date/);
    });
});
