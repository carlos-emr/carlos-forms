/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * BC client chart checklist against formbcclientchartchecklist.jsp of OSCAR 19 and of original CARLOS.
 *
 *   node --test tests/chart-checklist.test.js          FORMS=<directory> tests other packages, BROWSER=1 opens the page as well
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {names} = require('./original-page.cjs');
const {ROOTS, enter, printWithWrongDate, typed} = require('./study-form.cjs');
const {LOCAL, begin, browse, directory, open, originalScript, read} = require('./visits-form.cjs');

const ID = 'chart-checklist', FILE = 'formbcclientchartchecklist.jsp';
// Array of the original page: heading of its rows
const SECTIONS = {descCon: 'Consult/Hx/PE visits', descConA: 'Initial Labs', desc1st: '1st Trimester', desc2nd: '24 weeks', desc3rd1: '28 weeks', desc3rd2: '32 - 35 weeks', desc3rd3: '36 weeks', desc3rd4: '38 - 40 weeks', desc3rd5: '41+ weeks', descOther: 'Other'};
const plain = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const questions = () => new Map(read(ID, 'form').pages.flatMap(({items}) => items).map(question => [question.id, question]));
const dates = () => [...questions().values()].filter(({type}) => type === 'date').map(({id}) => id);

/** Rows of the page, which its scriptlets write from arrays: [section, position in the array, words, name of the box in place of words]. */
function rows(edition) {
    const page = fs.readFileSync(path.join(LOCAL.originalPages[ROOTS[edition]], FILE), 'utf8');
    return Object.keys(SECTIONS).flatMap(name => {
        const body = new RegExp(`String ${name}\\[\\]\\s*=\\s*\\{([^]*?)\\};`).exec(page)[1].replace(/(?:SafeEncode\.forHtmlAttribute\()?props\.getProperty\("\w+", ""\)\)?/g, '""');
        // An entry ends with a comma behind its last string; a part joined with "+" belongs to it.
        const entries = body.split(/,\s*(?=")|,\s*$/).map(entry => [...entry.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(([, text]) => text).join('')).filter((text, index, all) => text || name === 'descOther' && index < all.length);
        return entries.slice(0, name === 'descOther' ? 7 : undefined).map((text, index) => {
            const box = /^<input type='text' name='(\w+)'/.exec(text)?.[1] ?? (name === 'descOther' ? `descOther${index}` : null);
            return {section: name.slice(4), heading: SECTIONS[name], index, words: box ? null : text.replace(/<[^>]*>.*$/, '').trim(), box};
        });
    });
}

describe('names', () => {
    it('contain the heading and the words of the row, and free rows have one number for their three boxes', () => {
        const given = names(process.env.FORMS ? path.join(process.env.FORMS, ID) : directory(ID)), wrong = [];
        for (const edition of ['oscar', 'carlos']) {
            const all = rows(edition);
            assert.deepEqual(Object.values(Object.groupBy(all, ({section}) => section)).map(({length}) => length), [14, 11, 14, 13, 14, 10, 10, 3, 7, 7]);
            const free = {};
            for (const {section, heading, index, words, box} of all) {
                if (box) free[section] = (free[section] ?? 0) + 1;
                const row = words === null ? `item ${free[section]}` : words;
                for (const [name, column] of [[`status${section}${index}`, 'Status'], [`date${section}${index}`, 'Date'], words === null ? [box, 'Description'] : [`c${section}${index}`, 'Comments']]) {
                    const said = ` ${plain(given.get(name).name)} `;
                    if (![heading, row, column].every(part => said.includes(` ${plain(part)} `))) wrong.push(`${edition} ${name}: "${given.get(name).name}" instead of "${heading}, ${row}, ${column}"`);
                }
            }
        }
        assert.deepEqual(wrong, []);
        assert.equal(new Set([...given.values()].map(({name}) => name)).size, given.size);
    });

    it('stand on the calendars too', () => {
        const calendars = [], visit = node => { if (node?.kind === 'icon' && node.calendar) calendars.push(node); (node?.items ?? []).forEach(visit); };
        read(ID, 'layout').pages.forEach(visit);
        assert.equal(calendars.length, 107);
        for (const {calendar, label} of calendars) assert.equal(label, `Set ${questions().get(calendar).text}`);
    });
});

/** onSave and onSaveExit of the original with these answers: what they return, ask and say. */
function original(edition, call, given = {}) {
    const said = {asked: [], alerted: []};
    const elements = [...questions().keys()].map(name => ({name, value: given[name] ?? '', focus() {}}));
    const source = originalScript(FILE, ['onSave', 'onSaveExit', 'isInteger', 'stripCharsInBag', 'daysInFebruary', 'DaysArray', 'isDate', 'valDate', 'valTime', 'checkAllDates', 'checkAllTimes'], ROOTS[edition])
        .replace(/<fmt:message key='([^']+)'\/>/g, (_, key) => ({'global.msgWannaSave': 'Are you sure you want to save this form?', 'global.msgSaveExit': 'Are you sure you wish to save and close this window?', 'global.msgInvalidDatePrefix': 'Catch Invalid Date in field '})[key]);
    const form = Object.assign(Object.fromEntries(elements.map(element => [element.name, element])), {submit: {}, elements});
    try {
        said.returned = new Function('document', 'confirm', 'alert', 'reset', `var dtCh = '/', minYear = 1900, maxYear = 9900, strYr, month, day, year; ${source}; return ${call}();`)(
            {forms: [form]}, message => { said.asked.push(message); return true; }, message => said.alerted.push(message), () => {});
    } catch (error) {
        said.failed = error.message;
    }
    return said;
}

describe('saving', () => {
    const BUTTONS = [['save', 'onSave'], ['saveExit', 'onSaveExit']];

    it('is asked about in the words of original CARLOS. The check of OSCAR 19 named boxes of another form and failed before its question', () => {
        const words = read(ID, 'locale/en').messages, {confirmSave} = read(ID, 'behaviour').lifecycle;
        for (const [button, call] of BUTTONS) {
            assert.deepEqual(original('carlos', call), {asked: [words[confirmSave[button].text]], alerted: [], returned: true});
            const faulty = original('oscar', call);
            assert.deepEqual([faulty.asked, typeof faulty.failed], [[], 'string']);
        }
    });

    it('is refused for each of the 107 dates that does not exist, and an empty date is allowed', async () => {
        assert.equal(dates().length, 107);
        for (const date of dates()) {
            assert.deepEqual(original('carlos', 'onSave', {[date]: '31/02/2026'}), {asked: [], alerted: [`Invalid day in field ${date}`], returned: false});
            const made = await open(ID, {saved: {[date]: '2026-02-28'}});
            await enter(made, date, '31/02/2026');
            assert.deepEqual(made.findings(['save']), [{id: 'invalid', severity: 'error', items: [date]}]);
            await enter(made, date, '');
            assert.deepEqual(made.findings(['save']), []);
            assert.deepEqual(made.changes(), {[date]: null});
        }
    });

    it('takes the dates that the original took', async () => {
        const made = await open(ID);
        for (const [text, stored] of [['', null], ['28/02/2026', '2026-02-28'], ['29/02/2024', '2024-02-29'], ['01/01/1900', '1900-01-01'], ['31/12/9900', '9900-12-31'], ['29/02/2025'], ['01/13/2026'], ['31/04/2026'], ['31/12/1899'], ['01/01/9901'],
            ['01/01/26'], ['yesterday'], ['0a/01/2026']]) {
            assert.equal(original('carlos', 'onSave', {dateCon0: text}).returned, stored !== undefined, text);
            const {text: given, problem} = await typed(made, 'dateCon0', text);
            assert.equal(problem === undefined, stored !== undefined, `${text}: ${given} ${problem}`);
            if (stored) assert.equal(given, stored);
        }
    });
});

describe('page', () => {
    it('writes the day of today into a date at a double click', async () => {
        const {events} = read(ID, 'behaviour');
        assert.deepEqual(events.filter(({on}) => on === 'doubleClick').flatMap(({items}) => items).sort(), dates().sort());
        for (const day of ['2026-06-15', '2024-02-29', '2025-12-31', '2026-01-01', '2026-10-09']) for (const edition of ['oscar', 'carlos']) {
            const made = await open(ID, {facts: {today: day}});
            await made.run('setToday', {date: 'date3rd112'});
            const field = {}, Fixed = class { constructor() { return new Date(`${day}T12:00:00`); } };
            new Function('Date', 'field', `var varMonth, varDate; ${originalScript(FILE, ['calToday'], ROOTS[edition])}; calToday(field);`)(Fixed, field);
            assert.equal(made.text('date3rd112'), day);
            assert.equal(field.value, day.split('-').reverse().join('/'));
            // It was assigned from outside: the box shows it in the order of the original.
            const {date} = read(ID, 'layout').controls.date3rd112;
            assert.deepEqual([date.order, date.separator], ['day-first', '/']);
        }
    });

    it('offers the answers of the original', () => {
        const all = questions(), options = id => all.get(id).options.map(({code}) => code);
        for (const edition of ['oscar', 'carlos']) {
            const page = fs.readFileSync(path.join(LOCAL.originalPages[ROOTS[edition]], FILE), 'utf8');
            const [usual, risk] = ['strStatus', 'strStatus2'].map(name => [...new RegExp(`String\\[\\] ${name}\\s*=\\s*\\{([^}]*)\\}`).exec(page)[1].matchAll(/"([^"]*)"/g)].map(([, text]) => text));
            // The first row of 36 weeks and those of the newborn write their answers out.
            const own = {status3rd30: /<select name="status3rd3<%=i %>">([^]*?)<% } else/, ...Object.fromEntries([0, 1, 2, 3].map(index => [`status3rd2a${index}`, new RegExp(`<select name="status3rd2a${index}">([^]*?)</select>`)]))};
            for (const {section, index, words} of rows(edition)) if (!own[`status${section}${index}`]) assert.deepEqual(options(`status${section}${index}`), words === 'Risk of PPD' ? risk : usual, `${section}${index}`);
            for (const [id, pattern] of Object.entries(own)) {
                const select = pattern.exec(page)[1];
                assert.ok(options(id).length > 1);
                assert.deepEqual(options(id), [...select.matchAll(/<option value="([^"]+)"/g)].map(([, text]) => text), id);
            }
        }
    });

    it('starts with the names of the patient and the clinic, and has no other rule', async () => {
        const made = await begin(ID);
        assert.deepEqual([made.text('c_surname'), made.text('c_givenName'), made.text('c_clinicName')], ['FAKE-Moss', 'FAKE-Robin', 'FAKE Clinic']);
        const {checks, choices, calculations, dependencies} = read(ID, 'behaviour');
        assert.deepEqual([checks, choices, calculations, dependencies], Array(4).fill(undefined));
    });

    it('shows a wrong date with the name of its row, and asks before Save', {skip: !process.env.BROWSER && 'BROWSER=1 opens the page in Chromium', timeout: 120000}, async () => {
        const {page, field, dialog, faults, close} = await browse(ID, {facts: {today: '2026-06-15'}});
        try {
            const save = page.locator('#native-form').getByRole('button', {name: 'Save', exact: true}).first();
            await field('date3rd112').fill('31/02/2026');
            await save.click();
            const problems = page.locator('.nf-problems');
            await problems.waitFor();
            assert.match((await problems.innerText()).replace(/\s+/g, ' '), /3rd trimester 28 weeks, other item 1: Date/);
            assert.equal(await page.locator('dialog.nf-dialog[open]').count(), 0);
            await field('date3rd112').fill('');
            await field('date3rd112').dblclick();
            assert.equal(await field('date3rd112').inputValue(), '15/06/2026');
            await save.click();
            await dialog().waitFor();
            assert.match(await dialog().innerText(), /Are you sure you want to save this form\?/);
            assert.deepEqual(faults, []);
        } finally { await close(); }
    });

    it('asks before it prints a date that does not exist, which the original printed without a word', {skip: !process.env.BROWSER && 'BROWSER=1 opens the page in Chromium', timeout: 120000}, async () => {
        const {asked, ...rest} = await printWithWrongDate(ID, 'date3rd112', '31/02/2026');
        assert.match(asked, /have to be corrected before the form can be saved\. You can print the form as it is\./);
        assert.deepEqual(rest, {printed: [0, 1], posts: [], shown: '31/02/2026', faults: []});
    });
});
