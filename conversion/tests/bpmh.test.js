/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Best Possible Medication History: a list that was read from the chart is complete, a list that could not be read never looks like an empty one, and what was typed is never lost.
 *
 *   node --test tests/bpmh.test.js          with FORM_BROWSER=1 also the page, in Chromium
 */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {CHART, LOCAL, begin, browse, messages, open, read} = require('./visits-form.cjs');
const {markup, resources} = require('./original-page.cjs');

const ID = 'bpmh';
const [behaviour, layout, storage, form, reports] = ['behaviour', 'layout', 'storage', 'form', 'reports'].map(name => read(ID, name));
const facts = {...CHART, today: '2026-03-01', 'patient.fullName': 'FAKE-Moss, FAKE-Robin', 'provider.formattedName': 'FAKE-Muster, FAKE-Anna', 'provider.ohipNumber': '012345', 'provider.number': '999998'};
const FILLED = ['readMedicines', 'readAllergies'];

const drug = (id, product, directions, reason, more = {}) => ({id, version: 'v' + id, listVersion: 'L1', product, directions, reason, unitUnconfirmed: false, ...more});
const allergy = (id, description, reaction = null, listVersion = 'A1') => ({id, description, reaction, listVersion});
const ok = rows => ({state: 'ok', rows}), failed = {state: 'failed', rows: [], message: 'FAKE: not read'}, denied = {state: 'denied', rows: []};
const METFORMIN = drug('11', 'FAKE-Metformin 500 mg TAB', 'Take 1 TAB BID', 'FAKE diabetes');
const RAMIPRIL = drug('12', 'FAKE-Ramipril 5 mg', null, 'FAKE pressure', {minimumOnly: '1', unitUnconfirmed: true, writtenQuantity: '30', chartQuantity: '60', writtenRepeats: '2', chartRepeats: '3'});
const PENICILLIN = allergy('5', 'FAKECILLIN', 'FAKE rash');
const DOCTOR = {name: 'FAKE-Doe, FAKE-Dee', phone: '555-0300', fax: null, source: 'careTeam'};
const chart = (more = {}) => ({medicines: ok([METFORMIN, RAMIPRIL]), allergies: ok([PENICILLIN, allergy('6', 'FAKE latex')]), familyDoctor: ok([DOCTOR]), ...more});

/** Just enough of a page for a window that says something: it is closed at once, and its sentences are kept. */
const windows = [];
class Node {
    constructor() { Object.assign(this, {listeners: {}, children: [], classList: {add() {}, toggle() {}}, dataset: {}, style: {}}); }
    append(...nodes) { this.children.push(...nodes); }
    addEventListener(name, listener) { this.listeners[name] = listener; }
    setAttribute(name, value) { this[name] = value; }
    remove() {}
    get said() { return this.className === 'nf-dialog-body' || this.class === 'nf-dialog-body' ? this.children.map(({textContent}) => textContent) : this.children.flatMap(child => child.said ?? []); }
    showModal() {
        windows.push(...this.said);
        queueMicrotask(() => this.listeners.close());
    }
}
globalThis.document = {createElement: () => new Node(), getElementById: () => null, body: new Node()};

/** A new list as the page opens it: both commands of the opening have run. */
async function fresh(results = chart(), more = {}) {
    let next = {};
    const page = await begin(ID, {facts, results, ...more});
    windows.length = 0;
    page.said = windows;
    page.commands.view.wording = message => message.text ?? message;
    page.commands.session.invoke = async operation => {
        const found = next[operation] ?? page.model.results.get(operation);
        if (found.state !== 'ok') return null;
        page.model.setResult(operation, page.model.typedResult(operation, found));
        return found.rows;
    };
    for (const name of FILLED) await page.run(name);
    page.readAgain = async results => { windows.length = 0; next = results; await page.run('readAgain'); };
    return page;
}
const texts = (page, group, names) => page.model.rows(group).map(line => names.map(name => page.model.cell(name, line).answer.text));
const shownRows = page => texts(page, 'medicines', ['medicine.what', 'medicine.how', 'medicine.why']);
const type = (page, name, at, text) => page.model.edit([[page.model.cell(name, page.model.rows(name.startsWith('medicine') ? 'medicines' : 'allergies')[at]), {state: 'VALUE', text}]]);
const refusals = page => page.model.findings(['save'], {submission: 'save'}).map(({id, kind, severity}) => `${severity} ${id ?? kind}`);
const effect = page => Object.fromEntries(Object.entries(behaviour.effects[0].input).map(([name, json]) => [name, typeof json === 'boolean' ? json : page.model.value(json, {submission: 'save'})]));

describe('a new list', () => {
    it('has every medicine and every allergy of the chart, in their order', async () => {
        const page = await fresh();
        assert.deepEqual(shownRows(page), [['FAKE-Metformin 500 mg TAB', 'Take 1 TAB BID', 'FAKE diabetes'], ['FAKE-Ramipril 5 mg', null, 'FAKE pressure']]);
        assert.deepEqual(texts(page, 'allergies', ['allergy.id', 'allergy.description', 'allergy.reaction']), [['5', 'FAKECILLIN', 'FAKE rash'], ['6', 'FAKE latex', null]]);
        assert.deepEqual(texts(page, 'medicines', ['medicine.dispenseUnitUnconfirmed', 'medicine.conflictingWrittenQuantity', 'medicine.conflictingChartQuantity', 'medicine.conflictingWrittenRepeats',
            'medicine.conflictingChartRepeats', 'medicine.recordedMinimumOnly', 'medicine.reviewChanged']), [[null, null, null, null, null, null, null], ['true', '30', '60', '2', '3', '1', null]]);
        assert.deepEqual(refusals(page), []);
    });

    it('starts with the family physician, and with "no" for the question that nobody has answered', async () => {
        const page = await fresh();
        assert.deepEqual(['familyDrName', 'familyDrPhone', 'familyDrFax', 'form.confirm'].map(page.text), ['FAKE-Doe, FAKE-Dee', '555-0300', null, 'false']);
    });

    // The words themselves are made by medication.list@1 (its own tests); here nothing is put behind them and nothing comes from another line.
    it('takes the directions and the reasons as the chart gives them, line by line (COR-18, COR-20, COR-40)', async () => {
        const asNeeded = '1 tablet BID PO as needed (PRN)', reasons = 'Hypertension\nSnomedCore 73211009';
        const page = await fresh(chart({medicines: ok([{...drug('11', 'FAKE-A', asNeeded, reasons), customInstructions: true, prn: true}, {...drug('12', 'FAKE-B', 'Take 1 at bedtime', null), customInstructions: false, prn: true}])}));
        assert.deepEqual(shownRows(page), [['FAKE-A', asNeeded, reasons], ['FAKE-B', 'Take 1 at bedtime', null]]);
        assert.deepEqual([behaviour.operations.medicines.operation, behaviour.operations.medicines.input.scope], ['medication.list@1', 'current']);
    });

    it('is prepared today by the person who is signed in, whoever the doctor of the patient is (COR-39)', async () => {
        const page = await fresh(chart(), {facts: {...facts, 'patient.providerName': 'FAKE-Other, FAKE-Doctor'}});
        assert.deepEqual([derived(page, 'preparedBy'), derived(page, 'preparedNumber')], ['FAKE-Muster, FAKE-Anna', '012345']);
        const old = await saved({}, {results: {author: ok([{number: '101', formattedName: 'FAKE-Old, FAKE-Ben', ohipNumber: null}])}});
        assert.equal(derived(old, 'preparedBy'), 'FAKE-Old, FAKE-Ben', 'a saved list keeps its name');
        assert.deepEqual(reports.reports.print.sheets[0].marks[2].value, {format: [{record: 'created'}, 'dd/MM/yyyy']});
    });

    it('takes the family physician of the care team; without one, without a phone or a fax the boxes are empty and the list can be saved (COR-87)', async () => {
        const {operation, input} = behaviour.operations.familyDoctor, boxes = ['familyDrName', 'familyDrPhone', 'familyDrFax'];
        assert.deepEqual([operation, input.role], ['careTeam.member@1', 'family physician']);
        for (const [rows, expected] of [[[{...DOCTOR, phone: null}], [DOCTOR.name, null, null]], [[], [null, null, null]]]) {
            const page = await fresh(chart({familyDoctor: ok(rows)}));
            assert.deepEqual([boxes.map(page.text), refusals(page)], [expected, []]);
        }
        const old = await saved({}, {answers: {familyDrName: 'FAKE-Earlier'}, results: chart()});
        assert.deepEqual(boxes.map(old.text), ['FAKE-Earlier', null, null], 'a saved list keeps the name');
    });

    it('holds as many medicines as a chart can have', async () => {
        const many = Array.from({length: 300}, (_, at) => drug(String(at), `FAKE-Drug ${at}`, 'OD', 'FAKE reason'));
        assert.equal((await fresh(chart({medicines: ok(many)}))).model.rows('medicines').length, 300);
    });

    it('asks the save to compare the whole chart again', async () => {
        const page = await fresh();
        assert.equal(behaviour.effects[0].operation, 'medication.review@1');
        assert.deepEqual(effect(page), {versions: ['v11', 'v12'], products: ['FAKE-Metformin 500 mg TAB', 'FAKE-Ramipril 5 mg'], directions: ['Take 1 TAB BID', null], reasons: ['FAKE diabetes', 'FAKE pressure'],
            withAllergies: true, allergyVersion: 'A1'});
    });
});

describe('a list that could not be read', () => {
    for (const [name, lost] of Object.entries({failed, denied})) {
        it(`medicines ${name}: no row, no other list is lost, and the save is stopped`, async () => {
            const page = await fresh(chart({medicines: lost}));
            assert.deepEqual([page.model.rows('medicines').length, page.model.rows('allergies').length], [0, 2]);
            assert.ok(refusals(page).some(text => text.includes('medicinesAgain')), refusals(page).join());
            // What the chart comparison gets: nothing. The operation refuses that when the chart has a medicine.
            assert.deepEqual(effect(page).versions, []);
        });
        it(`allergies ${name}: refused, also with a complete list of medicines`, async () => {
            const page = await fresh(chart({allergies: lost}));
            assert.deepEqual([page.model.rows('medicines').length, page.model.rows('allergies').length], [2, 0]);
            assert.ok(refusals(page).includes('error allergies'), refusals(page).join());
            assert.equal(effect(page).allergyVersion, null);
        });
    }

    it('is filled when it can be read later', async () => {
        const page = await fresh(chart({medicines: failed}));
        await page.readAgain(chart());
        assert.equal(page.model.rows('medicines').length, 2);
        assert.deepEqual(refusals(page), []);
    });
});

describe('Reload the chart and review my draft', () => {
    it('keeps what was typed, marks a changed and a new medicine, and does not add one twice', async () => {
        const page = await fresh();
        type(page, 'medicine.instruction', 0, 'FAKE with food');
        type(page, 'medicine.patientReportedUse', 1, 'FAKE only at night');
        const changed = {...RAMIPRIL, version: 'v12b', directions: 'Take 2 TAB OD', minimumOnly: null}, added = drug('14', 'FAKE-New', 'OD', 'FAKE');
        await page.readAgain(chart({medicines: ok([METFORMIN, changed, added])}));
        assert.deepEqual(texts(page, 'medicines', ['medicine.what', 'medicine.how', 'medicine.instruction', 'medicine.patientReportedUse', 'medicine.reviewChanged']), [
            ['FAKE-Metformin 500 mg TAB', 'Take 1 TAB BID', 'FAKE with food', null, null], ['FAKE-Ramipril 5 mg', null, null, 'FAKE only at night', null],
            ['FAKE-Ramipril 5 mg', 'Take 2 TAB OD', null, null, 'true'], ['FAKE-New', 'OD', null, null, 'true']]);
        assert.deepEqual(page.said, ['formBPMH.review.changed']);
        assert.deepEqual(refusals(page), ['error medicinesAgain']);
        page.model.removeRow(page.model.rows('medicines')[1]);
        assert.deepEqual(refusals(page), []);
        assert.deepEqual(effect(page).versions, ['v11', 'v12b', 'v14']);
        await page.readAgain(chart({medicines: ok([METFORMIN, changed, added])}));
        assert.equal(page.model.rows('medicines').length, 3);
    });

    it('refuses a medicine that the chart does not have any more, until it is removed', async () => {
        const page = await fresh();
        await page.readAgain(chart({medicines: ok([METFORMIN])}));
        assert.deepEqual([page.said, refusals(page)], [['formBPMH.review.changed'], ['error medicinesAgain']]);
        page.model.removeRow(page.model.rows('medicines')[1]);
        assert.deepEqual(refusals(page), []);
    });

    it('says nothing when nothing has changed', async () => {
        const page = await fresh();
        await page.readAgain(chart());
        assert.deepEqual([page.said, refusals(page), page.model.rows('medicines').length, page.model.rows('allergies').length], [[], [], 2, 2]);
    });

    it('shows a new allergy, and one with another reaction beside the old words', async () => {
        const page = await fresh();
        await page.readAgain(chart({allergies: ok([allergy('5', 'FAKECILLIN', 'FAKE shock', 'A2'), allergy('6', 'FAKE latex', null, 'A2'), allergy('7', 'FAKE nuts', null, 'A2')])}));
        assert.deepEqual(texts(page, 'allergies', ['allergy.id', 'allergy.reaction']), [['5', 'FAKE rash'], ['6', null], ['5', 'FAKE shock'], ['7', null]]);
        assert.equal(page.said.length, 1);
        assert.match(page.said[0], /allergies/);
        assert.deepEqual([refusals(page), effect(page).allergyVersion], [['error allergiesAgain'], 'A2']);
        page.model.removeRow(page.model.rows('allergies')[0]);
        assert.deepEqual(refusals(page), []);
    });

    it('reads the family physician again, also alone after the window of the care team, and nothing else is touched', async () => {
        const page = await fresh(), other = {...DOCTOR, name: 'FAKE-New, FAKE-Dee', phone: null, fax: '555-0301'};
        type(page, 'medicine.instruction', 0, 'FAKE with food');
        await page.readAgain(chart({familyDoctor: ok([other])}));
        const doctor = () => ['familyDrName', 'familyDrPhone', 'familyDrFax'].map(page.text);
        assert.deepEqual(doctor(), ['FAKE-New, FAKE-Dee', null, '555-0301']);
        assert.deepEqual(behaviour.commands.editCareTeam.steps.map(({do: kind}) => kind), ['open', 'confirm', 'invoke', 'assign']);
        await page.readAgain(chart({familyDoctor: ok([])}));
        assert.deepEqual([doctor(), page.model.cell('medicine.instruction', page.model.rows('medicines')[0]).answer.text], [[null, null, null], 'FAKE with food']);
    });

    it('keeps the rows when the chart cannot be read this time', async () => {
        const page = await fresh();
        type(page, 'medicine.instruction', 0, 'FAKE with food');
        await page.readAgain({medicines: failed, allergies: failed});
        assert.deepEqual([page.model.rows('medicines').length, page.model.rows('allergies').length, page.model.cell('medicine.instruction', page.model.rows('medicines')[0]).answer.text], [2, 2, 'FAKE with food']);
    });
});

describe('checks before saving and printing', () => {
    const of = async (rows, change) => {
        const page = await fresh(chart(rows));
        change?.(page);
        return refusals(page);
    };
    const medicines = more => ({medicines: ok([{...METFORMIN, ...more}])});

    it('a medicine of the chart needs HOW and WHY; a least or a greatest dose alone is an answer', async () => {
        assert.deepEqual(await of(medicines({reason: null})), ['error medicationData']);
        assert.deepEqual(await of(medicines({directions: null})), ['error medicationData']);
        assert.deepEqual(await of(medicines({directions: null, minimumOnly: '1'})), []);
        assert.deepEqual(await of(medicines({directions: null, maximumOnly: '2'})), []);
    });

    it('a medicine that the patient reports needs a name and nothing else', async () => {
        const add = name => page => {
            page.model.addRow('medicines');
            if (name !== null) type(page, 'medicine.reportedMedication', 2, name);
        };
        assert.deepEqual(await of({}, add('FAKE vitamin')), []);
        assert.deepEqual(await of({}, add('  ')), ['error reportedName']);
        assert.deepEqual(await of({}, page => { add(null)(page); type(page, 'medicine.patientReportedUse', 2, 'FAKE daily'); }), ['error reportedName']);
    });

    it('a chart without an entry about allergies is refused, with the words of the page', async () => {
        assert.deepEqual(await of({allergies: ok([])}), ['error allergies']);
        assert.equal(read(ID, 'locale/en').messages[behaviour.checks.find(({id}) => id === 'allergies').message.text], 'Allergy Notation is Required (ie: NKDA)');
    });

    it('a chart without medicines is no fault', async () => assert.deepEqual(await of({medicines: ok([])}), []));

    it('nobody without a name in the list of clinicians can save', async () => {
        const page = await begin(ID, {facts: {...facts, 'provider.formattedName': null}, results: chart()});
        for (const name of FILLED) await page.run(name);
        assert.deepEqual(refusals(page), ['error provider']);
    });
});

/** A record of the earlier program. */
async function saved(rows = {}, {author = '101', results = {}, answers = {familyDrName: 'FAKE-Doe'}, record = {}} = {}) {
    const lines = entries => entries.map((values, at) => ({id: 'r' + at, values: Object.fromEntries(Object.entries(values).map(([name, text]) => [name, [text === '' ? 'BLANK' : 'VALUE', text]]))}));
    return open(ID, {facts, saved: answers, results: {author: ok([]), authorWithZeros: ok([]), ...results}, record: {isReadOnly: true, author, firstRelease: null, ...record},
        change(all) { all.answers.rows = {medicines: lines(rows.medicines ?? []), allergies: lines(rows.allergies ?? [])}; }});
}
const derived = (page, name) => page.model.value({derived: name}, {});

/** The lists that the classes of the two original programs wrote, as answers: each property of a row has a question. */
const lists = require('./bpmh-lists.json').rows;
function stored(name) {
    const rows = (text, child) => (found => Array.isArray(found) ? found : found.drugs)(JSON.parse(text)).map(one => Object.fromEntries(Object.entries(storage.fields)
        .filter(([, field]) => field.child === child && (one[field.key[0]] ?? null) !== null).map(([item, {key: [key]}]) => [item, typeof one[key] === 'object' ? JSON.stringify(one[key]) : String(one[key])])));
    return {medicines: rows(lists[name].drugs, 'medicines'), allergies: rows(lists[name].allergies, 'allergies')};
}
/** Line breaks of both kinds, signs of HTML and blanks at the end. */
const ODD = {how: 'Take 1 <b>TAB</b> & rest\r\nthen 2\n\n  with "food" \u4e2d', instruction: 'FAKE first line\nsecond <i>line</i>', note: 'FAKE <script>note</script> &amp; a < b\r\nsecond line\r\n'};
const odd = name => {
    const {medicines, allergies} = stored(name);
    return {medicines: [...medicines, {'medicine.what': 'FAKE <odd> 5 MG', 'medicine.how': ODD.how, 'medicine.instruction': ODD.instruction, 'medicine.why': 'FAKE why '}], allergies};
};
const NOTE = {familyDrName: 'FAKE-Doe', 'form.note': ODD.note, 'form.confirm': 'true'};

describe('a saved list', () => {
    it('is never compared with the chart of today', async () => {
        const page = await saved({medicines: [{'medicine.what': 'FAKE-Old'}]});
        for (const name of ['medicines', 'allergies', 'familyDoctor']) assert.equal(page.model.value(behaviour.operations[name].when, {}), false, name);
        for (const name of FILLED) await page.run(name);
        assert.deepEqual(shownRows(page), [['FAKE-Old', null, null]]);
        assert.deepEqual(behaviour.prefill.map(({record}) => record), ['always', 'always', 'always', 'always']);
        assert.equal(page.text('form.confirm'), null);
    });

    for (const name of Object.keys(lists)) it(`opens as it was confirmed, with what the original programs read in it (convert-15): ${name}`, async () => {
        const page = await saved(stored(name)), {oscar, carlos} = lists[name].read;
        const same = (names, expected) => assert.deepEqual(texts(page, 'medicines', names).map(line => line.map(text => text ?? '')), expected.map(line => line.map(text => text ?? '')));
        if (oscar) same(['medicine.what', 'medicine.how', 'medicine.why', 'medicine.instruction'], oscar.drugs);
        // The classes of CARLOS add the warnings to HOW; the page has them in lines of their own.
        same(['medicine.reportedMedication', 'medicine.what', 'medicine.why', 'medicine.patientReportedUse', 'medicine.instruction'], carlos.drugs.map(([reported, what, , ...rest]) => [reported, what, ...rest]));
        texts(page, 'medicines', ['medicine.how']).forEach(([how], at) => assert.ok(carlos.drugs[at][2].startsWith(how ?? ''), carlos.drugs[at][2]));
        const words = lines => lines.map(line => line.map(text => text ?? ''));
        assert.deepEqual(words(texts(page, 'allergies', ['allergy.description', 'allergy.reaction'])), words((oscar ?? carlos).allergies));
        assert.deepEqual(page.changes(), {});
    });

    it('cannot be changed or saved again, whatever is pressed, and keeps every sign (convert-4, convert-15)', async () => {
        const rows = odd('carlos-envelope'), page = await saved(rows, {answers: NOTE, results: chart()});
        const now = () => [...['medicines', 'allergies'].map(group => page.model.rows(group).map(({cells}) => Object.fromEntries([...cells].map(([id, cell]) => [id, cell.answer.text]).filter(([, text]) => text !== null)))), page.text('form.note'), page.text('form.confirm')];
        const before = now();
        assert.deepEqual(before, [rows.medicines, rows.allergies, ODD.note, 'true']);
        assert.equal(behaviour.lifecycle.readOnlyAfterSave, true);
        assert.equal(page.model.readOnly, true);
        for (const name of [...FILLED, 'readAgain', 'editCareTeam']) await page.run(name);
        type(page, 'medicine.how', 0, 'FAKE other');
        page.model.edit([[page.model.cell('form.note'), {state: 'VALUE', text: 'FAKE other'}]]);
        assert.deepEqual(now(), before);
        assert.deepEqual(page.model.patch(), {set: {}, rows: {}});
    });

    it('names the person who saved it, also when the table has lost the zeros of the number', async () => {
        const person = (number, name, ohipNumber = null) => ok([{number, formattedName: name, ohipNumber}]);
        assert.equal(derived(await saved({}, {results: {author: person('101', 'FAKE-Old, FAKE-Ben')}}), 'preparedBy'), 'FAKE-Old, FAKE-Ben');
        const page = await saved({}, {results: {authorWithZeros: person('000101', 'FAKE-Zero, FAKE-Zoe', '55')}});
        assert.deepEqual([derived(page, 'preparedBy'), derived(page, 'preparedNumber')], ['FAKE-Zero, FAKE-Zoe', '55']);
        // Two people behind one number: nobody is named.
        assert.equal(derived(await saved({}, {results: {author: person('101', 'FAKE-Old'), authorWithZeros: person('000101', 'FAKE-Zero')}}), 'preparedBy'), null);
        assert.equal(derived(await saved(), 'preparedBy'), null);
    });

    it('asks for the number with zeros only where a table of the earlier program can have lost them', async () => {
        const {when, input} = behaviour.operations.authorWithZeros;
        const asked = async options => { const page = await saved({}, options); return page.model.value(when, {}) === true ? page.model.value(input.number, {}) : null; };
        assert.deepEqual([await asked(), await asked({author: '999998'}), await asked({record: {firstRelease: '3.0.0'}})], ['000101', null, null]);
    });

    it('compares the repeats in the text of a prescription, in every language that it was written in', async () => {
        const notes = [];
        (function find(node) {
            if (Array.isArray(node)) return node.forEach(find);
            if (node?.kind === 'text' && node.text?.text === 'formBPMH.review.repeatConflict') notes.push(node.text.with);
            else if (node?.attributes?.role === 'note') return find(node.items[0].items.map(text => ({...text, text: {...text.text, with: {...text.text.with, when: node.when}}})));
            for (const child of [node?.items].flat()) if (child && typeof child === 'object') find(child);
        })(layout.pages);
        const {first, when} = notes.at(-1);
        const said = async (special, repeat) => {
            const page = await saved({medicines: [{'medicine.what': 'FAKE', ...(special && {'medicine.special': special}), ...(repeat && {'medicine.repeat': repeat})}]});
            const scope = {row: page.model.rows('medicines')[0]};
            return page.model.value(when, scope) === true ? page.model.value(first, scope) : null;
        };
        for (const label of ['Repeats:', 'Répétitions:', 'Repite:', 'Repetições:', 'ponownie:']) {
            assert.equal(await said(`FAKE-Drug\nTake 1 OD\nQty:30 ${label}2`, '3'), '2', label);
            assert.equal(await said(`FAKE-Drug\nTake 1 OD\nQty:30 ${label}3`, '3'), null, label);
        }
        assert.deepEqual([await said('FAKE-Drug\nTake 1 OD', '3'), await said(null, '3'), await said('FAKE Qty:30 Repeats:2', null), await said('FAKE Repeats:2 Repeats:4', '3')], [null, null, null, null]);
    });

    it('has the allergies in one line for the paper, numbered as BpmhFormBean did', async () => {
        const line = async allergies => derived(await saved({allergies}), 'allergyLine');
        assert.equal(await line([{'allergy.description': 'FAKECILLIN', 'allergy.reaction': 'FAKE rash'}, {'allergy.description': 'FAKE latex'}]), '1. FAKECILLIN , RX: FAKE rash 2. FAKE latex');
        const many = await line(Array.from({length: 45}, (_, at) => ({'allergy.description': `FAKE-${at}`})));
        assert.deepEqual([many.startsWith('FAKE-0; FAKE-1; '), many.endsWith('; FAKE-44')], [true, true]);
        assert.equal(await line([]), null);
        assert.equal(await line([{'allergy.reaction': 'FAKE rash'}]), '1. Unknown , RX: FAKE rash');
    });
});

describe('the package', () => {
    it('keeps both lists in their old columns, and says what every property means', () => {
        assert.equal(storage.backend, 'continued');
        assert.deepEqual(storage.children, {medicines: {kind: 'list', column: 'drugs', group: 'medicines', at: 'drugs'}, allergies: {kind: 'list', column: 'allergies', group: 'allergies'}});
        for (const {id, type: kind, items = []} of form.pages[0].items) if (kind === 'group') for (const item of items) assert.ok(item.text && storage.fields[item.id].child === id, item.id);
    });

    it('locks no answer of a list, so that every answer of the page reaches the save', () => {
        for (const {items = [], ...single} of form.pages[0].items) for (const item of [single, ...items]) assert.notEqual(item.readOnly, true, item.id);
    });

    it('prints a list only after it was saved', () => {
        assert.deepEqual(behaviour.commands.printList.steps, [{do: 'print', report: 'print', save: 'always'}]);
        assert.equal(reports.reports.print.shows, 'saved');
    });

    it('draws the tick only for an answer, and says when there is none (COR-112)', () => {
        const marks = reports.reports.print.sheets[0].marks.filter(({when}) => JSON.stringify(when)?.includes('form.confirm'));
        assert.deepEqual(marks.map(({kind, when, text}) => [kind, when, text]), [['mark', {eq: [{item: 'form.confirm'}, true]}, undefined], ['caption', {missing: {item: 'form.confirm'}}, '(not recorded)']]);
    });
});

describe('the words', () => {
    const page = markup('pharmaForms/formBPMH.jsp', 'carlos'), root = LOCAL.originalPages[0];
    const names = {en: undefined, fr: 'fr', es: 'es', pl: 'pl', 'pt-BR': 'pt_BR'};
    /** COR-129: two misprints that only the English words had. COR-130: the note about an order of the date of birth that was never true. COR-135: a letter at the end of eleven Polish labels. */
    const corrected = text => text.replace('Name,strength', 'Name, strength').replace('For eample', 'For example').replace(/\s*<span.*/, '').replace(/\u017a$/, '').trim();

    for (const [language, name] of Object.entries(names)) {
        it('of the original page: ' + language, () => {
            const original = resources(root, name), own = messages(ID, language);
            for (const [key, text] of Object.entries(own)) {
                const found = original.get('colcamex.' + key) ?? original.get('form.' + key);
                if (found === undefined) continue;
                assert.equal(text.replace(/\{first\}/g, '{0}').replace(/\{second\}/g, '{1}'), corrected(found.replace(/''/g, "'")), key);
            }
        });
    }

    it('no Polish label ends with a stray letter (COR-135)', () => {
        const original = resources(root, 'pl'), wrong = [...original].filter(([key, text]) => /form(al)?BPMH\./.test(key) && /\u017a$/.test(text.trim())).map(([key]) => key.replace(/^(colcamex|form)\./, ''));
        const own = messages(ID, 'pl');
        assert.equal(wrong.filter(key => key in own).length, 11);
        assert.deepEqual(Object.entries(own).filter(([, text]) => /\u017a$/.test(text)), []);
    });

    it('are all there', () => {
        // The review of CARLOS that this package does in another way: an error page for a list that cannot be read, and rows that the server took out.
        const other = /error\.confirm|review\.(unreadableHistory|removed|removedDraft|cannotPrint)|^global\./;
        const own = messages(ID, 'en');
        const missing = [...new Set([...page.matchAll(/<fmt:message\s+key="([^"]+)"/g)].map(([, key]) => key))].filter(key => !(key.replace(/^(colcamex|form)\./, '') in own) && !other.test(key));
        assert.deepEqual(missing, []);
    });
});

describe('the page', {skip: !process.env.FORM_BROWSER}, () => {
    const initial = {'form.confirm': 'false', familyDrName: DOCTOR.name, familyDrPhone: DOCTOR.phone};
    const visit = async (options, look) => {
        const page = await browse(ID, {facts, ...options});
        try {
            await page.page.waitForTimeout(300);
            await look(page, async selector => (await page.page.locator(selector).innerText()).replace(/\s+/g, ' ').trim());
            assert.deepEqual(page.faults, []);
        } finally {
            await page.close();
        }
    };
    const FORM = '#native-form';

    it('shows both lists with the day first in "Prepared on" (COR-132), marks what is missing, and adds and removes a medicine of the patient', () => visit({results: chart({medicines: ok([METFORMIN, {...RAMIPRIL, reason: null}])}), initial}, async ({page}, text) => {
        const words = await text(FORM);
        for (const expected of ['Prepared by: FAKE-Muster, FAKE-Anna (012345)', 'Prepared on (dd/mm/yyyy): 01/03/2026', 'FAKECILLIN , RX: FAKE rash', 'Verify dispensing quantity. Written: 30. Chart: 60.',
            'Verify repeats. Written: 2. Chart: 3.', 'Recorded minimum 1. Maximum unconfirmed.', 'Missing Medication Data', 'Fax #: Unknown']) assert.ok(words.includes(expected), expected);
        assert.equal(await page.locator('.pk-cell-missing').count(), 1);
        await page.getByRole('button', {name: 'Add a patient-reported medicine'}).click();
        await page.locator('[data-item="medicine.reportedMedication"]').last().fill('FAKE vitamin');
        await page.getByRole('button', {name: 'Remove this medicine'}).click();
        await page.locator('dialog.nf-dialog[open]').getByRole('button', {name: 'Remove'}).click();
        assert.equal(await page.getByRole('button', {name: 'Remove this medicine'}).count(), 0);
    }));

    it('a lookup that failed or was denied is said in its own place', () => visit({results: {medicines: failed, allergies: denied, familyDoctor: failed}, initial: {'form.confirm': 'false'}}, async ({page}, text) => {
        const tables = await Promise.all([1, 2, 3].map(async at => (await page.locator(`${FORM} table`).nth(at).innerText()).replace(/\s+/g, ' ')));
        for (const words of tables) assert.match(words, /not available/i);
        assert.equal((await text(FORM)).includes('Allergy Notation is Required'), false);
    }));

    it('an old list is read-only, says what is kept beside it, and offers no change', () => visit({saved: {familyDrName: 'FAKE-Doe'}, record: {isReadOnly: true, author: '101', firstRelease: null},
        change(all) {
            all.results = {author: ok([{number: '101', formattedName: 'FAKE-Old, FAKE-Ben', ohipNumber: null}]), authorWithZeros: ok([])};
            all.answers.rows = {medicines: [{id: 'm1', values: {'medicine.what': ['VALUE', 'FAKE-Metformin'], 'medicine.how': ['VALUE', 'Take 1\nBID'], 'medicine.atc': ['VALUE', 'FAKE-A10'], 'medicine.instruction': ['VALUE', 'FAKE food']}}],
                allergies: [{id: 'a1', values: {'allergy.description': ['VALUE', 'FAKECILLIN']}}]};
        }}, async ({page}, text) => {
        const words = await text(FORM);
        for (const expected of ['Prepared by: FAKE-Old, FAKE-Ben (Unknown)', 'Last saved on (dd/mm/yyyy): 05/01/2026', 'FAKE-Metformin', '(not recorded)', 'Phone #: Unknown']) assert.ok(words.includes(expected), expected);
        // "Close" belongs to the notice about the details.
        assert.deepEqual((await page.locator(`${FORM} button:visible`).allInnerTexts()).filter(label => label !== 'Close'), ['print']);
        assert.equal(await page.locator('[data-item="medicine.instruction"]').first().isEditable(), false);
    }));

    for (const language of ['en', 'fr', 'es', 'pl', 'pt-BR']) it(`a saved list shows every word as it was stored, also with a draft beside it: ${language} (convert-4, convert-15, convert-106)`, () => {
        const rows = odd('carlos-envelope'), own = messages(ID, language);
        const lines = (entries, name) => entries.map((values, at) => ({id: name + at, values: Object.fromEntries(Object.entries(values).map(([item, text]) => [item, [text === '' ? 'BLANK' : 'VALUE', text]]))}));
        return visit({saved: NOTE, record: {isReadOnly: true, author: '101', firstRelease: null}, change(all) {
            Object.assign(all, {results: {author: ok([]), authorWithZeros: ok([])}, draft: {saved: '2026-02-28T10:00:00', page: null, isOlder: false, set: {'form.note': 'FAKE draft'}, rows: {medicines: []}}});
            all.form.language = language;
            Object.assign(all.messages, own);
            all.answers.rows = {medicines: lines(rows.medicines, 'm'), allergies: lines(rows.allergies, 'a')};
        }}, async ({page, backend}) => {
            const seen = await page.evaluate(root => {
                const form = document.querySelector(root), read = item => [...form.querySelectorAll(`[data-item="${item}"]`)].map(control => control.value ?? control.textContent);
                return {what: read('medicine.what'), how: read('medicine.how'), why: read('medicine.why'), instruction: read('medicine.instruction'), allergies: read('allergy.description'), note: read('form.note'),
                    words: form.innerText, made: form.querySelectorAll('odd, b, script, food').length, open: [...form.querySelectorAll('input, textarea, select')].filter(control => control.checkVisibility() && !control.disabled && !control.readOnly).map(control => control.dataset.item ?? control.name)};
            }, FORM);
            // A box of a page knows one kind of line break; the answer keeps both (the test without a page).
            const plain = text => (text ?? '').replace(/\r\n/g, '\n'), wanted = item => rows.medicines.map(line => plain(line['medicine.' + item]));
            for (const item of ['what', 'how', 'why']) assert.deepEqual(seen[item].map(plain), wanted(item), item);
            assert.deepEqual(seen.instruction.map(plain).filter(Boolean), wanted('instruction').filter(Boolean));
            assert.deepEqual(seen.allergies, ['FAKECILLIN', 'NKDA']);
            assert.deepEqual(seen.note.map(plain), [plain(ODD.note)]);
            assert.equal(seen.made, 0, 'words are never read as tags');
            assert.deepEqual(seen.open, []);
            assert.ok(seen.words.includes(own['formBPMH.savedon'] ?? messages(ID, 'en')['formBPMH.savedon']));
            assert.equal(await page.locator('dialog.nf-dialog[open]').count(), 0);
            assert.deepEqual(['nativeSave', 'nativeDraft'].flatMap(route => backend.bodies(route)), []);
        });
    });

    it('a stored list that cannot be read is said in its own place, with the stored text beside the form', () => visit({saved: {familyDrName: 'FAKE-Doe'}, record: {isReadOnly: true, author: '101', firstRelease: null},
        change(all) {
            const own = name => form.pages[0].items.find(({id}) => id === name).items.map(({id}) => id);
            all.results = {author: ok([]), authorWithZeros: ok([])};
            all.unavailable = [...own('medicines'), ...own('allergies')];
            all.undisplayed = [{label: 'drugs', text: '[{"what":"FAKE-Metf', group: 'answers'}];
        }}, async ({page}, text) => {
        const tables = await Promise.all([1, 3].map(async at => (await page.locator(`${FORM} table`).nth(at).innerText()).replace(/\s+/g, ' ')));
        for (const words of tables) assert.match(words, /not available$/i);
        assert.ok((await text(FORM)).includes('drugs: [{"what":"FAKE-Metf'));
        assert.equal((await text(FORM)).includes('Allergy Notation is Required'), false);
    }));
});
