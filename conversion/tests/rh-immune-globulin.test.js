/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/**
 * The Rh immune globulin record beside formRhImmuneGlobulin.jsp, RhInjectionDisplay.jsp and FrmFormRHPreventionAction. Every person and every pregnancy is made up (FAKE).
 * The effects are evaluated here, not carried out: what the operations do with them is tested with the operations.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {CHART, LOCAL, begin, browse, load, messages, open, read} = require('./visits-form.cjs');

const ID = 'rh-immune-globulin';
const TODAY = '2026-06-15';
const behaviour = read(ID, 'behaviour'), layout = read(ID, 'layout'), storage = read(ID, 'storage'), questions = read(ID, 'form').pages[0].items;
const TYPES = {facts: {today: 'date', 'patient.birthDate': 'date'}, parameters: {workflowId: 'text'},
    results: {pregnancies: {startDate: 'date', dueDate: 'date'}, injections: {date: 'date', nextDate: 'date', never: 'boolean'}, bloodGroup: {date: 'date', entered: 'date'}, rhFactor: {date: 'date', entered: 'date'}}};
const day = (from, days) => new Date(Date.parse(from) + days * 864e5).toISOString().slice(0, 10);
const ok = rows => ({state: 'ok', message: null, rows});
const pregnancy = (id, dueDate, state = '2') => ({id, state, dueDate, startDate: '2026-01-05'});
const measured = (value, date = '2026-05-01') => ok(value === null ? [] : [{type: 'FAKE', value, date}]);

/** The form with these open pregnancies, a new one unless there are saved answers. */
function form(pregnancies, {saved, injections = [], named, blood = null, factor = null, ...more} = {}) {
    const options = {...more, saved, types: TYPES, parameters: named === undefined ? {} : {workflowId: named}, results: {pregnancies: Array.isArray(pregnancies) ? ok(pregnancies) : pregnancies, injections: ok(injections),
        bloodGroup: measured(blood), rhFactor: measured(factor)}};
    return saved ? open(ID, options) : begin(ID, options);
}

/** The words of the page as they stand there. A box is shown as [name]. */
async function shown(page, items = layout.pages[0].items) {
    const {formatValue} = await load('expression');
    const {model} = page, all = messages(ID, 'en');
    const said = text => typeof text === 'string' ? text : all[text.text];
    const visit = (node, scope) => {
        if (typeof node === 'string') return node;
        if (node.when !== undefined && !model.holds(node.when, scope)) return '';
        if (node.kind === 'text') return said(node.text);
        if (node.kind === 'field') return `[${node.item}]`;
        if (node.kind === 'button') return `{${said(node.label)}}`;
        if (node.kind === 'value') {
            const made = model.value(node.value, scope);
            return made === null ? node.empty === undefined ? '' : said(node.empty) : typeof made === 'string' ? made : formatValue(made);
        }
        if (node.kind === 'each') return model.value(node.from, scope).map(row => node.items.map(item => visit(item, {...scope, variables: {...scope.variables, [node.as]: row}})).join('')).join('\n');
        return (node.items ?? []).map(item => visit(item, scope)).join('') + (['br', 'fieldset', 'legend', 'div', 'li'].includes(node.tag) ? '\n' : '');
    };
    return items.map(item => visit(item, {variables: {}})).join('').replace(/\u00a0/g, ' ').replace(/ +/g, ' ');
}

/** The entries of a save in the chart: [name, input], as the server would plan them. */
async function planned({model}) {
    const {formatValue} = await load('expression');
    const plain = input => Object.fromEntries(Object.entries(input ?? {}).map(([name, json]) => {
        const value = Array.isArray(json) ? json : model.value(json, {});
        return [name, value === null || typeof value !== 'object' || Array.isArray(value) ? value : formatValue(value)];
    }));
    return behaviour.effects.filter(({when}) => model.holds(when, {})).map(({id, operation, input}) => {
        assert.equal(operation, 'episode.advance@1');
        const {type, states, ...given} = plain(input);
        assert.deepEqual([type, states], ['RH', ['1', '2', '3', '4', '5', 'C']]);
        return [id, given];
    });
}

/** calculateGestationAge of OSCAR 19 itself, its Java read as JavaScript. The clock of the form had a time of day, a due date and an injection had none. */
const original = (() => {
    const file = [
        path.join(LOCAL.originalPages[1], '../../java/oscar/util/UtilDateUtilities.java'),
        path.join(LOCAL.originals, 'src/main/java/io/github/carlos_emr/carlos/util/UtilDateUtilities.java'),
    ].find(candidate => fs.existsSync(candidate));
    const text = fs.readFileSync(file, 'utf8'), begins = text.indexOf('public static int calculateGestationAge(Date today, Date edd) {');
    assert.ok(begins > 0);
    const body = text.slice(text.indexOf('{', begins) + 1, text.indexOf('return i;', begins)).replace(/\b(int|Calendar) (?=\w+ ?=)/g, 'let ');
    class Moment { constructor(time) { this.time = time; } before(other) { return this.time < other.time; } after(other) { return this.time > other.time; } equals(other) { return this.time === other.time; } }
    const Calendar = {DAY_OF_YEAR: 1, getInstance: () => ({setTime({time}) { this.time = time; }, getTime() { return new Moment(this.time); }, add(_, days) { this.time += days * 864e5; }})};
    const run = new Function('today', 'edd', 'Calendar', body + '\nreturn i;');
    return (today, edd, hours = 0) => run(new Moment(Date.parse(today) + hours * 36e5), new Moment(Date.parse(edd)), Calendar);
})();

describe('weeks of the pregnancy (COR-10)', () => {
    const weeks = async (due, options) => /Weeks: (\w+)/.exec(await shown(await form([pregnancy('7', due)], options)))[1];

    it('counts whole weeks from 280 days before the due date, where the original counted one more', async () => {
        for (const [days, expected] of [[84, 28], [85, 27], [90, 27], [91, 27], [92, 26], [1, 39], [0, 40], [-1, 40], [-6, 40], [-7, 41], [-20, 42], [273, 1], [279, 0], [280, 0]]) {
            const due = day(TODAY, days);
            assert.equal(await weeks(due), String(expected), `${days} days before the due date`);
            if (days < 274) assert.equal(original(TODAY, due, 10), expected + 1, `the original, ${days} days before the due date`);
        }
    });
    it('knows no weeks before the start and without a due date', async () => {
        assert.equal(await weeks(day(TODAY, 281)), 'Unknown');
        assert.equal(await weeks(undefined), 'Unknown');
        assert.equal(original(TODAY, day(TODAY, 300), 10), 0);
    });
    it('counts for an injection up to its own day', async () => {
        const due = '2026-08-02';
        for (const [days, expected] of [[190, '27'], [189, '27'], [188, '26'], [0, '0'], [-1, 'Unknown']]) {
            const date = day(day(due, -280), days);
            const text = await shown(await form([pregnancy('7', due)], {injections: [{id: '1', status: 'given', date, dateText: date}]}));
            assert.match(text, new RegExp(`Injection # 1 +Date: ${date} +Weeks: ${expected}\\b`));
            if (days > 0) assert.equal(original(date, due), Number(expected) + (days % 7 ? 1 : 0));
        }
    });
});

describe('the pregnancy that the form belongs to', () => {
    it('is the only open one, with its due date, state and weeks', async () => {
        const text = await shown(await form([pregnancy('7', '2026-08-02')]));
        assert.match(text, /EDD: 2026-08-02 ?Current State:Appt Booked ?Weeks: 33/);
        assert.match(text, /Change State: \[state\]/);
        assert.doesNotMatch(text, /No Current Pregnancy|No pregnancy of this patient|not tied/);
    });
    it('is the one that the work list names', async () => {
        const two = [pregnancy('7', '2026-08-02'), pregnancy('9', '2026-12-24', '4')];
        const page = await form(two, {named: '9'});
        assert.match(await shown(page), /EDD: 2026-12-24 ?Current State:Requires Another Injection/);
        assert.deepEqual([page.text('state'), page.text('workflowId')], ['4', '9']);
        assert.deepEqual(await planned(page), [['keepDueDate', {id: '9', state: '4'}]]);
        assert.deepEqual(page.findings(['save'], 'save'), []);
    });
    it('is never another one than the named one, and never one of several', async () => {
        for (const [open, named] of [[[pregnancy('7', '2026-08-02')], '5'], [[pregnancy('7', '2026-08-02'), pregnancy('9', '2026-12-24', '4')], undefined]]) {
            const page = await form(open, {named}), text = await shown(page);
            assert.doesNotMatch(text, /No Current Pregnancy/, 'there is one');
            assert.match(text, /not tied to one of the open pregnancies.*Open pregnancies:EDD: 2026-08-02, Appt Booked/);
            assert.equal(/EDD: 2026-12-24, Requires Another Injection/.test(text), open.length === 2);
            assert.doesNotMatch(text, /\[state\]|opens a new one/);
            assert.deepEqual(await planned(page), []);
            assert.deepEqual([page.text('state'), page.text('workflowId')], [null, null]);
            assert.deepEqual(page.findings(['save'], 'save').map(({id, severity}) => [id, severity]), [['severalPregnancies', 'confirm']]);
        }
        const page = await form([pregnancy('7', undefined), pregnancy('9', undefined)]);
        assert.match(await shown(page), /EDD: Unknown, Appt Booked/);
    });
    it('is unknown when the work list could not be read: nothing is claimed and nothing is planned', async () => {
        const page = await form({state: 'failed', message: null, rows: []}), text = await shown(page);
        assert.doesNotMatch(text, /No Current Pregnancy|No pregnancy of this patient|not tied|EDD: \d|\[state\]/);
        assert.deepEqual(await planned(page), []);
    });
});

describe('what a save does on the Rh work list', () => {
    it('opens a pregnancy when none is open, with the due date of the form, and says so before', async () => {
        const page = await form([]);
        assert.match(await shown(page), /No Current Pregnancy\n.*Saving this form opens a new one there, with the EDD of this form\. /);
        assert.deepEqual(await planned(page), [['openPregnancy', {state: '1', dueDate: null}]]);
        await page.type('edd', '2026-12-24');
        assert.deepEqual(await planned(page), [['openPregnancy', {state: '1', dueDate: '2026-12-24'}]]);
        assert.doesNotMatch(await shown(page), /has passed/);
        assert.equal(page.text('state'), null);
        assert.deepEqual(page.findings(['save'], 'save'), []);
    });
    it('says that a due date in the past will be used, also with the old form of a closed pregnancy', async () => {
        const saved = {edd: '2025-02-01', state: 'C', workflowId: '3'};
        const page = await form([], {saved});
        assert.match(await shown(page), /The EDD of this form, 2025-02-01, has passed and will be used\./);
        assert.deepEqual(await planned(page), [['openPregnancy', {state: '1', dueDate: '2025-02-01'}]]);
        for (const [edd, isSaid] of [[TODAY, false], [day(TODAY, -1), true]]) {
            await page.type('edd', edd);
            assert.equal(/has passed/.test(await shown(page)), isSaid);
        }
    });
    it('keeps the due date of the work list unless it was changed here', async () => {
        const mine = [pregnancy('7', '2026-08-02')];
        const page = await form(mine, {saved: {edd: '2026-07-01', workflowId: '7', state: '2'}});
        assert.deepEqual(await planned(page), [['keepDueDate', {id: '7', state: '2'}]]);
        await page.type('state', '5');
        assert.deepEqual(await planned(page), [['keepDueDate', {id: '7', state: '5'}]]);
        await page.type('edd', '2026-08-09');
        assert.deepEqual(await planned(page), [['changeDueDate', {id: '7', state: '5', dueDate: '2026-08-09', setsDueDate: true}]]);
        await page.type('edd', '');
        assert.deepEqual(await planned(page), [['changeDueDate', {id: '7', state: '5', dueDate: null, setsDueDate: true}]]);
        await page.type('edd', '2026-07-01');
        assert.deepEqual(await planned(page), [['keepDueDate', {id: '7', state: '5'}]]);
        const fresh = await form(mine);
        assert.deepEqual(await planned(fresh), [['keepDueDate', {id: '7', state: '2'}]]);
        await fresh.type('edd', '2026-08-09');
        assert.deepEqual((await planned(fresh)).map(([id]) => id), ['changeDueDate']);
    });
    it('writes with every save, and never twice in one', async () => {
        assert.equal(behaviour.lifecycle.saveWhen, 'always');
        assert.equal(behaviour.lifecycle.confirmSave, undefined);
        for (const {on, edited} of behaviour.effects) assert.deepEqual([on, edited], [['save', 'saveExit'], undefined]);
    });
    it('offers the state of today and never one that belonged to another pregnancy', async () => {
        const live = item => behaviour.live.find(entry => entry.item === item).value;
        for (const [open, state, number] of [[[], null, '3'], [[pregnancy('7', '2026-08-02', '4')], '4', '7'], [[pregnancy('7', '2026-08-02'), pregnancy('9', '2026-08-02')], null, '3']]) {
            const {model} = await form(open, {saved: {state: 'C', workflowId: '3'}});
            assert.equal(model.value(live('state')), state);
            assert.equal(String(model.value(live('workflowId'))), number);
        }
    });
    it('takes over the number of the pregnancy that it opened, asks for one more save, and does not open a second one', async () => {
        const page = await form([], {saved: {edd: '2026-12-24'}});
        assert.doesNotMatch(await shown(page), /does not open this form yet/);
        page.model.setResult('pregnancies', page.model.typedResult('pregnancies', ok([pregnancy('12', '2026-12-24', '1')])));
        // workflowId is readOnly and calculated authoritatively on the server, while editable state is sent in changes().
        assert.deepEqual(page.changes(), {state: '1'});
        assert.equal(page.text('workflowId'), '12');
        assert.match(await shown(page), /The Rh work list does not open this form yet\. Save it once more\./);
        assert.deepEqual(await planned(page), [['keepDueDate', {id: '12', state: '1'}]]);
        const again = await form([pregnancy('12', '2026-12-24', '1')], {saved: {edd: '2026-12-24', state: '1', workflowId: '12'}});
        assert.doesNotMatch(await shown(again), /does not open this form yet/);
    });
});

describe('injections', () => {
    const given = (id, date, more = {}) => ({id, status: 'given', date, dateText: date, provider: 'FAKE-Anna FAKE-Muster', 'extension.location': 'FAKE Clinic', 'extension.lot': 'L1', 'extension.product': 'P2',
        'extension.dosage': '300', 'extension.reason': 'Antepartum (28 weeks)', ...more});

    it('are listed with everything that the original shows', async () => {
        const text = await shown(await form([pregnancy('7', '2026-08-02')], {injections: [given('4', '2026-05-10'), given('6', '2026-06-01', {status: 'refused'})]}));
        assert.match(text, /Injection # 1 +Date: 2026-05-10 +Weeks: 28\nGiven By: FAKE-Anna FAKE-Muster Location: FAKE Clinic Lot #: L1 Product #: P2 Dosage: 300 \{Delete\}\nReason: Antepartum \(28 weeks\)/);
        assert.match(text, /Injection # 2 +Date: 2026-06-01 +Weeks: 31\nRefused \{Delete\}/);
    });
    it('are numbered in their order, also on one day and without a day', async () => {
        const text = await shown(await form([pregnancy('7', '2026-08-02')], {injections: [given('4', '2026-05-10'), given('9', '2026-05-10'), given('10', '2026-05-10'), given('2', undefined), given('11', undefined)]}));
        assert.deepEqual([...text.matchAll(/Injection # (\d+)/g)].map(([, number]) => number), ['1', '2', '3', '4', '5']);
    });
    it('of a closed pregnancy stay in its form, with its due date and without Delete', async () => {
        const page = await form([], {saved: {edd: '2025-08-02', workflowId: '3'}, injections: [given('4', '2025-05-10')]});
        assert.equal(page.model.value({derived: 'injectionsOf'}), '3');
        const text = await shown(page);
        assert.match(text, /Weeks: 28\nGiven/);
        assert.doesNotMatch(text, /\{Delete\}|\{Add Rh Injection\}/);
        for (const workflowId of ['-1', '0', null]) assert.equal((await form([], {saved: {workflowId}})).model.value({derived: 'injectionsOf'}), null);
    });
    it('are read, added and deleted only within the pregnancy of the form', async () => {
        const {injections, deleteInjection, addInjection, colleagues} = behaviour.operations;
        assert.deepEqual([injections.input.types, injections.input.withExtension], [['RH'], 'workflowId']);
        assert.deepEqual({types: deleteInjection.input.types, withExtension: deleteInjection.input.withExtension, episodeType: deleteInjection.input.episodeType, extensionValue: deleteInjection.input.extensionValue},
            {types: ['RH'], withExtension: 'workflowId', episodeType: 'RH', extensionValue: {derived: 'pregnancy'}});
        assert.equal(colleagues.operation, 'directory.provider@1');
        assert.deepEqual({type: addInjection.input.type, unlisted: addInjection.input.unlisted, withExtension: addInjection.input.withExtension, episodeType: addInjection.input.episodeType, 'extension.workflowId': addInjection.input['extension.workflowId']},
            {type: 'RH', unlisted: true, withExtension: 'workflowId', episodeType: 'RH', 'extension.workflowId': {derived: 'pregnancy'}});
        const {model, commands} = await form([pregnancy('7', '2026-08-02')]);
        const {input} = behaviour.commands.deleteInjection.steps.find(({operation}) => operation === 'deleteInjection');
        // Server-evaluated operation inputs (extensionValue / extension.workflowId) are bound server-side; browser sends step inputs.
        assert.deepEqual(commands.inputOf('deleteInjection', input, {variables: {injection: '4'}}), {id: '4'});
        assert.equal(behaviour.commands.deleteInjection.steps[0].do, 'confirm');
        const enter = behaviour.commands.addInjection.steps[0];
        assert.equal(enter.do, 'enter');
        assert.equal(enter.operation, 'addInjection');
        assert.equal(behaviour.commands.addInjection.steps[1].operation, 'injections');
        assert.deepEqual(commands.inputOf('addInjection', enter.input, {variables: {injection: {status: 'given', date: '2026-06-15', provider: '999', location: 'FAKE Clinic', route: 'IM', lot: 'L1', product: 'P2', manufacture: 'FAKE-Mfr', dosage: '300', reason: 'Antepartum'}}}),
            {status: 'given', date: '2026-06-15', provider: '999', 'extension.providerName': null, 'extension.location': 'FAKE Clinic', 'extension.route': 'IM', 'extension.lot': 'L1', 'extension.product': 'P2', 'extension.manufacture': 'FAKE-Mfr', 'extension.dosage': '300', 'extension.reason': 'Antepartum'});
        assert.deepEqual(commands.inputOf('addInjection', enter.input, {variables: {injection: {status: 'given', date: '2026-06-15', provider: '-1', providerName: 'FAKE-External', reason: 'Other', reasonOther: 'FAKE-Reason'}}})['extension.reason'], 'FAKE-Reason');
        assert.ok(model);
    });
});

describe('a new record', () => {
    it('starts with the chart and leaves empty what the original left empty', async () => {
        const page = await form([]);
        const expected = {dob: CHART['patient.birthDate'], motherSurname: 'FAKE-Moss', motherFirstname: 'FAKE-Robin', motherHIN: '1234567890', motherVC: 'AB', motherAddress: '1 FAKE Street', motherCity: 'FAKE-Ville',
            motherProvince: 'ON', motherPostalCode: 'A1A 1A1'};
        assert.deepEqual(Object.fromEntries(questions.map(({id}) => [id, page.text(id)]).filter(([, text]) => text)), expected);
    });
    it('saves without a birth date and with measurements that are no choice, and names them', async () => {
        const page = await form([], {facts: {'patient.birthDate': null}, blood: 'Not Set', factor: 'Negative'});
        assert.deepEqual(['dob', 'motherABO', 'motherRHtype'].map(page.text), [null, null, null]);
        assert.deepEqual(page.findings(['save'], 'save'), []);
        const text = await shown(page);
        assert.match(text, /The last blood group in the measurements of the chart is "Not Set" \(2026-05-01\)/);
        assert.match(text, /The last Rh factor in the measurements of the chart is "Negative" \(2026-05-01\)/);
        await page.type('motherABO', 'o');
        assert.doesNotMatch(await shown(page), /last blood group/);
    });
    it('takes blood group and Rh factor without regard to case and blanks', async () => {
        for (const [blood, factor, group, rh] of [['O ', 'P', 'o', 'P'], ['o', 'n', 'o', 'N'], ['ab', 'p ', 'AB', 'P'], ['A', 'N', 'A', 'N'], [null, null, null, null]]) {
            const page = await form([], {blood, factor});
            assert.deepEqual([page.text('motherABO'), page.text('motherRHtype')], [group, rh]);
            assert.doesNotMatch(await shown(page), /measurements of the chart/);
        }
        const saved = await form([], {saved: {motherABO: null}, blood: 'XY'});
        assert.doesNotMatch(await shown(saved), /measurements of the chart/);
    });
    it('knows "Not Set" as the empty choice and stores nothing for it', () => {
        for (const id of ['motherABO', 'motherRHtype', 'motherAntibodies', 'fatherABO', 'fatherRHtype']) {
            assert.equal(layout.controls[id].blank, 'Not Set');
            assert.ok(questions.find(question => question.id === id).options.every(({code}) => code !== 'Not Set'));
            assert.equal(storage.fields[id].unset, 'null');
        }
        assert.equal(questions.find(({id}) => id === 'motherABO').options.find(({display}) => display === 'O').code, 'o');
    });
});

describe('answers', () => {
    it('Yes and No are independent of each other', async () => {
        const pairs = questions.filter(({id, type}) => type === 'boolean' && id.endsWith('Yes')).map(({id}) => id);
        assert.equal(pairs.length, 14);
        const page = await form([]);
        for (const id of pairs) {
            await page.type(id, 'true');
            await page.type(id.replace(/Yes$/, 'No'), 'true');
            assert.ok(page.isYes(id) && page.isYes(id.replace(/Yes$/, 'No')), id);
        }
    });
    it('keep every character (COR-43)', async () => {
        const text = '"FAKE" <b>\'x\'</b> & ; 100 % \u00e9\u4e2d';
        const page = await form([], {saved: {comments: text, motherSurname: 'O\'FAKE "X"'}});
        assert.deepEqual([page.text('comments'), page.text('motherSurname')], [text, 'O\'FAKE "X"']);
        assert.deepEqual(page.changes(), {});
    });
    it('a year that cannot be meant is refused when it is typed, and an old one blocks nothing', async () => {
        for (const id of ['edd', 'dateOfReferral', 'dob']) assert.deepEqual([layout.controls[id].date.minYear, layout.controls[id].date.maxYear], [1900, 3100]);
        assert.deepEqual((await form([pregnancy('7', '2026-08-02')], {saved: {edd: '0202-08-02'}})).findings(['save'], 'save'), []);
    });
});

describe('the page in a browser', () => {
    it('shows the form, saves without a question and reads the work list again', async () => {
        const {page, backend, field, faults, close} = await browse(ID, {types: TYPES, facts: CHART, results: {pregnancies: ok([]), injections: ok([]), bloodGroup: measured('O'), rhFactor: measured('P')}, initial: {motherABO: 'o'}});
        try {
            await page.getByText('No Current Pregnancy').waitFor();
            assert.equal(await field('state').isVisible(), false);
            assert.equal(await page.getByText('Recorded answers that are not shown now').count(), 0);
            assert.deepEqual([...JSON.stringify(layout.pages).matchAll(/"calendar":"(\w+)"/g)].map(([, item]) => item), ['dateOfReferral', 'edd', 'dob']);
            assert.deepEqual(await page.getByLabel('Mother: ABO').locator('option').allInnerTexts(), ['Not Set', 'A', 'B', 'O', 'AB']);
            await field('edd').fill('2026-12-24');
            await field('edd').blur();
            backend.invoked = {pregnancies: ok([pregnancy('12', '2026-12-24', '1')]), injections: ok([{id: '4', status: 'refused', date: '2026-06-01', dateText: '2026-06-01'}])};
            await page.getByRole('button', {name: 'Save', exact: true}).click();
            await page.getByText('Save it once more.').waitFor();
            assert.equal(await field('state').inputValue(), '1');
            await page.getByText('Injection # 1').waitFor();
            await page.getByRole('button', {name: 'Save', exact: true}).click();
            await page.getByText('Save it once more.').waitFor({state: 'hidden'}).catch(() => {});
            const saves = backend.bodies('nativeSave');
            assert.equal(saves.length, 2);
            assert.equal(saves[0].set.edd, '2026-12-24');
            assert.deepEqual([saves[0].set.state ?? null, saves[1].set], [null, {state: '1'}]);
            assert.equal(await page.locator('dialog[open]').count(), 0);
            assert.deepEqual(faults, []);
        } finally {
            await close();
        }
    });
    it('adds an Rh injection through the dialog and reloads the list', async () => {
        const mine = pregnancy('7', '2026-08-02', '2');
        const {page, backend, faults, close} = await browse(ID, {
            types: TYPES,
            facts: {...CHART, 'provider.number': '999'},
            saved: {edd: '2026-08-02', state: '2', workflowId: '7'},
            results: {
                pregnancies: ok([mine]),
                injections: ok([]),
                colleagues: ok([{number: '999', formattedName: 'FAKE-Muster, FAKE-Anna'}]),
                bloodGroup: ok([]),
                rhFactor: ok([]),
            },
        });
        try {
            await page.getByRole('button', {name: 'Add Rh Injection', exact: true}).click();
            const dialog = page.locator('dialog[open]');
            await dialog.waitFor();
            await dialog.getByLabel('Hospital / Clinic').fill('FAKE Hospital');
            await dialog.getByLabel('Lot No').fill('FAKE-LOT-42');
            await dialog.getByLabel('Dosage').fill('300');
            backend.invoked = {
                addInjection: ok([{id: '55'}]),
                injections: ok([{id: '55', status: 'given', date: '2026-06-15', dateText: '2026-06-15', provider: 'FAKE-Anna FAKE-Muster', 'extension.location': 'FAKE Hospital', 'extension.lot': 'FAKE-LOT-42', 'extension.dosage': '300', 'extension.reason': 'Antepartum'}]),
            };
            await dialog.getByRole('button', {name: 'Save Injection', exact: true}).click();
            await dialog.waitFor({state: 'hidden'});
            await page.getByText('FAKE-LOT-42').waitFor();
            const added = backend.bodies('nativeInvoke').find(({operation}) => operation === 'addInjection');
            assert.equal(added.input.status, 'given');
            assert.equal(added.input.provider, '999');
            assert.equal(added.input['extension.location'], 'FAKE Hospital');
            assert.equal(added.input['extension.lot'], 'FAKE-LOT-42');
            assert.equal(added.input['extension.dosage'], '300');
            assert.equal(added.input['extension.reason'], 'Antepartum');
            assert.deepEqual(faults, []);
        } finally {
            await close();
        }
    });
    it('closes one pregnancy only, also when the same window is saved again', async () => {
        const mine = pregnancy('7', '2026-08-02', '2');
        const {page, backend, field, faults, close} = await browse(ID, {types: TYPES, facts: CHART, saved: {edd: '2026-08-02', state: '2', workflowId: '7'}, results: {pregnancies: ok([mine]), injections: ok([]), bloodGroup: ok([]), rhFactor: ok([])}});
        const save = () => page.getByRole('button', {name: 'Save', exact: true}).click();
        try {
            await field('state').selectOption('C');
            backend.invoked = {pregnancies: ok([]), injections: ok([])};
            await save();
            await page.getByText('Saving this form opens a new one').waitFor();
            backend.invoked.pregnancies = ok([pregnancy('8', '2026-08-02', '1')]);
            await save();
            await page.getByText('Save it once more.').waitFor();
            assert.equal(await field('state').inputValue(), '1');
            await save();
            await page.getByText('Save it once more.').waitFor({state: 'hidden'});
            // The second row still belongs to the closed pregnancy; the new one is opened with a state of its own.
            assert.deepEqual(backend.bodies('nativeSave').map(({set}) => set.state), ['C', 'C', '1']);
            assert.equal(behaviour.effects.find(({id}) => id === 'openPregnancy').input.state, '1');
            assert.deepEqual(faults, []);
        } finally {
            await close();
        }
    });
});
