/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * The counselling note against formCounseling.jsp, FrmCounselingRecord.java and CounselingNotePrint.txt of OSCAR 19.
 *
 *   node --test tests/counseling.test.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {LOCAL, load, nodes, open, originalPage, page, read, start} = require('./labs-form.cjs');

const ID = 'counseling';
const FILE = 'formCounseling.jsp';
const SOURCES = path.join(LOCAL.originalPages[1], '../..');
const PATIENT = ['p_name', 'p_address1', 'p_address2', 'p_phone', 'p_birthdate', 'p_healthcard'];
const CLINIC = ['cl_name', 'cl_address1', 'cl_address2', 'cl_phone', 'cl_fax'];
const CHART = {today: '2026-06-15', 'patient.lastName': 'FAKE-Moss', 'patient.firstName': 'FAKE-Robin', 'patient.birthDate': '1980-03-04', 'patient.address': '1 FAKE Street', 'patient.city': 'FAKE Town',
    'patient.province': 'ON', 'patient.postal': 'K0K 0K0', 'patient.phone': '555-0100', 'patient.hin': '9990001112', 'clinic.name': 'FAKE Clinic', 'clinic.address': '2 FAKE Road', 'clinic.city': 'FAKE City', 'clinic.phone': '555-0200', 'clinic.fax': '555-0201'};
const facts = (changes = {}) => Object.fromEntries(Object.entries({...CHART, ...changes}).filter(([, value]) => value !== null));

/** Values of the boxes of the original page for this chart: the getters of Demographic.java and the clinic of FrmCounselingRecord.java run in its tags. */
function original(chart) {
    const fact = name => chart[name] ?? null;
    const demo = {getFormattedName: () => `${fact('patient.lastName')}, ${fact('patient.firstName')}`, getFormattedDob: () => fact('patient.birthDate') ?? '', getAddress: () => fact('patient.address'), getCity: () => fact('patient.city'),
        getProvince: () => fact('patient.province'), getPostal: () => fact('patient.postal'), getPhone: () => fact('patient.phone'), getHin: () => fact('patient.hin')};
    const [year, month, day] = chart.today.split('-');
    const properties = {formCreated: [day, month, year].join('/'), clinicName: fact('clinic.name') ?? '', clinicAddress: fact('clinic.address') ?? '', clinicCity: fact('clinic.city') ?? '', clinicPhone: fact('clinic.phone') ?? '', clinicFax: fact('clinic.fax') ?? ''};
    const props = {getProperty: (name, usual) => properties[name] ?? usual};
    const filled = page(FILE).replace(/<%=(.*?)%>/gs, (_, code) => { try { return String(new Function('demo', 'props', `return ${code}`)(demo, props)); } catch { return ''; } });
    return Object.fromEntries([...filled.matchAll(/<input\b[^>]*\bname="(\w+)"[^>]*\bvalue="([^"]*)"/gi)].map(([, name, value]) => [name, value]));
}

describe('a new note (counseling-1, counseling-2, counseling-4, COR-29, COR-41)', () => {
    it('is filled like the original from the chart, the clinic and the date of today', async () => {
        for (const changes of [{}, {'patient.phone': '555-0100 x 12'}, {today: '2027-01-02'}, {'clinic.fax': null}, {'patient.birthDate': '1931-12-31', 'patient.hin': '1'}, {'clinic.name': 'FAKE "Quoted" & Co'}]) {
            const then = original(facts(changes));
            const form = await start(ID, {facts: facts(changes)});
            if (changes['clinic.name']) then.cl_name = changes['clinic.name'];  // the quotation mark ended the value of the tag (COR-43)
            for (const item of [...PATIENT, ...CLINIC]) assert.equal(form.text(item) ?? '', then[item], `${item} ${JSON.stringify(changes)}`);
            assert.equal(form.text('visitCreated').split('-').reverse().join('/'), then.formCreated);
            assert.deepEqual(form.findings(['change', 'save'], 'save'), []);
        }
    });
    it('leaves out what the chart does not have, where the original wrote "null"', async () => {
        const parts = {'patient.address': '1 FAKE Street', 'patient.city': 'FAKE Town', 'patient.province': 'ON', 'patient.postal': 'K0K 0K0'};
        for (let mask = 0; mask < 16; mask++) for (const blank of [null, '']) {
            const chart = facts(Object.fromEntries(Object.keys(parts).map((name, at) => [name, mask & 1 << at ? parts[name] : blank])));
            const form = await start(ID, {facts: chart});
            const then = original(chart);
            const without = text => text.split(', ').filter(part => part && part !== 'null').join(', ');
            assert.deepEqual([form.text('p_address1') ?? '', form.text('p_address2') ?? ''], [without(then.p_address1), without(then.p_address2)]);
            if (blank === null && mask !== 15) assert.match(then.p_address1 + then.p_address2, /null/);
        }
        const form = await start(ID, {facts: facts({'patient.phone': null, 'patient.hin': null})});
        assert.deepEqual([form.text('p_phone'), form.text('p_healthcard')], [null, null]);
    });
    it('can be saved in a clinic whose name and phone are longer than the columns', async () => {
        const long = 'FAKE-' + 'x'.repeat(195);
        const form = await start(ID, {facts: facts(Object.fromEntries(['name', 'address', 'city', 'phone', 'fax'].map(name => ['clinic.' + name, long])))});
        assert.deepEqual(Object.fromEntries(form.shortened.map(item => [item, form.text(item).length])), {cl_name: 60, cl_address1: 170, cl_address2: 170, cl_phone: 40, cl_fax: 40});
        assert.deepEqual(form.findings(['change', 'save'], 'save'), []);
        const {pages: [{items}]} = read(ID, 'form');
        for (const {id, readOnly, maxLength} of items) assert.deepEqual([Boolean(readOnly), Boolean(maxLength)], [CLINIC.includes(id), CLINIC.includes(id) || PATIENT.includes(id)], id);
    });
});

describe('a saved note (COR-29)', () => {
    const saved = {visitCreated: '2020-01-02', p_name: 'FAKE-Former, Eve', p_address1: 'null, FAKE Oldtown', p_address2: '', p_phone: '555-0999', p_birthdate: '1980-03-05', p_healthcard: '1', comments: 'FAKE old note', cl_name: 'FAKE Old Clinic', cl_address1: '', cl_address2: null, cl_phone: '555-0998', cl_fax: ''};
    it('shows what was saved with it, also a blank and an old "null", and changes only what is typed', async () => {
        const form = await open(ID, {saved, facts: facts()});
        for (const [item, text] of Object.entries(saved)) assert.equal(form.text(item), text, item);
        assert.deepEqual(form.changes(), {});
        await form.type('comments', 'FAKE longer note');
        assert.deepEqual(Object.keys(form.changes()), ['comments']);
        assert.deepEqual(form.findings(['save'], 'save'), []);
        const {calculate, prefill} = read(ID, 'behaviour');
        assert.equal(calculate, undefined);
        assert.ok(prefill.every(({record}) => record === undefined || record === 'always'), 'no value of the chart goes into a saved note');
    });
    it('shows and prints the clinic of the record, never that of today', () => {
        const text = JSON.stringify([read(ID, 'layout'), read(ID, 'reports')]);
        assert.doesNotMatch(text, /"fact":"(clinic|patient)\./);
        const {marks} = read(ID, 'reports').reports.print.sheets[0];
        const config = fs.readFileSync(path.join(SOURCES, 'resources/oscar/form/prop/CounselingNotePrint.txt'), 'utf8');
        const wanted = [...config.matchAll(/^(\w+) :/gm)].map(([, name]) => name === 'formCreated' ? 'visitCreated' : name);
        assert.deepEqual(marks.map(({value}) => value.item).sort(), wanted.sort());
        assert.deepEqual(wanted.sort(), [...PATIENT, ...CLINIC, 'comments', 'visitCreated'].sort());
    });
    it('keeps the columns that no page ever showed', () => {
        const {retained, fields, record} = read(ID, 'storage');
        assert.deepEqual(retained.map(({column}) => column).sort(), ['billingreferral_no', 'consultTime', 'doc_name', 't_address1', 't_address2', 't_fax', 't_name', 't_name2', 't_phone']);
        assert.equal(record.created.item, 'visitCreated');
        assert.ok(!fields.visitCreated);
    });
});

describe('page (counseling-3, labs-1)', () => {
    it('has the heading of OSCAR 19 and the name of the form', () => {
        const [{node: {items: [{text}]}}] = nodes(read(ID, 'layout'), ({tag}) => tag === 'b');
        assert.deepEqual(['en', 'fr', 'es', 'pl', 'pt-BR'].map(language => read(ID, `locale/${language}`).messages[text.text]),
            ['Counselling Note', 'Note de conseil', 'Nota de consejeria', 'Notatka porady', 'Nota de aconselhamento'], 'the other languages of original CARLOS never had the mistake');
        assert.match(page(FILE), /<b>Counselling Note<\/b>/);
        assert.match(page(FILE, 0), /form\.counseling\.note/);
        assert.equal(read(ID, 'form').title, 'Counseling');
        assert.equal(read(ID, 'reports').reports.print.title, 'Counselling Note');
    });
    it('asks the questions of the original', () => {
        const window = {msgWannaSave: 'Are you sure you want to save this form?', msgSaveExit: 'Are you sure you wish to save and close this window?'};
        for (const [name, key] of [['onSave', 'msgWannaSave'], ['onSaveExit', 'msgSaveExit']]) {
            const {run, told} = originalPage(FILE, [name], {}, {globals: {reset() {}, ret: false}});
            run[name]();
            assert.deepEqual(told, [['confirm', window[key]]]);
        }
        assert.deepEqual(read(ID, 'behaviour').lifecycle.confirmSave, {save: {text: 'global.msgWannaSave'}, saveExit: {text: 'global.msgSaveExit'}});
        const {run, told} = originalPage(FILE, ['onPrintPDF'], {}, {replace: text => text.replace(/\btemp=.*?;/, '')});
        run.onPrintPDF();
        assert.deepEqual(told, []);
    });
    it('takes any date of the calendar, day first, as the original', async () => {
        const {typedAnswer} = await load('controls');
        const form = await start(ID, {facts: facts()});
        const cell = form.model.cell('visitCreated');
        for (const [text, stored] of [['22/12/2026', '2026-12-22'], ['1/2/2026', '2026-02-01'], ['31/12/1899', '1899-12-31'], ['29/02/2024', '2024-02-29'], ['01/01/3101', '3101-01-01']]) assert.equal(typedAnswer(cell, text).text, stored, text);
        for (const text of ['31/02/2026', '12/22/2026', 'FAKE']) assert.equal(typedAnswer(cell, text).state, 'INVALID', text);
        assert.deepEqual(form.data.layout.controls.visitCreated.date, {order: 'day-first', separator: '/'});
    });
    it('has a box of 100 by 60 characters without a limit for the note', () => {
        const {comments} = read(ID, 'layout').controls;
        assert.deepEqual([comments.cols, comments.rows], [100, 60]);
        assert.match(page(FILE), /id="comments" name="comments" cols="100" rows="60"/);
        const question = read(ID, 'form').pages[0].items.find(({id}) => id === 'comments');
        assert.deepEqual([question.type, question.maxLength], ['text', undefined]);
    });
    it('prints a note that does not fit inside the frame completely on an added page (COR-120)', () => {
        const {print} = read(ID, 'reports').reports, notes = print.sheets.flatMap(({marks}) => marks).filter(({value}) => value?.item === 'comments');
        assert.equal(notes.length, 1);
        assert.deepEqual([notes[0].wrap, notes[0].overflow ?? 'continue', print.continuation !== undefined], [true, 'continue', true]);
    });
});
