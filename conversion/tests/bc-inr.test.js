/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * INR record of British Columbia against the scripts of formbcinr.jsp and the import of FrmBCINRRecord in OSCAR 19 and in original CARLOS.
 *
 *   node --test tests/bc-inr.test.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {LOCAL} = require('./visits-form.cjs');
const {open, original, read, whole} = require('./antenatal-form.cjs');

const ID = 'bc-inr', PAGE = 'formbcinr.jsp';
const ROWS = Array.from({length: 20}, (_, at) => at + 1);
const behaviour = read(ID, 'behaviour');
const nodes = [];
(function walk(items) { for (const node of items) if (typeof node === 'object') { nodes.push(node); walk(node.items ?? []); } })(read(ID, 'layout').pages[0].items);
const lines = nodes.filter(({tag, styleWhen}) => tag === 'tr' && styleWhen);

const dayFirst = text => /^\d{4}-/.test(text) ? text.split('-').reverse().join('/') : text;
/** Rows of a sheet as the columns keep them: [[date, INR], …]; null leaves a row out. */
const sheet = entries => Object.fromEntries(entries.flatMap((entry, at) => entry ? [[`date${at + 1}`, entry[0]], [`inr${at + 1}`, entry[1]]].filter(([, text]) => text) : []));

const TODAY = '2026-12-22';
/** What lab.results@1 gives for these final results: only from the asked day on, oldest first. An issue has no value here, and the day of a report of somebody else is not told. */
async function given(saved, results) {
    const {model} = await open(ID, {saved});
    const since = model.value(behaviour.operations.results.input.since);
    return {state: 'ok', message: null, rows: results.map(([date, value, issue], at) => ({id: String(at), code: 'INR', labId: String(4711 + at), date, value, issue: issue ?? (date > TODAY ? 'date' : undefined)}))
        .filter(({date}) => !date || date >= since).sort((one, other) => (one.date ?? '') < (other.date ?? '') ? -1 : (one.date ?? '') > (other.date ?? '') ? 1 : 0)
        .map(({date, value, issue, ...row}) => ({...row, ...date && issue !== 'unverified' && {date}, ...issue ? {issue} : {value}}))};
}

/** A saved sheet as the clinician sees it after it was opened. */
async function opened(saved, results, {record, answers} = {}) {
    const form = await open(ID, {saved, record, answers, results: {results: await given(saved, results)}, types: {facts: {today: 'date'}, results: {results: {date: 'date'}}}, facts: {today: TODAY}});
    for (const {on, command} of behaviour.events) if (on === 'open') await form.run(command);
    return form;
}
/** The server has saved everything that is on the sheet. */
const save = form => form.model.saved(form.model.snapshot(), {rowKeys: {}, waiting: {}});
const words = read(ID, 'locale/en').messages;
/** The notes above the table as they are read, a list as one line for each result. */
function notes(form) {
    const lines = (node, scope) => {
        if (typeof node === 'string') return [node];
        if (node.when !== undefined && !form.model.holds(node.when, scope)) return [];
        if (node.kind === 'each') return form.model.value(node.from, scope).flatMap(row => node.items.flatMap(child => lines(child, {...scope, variables: {...scope.variables, [node.as]: row}})));
        if (node.kind === 'value') return [form.model.value(node.value, scope)];
        if (node.kind === 'text') return [words[node.text.text].replace(/\{(\w+)\}/g, (_, name) => form.model.value(node.text.with[name], scope) ?? '')];
        return node.classes?.includes('laboratory-note') ? [node.items.flatMap(child => lines(child, scope)).join('\n')] : node.items.flatMap(child => lines(child, scope));
    };
    return tops.flatMap(node => lines(node, {}));
}
const holdsNote = node => typeof node === 'object' && (node.classes?.includes('laboratory-note') || (node.items ?? []).some(holdsNote));
const tops = read(ID, 'layout').pages[0].items.filter(holdsNote);
const PINK = 'The rows with a pink background are new INR results from the laboratory. They are stored when you save the sheet.';
const FULL = 'The sheet has no free row for these INR results from the laboratory. Start a new sheet with the last row of this one, save it and open it again:';
const WAITING = 'These INR results from the laboratory are not on this sheet:';
const BEFORE = 'The sheet offers only laboratory results after its latest date. These INR results are not on it. Enter them yourself if they are missing:';
const days = (count, month = '2025-01') => ROWS.slice(0, count).map(row => [`${month}-${String(row).padStart(2, '0')}`, '2.' + row % 10]);
const pink = form => ROWS.filter((_, at) => form.holds(lines[at].styleWhen[0].when));
const shown = form => ROWS.map(row => [form.text(`date${row}`) ?? '', form.text(`inr${row}`) ?? '']);

/** Java of a page or of a record class that uses only texts, dates and lists, as JavaScript. */
const script = java => java.replace(/\/\/.*$/gm, '').replace(/\(String\) ?/g, '').replace(/\b(String|Date|Vector|int) (?=\w+ ?=)/g, 'let ').replace(/\.length\(\)/g, '.length');
class Vector extends Array {
    size() { return this.length; }
    get(at) { return this[at]; }
    remove(at) { this.splice(at, 1); }
    contains(text) { return this.includes(text); }
}
const UtilDateUtilities = {StringToDate: text => { const time = Date.parse(text.split('/').reverse().join('-')); return {time, compareTo: other => Math.sign(time - other.time)}; }};
/** The import of the page: what stands in the twenty rows, and which of them are pink. */
function imported(saved, results, {root = 1, formId = 41} = {}) {
    const values = Object.fromEntries(Object.entries(saved).map(([name, text]) => [name, dayFirst(text)])), colours = [];
    const props = {getProperty: (name, other) => values[name] ?? other, setProperty: (name, text) => { values[name] = text; }};
    const file = whole(PAGE, root);
    const rows = script(file.slice(file.indexOf('Vector vecR'), file.indexOf('%>', file.indexOf('Vector vecR'))).replace(/=\s*\(new FrmBCINRRecord\(\)\)\.getINRLabData\(demoNo\)/, '= given'));
    const record = fs.readFileSync(root ? path.join(LOCAL.originalPages[1], '../../java/oscar/form/FrmBCINRRecord.java') : path.join(LOCAL.originals, 'src/main/java/io/github/carlos_emr/carlos/form/FrmBCINRRecord.java'), 'latin1');
    const last = script(record.slice(record.indexOf('for', record.indexOf('getFormRecord(', record.indexOf('getLastLabDate('))), record.indexOf('return ret', record.indexOf('getLastLabDate('))).replace(/\}\s*\}\s*$/, '}'));
    const lastLabDate = new Function('props', `let ret = "20/04/2002"; ${last}; return ret;`)(props);
    new Function('given', 'props', 'lastLabDate', 'formId', 'UtilDateUtilities', 'colours', rows + 'colours.push(bgcolor); }')(
        Vector.from(results.flatMap(([date, value]) => [dayFirst(date), value])), props, lastLabDate, formId, UtilDateUtilities, colours);
    return {rows: ROWS.map(row => [values[`date${row}`] ?? '', values[`inr${row}`] ?? '']), pink: ROWS.filter((_, at) => colours[at].includes('pink'))};
}

describe('laboratory results', () => {
    const recorded = sheet([['2026-02-15', '2.5']]);

    it('has a place for each row', () => assert.equal(lines.length, 20));

    it('offers nothing up to the latest date of the sheet (COR-06), where the page offered every second old result', async () => {
        const old = [['2026-02-01', '2.0'], ['2026-02-08', '4.4'], ['2026-02-15', '2.5']];
        for (const root of [0, 1]) assert.deepEqual(imported(recorded, old, {root}).rows.slice(0, 3), [['15/02/2026', '2.5'], ['08/02/2026', '4.4'], ['', '']], 'the fault of the page');
        const form = await opened(recorded, old);
        assert.deepEqual([form.changes(), pink(form)], [{}, []]);
        const newer = await opened(recorded, [...old, ['2026-02-22', '2.7']]);
        assert.deepEqual([newer.changes(), pink(newer)], [{date2: '2026-02-22', inr2: '2.7'}, [2]]);
    });

    it('puts newer results into the free rows as the page did', async () => {
        const several = [['2026-03-01', '2.1'], ['2026-03-08', '3.4'], ['2026-03-08', '3.5'], ['2026-03-15', '>10.0']];
        for (const [saved, results] of [[recorded, several], [{}, several], [{}, []], [recorded, [['2026-02-15', '2.5'], ...several]], [sheet([null, ['2026-02-15', '2.5']]), several], [sheet([['2026-02-15', '2.5'], null, ['2026-02-20', '2.6']]), several],
            [sheet(ROWS.slice(0, 18).map(row => [`2025-01-${String(row).padStart(2, '0')}`, '2.' + row % 10])), several], [sheet(ROWS.map(row => [`2025-01-${String(row).padStart(2, '0')}`, '2.0'])), several]]) {
            const form = await opened(saved, results);
            for (const root of [0, 1]) assert.deepEqual({rows: shown(form).map(([date, value]) => [date && dayFirst(date), value]), pink: pink(form)}, imported(saved, results, {root}));
        }
    });

    it('begins a sheet without any date after 20/04/2002, as the page did', async () => {
        const results = [['2002-04-20', '2.0'], ['2002-04-21', '2.2']];
        assert.deepEqual((await opened({}, results)).changes(), {date1: '2002-04-21', inr1: '2.2'});
        assert.deepEqual(imported({}, results).rows[0], ['21/04/2002', '2.2']);
    });

    it('takes the latest date from any row, and leaves a result alone that was written without a date', async () => {
        const crossed = sheet([['2026-02-15', '2.5'], ['2026-01-10', '2.2']]);
        assert.deepEqual((await opened(crossed, [['2026-02-01', '3.0']])).changes(), {});
        const undated = sheet([['2026-02-15', '2.5'], [null, '2.9']]);
        const form = await opened(undated, [['2026-02-22', '2.7']]);
        assert.deepEqual([form.changes(), form.text('inr2')], [{date3: '2026-02-22', inr3: '2.7'}, '2.9']);
        assert.deepEqual(imported(undated, [['2026-02-22', '2.7']]).rows[1], ['22/02/2026', '2.7'], 'the page lost the 2.9');
        const prepared = await opened({...recorded, wason2: 'FAKE 5 mg'}, [['2026-02-22', '2.7']]);
        assert.deepEqual([prepared.text('date2'), prepared.text('wason2')], ['2026-02-22', 'FAKE 5 mg']);
    });

    it('reads nothing for a new sheet, as the page did', async () => {
        const {when} = behaviour.operations.results;
        assert.equal((await open(ID)).holds(when), false);
        assert.equal((await open(ID, {saved: recorded})).holds(when), true);
        assert.deepEqual(imported({}, [['2026-02-22', '2.7']], {formId: 0}).rows[0], ['', '']);
    });

    it('says nothing more about a result once it is saved', async () => {
        for (const [filled, results] of [[1, 1], [3, 2], [11, 5], [18, 2], [19, 1], [12, 8], [0, 20]]) {
            const form = await opened(sheet(days(filled)), days(results, '2026-02'));
            assert.deepEqual([pink(form).length, notes(form)], [results, [PINK]], `${filled} rows and ${results} results`);
            save(form);
            assert.deepEqual([pink(form), notes(form), form.changes()], [[], [], {}], `${filled} rows and ${results} results, saved`);
        }
    });

    it('names every result without a row by date and value, before and after the save', async () => {
        const form = await opened(sheet(days(18)), days(5, '2026-02')), left = `${FULL}\n03/02/2026: 2.3\n04/02/2026: 2.4\n05/02/2026: 2.5`;
        assert.deepEqual([pink(form), notes(form)], [[19, 20], [PINK, left]]);
        save(form);
        assert.deepEqual([pink(form), notes(form)], [[], [left]]);
        assert.deepEqual(imported(sheet(days(18)), days(5, '2026-02')).rows.at(-1), ['02/02/2026', '2.2'], 'the page dropped the others without a word');
        // What the note advises: a new sheet that begins with the last row.
        assert.deepEqual((await opened(sheet([['2026-02-02', '2.2']]), days(5, '2026-02'))).changes(), {date2: '2026-02-03', inr2: '2.3', date3: '2026-02-04', inr3: '2.4', date4: '2026-02-05', inr4: '2.5'});
    });

    it('does not lose the second of two results of one day when only the first got a row', async () => {
        const form = await opened(sheet(days(19)), [['2026-02-01', '3.4'], ['2026-02-01', '3.5']]);
        assert.deepEqual([form.text('inr20'), notes(form)], ['3.4', [PINK, `${FULL}\n01/02/2026: 3.5`]]);
        save(form);
        assert.deepEqual(notes(form), [`${BEFORE}\n01/02/2026: 3.5`]);
    });

    it('follows what the clinician does with an offered row', async () => {
        const form = await opened(recorded, [['2026-02-22', '2.7']]);
        await form.type('inr2', '2.8');
        assert.deepEqual([pink(form), notes(form)], [[], [`${WAITING}\n22/02/2026: 2.7`]]);
        await form.type('inr2', '2.70');
        assert.deepEqual([pink(form), notes(form)], [[2], [PINK]], 'the same number');
        await form.type('date2', '');
        await form.type('inr2', '');
        assert.deepEqual([pink(form), notes(form)], [[], [`${WAITING}\n22/02/2026: 2.7`]]);
        save(form);
        assert.deepEqual(notes(form), [`${WAITING}\n22/02/2026: 2.7`]);
    });

    it('leaves alone what was typed or restored before the results came', async () => {
        const typed = await opened(recorded, [['2026-02-22', '2.7'], ['2026-03-01', '2.9']], {answers: {inr2: '3.3'}});
        assert.deepEqual([shown(typed).slice(1, 4), pink(typed)], [[['', '3.3'], ['2026-02-22', '2.7'], ['2026-03-01', '2.9']], [3, 4]]);
        const draft = await opened(recorded, [['2026-02-22', '2.7'], ['2026-03-01', '2.9']], {answers: {date2: '2026-02-22', inr2: '2.7'}});
        assert.deepEqual([shown(draft).slice(1, 5), pink(draft)], [[['2026-02-22', '2.7'], ['2026-03-01', '2.9'], ['', ''], ['', '']], [2, 3]]);
        await draft.run('takeResults');
        assert.deepEqual(shown(draft)[3], ['', ''], 'the command can run again');
    });

    it('never writes over a stored date that is no date, and never parts a result from its own date', async () => {
        const zero = '0000-00-00', results = [['2026-02-22', '2.7'], ['2026-03-01', '2.9']];
        const form = await opened({...recorded, date2: zero}, results);
        assert.deepEqual([shown(form).slice(1, 4), pink(form), notes(form)], [[[zero, ''], ['2026-02-22', '2.7'], ['2026-03-01', '2.9']], [3, 4], [PINK]]);
        save(form);
        assert.deepEqual([form.text('date2'), notes(form)], [zero, []]);
        // A table that came with 0000-00-00 in every empty row has no place at all: both results are named, and nothing changes.
        const every = await opened({...Object.fromEntries(ROWS.map(row => [`date${row}`, zero])), ...recorded}, results);
        assert.deepEqual([every.changes(), notes(every)], [{}, [`${WAITING}\n22/02/2026: 2.7\n01/03/2026: 2.9`]]);
        // A date that was typed before the results came gets the result of its day, not a second row.
        const typed = await opened(recorded, results, {answers: {date2: '2026-02-22'}});
        assert.deepEqual([shown(typed).slice(1, 4), notes(typed)], [[['2026-02-22', '2.7'], ['2026-03-01', '2.9'], ['', '']], [PINK]]);
    });

    it('names a result between the dates of the sheet that is not on it', async () => {
        const between = sheet([['2026-02-01', '2.0'], ['2026-02-15', '2.50']]), late = [['2026-01-20', '1.9'], ['2026-02-01', '2.0'], ['2026-02-08', '6.1'], ['2026-02-15', '2.5']];
        for (const record of [{}, {isReadOnly: true}]) {
            const form = await opened(between, late, {record});
            assert.deepEqual([form.changes(), pink(form), notes(form)], [{}, [], [`${BEFORE}\n08/02/2026: 6.1`]]);
        }
        const form = await opened(between, late);
        await form.type('date3', '2026-02-08');
        await form.type('inr3', '6.1');
        assert.deepEqual([pink(form), notes(form)], [[], []], 'entered by hand');
    });

    it('says that a date of the sheet is after today, and names the results that it keeps back', async () => {
        const wrong = sheet([['2026-02-01', '2.0'], ['2062-02-15', '2.4'], ['2026-03-01', '2.2']]);
        const form = await opened(wrong, [['2026-03-08', '6.1']]);
        assert.deepEqual([form.changes(), notes(form)], [{}, [`${BEFORE}\n08/03/2026: 6.1`]]);
        const said = on => form.model.findings([on], {}).map(({id, severity, message}) => [id, severity, message && form.say(message)]);
        const warning = 'Row 2: the date 15/02/2062 is after today. The sheet offers only laboratory results after its latest date, so no new result is offered before that day. Check the date.';
        assert.deepEqual([said('open'), said('save')], [[['future-2', 'warning', warning]], []]);
        await form.type('date2', '2026-02-15');
        assert.deepEqual([said('open'), said('change')], [[], []]);
        await form.type('date2', TODAY);
        assert.deepEqual(said('change'), []);
        assert.deepEqual(imported(wrong, [['2026-03-08', '6.1']]).rows[3], ['08/03/2026', '6.1'], 'the page looked at its last filled row');
    });

    it('tells a reader which results are waiting, and writes nothing', async () => {
        const form = await opened(recorded, [['2026-02-22', '2.7']], {record: {isReadOnly: true}});
        assert.equal(form.holds(behaviour.operations.results.when), true);
        assert.deepEqual([form.changes(), pink(form), notes(form)], [{}, [], [`${WAITING}\n22/02/2026: 2.7`]]);
        const full = await opened(sheet(days(20)), [['2026-02-22', '2.7']], {record: {isReadOnly: true}});
        assert.deepEqual(notes(full), [`${WAITING}\n22/02/2026: 2.7`], 'no advice about a new sheet');
    });

    it('says what it could not put on the sheet, and why', async () => {
        assert.deepEqual(notes(await opened(recorded, [])), []);
        const reason = (which, why) => `An INR result from the laboratory${which} is not on the sheet, because ${why}. Look at the laboratory report.`;
        const long = 'The INR result of 22/02/2026 from the laboratory is longer than the box: see note. Enter it yourself.';
        const results = [['2026-02-22', 'see note'], ['2026-02-23', '', 'value'], ['2026-02-24', '2.9', 'unverified'], [null, '3.1', 'date'], ['2027-01-05', '3.2'], ['2026-02-25', '2.9']];
        const form = await opened(recorded, results);
        assert.deepEqual(form.changes(), {date2: '2026-02-25', inr2: '2.9'});
        assert.deepEqual(notes(form), [PINK, long, reason(' (report 4714)', 'it has no readable date'), reason(' of 23/02/2026 (report 4712)', 'it has no value'),
            reason(' (report 4713)', 'the report names another patient as well'), reason(' of 05/01/2027 (report 4715)', 'its date is in the future')]);
        // Once the clinician has entered a result of that day, the two notes that can be dealt with are gone.
        await form.type('date3', '2026-02-22');
        await form.type('inr3', '>8');
        await form.type('date4', '2026-02-23');
        await form.type('inr4', '2.6');
        assert.deepEqual(notes(form).map(note => note.slice(0, 56)), [PINK, reason(' (report 4714)', ''), reason(' (report 4713)', ''), reason(' of 05/01/2027 (report 4715)', '')].map(note => note.slice(0, 56)));
        // The report of another patient is asked for from the first day of the sheet on, like every result.
        assert.deepEqual(notes(await opened(recorded, [['2026-02-01', '2.0', 'unverified']])), []);
    });
});

describe('sheet', () => {
    it('writes today into a date on double click, as calToday did', async () => {
        const [year, month, day] = ['2026', '02', '03'];
        const page = original(PAGE, ['calToday'], 'calToday(date7)', {date7: ''}, {today: `${year}-${month}-${day}T10:00:00`}).values.date7;
        assert.equal(page, `${day}/${month}/${year}`);
        for (const row of ROWS) {
            const form = await open(ID, {facts: {today: `${year}-${month}-${day}`}, answers: {[`date${row}`]: '2026-01-01'}});
            await form.press(`date${row}`);
            assert.equal(form.text(`date${row}`), `${year}-${month}-${day}`);
        }
        assert.deepEqual([...new Set(behaviour.events.filter(({on}) => on === 'doubleClick').flatMap(({items}) => items))], ROWS.map(row => 'date' + row), 'no other box of the page had a double click');
        assert.equal(whole(PAGE).match(/onDblClick/g).length, 1);
    });

    it('asks before it saves, and refuses a date that does not exist', async () => {
        assert.deepEqual(Object.keys(behaviour.lifecycle.confirmSave), ['save', 'saveExit']);
        for (const box of ['dateStart', 'date3', 'repeat3']) for (const [text, wrong] of [['31/02/2026', true], ['2026', true], ['28/02/2026', false], ['', false]])
            assert.equal((await open(ID, {answers: {[box]: text}})).errors().length > 0, wrong, `${box} ${text}`);
    });

    it('starts with name and both telephone numbers of the chart, and offers no "Synchronize": the page never showed it', () => {
        assert.deepEqual(Object.fromEntries(behaviour.prefill.map(({item, value}) => [item, value.fact])), {c_givenName: 'patient.firstName', c_surname: 'patient.lastName', c_phone1: 'patient.phone', c_phone2: 'patient.phoneWork'});
        assert.equal(behaviour.chartRefresh, undefined);
        for (const root of [0, 1]) assert.equal(whole(PAGE, root).match(/\bbSync\b/g).length, 2, 'set, and never read');
    });

    it('shows the tablet of 7.5 mg (COR-56), the dosing table of the page (Q-10) and the address as text', () => {
        const texts = nodes.flatMap(({items = []}) => items.map(item => typeof item === 'string' ? item : words[item.text?.text] ?? '')).join('|').replace(/\u00a0/g, ' ');
        for (const line of ['Increase weekly dose by 20% and give one time top-up additional amount equal to 20% of weekly dose', 'Increase weekly dose by 10%', 'No change', 'Omit 1 dose; decrease weekly dose by 10-20% and recheck in 2-5 days', '7.5-yellow'])
            assert.ok(texts.includes(line), line);
        assert.ok(!texts.includes('7-yellow'));
        assert.ok(texts.includes('overanticoag.pdf'));
        assert.equal(nodes.filter(({attributes}) => attributes?.role === 'button').length, 0);
    });

    it('takes a name and a telephone number of the chart in full (G19)', async () => {
        for (const [box, length] of [['c_surname', 80], ['c_givenName', 80], ['c_phone1', 40], ['c_phone2', 40], ['c_phone3', 20]]) for (const more of [0, 1])
            assert.equal((await open(ID, {answers: {[box]: '5'.repeat(length + more)}})).errors().length, more, `${box} with ${length + more} characters`);
    });

    it('has no tooltip at a date: neither page had one, and Delete does not clear a date', () => {
        assert.deepEqual(nodes.filter(({item, attributes}) => /^date\d/.test(item) && attributes?.title), []);
        for (const root of [0, 1]) assert.doesNotMatch(whole(PAGE, root), /press Delete|title="[^"]*[Dd]ate/);
    });

    it('has a name of its own for every box', () => {
        const names = read(ID, 'form').pages.flatMap(({items}) => items).map(({text}) => text);
        assert.equal(new Set(names).size, names.length);
        assert.ok(names.includes('Row 20: Change to'));
    });
});
