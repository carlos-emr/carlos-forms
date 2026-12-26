/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/** Health passport: what a new one takes from the chart, compared with the code of both pages of both originals, and what the page says and asks. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {notices, rows, wordsOf} = require('./labs-form.cjs');
const {LOCAL, original, read, seen, use} = require('./pressed-form.cjs');

const ID = 'health-passport';
const EDITIONS = [['CARLOS', 0], ['OSCAR 19', 1]];
const PAGES = ['formbchppg1.jsp', 'formbchppg2.jsp'];
const RETIRED = {Flu: 'Inf', HepA: 'HA', HepB: 'HB', MMRV: 'MMR-Var', VZ: 'Var'};
// Entries of the list of preventions that are no vaccines, as PreventionItems.xml has them under "Screenings" and "Other".
const SCREENINGS = ['PAP', 'FOBT', 'Smoking', 'Tuberculosis', 'MAM', 'OtherB'];
const slashes = date => date ? date.split('-').reverse().join('/') : null;

/**
 * Runs the Java code with which a page of the original filled itself from the chart. Only declarations, casts and the calls of the chart are
 * rewritten; every condition, name and count is the one of the page.
 */
function filled(file, root, chart, properties = {}) {
    const page = fs.readFileSync(path.join(LOCAL.originalPages[root], file), 'utf8');
    const start = page.indexOf('// if this is a new form automatically fill as much as possible');
    const code = page.slice(start, page.indexOf('%>', start))
        .replace(/ArrayList<Map<String, ?Object>> (?=vaccines)|Map<String, ?Object> (?=vacHash)|RxPrescriptionData(\.Prescription\[])? (?=\w+ = )|\b(int|String|boolean|Date) (?=\w+( = |=|;))/g, 'let ')
        .replace(/\((String|Date)\) /g, '').replaceAll('.length()', '.length').replace(/new ArrayList<Map<String, ?Object>>\(\)/g, 'list([])').replace(/catch \(\S+ (\w+)\)/g, 'catch ($1)')
        .replace(/io\.github\.carlos_emr\.carlos\.prevention\.PreventionTypeAliases\.current/g, 'current');
    const values = {...properties};
    const props = {getProperty: (name, usual) => values[name] ?? usual ?? null, setProperty(name, value) { values[name] = value; }};
    const list = entries => ({size: () => entries.length, get: index => ({get: name => entries[index][name]})});
    const medication = ({brand, custom, date, dose, frequency}) => ({
        getBrandName: () => brand, getCustomName: () => custom, getRxDate: () => date, getDosageDisplay: () => dose, getFullFrequency: () => dose + ' ' + frequency});
    const vaccine = ({type, date}) => ({type, prevention_date: date + ' 00:00', prevention_date_asDate: date, prevention_date_no_time: date});
    const names = ['props', 'demoNo', 'request', 'preventionsUnreadable', 'LoggedInInfo', 'PreventionData', 'RxPrescriptionData', 'UtilDateUtilities', 'list', 'current'];
    const equals = Object.getOwnPropertyDescriptor(String.prototype, 'equals');
    Object.defineProperty(String.prototype, 'equals', {configurable: true, value(other) { return String(this) === other; }}); // Java compares texts by a method
    try {
        new Function(...names, code)(props, 1, null, false, {getLoggedInInfoFromSession: () => null}, {getPreventionData: () => list(chart.vaccines.map(vaccine)), logUnreadable() {}},
            class { getPrescriptionsByPatient() { return chart.medications.map(medication); } },
            {StringToDate: text => text.slice(0, 10), DateToString: slashes}, list, type => RETIRED[type] ?? type);
    } finally {
        if (equals) Object.defineProperty(String.prototype, 'equals', equals);
        else delete String.prototype.equals;
    }
    return values;
}

/** Both pages of the original one after the other: the second one read the answers that were saved from the first. */
const originalFilling = (root, chart) => filled(PAGES[1], root, chart, {...filled(PAGES[0], root, chart), pg2_medName1: '', pg2_fluDate1: '', pg2_otherVac1: ''});

/** Amount and frequency as medication.list gives them: "0" without a frequency says nothing, and "PRN" is added unless the frequency says it. */
function schedule({dose, frequency, prn}) {
    const text = dose === '0' && !frequency ? '' : [dose, frequency].filter(Boolean).join(' ');
    return !prn || /\bPRN\b/i.test(text) ? text : `${text} PRN`.trim();
}

/** The same chart as the operations of CARLOS give it. A type that is not in the list of the clinic has no category. */
const results = ({medications = [], vaccines = []}) => ({
    medications: rows(...medications.map(({brand, custom, date, partial, dose, frequency, prn = false}, index) => ({id: String(index), name: brand || custom || null, startDate: date, startText: date ?? partial, dose: dose || null,
        frequency, prn, schedule: schedule({dose, frequency, prn}) || null}))),
    vaccines: rows(...vaccines.map(({type, date, partial, status = 'given', category = SCREENINGS.includes(type) ? 'screening' : 'immunization'}, index) => ({
        id: String(index), type: RETIRED[type] ?? type, date, dateText: date ?? partial, status, category})))});
const fresh = ({medications, vaccines, ...options} = {}) => use(ID, {results: results({medications, vaccines}), facts: {'mrp.lastName': 'FAKEDOC', 'mrp.ohipNumber': '12345'}, ...options});

/** Compares every medication and vaccine box of both pages. */
function same(form, expected) {
    const boxes = read(ID, 'form').pages.flatMap(({items}) => items).filter(({id}) => /(date|medName|dose|howOften|otherVac)\d*$|Date\d$/i.test(id) && id !== 'pg1_formDate');
    assert.equal(boxes.length, 4 * 28 + 12 * 7 + 6);
    for (const {id, type} of boxes) assert.equal((type === 'date' ? slashes(form.text(id)) : form.text(id)) ?? '', expected[id] ?? '', id);
}

function random(seed) {
    let state = seed;
    return limit => (state = (state * 48271) % 2147483647) % limit;
}
const day = number => new Date(Date.UTC(1990, 0, 1) + number * 86400000).toISOString().slice(0, 10);

describe(ID + ': a new passport', () => {
    it('has the medications and vaccines that both originals entered', async () => {
        const TYPES = ['Flu', 'Pneu-C', 'Td', 'HepA', 'HepB', 'MMR', 'Tdap', 'VZ', 'Men-C-C', 'HPV', 'Zoster', 'PAP', 'Rab'];
        for (let seed = 1; seed <= 40; seed++) {
            const next = random(seed * 7919);
            const medications = Array.from({length: [0, 1, 14, 15, 28, 33][seed % 6]}, (_, index) => ({brand: next(4) ? `FAKEDRUG ${index} mg` : null, custom: `FAKE mixture ${index}`,
                date: day(next(13000)), dose: ['1', '1-2', '0.5', '0'][next(4)], frequency: ['BID', 'OD', 'Q4-6H', ''][next(4)]}));
            const vaccines = Array.from({length: next(70)}, () => ({type: TYPES[next(3 + seed % 11)], date: day(next(13000))})).sort((one, other) => one.date < other.date ? -1 : 1);
            const form = await fresh({medications, vaccines});
            for (const [, root] of EDITIONS) {
                const expected = originalFilling(root, {medications, vaccines: vaccines.filter(({type}) => !SCREENINGS.includes(type))}); // the pages gave PAP a place of a vaccine (G44)
                for (const [name, value] of Object.entries(expected)) {
                    if (/howOften/.test(name)) expected[name] = value === '0 ' ? '' : value.trimEnd(); // without a frequency the page left a blank behind the dose
                    if (/otherVac/.test(name)) expected[name] = RETIRED[value] ?? value; // OSCAR 19 wrote the name of its time
                }
                same(form, expected);
            }
        }
    });

    it('fills influenza, hepatitis A and B from the names in use now, which OSCAR 19 no longer found (COR-27)', async () => {
        const vaccines = [['Inf', '2024-10-01'], ['HA', '2024-11-02'], ['HB', '2024-12-03'], ['MMR', '2025-01-04']].map(([type, date]) => ({type, date}));
        const old = originalFilling(1, {medications: [], vaccines});
        assert.deepEqual([old.pg1_fluDate1, old.pg1_hepaDate1, old.pg1_hepbDate1, old.pg1_otherVac], [undefined, undefined, undefined, 'Inf']);
        const form = await fresh({vaccines});
        assert.deepEqual(['pg1_fluDate1', 'pg1_hepaDate1', 'pg1_hepbDate1', 'pg1_otherVac', 'pg1_otherDate1'].map(form.text), ['2024-10-01', '2024-11-02', '2024-12-03', 'MMR', '2025-01-04']);
        same(form, originalFilling(0, {medications: [], vaccines}));
    });

    it('has no vaccine that was refused or not possible, but those given elsewhere (COR-17)', async () => {
        const vaccines = [{type: 'Inf', date: '2023-10-01', status: 'refused'}, {type: 'Inf', date: '2024-10-01', status: 'external'}, {type: 'HB', date: '2024-10-02', status: 'ineligible'},
            {type: 'MMR', date: '2024-10-03', status: 'refused'}, {type: 'Var', date: '2024-10-04'}];
        assert.equal(originalFilling(0, {medications: [], vaccines}).pg1_fluDate1, '01/10/2023');
        const form = await fresh({vaccines});
        assert.deepEqual(['pg1_fluDate1', 'pg1_fluDate2', 'pg1_hepbDate1', 'pg1_otherVac', 'pg1_otherDate1', 'pg2_otherVac1'].map(form.text), ['2024-10-01', null, null, 'Var', '2024-10-04', null]);
    });

    it('says "PRN" on both pages, with and without a frequency, and only once (G44)', async () => {
        const special = {0: {dose: '1-2', frequency: 'BID', prn: true}, 1: {dose: '1', frequency: 'BID prn', prn: true}, 2: {dose: '1', frequency: '', prn: true}, 14: {dose: '1-2', frequency: 'BID', prn: true}, 27: {dose: null, frequency: '', prn: true}};
        const medications = Array.from({length: 28}, (_, index) => ({brand: `FAKEDRUG ${index + 1}`, date: '2026-01-02', dose: '1', frequency: 'BID', ...special[index]}));
        for (const [, root] of EDITIONS) assert.doesNotMatch(Object.values(originalFilling(root, {medications, vaccines: []})).join(), /PRN/, 'both pages left it out');
        const form = await fresh({medications});
        assert.deepEqual(['pg1_howOften1', 'pg1_howOften2', 'pg1_howOften3', 'pg1_howOften4', 'pg2_howOften1', 'pg2_howOften14'].map(form.text), ['1-2 BID PRN', '1 BID prn', '1 PRN', '1 BID', '1-2 BID PRN', 'PRN']);
    });

    it('keeps the six places for other vaccines free of examinations, smoking and tuberculosis tests (G44)', async () => {
        const screenings = SCREENINGS.map((type, index) => ({type, date: `2020-01-0${index + 1}`}));
        const others = ['MMR', 'Tdap', 'Var', 'HPV', 'RZV', 'Rab'], vaccines = [...screenings, ...others.map((type, index) => ({type, date: `2021-01-0${index + 1}`}))];
        for (const [, root] of EDITIONS) assert.equal(originalFilling(root, {medications: [], vaccines}).pg1_otherVac, 'PAP', 'both pages gave the first place to an examination');
        const form = await fresh({vaccines});
        assert.deepEqual(['pg1_otherVac', ...[1, 2, 3, 4, 5].map(number => `pg2_otherVac${number}`)].map(form.text), others);
        assert.deepEqual(['pg1_otherDate1', 'pg1_otherDate2', 'pg2_other5Date1'].map(form.text), ['2021-01-01', null, '2021-01-06']);
        assert.deepEqual(notices(form), [], 'an examination is not missed on a list of vaccines');
    });

    it('names the doctor of the patient with the number, and nobody when the chart has none', async () => {
        const form = await fresh();
        assert.deepEqual(['pg1_md', 'pg1_msp', 'pg1_patientName', 'pg1_phn', 'pg1_phone', 'pg1_formDate'].map(form.text),
            ['Dr. FAKEDOC', '12345', 'FAKE-Moss, FAKE-Robin', '1234567890', '555-0100  555-0101', '2026-06-15']);
        const none = await fresh({facts: {'mrp.lastName': null, 'mrp.ohipNumber': null}});
        assert.deepEqual(['pg1_md', 'pg1_msp'].map(none.text), [null, null]);
    });

    it('can be saved with the longest names of the chart', async () => {
        const long = 'FAKE'.repeat(60);
        const form = await fresh({facts: {'patient.lastName': 'FAKE' + 'n'.repeat(56), 'patient.firstName': 'FAKE' + 'm'.repeat(56), 'mrp.lastName': 'FAKE'.repeat(15)},
            medications: [{brand: long, date: '2026-01-02', dose: '100.125-200.125', frequency: 'q'.repeat(120)}], vaccines: [{type: 'FAKE vaccine of the clinic with a long name', date: '2026-01-02'}]});
        assert.deepEqual([form.text('pg1_medName1'), form.text('pg1_patientName').length], [long, 122]);
        assert.deepEqual(form.problems('save'), []);
    });

    it('is not filled again when it was saved', async () => {
        const {operations, prefill} = read(ID, 'behaviour');
        assert.deepEqual(Object.values(operations).map(({when}) => when), [{record: 'isNew'}, {record: 'isNew'}]);
        assert.equal(prefill.filter(({record}) => record).length, 0);
        const form = await use(ID, {saved: {pg1_patientName: 'FAKE'}, results: {}});
        assert.deepEqual(notices(form), []);
    });
});

describe(ID + ': what the passport could not take from the chart', () => {
    it('is said on the page', async () => {
        const vaccines = [...Array.from({length: 16}, (_, year) => ({type: 'Inf', date: `${2000 + year}-10-01`})), {type: 'Td', date: null, partial: '2019'},
            ...['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((letter, index) => ({type: 'FAKE-' + letter, date: `2020-0${index + 1}-01`}))];
        const medications = Array.from({length: 30}, (_, index) => ({brand: `FAKEDRUG ${index + 1}`, date: index ? '2026-01-02' : null, partial: index ? undefined : '2015-03', dose: '1', frequency: 'OD'}));
        const form = await fresh({medications, vaccines});
        assert.deepEqual(notices(form), [
            'The chart has 30 medications that were not stopped. The passport has room for 28. The last 2 are missing here. Compare it with the list of medications.',
            'The chart has more dates than the passport has boxes. The latest dates are missing here: Flu (16 dates, room for 14).',
            'The passport has rows for 6 other vaccines. The chart has more, which are missing here: FAKE-G 2020-07-01, FAKE-H 2020-08-01.',
            'The chart has no complete date for: FAKEDRUG 1 2015-03. The date box is empty.', 'The chart has no complete date for: Td 2019. The date box is empty.']);
        assert.deepEqual([form.text('pg1_date1'), form.text('pg1_medName1'), form.text('pg1_date2')], [null, 'FAKEDRUG 1', '2026-01-02'], 'an empty date does not move the next one up');
    });

    it('names every medication without a dose, with the dose 0 or without a name (G44)', async () => {
        const medications = [{brand: 'FAKEDRUG A', date: '2026-01-02', dose: null, frequency: 'BID'}, {brand: 'FAKEDRUG B', date: '2026-01-02', dose: '0', frequency: 'BID'},
            {date: '2026-01-03', dose: '1', frequency: 'OD'}, {date: null, partial: '2015-03', dose: null, frequency: ''}];
        const form = await fresh({medications});
        assert.deepEqual(['pg1_dose1', 'pg1_howOften1', 'pg1_dose2', 'pg1_howOften2'].map(form.text), [null, 'BID', '0', '0 BID']);
        assert.deepEqual(notices(form).filter(text => !text.startsWith('The chart has no complete date')), ['The chart has no complete dose, or the dose 0, for: FAKEDRUG A, FAKEDRUG B, 2015-03. Look at the prescription and enter the dose.',
            'The chart has a medication without a name, prescribed: 2026-01-03, 2015-03. Look at the prescription and enter the name.']);
    });

    it('names what may be a vaccine, and never enters it as one (G44, G42)', async () => {
        const vaccines = [{type: 'FAKE-X', date: '2024-01-02', category: null}, {type: 'FAKE-Y', date: null, partial: '2019', category: null, status: 'external'}, {type: 'FAKE-Z', date: '2024-01-03', category: null, status: 'refused'},
            {type: 'MMR', date: '2024-01-04', status: 'unknown'}, {type: 'Td', date: '2024-01-05', status: null}, {type: 'PAP', date: '2024-01-06', status: null}, {type: 'Pneu-C', date: '2024-01-07', category: null}];
        const form = await fresh({vaccines});
        assert.deepEqual(['pg1_otherVac', 'pg1_otherDate1', 'pg1_tdDate1'].map(form.text), [null, null, null]);
        assert.equal(form.text('pg1_pneumoVaccDate1'), '2024-01-07', 'a type that has a row of its own is a vaccine, also when the list of the clinic does not have it');
        assert.deepEqual(notices(form), ['The list of preventions does not say whether these are vaccines: FAKE-X 2024-01-02, FAKE-Y 2019. They are not on the passport. Enter those that are.',
            'The chart does not say whether these were given: MMR 2024-01-04, Td 2024-01-05. They are not on the passport.']);
    });

    it('is said for both lists when they cannot be read, and never looks like none', () => {
        for (const {unavailable} of Object.values(read(ID, 'behaviour').operations)) assert.match(unavailable, /could not be read.*does not mean that/);
    });

    it('is nothing for an ordinary chart', async () => {
        const form = await fresh({medications: [{brand: 'FAKEDRUG', date: '2026-01-02', dose: '1', frequency: 'OD'}], vaccines: [{type: 'Inf', date: '2025-10-01'}]});
        assert.deepEqual(notices(form), []);
    });
});

describe(ID + ': saving, printing and turning the page', () => {
    const CHECK = ['onPrint', 'onSave', 'onSaveExit', 'reset', 'checkAllDates', 'valDate', 'isDate', 'DaysArray', 'daysInFebruary', 'stripCharsInBag', 'isInteger'];
    const globals = 'var dtCh = "/"; var minYear = 1900; var maxYear = 9900; var strYr, month, day, year;';
    const page = (number, root, values, agrees = true) => {
        const checked = [...fs.readFileSync(path.join(LOCAL.originalPages[root], PAGES[number]), 'utf8').matchAll(/valDate\(document\.forms\[0]\.(\w+)\)/g)].map(([, name]) => name);
        return Object.assign(original(PAGES[number], CHECK, {submit: '', ...Object.fromEntries(checked.map(name => [name, ''])), ...values}, {root, globals, agrees, written: {project_home: 'carlos', 'getContextPath': '/carlos'}}), {checked});
    };

    it('asks the two questions of both pages before it saves, and none before it prints', () => {
        const {confirmSave} = read(ID, 'behaviour').lifecycle;
        const {messages} = read(ID, 'locale/en');
        for (const [, root] of EDITIONS) for (const number of [0, 1]) for (const [submission, call] of [['save', 'onSave'], ['saveExit', 'onSaveExit']]) {
            const old = page(number, root, {});
            old.call(call);
            const asked = confirmSave[submission];
            assert.deepEqual(old.said, [['confirm', messages[asked.text]]]);
            const printed = page(number, root, {});
            assert.equal(printed.call('onPrint'), true);
            assert.deepEqual(printed.said, []);
        }
        assert.equal(confirmSave.print, undefined);
    });
    it('prints both pages together, without a question', async () => {
        const form = await fresh();
        assert.deepEqual(await form.push('printForm'), []);
        assert.equal(form.printed.length, 1);
        assert.deepEqual(read(ID, 'reports').reports.print.sheets.map(({background}) => background.page), [1, 2]);
    });

    it('refuses the dates that both originals refused', async () => {
        const boxes = {0: 'pg1_fluDate3', 1: 'pg2_other5Date7'};
        const form = await fresh();
        const texts = ['31/12/2024', '29/02/2024', '29/02/2023', '31/04/2024', '32/01/2024', '12/13/2024', '1/2/2024', '01/02/24', '2024/02/01', 'FAKE', '01/02/1899', '01/02/1900', '01/0a/2024', ''];
        for (const [, root] of EDITIONS) for (const number of [0, 1]) for (const text of texts) {
            const old = page(number, root, {[boxes[number]]: text}).call('checkAllDates');
            await form.type(boxes[number], text);
            for (const event of ['save', 'print']) assert.deepEqual([text, event, form.problems(event).filter(([severity]) => severity === 'error').length === 0], [text, event, old]);
        }
        await form.type(boxes[0], '01-02-2024'); // refused by the pages; read in the order of the box here
        assert.deepEqual([form.text(boxes[0]), form.problems('save')], ['2024-02-01', []]);
        for (const [, root] of EDITIONS) assert.equal(page(0, root, {[boxes[0]]: '01/02/2024/3'}).call('checkAllDates'), true); // the pages did not see the rest
        await form.type(boxes[0], '01/02/2024/3');
        assert.equal(form.problems('save').length, 1);
    });

    it('checks every date box of both pages', async () => {
        const dates = read(ID, 'form').pages.map(({items}) => items.filter(({type}) => type === 'date').map(({id}) => id));
        for (const number of [0, 1]) for (const [, root] of EDITIONS) {
            const {checked} = page(number, root, {});
            assert.deepEqual(checked.filter(name => !dates[number].includes(name)), []);
        }
        const form = await fresh();
        for (const id of dates.flat()) {
            await form.type(id, '31/02/2024');
            assert.equal(form.problems('save').length, 1, id);
            await form.type(id, '');
        }
    });

    it('opens the page of the last save, as formbchp.jsp did', () => {
        for (const [, root] of EDITIONS) assert.match(fs.readFileSync(path.join(LOCAL.originalPages[root], 'formbchp.jsp'), 'utf8'), /getProperty\("c_lastVisited"/);
        const {record} = read(ID, 'storage');
        assert.deepEqual(record.page, {column: 'c_lastVisited', codes: {'page-1': 'pg1', 'page-2': 'pg2'}});
        assert.deepEqual(read(ID, 'layout').pages.map(({id}) => id), ['page-1', 'page-2']);
    });

    it('says "VIEW PAGE" only to somebody who reads', async () => {
        for (const isReadOnly of [false, true]) {
            const form = await use(ID, {saved: {pg1_patientName: 'FAKE'}, results: {}, record: {isReadOnly}});
            for (const {items} of form.data.layout.pages) assert.equal(items.map(item => wordsOf(form, item)).join('').includes('VIEW PAGE'), isReadOnly);
        }
    });

    it('names the vaccine and "date" for every date box', () => {
        for (const {id, type, text} of read(ID, 'form').pages.flatMap(({items}) => items)) if (type === 'date') assert.match(text, /date/i, id);
    });
});

describe(ID + ': in the browser', {skip: !process.env.FORM_BROWSER}, () => {
    // The server sends the words of the package with an operation that gave nothing (OperationRunner).
    const failed = (name, state) => ({state, rows: [], message: read(ID, 'behaviour').operations[name].unavailable});
    it('says that a list could not be read, and that this does not mean none', () => seen(ID, {results: {medications: failed('medications', 'failed'), vaccines: failed('vaccines', 'denied')}}, async ({page, field}) => {
        const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
        for (const {unavailable} of Object.values(read(ID, 'behaviour').operations)) assert.ok(text.includes(unavailable), unavailable);
        assert.equal(await field('pg1_medName1').inputValue(), '');
    }));
    it('shows what the chart gave, and names what has no box', () => seen(ID, {results: results({
        medications: Array.from({length: 30}, (_, index) => ({brand: 'FAKEDRUG ' + index, date: '2026-01-02', dose: '1', frequency: 'OD'})), vaccines: [{type: 'Inf', date: '2025-10-01'}]})}, async ({page, field, button, answer, sent}) => {
        assert.equal(await field('pg1_medName1').inputValue(), 'FAKEDRUG 0');
        assert.match(await field('pg1_fluDate1').inputValue(), /2025/);
        await page.getByText('The chart has 30 medications that were not stopped. The passport has room for 28. The last 2 are missing here.').waitFor();
        await button('Save and Exit').click();
        await answer('Are you sure you wish to save and close this window?', 'Cancel');
        assert.equal(sent('save'), 0);
    }));
});
