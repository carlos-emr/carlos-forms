/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Labour, birth and newborn records of British Columbia, beside the functions of the original pages: node --test tests/births.test.js
 * BROWSER=1 also opens the newborn record of 2008 in a browser. Every person in these tests is made up (FAKE).
 */
process.env.TZ = 'America/Vancouver'; // The pages calculate with the clock of the browser.
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {browse, load, original, read, use} = require('./pressed-form.cjs');

const EDITIONS = [['CARLOS', 0], ['OSCAR 19', 1]];
const BIRTHS = {'bc-labourbirth': 'formbcbirthsummo.jsp', 'bc-birth-sum-2008': 'formbcbirthsummo2008.jsp'};
const DAYS = {birTimeDate1: '01/05/2026', birTimeDate2: '01/05/2026', birTimeDate3: '01/05/2026', birTimeDate4: '01/05/2026', birTimeDate5: '01/05/2026'};
/** Every word that the pages of a form show or say. */
const captions = id => {
    const words = [], {messages} = read(id, 'locale/en');
    (function walk(value, name) {
        if (typeof value === 'string') { if (['items', 'text', 'label'].includes(name)) words.push(messages[value] ?? value); }
        else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) walk(child, Array.isArray(value) ? name : key);
    })(read(id, 'layout').pages, 'items');
    return words;
};

for (const [id, file] of Object.entries(BIRTHS)) describe(id, () => {
    // name of the function, box for hours, box for minutes, boxes it reads
    const DURATIONS = [['calc1', 'birDurHour1', 'birDurMin1', 2, 3], ['calc2', 'birDurHour2', 'birDurMin2', 3, 4], ['calc3', 'birDurHour3', 'birDurMin3', 4, 5]];

    it('calculates the stages of labour as both pages did', async () => {
        for (const [name, hours, minutes, from, to] of DURATIONS)
            for (const [day1, time1, day2, time2] of [['01/05/2026', '22:10', '02/05/2026', '03:13'], ['01/05/2026', '9:5', '01/05/2026', '10:05'], ['07/03/2026', '23:30', '08/03/2026', '04:15'], ['28/02/2026', '12:00', '01/03/2026', '12:59'], ['31/12/2025', '23:59', '01/01/2026', '00:00']]) {
                const typed = {[`birTimeDate${from}`]: day1, [`birTimeHour${from}`]: time1, [`birTimeDate${to}`]: day2, [`birTimeHour${to}`]: time2};
                const form = await use(id);
                await form.fill(typed);
                assert.deepEqual(await form.press(hours), []);
                for (const [, root] of EDITIONS) {
                    const page = original(file, [name, 'calculateDiffDateTime'], {...typed, [hours]: '', [minutes]: ''}, {root, globals: 'var sDate, eDate, sTime, eTime, sHour, sMin, eHour, eMin, tempV, objHour, objMin, b;'});
                    page.call(name);
                    assert.deepEqual([form.text(hours), form.text(minutes)], [String(page.boxes[hours].value), String(page.boxes[minutes].value)], `${name} ${day1} ${time1} - ${day2} ${time2}`);
                }
            }
    });

    it('COR-15: the minutes of the ruptured membranes have two digits', async () => {
        for (const [birth, result] of [['13:03', '5:03'], ['13:30', '5:30']]) {
            const form = await use(id);
            await form.fill({...DAYS, birTimeHour1: '08:00', birTimeHour4: birth});
            assert.deepEqual(await form.press('birDurRupHour'), []);
            assert.equal(form.text('birDurRupHour'), result);
        }
    });

    it('calculates both lengths of stay in whole hours as both pages did', async () => {
        const typed = {birTimeDate5: '01/05/2026', birTimeHour5: '13:20', admisDateTime: '30/04/2026 21:45', dischargeDateTime: '03/05/2026 10:30'};
        const form = await use(id);
        await form.fill(typed);
        for (const [name, box] of [['calcLOS', 'conLos'], ['calcPPLOS', 'ppLos']]) {
            assert.deepEqual(await form.press(box), []);
            for (const [, root] of EDITIONS) {
                const page = original(file, [name, 'calculateDiffDateTime'], {...typed, [box]: ''}, {root, globals: 'var sDate, eDate, sTime, eTime, sHour, sMin, eHour, eMin, tempV, objHour, objMin, b;'});
                page.call(name);
                assert.equal(form.text(box), String(page.boxes[box].value), name);
            }
        }
    });

    it('COR-88: a missing moment, or an end before the start, writes nothing and names the boxes', async () => {
        for (const [typed, words] of [[{...DAYS, birTimeHour1: '13:03', birTimeHour4: '08:00'}, / is earlier than /], [{birTimeHour1: '13:03', birTimeDate4: '01/05/2026', birTimeHour4: '14:00'}, /No complete date and time/],
            [{...DAYS, birTimeHour1: '25:00', birTimeHour4: '08:00'}, /No complete date and time/]]) {
            const form = await use(id, {saved: {birDurRupHour: '4:44', ...typed}});
            const said = await form.press('birDurRupHour');
            assert.equal(said.length, 1);
            assert.match(said[0][1], words);
            assert.match(said[0][1], /Nothing was calculated\./);
            assert.equal(form.text('birDurRupHour'), '4:44');
        }
    });

    it('refuses the same times as both pages before saving', async () => {
        for (const time of ['', '08:15', '9:5', '23:59', '0:0', '24:00', '12:60', '8:', ':30', '12', 'FAKE', '-1:00']) {
            const form = await use(id);
            await form.type('birTimeHour1', time);
            const refused = form.problems('save').filter(([severity]) => severity === 'error').length > 0;
            for (const [edition, root] of EDITIONS)
                assert.equal(refused, original(file, ['valTime'], {birTimeHour1: time}, {root}).call('valTime', 'birTimeHour1') === false, `${edition}: "${time}"`);
        }
    });

    it('COR-59: the second amount of blood loss starts at 500', () => {
        const words = captions(id).join(' ');
        assert.match(words, /500-1000/);
        assert.doesNotMatch(words, /<\s*500-1000/);
    });
});

it('COR-60, COR-72 and COR-81: the wording of the birth summary of 2008', () => {
    const words = captions('bc-birth-sum-2008').join(' ');
    assert.match(words, /Late \(≥2min\)/);
    assert.doesNotMatch(words, /Gasses|Abormalities|Trail of Labour|::/i);
    const question = read('bc-birth-sum-2008', 'form').pages.flatMap(({items}) => items).find(({id}) => id === 'delOther');
    assert.equal(question.text, 'FETAL POSITION AT DELIVERY: OTHER');
});

describe('bc-newborn', () => {
    const TIMES = ['pg1_delRomBirthTime', 'pg1_routProEyeTime', 'pg1_routProVitTime', 'pg1_Time'];

    it('takes the same times as both pages, and writes 9:5 as the database of the original did', async () => {
        for (const box of TIMES) for (const time of ['', '08:15', '9:5', '23:59', '24:00', '12:60', '8:', '12', 'FAKE']) {
            const form = await use('bc-newborn');
            await form.type(box, time);
            const refused = form.problems('save').filter(([severity]) => severity === 'error').length > 0;
            for (const [edition, root] of EDITIONS)
                assert.equal(refused, original('formbcnewbornpg1.jsp', ['valTime'], {[box]: time}, {root}).call('valTime', box) === false, `${edition}: ${box} "${time}"`);
            if (time === '9:5' || time === '8:') assert.equal(form.text(box), {'9:5': '9:05', '8:': '8:00'}[time]);
        }
        // A blank beside the time did not matter to both pages. The column takes none.
        for (const box of TIMES) for (const [time, stored] of [['09:30 ', '09:30'], [' 9:5', '9:05']]) {
            const form = await use('bc-newborn');
            await form.type(box, time);
            assert.deepEqual([form.text(box), form.problems('save')], [stored, []]);
            const cell = form.model.cell(box);
            form.model.edit([[cell, {state: 'VALUE', text: '09:30 '}]]);
            assert.equal(form.problems('save').length, 1, 'without the change event it is refused in the box');
        }
    });

    it('COR-37: every page keeps its own date', async () => {
        const dates = {pg1_formDate: '2026-03-01', pg2_formDate: '2026-03-02', pg3_formDate: '2026-03-09'};
        const form = await use('bc-newborn', {saved: dates});
        for (const [item, date] of Object.entries(dates)) assert.equal(form.text(item), date);
        assert.deepEqual(form.changes(), {});
    });
});

describe('the hospital of the site setting', () => {
    for (const id of ['bc-newborn', 'bc-newborn-2008']) it(`${id}: a double click writes it, and does nothing without the setting`, async () => {
        const told = await use(id, {facts: {'site.setting.BCAR_hospital': 'FAKE Hospital'}});
        assert.deepEqual(await told.press('c_hospitalName'), []);
        assert.equal(told.text('c_hospitalName'), 'FAKE Hospital');
        const none = await use(id, {saved: {c_hospitalName: 'FAKE Other'}, facts: {'site.setting.BCAR_hospital': null}});
        assert.deepEqual(await none.press('c_hospitalName'), []);
        assert.equal(none.text('c_hospitalName'), 'FAKE Other');
    });
});

describe('bc-newborn-2008', () => {
    const ID = 'bc-newborn-2008';
    const DATES = ['', 'Pg3'].flatMap(page => [1, 2, 3].flatMap(note => [`Section13Note${note}Date${page}`, `Section13Note${note}DateResolved${page}`]));

    it('COR-91: all twelve dates of the problems need a real date, day first', async () => {
        const {typedAnswer} = await load('controls');
        const form = await use(ID);
        for (const item of DATES) {
            const cell = form.model.cell(item);
            for (const [text, stored] of [['14/02/2026', '2026-02-14'], ['29/02/2024', '2024-02-29'], ['01/12/2025', '2025-12-01']]) assert.equal(typedAnswer(cell, text).text, stored, item);
            for (const text of ['31/02/2026', '02/14/2026', '2026/02/31', '05/2026', 'FAKE']) {
                assert.equal(typedAnswer(cell, text).state, 'INVALID', `${item} "${text}"`);
                form.model.edit([[cell, typedAnswer(cell, text)]]);
                assert.equal(form.problems('save').length, 1, 'Save, and Save and Exit');
                form.model.edit([[cell, typedAnswer(cell, '')]]);
            }
        }
    });

    it('COR-91: a date that was moved before opens, is not changed and does not stop a save', async () => {
        const form = await use(ID, {saved: Object.fromEntries(DATES.map(item => [item, '0019-08-19']))});
        assert.deepEqual([form.problems('save'), form.changes()], [[], {}]);
    });

    it('COR-16: the delivery type is the stored one', async () => {
        for (const stored of [null, 'Vacuum and Forceps', 'SVD']) {
            const form = await use(ID, {saved: {Section4DeliveryType: stored}});
            assert.deepEqual([form.text('Section4DeliveryType') ?? null, form.changes()], [stored, {}]);
        }
    });

    it('COR-33 and COR-34: every signature has its own column', () => {
        const {fields} = read(ID, 'storage');
        const signatures = ['SIGNATURE', 'SIGNATUREPg3', 'Section9Signature', 'Section9SignaturePg3'];
        assert.deepEqual(signatures.map(item => fields[item].column), signatures);
        const form = JSON.stringify(read(ID, 'behaviour'));
        for (const item of signatures) assert.ok(!form.includes(`"${item}"`), `${item} is filled by nothing`);
    });

    it('COR-93: Save, and Save and Exit, save the note after a print', {skip: !process.env.BROWSER}, async () => {
        for (const button of ['Save', 'Save and Exit']) {
            const {page, context, field, dialog, faults, close} = await browse(ID, {saved: {c_surname: 'FAKE-Newborn'}, record: {page: 'page-3'}});
            const posts = [];
            context.on('request', request => { if (request.method() === 'POST') posts.push([new URL(request.url()).pathname, request.postData() ?? '']); });
            try {
                const press = name => page.locator('#native-form').getByRole('button', {name, exact: true}).locator('visible=true').first().click();
                await field('Section13Note2Pg3').fill('FAKE note');
                await press('Print');
                await page.locator('dialog[open]').getByRole('button', {name: 'Close', exact: true}).last().click();
                posts.length = 0;
                await press(button);
                await dialog().getByText(button === 'Save' ? 'Are you sure you want to save this form?' : 'Are you sure you wish to save and close this window?').waitFor();
                await dialog().getByRole('button').last().click();
                await page.waitForTimeout(500);
                assert.ok(posts.some(([path, body]) => /save/i.test(path + body) && body.includes('FAKE')), `${button}: ${JSON.stringify(posts).slice(0, 400)}`);
                assert.deepEqual(faults, []);
            } finally {
                await close();
            }
        }
    });
});

it('bc-labourbirth: the list of practitioners has those with one of the four numbers of the original', () => {
    const {operations, commands} = read('bc-labourbirth', 'behaviour');
    assert.deepEqual(operations.practitioners.input, {active: true, withNumber: ['ohipNumber', 'rmaNumber', 'billingNumber', 'hsoNumber']}, 'ProviderDao.getBillableProvidersInBC');
    assert.deepEqual(commands.choosePractitioner.steps[1].from, {var: 'found'}, 'and nobody is taken out of it');
});
