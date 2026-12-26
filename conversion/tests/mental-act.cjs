/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/** What Forms 1, 14 and 42 of the Mental Health Act have in common. Their pages in both originals are the reference. Every person here is made up (FAKE). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {LOCAL, original, read, seen, use} = require('./pressed-form.cjs');

const SURE = 'Are you sure you wish to save and close this window?';
const DAYS = ['', '2026/12/02', '2026/2/3', '2026-02-03', '2024/02/29', '2026/02/29', '2026/02/31', '2026/13/01', '2026/00/10', '2026/04/31', '1899/12/31', '1900/01/01', '3100/12/31', '3101/01/01', '31/12/3100', '01/01/3101', '13/01/3101', '02/12/2026', '3/2/2026', '03-02-2026', '31/02/2026', '29/02/2024',
    '29/02/2026', '12/31/2026', '31/12/1899', 'today', '2026', '2026/12', '26/12/02', '03/04/26', '2026/12/02 14:00', '20261202', 'FAKE/12/02'];

// Hidden boxes that tell the server which record and which patient this is. The table has no columns for the parts of the name and of the birth date, and no page or print shows them.
const UNSTORED = ['demographic_no', 'ID', 'provider_no', 'provNo', 'formCreated', 'form_class', 'form_link', 'submit', 'patientLastName', 'patientFirstName', 'patientBirthYear', 'patientBirthMth', 'patientBirthDay'];

const pageOf = (file, root) => fs.readFileSync(path.join(LOCAL.originalPages[root], file), 'utf8');
/** {name: {type, maxlength}} of every box of an original page */
const boxesOf = (file, root) => Object.fromEntries([...pageOf(file, root).matchAll(/<(input|textarea)\b((?:<%[\s\S]*?%>|[^>])*)>/g)].map(([, tag, text]) => {
    const one = name => new RegExp(`\\b${name}="([^"]*)"`, 'i').exec(text.replace(/<%[\s\S]*?%>/g, ''))?.[1];
    return [one('name'), {type: tag === 'textarea' ? 'textarea' : one('type'), maxlength: one('maxlength')}];
}).filter(([name, {type}]) => name && !['submit', 'button'].includes(type)));

function valid(file, date, orders) {
    // The dates and limits of the page, as it declares them.
    const globals = pageOf(file, 0).split(/\r?\n/).filter(line => /^\s*var (dtCh|minYear|maxYear|mentalHealthInvalidDateMessage)\b/.test(line)).join('\n').replace(/<fmt:message[\s\S]*?\/>/g, 'MESSAGE').replace(/<carlos:encode[\s\S]*?\/>/g, 'MESSAGE');
    const page = original(file, ['isInteger', 'stripCharsInBag', 'daysInFebruary', 'DaysArray', 'isDate', 'valDate'], {day: date}, {root: 0, globals: /mentalHealthInvalidDateMessage/.test(globals) ? globals : globals + '\nvar mentalHealthInvalidDateMessage = "MESSAGE";'});
    return page.call('valDate', 'day');
}

/** @param dates {question: the words that name it}; @param dayFirst whether the page takes the day first too (Q-07) */
function common(number, {dates, dayFirst}) {
    const id = 'mental-health-form' + number, file = `formMentalHealthForm${number}.jsp`;
    const questions = read(id, 'form').pages.flatMap(({items}) => items);
    const fresh = options => use(id, options);

    describe('dates (COR-28)', () => {
        it('takes and refuses the same dates as original CARLOS', async () => {
            for (const key of Object.keys(dates)) for (const day of DAYS) {
                const form = await fresh();
                await form.type(key, day);
                const refused = form.problems('save').filter(([severity]) => severity === 'error');
                assert.equal(refused.length === 0, valid(file, day, dayFirst), `${key} ${day}`);
            }
        });
        it('names the date, on the page and before saving, and never stops an old record that is only opened', async () => {
            for (const [key, name] of Object.entries(dates)) {
                const form = await fresh();
                await form.type(key, dayFirst ? '31/02/2026' : '2026/02/31');
                const words = `${name}: Enter a valid date (${dayFirst ? 'dd/mm/yyyy or yyyy/mm/dd' : 'yyyy/mm/dd or yyyy-mm-dd'}).`;
                for (const event of ['change', 'save']) assert.deepEqual(form.problems(event).filter(([severity]) => severity === 'error'), [['error', words]], event);
            }
            const old = await use(id, {saved: Object.fromEntries(Object.keys(dates).map(key => [key, '2026/02/31']))});
            assert.deepEqual(old.problems('save'), []);
            for (const key of Object.keys(dates)) assert.equal(old.text(key), '2026/02/31', 'as it was saved');
        });
        it('keeps a date as it was typed (Q-07)', async () => {
            for (const day of dayFirst ? ['2026/2/3', '3-2-2026'] : ['2026/2/3', '2026-02-03']) for (const key of Object.keys(dates)) {
                const form = await fresh();
                await form.type(key, day);
                assert.equal(form.text(key), day);
            }
        });
    });

    describe('buttons', () => {
        it('asks before Save and Exit only, with the words of the original', () => {
            const {lifecycle} = read(id, 'behaviour');
            assert.deepEqual(Object.keys(lifecycle.confirmSave), ['saveExit']);
            const page = original(file, ['onSaveExit'], {submit: ''}, {root: 0, agrees: false, globals: 'var temp = "", checkAllDates = () => true;'});
            assert.equal(page.call('onSaveExit'), false);
            assert.deepEqual(page.said, [['confirm', SURE]]);
            const told = original(file, ['onSave'], {submit: ''}, {root: 0, globals: 'var temp = "", checkAllDates = () => true;'});
            told.call('onSave');
            assert.deepEqual(told.said, [], 'Save asks nothing');
            assert.equal(lifecycle.confirmSave.saveExit.text, 'global.msgSaveExit');
        });
        it('prints without a question', async () => {
            const form = await fresh();
            assert.deepEqual(await form.push('printForm'), []);
            assert.equal(form.printed.length, 1);
            assert.deepEqual(form.problems('print'), []);
        });
    });

    describe('questions', () => {
        it('has every box of both originals, with a limit that is never lower', () => {
            const ids = Object.fromEntries(questions.map(question => [question.id, question]));
            for (const root of [0, 1]) for (const [name, {maxlength, type}] of Object.entries(boxesOf(file, root))) {
                if (UNSTORED.includes(name)) continue;
                assert.ok(ids[name], name);
                if (type === 'checkbox') assert.equal(ids[name].type, 'boolean', name);
                if (type === 'textarea') assert.equal(ids[name].maxLength, undefined, name);
                // The column of the address of Form 1 holds 255 characters, five less than its box.
                if (maxlength) assert.ok((ids[name].maxLength ?? Infinity) >= Math.min(255, Number(maxlength)) || (name === 'clientAddress' && ids[name].maxLength === 250), `${name} ${ids[name].maxLength} ${maxlength}`);
            }
        });
        it('has a name of its own for every question', () => assert.equal(new Set(questions.map(({text}) => text)).size, questions.length));
        it('never stops a print because of a long text (G22)', () => assert.ok(!JSON.stringify(read(id, 'reports')).includes('"refuse"')));
    });
    describe('the paper', () => {
        for (const [root, resources] of [[0, '../../../../resources'], [1, '../../resources']]) it(`has every entry of the original print files ${root ? 'of OSCAR 19' : 'of CARLOS'} on its sheet, at its place and for its question`, () => {
            const {sheets} = read(id, 'reports').reports.print, folder = path.join(LOCAL.originalPages[root], resources, 'oscar/form/prop');
            const files = sheets.map((_, page) => `mentalHealthForm${number}Print${page ? '_' + (page + 1) : ''}.txt`);
            assert.equal(fs.existsSync(path.join(folder, `mentalHealthForm${number}Print_${sheets.length + 1}.txt`)), false, 'no sheet is missing');
            for (const [page, name] of files.entries()) {
                const entries = [...fs.readFileSync(path.join(folder, name), 'utf8').matchAll(/^[ \t]*(\w+)[ \t:]+left\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*0\s*,\s*BaseFont\.(\w+)(?:\s*,\s*\d+\s*,\s*_\s*,\s*\d+\s*,\s*\d+\s*,\s*(\d+))?/gm)]
                    // A text of several lines names the upper edge of its box and, as the last number, the distance of its lines: the first line stands that much lower.
                    .map(([, item, x, y, font, leading = 0]) => [item, +x, +y + +leading, font === 'ZAPFDINGBATS']);
                assert.ok(entries.length >= 6, name);
                const height = sheets[page].size?.[1] ?? 842; // An entry below the edge was never printed. Form 1 has one, whose question stands on the next sheet as well.
                const wanted = entries.filter(([, , y]) => y <= height);
                const found = sheets[page].marks.map(({kind, value, when, x, y}) => [kind === 'mark' ? when.item : value.item, x, y, kind === 'mark']);
                const sorted = list => list.map(entry => entry.join(' ')).sort();
                assert.deepEqual(sorted(found), sorted(wanted), name);
                for (const [item] of entries.filter(([, , y]) => y > height)) assert.ok(sheets.some(({marks}) => marks.some(({value, when}) => (value ?? when)?.item === item)), item);
            }
        });
    });
    describe('the additional page', () => {
        it('names the patient, also when the form has no name yet', async () => {
            const [{label, value}] = read(id, 'reports').reports.print.continuation.header, facts = {'patient.firstName': 'FAKE-FIRST', 'patient.lastName': 'FAKE-LAST'};
            const named = async saved => (await use(id, {facts, saved})).model.value(value, {});
            assert.equal(label, 'Patient');
            // The box "name" of Form 14 is the person who consents, not the patient.
            const names = {'mental-health-form42': ['name', 'name2']}[id] ?? ['clientName'];
            for (const name of names) assert.equal(await named({[name]: 'FAKE OLD NAME'}), 'FAKE OLD NAME', name);
            assert.equal(await named({[Object.keys(dates)[0]]: null}), 'FAKE-LAST, FAKE-FIRST');
        });
    });
    describe('in the browser', {skip: !process.env.FORM_BROWSER}, () => {
        it('stops an impossible date before any question, and asks only before Save and Exit', () => seen(id, {}, async ({page, field, dialog, button, answer, sent}) => {
            const [[key, name]] = Object.entries(dates);
            await field(key).fill(dayFirst ? '31/02/2026' : '2026/02/31');
            for (const press of ['Save', 'Save and Exit']) {
                await button(press).click();
                await page.locator('.nf-problems').getByText(name + ': Enter a valid date').first().waitFor();
                assert.equal(await page.locator('dialog.nf-dialog[open]').count(), 0);
            }
            assert.equal(sent('save'), 0);
            await field(key).fill(dayFirst ? '28/02/2026' : '2026/02/28');
            await button('Save and Exit').click();
            await answer(SURE, 'Cancel');
            assert.equal(sent('save'), 0);
            const saved = page.waitForRequest(request => request.method() === 'POST' && /save/i.test(request.url()));
            await button('Save').click();
            await saved;
            assert.equal(await dialog().count(), 0);
        }));
    });
    return {fresh, questions};
}

module.exports = {assert, boxesOf, common, describe, it, read, use};
