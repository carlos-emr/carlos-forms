/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/** What the antenatal records of 2003, 2007 and 2012 do, beside the functions of their own pages. A test that an edition has no questions for is left out. */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {DATES, open, original, read, whole} = require('./antenatal-form.cjs');

const LINES = Array.from({length: 10}, (_, at) => at + 1);
const REFERENCES = [['OSCAR 19', 1], ['original CARLOS', 0]];
const day = (year, month, date) => new Date(Date.UTC(year, month - 1, date));
const plus = (date, days) => new Date(date.getTime() + days * 86400000);
const iso = date => date.toISOString().slice(0, 10);
const typed = date => iso(date).split('-').reverse().join('/');
/** d/m/yyyy of the original as the answer of a date. */
const answered = text => text && text.split('/').reverse().map(part => part.padStart(2, '0')).join('-');
const PERSON = {c_surname: 'FAKE-Moss', c_givenName: 'FAKE-Robin', c_address: '1 FAKE Street', c_city: 'FAKE-Burnaby', c_province: 'BC', c_postal: 'V0V 0V0', c_phn: '9000000001',
    c_phone: '604-555-0100', c_phoneAlt1: '604-555-0101', c_phoneAlt2: '604-555-0102'};
const CHART = {'patient.lastName': 'c_surname', 'patient.firstName': 'c_givenName', 'patient.address': 'c_address', 'patient.city': 'c_city', 'patient.province': 'c_province', 'patient.postal': 'c_postal',
    'patient.hin': 'c_phn', 'patient.phone': 'c_phone', 'patient.phoneWork': 'c_phoneAlt1', 'patient.phoneCell': 'c_phoneAlt2'};
const facts = more => ({...Object.fromEntries(Object.entries(CHART).map(([fact, item]) => [fact, PERSON[item]])), ...more});
const range = (last, first = 1) => Array.from({length: last - first + 1}, (_, at) => at + first);

/**
 * @param edition what the names of the original pages say of it
 * @param visits lines of the table on each of the pages 2 and 3
 * @param lists [name, layer of the page, boxes] of each list that opens with a double click; a box is [page, question]
 */
function suite(id, edition, {visits: VISITS, lists, metricOn, weeksName, nos}) {
    const page = number => `formbcar${edition}pg${number}.jsp`;
    const columns = Object.fromEntries(Object.entries(read(id, 'storage').fields).map(([item, {column}]) => [column.toLowerCase(), item]));
    const behaviour = read(id, 'behaviour');
    const questions = read(id, 'form').pages.flatMap(({items}) => items);
    const has = item => questions.some(({id: other}) => other === item);
    const known = (values, items = Object.keys(values)) => Object.fromEntries(Object.entries(values).filter((_, at) => has(items[at])));
    const PERSON_HERE = known(PERSON), CHART_HERE = known(CHART, Object.values(CHART));
    const when = (ready, name, tests) => ready ? describe(name, tests) : undefined;

    /** What stands beside the boxes of this question, one entry for each place, without the names that the page itself has there. */
    const marks = (form, item) => {
        const found = [];
        const walk = node => {
            const items = node.items ?? [], at = items.findIndex(child => child.item === item);
            const said = at < 0 ? [] : items.slice(at + 1).flatMap(child => child.items ?? []).filter(child => child.kind === 'text' && (!child.when || form.holds(child.when)));
            found.push(...said.map(({text}) => form.say(text)));
            items.forEach(child => typeof child === 'object' && walk(child));
        };
        form.data.layout.pages.forEach(walk);
        return found;
    };

    when(has('ar2_EPDS1'), 'Edinburgh scale', () => {
        /** The ten lines of the page as they stand there: the value of each button in its order. */
        const scale = LINES.map(line => [...whole(page(2)).matchAll(new RegExp(`<input[^>]*name="ar2_EPDS${line}"[^>]*value="(\\d)"`, 'g'))].map(([, value]) => value));
        const total = answers => original(page(2), ['getRadioButtonVal', 'calcEPDSscore'], 'calcEPDSscore()',
            {...Object.fromEntries(LINES.map(line => ['ar2_EPDS' + line, scale[line - 1].map(value => ({value, checked: answers[line] === value}))])), ar2_EPDSscore: ''}).values.ar2_EPDSscore;

        it('has the four buttons of each line, with their points', () => {
            for (const line of LINES) assert.deepEqual([...questions.find(({id: item}) => item === 'ar2_EPDS' + line).options.map(({code}) => code)].sort(), ['0', '1', '2', '3'], 'line ' + line);
            assert.deepEqual(scale.map(values => [...values].sort().join('')), LINES.map(() => '0123'));
        });

        it('has the published words of the scale (COR-127)', () => {
            const published = [[1, '1', 'Not quite so much now', 'Not quite as much now'], [6, '3', "Yes, most of the time I haven't been able to cope at all", "Yes, most of the time I haven't been able to cope"], [9, '0', 'No, never', 'No, not at all']];
            for (const [line, points, words, earlier] of published) {
                assert.ok(questions.find(({id: item}) => item === 'ar2_EPDS' + line).options.find(({code}) => code === points).display.endsWith(' ' + words), words);
                const answers = whole(page(2)).split(new RegExp(`\\s${line}\\. (?:I|Things|The) `))[1].split(new RegExp(`\\s${line + 1}\\. (?:I|Things|The) `))[0].split('\n').map(row => row.trim());
                assert.ok(answers.includes(earlier) && !answers.includes(words), `OSCAR 19, question ${line}`);
            }
        });

        it('adds up what is answered so far after each answer, as the page did (Q-14)', async () => {
            for (const all of ['3333333333', '0000000000', '1023012310', '2222222222', '0000000003', '3210123012']) {
                const form = await open(id);
                const answers = {};
                for (const [at, points] of [...all].entries()) {
                    answers[at + 1] = points;
                    await form.type('ar2_EPDS' + (at + 1), points);
                    assert.equal(form.text('ar2_EPDSscore'), String(total(answers)), JSON.stringify(answers));
                }
                assert.equal(form.text('ar2_EPDSscore'), String([...all].reduce((sum, points) => sum + Number(points), 0)));
            }
        });

        const NUMBERS = [...LINES.map(line => 'ar2_EPDS' + line), 'ar2_EPDSscore', 'ar2_tweakT'];
        /** What the sheet of the two scales prints from the record: {question: text}. */
        const printed = form => Object.fromEntries(Object.values(read(id, 'reports').reports).flatMap(({sheets}) => sheets).find(({id: sheet}) => sheet === 'scores').marks
            .filter(mark => mark.kind === 'text' && /EPDS|tweak/.test(mark.value.item) && (!mark.when || form.holds(mark.when))).map(({value}) => [value.item, form.model.value(value, {})]).filter(([, text]) => text !== null));

        it('stays without answers and without totals over any number of saves from each page, on the page, in the record and on paper (COR-134)', async () => {
            assert.deepEqual([...behaviour.prefill, ...behaviour.chartRefresh.items].map(({item}) => item).filter(item => /EPDS|tweak/.test(item)), []);
            const first = await open(id, {facts: facts()}), none = Object.fromEntries(NUMBERS.map(item => [item, null]));
            await first.type('pg1_summary', 'FAKE 1');
            assert.deepEqual([first.texts(NUMBERS), Object.keys(first.changes()).filter(item => /EPDS|tweak/.test(item)), printed(first)], [none, [], {}], 'the first save');
            let saved = {...none, pg1_tweakScore: ''};
            for (const [item, page] of [['pg1_summary', 'page-1'], ['pg2_comment1', 'page-2'], ['pg3_comment1', 'page-3'], ['pg1_summary', 'page-1'], ['pg2_comment1', 'page-2'], ['pg3_comment1', 'page-3']]) {
                const form = await open(id, {saved, facts: facts(), record: {page}}), text = (saved[item] ?? 'FAKE') + ' again';
                await form.type(item, text);
                assert.deepEqual([form.changes(), form.texts(NUMBERS), marks(form, 'ar2_EPDSscore'), printed(form)], [{[item]: text}, none, [], {}], 'a save from ' + page);
                saved = {...saved, ...form.changes()};
            }
            const {fields} = read(id, 'storage');
            for (const item of NUMBERS) assert.deepEqual(Object.keys(fields[item]), ['column'], item + ': no answer is NULL');
        });

        it('leaves the open questions of a partly answered scale open, also question 10 (COR-134)', async () => {
            const form = await open(id, {saved: {ar2_EPDS1: '2', ar2_EPDSscore: '2'}, facts: facts()});
            await form.type('pg1_summary', 'FAKE');
            assert.deepEqual([form.changes(), printed(form)], [{pg1_summary: 'FAKE'}, {ar2_EPDS1: '2', ar2_EPDSscore: '2'}]);
        });

        it('has no total without an answer, and never changes a saved total by opening the record', async () => {
            assert.equal((await open(id)).text('ar2_EPDSscore'), null);
            const saved = Object.fromEntries(LINES.map(line => ['ar2_EPDS' + line, '1']));
            const form = await open(id, {saved: {...saved, ar2_EPDSscore: '7'}, facts: facts()});
            await form.type('pg1_summary', 'FAKE summary');
            assert.equal(form.text('ar2_EPDSscore'), '7');
            assert.deepEqual(form.changes(), {pg1_summary: 'FAKE summary'});
            await form.type('ar2_EPDS1', '3');
            assert.equal(form.text('ar2_EPDSscore'), '12');
        });

        it('marks a recorded total that does not agree with its answers, beside each place of the total (COR-128)', async () => {
            const every = Object.fromEntries(LINES.map(line => ['ar2_EPDS' + line, '1']));
            const words = 'EPDS: the recorded total is not the sum of the ten recorded answers.';
            for (const [saved, marked] of [[{...every, ar2_EPDSscore: '7'}, true], [{...every, ar2_EPDSscore: '10'}, false], [{...every, ar2_EPDS4: null, ar2_EPDSscore: '7'}, false], [{ar2_EPDSscore: '7'}, false], [every, false]])
                assert.deepEqual(marks(await open(id, {saved, facts: facts()}), 'ar2_EPDSscore'), marked ? [words] : [], JSON.stringify(saved));
            const form = await open(id, {saved: {...every, ar2_EPDSscore: '7'}, facts: facts()});
            await form.type('ar2_EPDS1', '3');
            assert.deepEqual(marks(form, 'ar2_EPDSscore'), [], 'the new total is right');
            const never = ['EPDS: a recorded answer or total is not possible on this scale.'];
            for (const [saved, said] of [[{ar2_EPDSscore: '31'}, never], [{...every, ar2_EPDSscore: '99'}, never], [{ar2_EPDSscore: 'high'}, never], [{ar2_EPDSscore: '-1'}, never], [{ar2_EPDSscore: '30'}, []], [{ar2_EPDSscore: '0'}, []]])
                assert.deepEqual(marks(await open(id, {saved, facts: facts()}), 'ar2_EPDSscore'), said, JSON.stringify(saved));
        });

        it('keeps a recorded answer that the scale does not have, and does not say it on the page as one of its own', async () => {
            const form = await open(id, {saved: {ar2_EPDS3: '9', ar2_EPDSscore: '9'}, facts: facts()});
            assert.deepEqual([form.cell('ar2_EPDS3').answer.text, form.changes(), questions.find(({id: item}) => item === 'ar2_EPDS3').options.some(({code}) => code === '9')], ['9', {}, false]);
        });
    });

    when(has('ar2_tweakT'), 'TWEAK scale', () => {
        const total = given => original(page(2), ['calcTweakScore'], 'calcTweakScore()', {ar2_tweakT: '', ar2_tweakW: '', ar2_tweakE: '', ar2_tweakA: '', ar2_tweakK: '', ...given, pg1_tweakScore: ''}).values.pg1_tweakScore;

        it('gives the points of the page for every answer', async () => {
            let compared = 0;
            for (const drinks of ['', '0', '1', '2', '3', '12', '120', '-1']) for (let mask = 0; mask < 16; mask++) {
                const given = {ar2_tweakT: drinks, ...Object.fromEntries([...'WEAK'].map((letter, at) => ['ar2_tweak' + letter, mask >> at & 1 ? 'Yes' : 'No']))};
                const form = await open(id, {answers: given});
                assert.equal(form.text('pg1_tweakScore'), String(total(given)), JSON.stringify(given));
                compared++;
            }
            assert.equal(compared, 128);
        });

        it('takes a whole number of drinks, because its column is one', async () => {
            for (const [text, kept] of [['03', '3'], [' 3 ', '3'], ['3', '3']]) {
                const form = await open(id, {answers: {ar2_tweakT: text}});
                assert.deepEqual([form.errors(), form.model.value({text: {item: 'ar2_tweakT'}}, {})], [[], kept]);
            }
            for (const text of ['about 5', '3 beers', '2.9']) assert.equal((await open(id, {answers: {ar2_tweakT: text}})).errors().length, 1, text);
        });

        it('adds up what is answered so far, and leaves a saved total alone', async () => {
            const form = await open(id);
            assert.equal(form.text('pg1_tweakScore'), null);
            await form.type('ar2_tweakT', '3');
            assert.equal(form.text('pg1_tweakScore'), String(total({ar2_tweakT: '3'})));
            await form.type('ar2_tweakW', 'Yes');
            assert.equal(form.text('pg1_tweakScore'), '4');
            const saved = await open(id, {saved: {ar2_tweakT: '3', ar2_tweakW: 'Yes', pg1_tweakScore: '6'}, facts: facts()});
            assert.deepEqual([saved.text('pg1_tweakScore'), saved.changes()], ['6', {}]);
            await saved.type('pg1_tweakScore', '5');
            assert.equal(saved.text('pg1_tweakScore'), '5', 'the first page lets it be typed');
        });

        it('marks a recorded total that does not agree with its answers, beside each place of the total (COR-128)', async () => {
            const every = {ar2_tweakT: '3', ar2_tweakW: 'Yes', ar2_tweakE: 'No', ar2_tweakA: 'No', ar2_tweakK: 'Yes'};
            for (const [score, marked] of [['6', true], ['5', false], [null, false]])
                assert.deepEqual(marks(await open(id, {saved: {...every, pg1_tweakScore: score}, facts: facts()}), 'pg1_tweakScore'), marked ? Array(2).fill('TWEAK: the recorded total is not the sum of the recorded answers.') : [], String(score));
            assert.deepEqual(marks(await open(id, {saved: {...every, ar2_tweakE: null, pg1_tweakScore: '6'}, facts: facts()}), 'pg1_tweakScore'), [], 'an unfinished scale (Q-14)');
            const never = Array(2).fill('TWEAK: a recorded answer or total is not possible on this scale.');
            for (const [saved, said] of [[{pg1_tweakScore: '8'}, never], [{...every, pg1_tweakScore: '82'}, never], [{...every, ar2_tweakT: '-9', pg1_tweakScore: '3'}, never], [{pg1_tweakScore: '7'}, []], [{pg1_tweakScore: '4'}, []]])
                assert.deepEqual(marks(await open(id, {saved, facts: facts()}), 'pg1_tweakScore'), said, `${JSON.stringify(saved)}: page 1 lets a total be typed without answers`);
        });
    });

    when(has('pg1_birthWeitUnits1'), 'birth weight', () => {
        const converted = (weight, unit) => original(page(1), ['convertWeightUnits'], `convertWeightUnits(weight1, "${unit}")`, {weight1: weight}).values.weight1;

        it('is converted with its unit, in both directions', async () => {
            for (const row of [1, 2, 3, 4, 5]) for (const weight of ['3.4', '7.5', '0', '3.175', '3400', '2.267', '10'])  {
                const form = await open(id, {initial: {['pg1_birthWeitUnits' + row]: 'kg'}, answers: {['pg1_birthWeit' + row]: weight}});
                assert.deepEqual(await form.change('pg1_birthWeitUnits' + row, 'lbs'), []);
                const pounds = converted(weight, 'lbs');
                assert.deepEqual(form.changes(), {['pg1_birthWeit' + row]: pounds, ['pg1_birthWeitUnits' + row]: 'lbs'}, 'no other row changes');
                await form.change('pg1_birthWeitUnits' + row, 'kg');
                assert.equal(form.text('pg1_birthWeit' + row), converted(pounds, 'kg'));
            }
        });

        it('is never replaced by 0.000 or NaN, as the page did without a number', async () => {
            assert.deepEqual([converted('', 'lbs'), converted('abc', 'lbs')], ['0.000', 'NaN']);
            const blank = await open(id, {initial: {pg1_birthWeitUnits1: 'kg'}});
            assert.deepEqual([await blank.change('pg1_birthWeitUnits1', 'lbs'), blank.text('pg1_birthWeit1')], [[], null]);
            const words = await open(id, {initial: {pg1_birthWeitUnits1: 'kg'}, answers: {pg1_birthWeit1: '7lb 8oz'}});
            const [[kind, message]] = await words.change('pg1_birthWeitUnits1', 'lbs');
            assert.equal(kind, 'alert');
            assert.match(message, /"7lb 8oz" is not a number/);
            assert.equal(words.text('pg1_birthWeit1'), '7lb 8oz');
        });

        it('asks first when the saved record had no unit', async () => {
            for (const agreed of [true, false]) {
                const form = await open(id, {saved: {pg1_birthWeit2: '7.5'}, facts: facts()});
                const [[kind, message]] = await form.change('pg1_birthWeitUnits2', 'lbs', agreed);
                assert.equal(kind, 'confirm');
                assert.match(message, /saved without a unit .*7\.5 to lbs/);
                assert.equal(form.text('pg1_birthWeit2'), agreed ? converted('7.5', 'lbs') : '7.5');
            }
        });

        it('has its unit in every new record, without an empty line in the list', () => {
            const {controls} = read(id, 'layout');
            for (const row of [1, 2, 3, 4, 5]) {
                assert.deepEqual(behaviour.prefill.find(({item}) => item === 'pg1_birthWeitUnits' + row).value, 'kg');
                assert.deepEqual(controls['pg1_birthWeitUnits' + row], {control: 'select'});
            }
        });
    });

    describe('due date and ages', () => {
        const due = (last, today) => answered(original(page(1), [...DATES, 'calByLMP'], 'calByLMP()', {pg1_lmp: last, pg1_eddByDate: ''}, {today}).values.pg1_eddByDate);

        it('is 280 days after the LMP on every day of the clinic (COR-08)', async () => {
            // On a clinic day whose number every month has, both agree for a whole leap cycle.
            for (let at = 0; at < 1500; at += 7) {
                const last = plus(day(2024, 1, 1), at);
                const form = await open(id, {answers: {pg1_lmp: typed(last)}});
                assert.deepEqual(await form.press('pg1_eddByDate'), []);
                assert.equal(form.text('pg1_eddByDate'), iso(plus(last, 280)));
                assert.equal(form.text('pg1_eddByDate'), due(typed(last), '2026-06-15T10:00:00'), typed(last));
            }
            for (const [last, today, correct, wrong] of [['15/11/2026', '2027-01-31', '2027-08-22', '2027-09-21'], ['10/09/2026', '2026-12-31', '2027-06-17', '2027-07-17'], ['10/02/2026', '2026-03-29', '2026-11-17', '2026-12-15']]) {
                const form = await open(id, {answers: {pg1_lmp: last}, facts: {today}});
                await form.press('pg1_eddByDate');
                assert.equal(form.text('pg1_eddByDate'), correct);
                assert.equal(due(last, today + 'T10:00:00'), edition ? wrong : correct, 'the fault of the pages of 2007 and 2012');
            }
        });

        it('waits for the double click, can be typed over, and says when the LMP is no date (G38)', async () => {
            const form = await open(id, {answers: {pg1_eddByDate: '01/09/2027'}});
            await form.type('pg1_lmp', '15/11/2026');
            assert.equal(form.text('pg1_eddByDate'), '2027-09-01');
            await form.press('pg1_eddByDate');
            assert.equal(form.text('pg1_eddByDate'), '2027-08-22');
            await form.type('pg1_eddByDate', '30/08/2027');
            assert.equal(form.text('pg1_eddByDate'), '2027-08-30');
            for (const last of ['', '31/02/2026', 'unknown', '15022026']) {
                const without = await open(id, {answers: last ? {pg1_lmp: last} : {}});
                assert.deepEqual([await without.press('pg1_eddByDate'), without.text('pg1_eddByDate'), without.text('pg1_lmp')],
                    [[['alert', 'The LMP holds no valid date (dd/mm/yyyy), so the EDD by Dates was not calculated.']], null, last || null], 'nobody is asked to enter what stands there');
            }
        });
    });

    when(behaviour.commands.calculateAge, 'ages', () => {
        it('counts the years up to the due date on page 1 and page 2', async () => {
            for (const [birth, end] of [['04/03/1995', '22/08/2027'], ['22/08/1995', '22/08/2027'], ['23/08/1995', '22/08/2027'], ['01/09/1995', '22/08/2027'], ['29/02/2000', '28/02/2027'], ['29/02/2000', '01/03/2027'], ['31/12/2008', '01/01/2027']]) {
                const form = await open(id, {answers: {pg1_dateOfBirth: birth, c_EDD: end}});
                await form.press('pg1_ageAtEDD');
                await form.press('ar2_age');
                for (const [name, root] of REFERENCES) {
                    const boxes = {pg1_dateOfBirth: birth, DOB: birth, c_EDD: end, pg1_ageAtEDD: '', ar2_age: ''};
                    assert.equal(form.text('pg1_ageAtEDD'), original(page(1), ['calcAgeAtEDD'], 'calcAgeAtEDD()', boxes, {root}).values.pg1_ageAtEDD.toString(), name + birth);
                    for (const number of [2, 3]) assert.equal(form.text('ar2_age'), original(page(number), ['calcEDDAge'], 'calcEDDAge()', boxes, {root}).values.ar2_age.toString(), name + birth);
                }
            }
        });

        it('says which date is missing or is no date, where the page did', async () => {
            const said = (date, result) => [['alert', `The ${date} holds no valid date (dd/mm/yyyy), so the ${result} was not calculated.`]];
            for (const [answers, due] of [[{}, true], [{pg1_dateOfBirth: '04/03/1995'}, true], [{c_EDD: '22/08/2027'}, false], [{pg1_dateOfBirth: '04/03/1995', c_EDD: '31/02/2027'}, true], [{pg1_dateOfBirth: '31/02/1995', c_EDD: '22/08/2027'}, false]]) {
                const form = await open(id, {answers});
                assert.deepEqual(await form.press('pg1_ageAtEDD'), due ? said('EDD (section 14 of AR2)', 'age at EDD') : said('date of birth', 'age at EDD'));
                assert.deepEqual(await form.press('ar2_age'), due ? said('EDD', 'age') : said('date of birth', 'age'));
                assert.deepEqual([form.text('pg1_ageAtEDD'), form.text('ar2_age')], [null, null]);
                if (Object.values(answers).some(text => text.startsWith('31/02'))) continue;
                const boxes = {pg1_dateOfBirth: '', DOB: answers.pg1_dateOfBirth ?? '', c_EDD: '', pg1_ageAtEDD: '', ar2_age: '', ...answers};
                assert.match(original(page(1), ['calcAgeAtEDD'], 'calcAgeAtEDD()', boxes).said[0][1], due ? /enter EDD/ : /enter a date of birth/);
                assert.match(original(page(2), ['calcEDDAge'], 'calcEDDAge()', boxes).said[0][1], due ? /enter an EDD/ : /enter a date of birth/);
            }
            const swapped = await open(id, {answers: {pg1_dateOfBirth: '22/08/2027', c_EDD: '04/03/1995'}});
            assert.match((await swapped.press('ar2_age'))[0][1], /before the date of birth/);
            assert.equal(swapped.text('ar2_age'), null);
        });
    });

    describe('opening the second part', () => {
        const links = [];
        // Each link with the word before it: "View:" or "Edit:".
        const walk = (node, page, heading) => {
            if (node.kind === 'button' && node.command?.with?.page) links.push({...node, page, heading});
            const own = (node.items ?? []).find(child => /^(View|Edit):$/.test(child.items?.[0]))?.items[0] ?? heading;
            (node.items ?? []).forEach(child => walk(child, page, own));
        };
        read(id, 'layout').pages.forEach(page => walk(page, page.id));
        /** The links of a page that lead to another, as they are for this record. */
        const shown = (form, page, target) => links.filter(link => link.page === page && link.command.with.page === target && (!link.when || form.holds(link.when)));
        const copied = [['pg1_ageAtEDD', 'ar2_age', '32', '31'], ...has('ar2_lmpDate') ? [['pg1_lmp', 'ar2_lmpDate', '2026-11-15', '2026-11-20']] : []];
        const sources = Object.fromEntries(copied.map(([source, , value]) => [source, value]));

        it('fills what is blank there from the first page, and nothing else', async () => {
            const form = await open(id, {saved: sources, facts: facts()});
            const edits = [...shown(form, 'page-1', 'page-2'), ...shown(form, 'page-3', 'page-2')].filter(({heading}) => heading !== 'View:');
            assert.ok(edits.length > 1);
            for (const link of edits) {
                const fresh = await open(id, {saved: sources, facts: facts()});
                await fresh.run(link.command.name, link.command.with);
                assert.deepEqual([fresh.opened, fresh.changes()], [['page-2'], Object.fromEntries(copied.map(([, target, value]) => [target, value]))]);
            }
            const third = await open(id, {saved: sources, facts: facts()});
            const [link] = shown(third, 'page-1', 'page-3').filter(({heading}) => heading !== 'View:');
            await third.run(link.command.name, link.command.with);
            assert.deepEqual([third.opened, Object.keys(third.changes()).length], [['page-3'], edition ? copied.length : 0], 'the third page of 2003 copied nothing');
            const own = await open(id, {saved: {...sources, ...Object.fromEntries(copied.map(([, target, , value]) => [target, value]))}, facts: facts()});
            await own.run('openPart2', {page: 'page-2'});
            assert.deepEqual([own.opened, own.changes()], [['page-2'], {}], 'a recorded value stays');
        });

        it('writes nothing when somebody only looks at the second part (G33)', async () => {
            const looks = links.filter(({heading}) => heading === 'View:');
            assert.deepEqual([...new Set(looks.map(({page, command}) => [page, command.with.page].join(' ')))], ['page-1 page-2', 'page-1 page-3']);
            assert.match(whole(page(1)), /<b>View:<\/b>[\s\S]{0,400}?popupPage\([^)]*view=1/);
            for (const link of looks) {
                const form = await open(id, {saved: sources, facts: facts()});
                await form.run(link.command.name, link.command.with);
                assert.deepEqual([form.opened, form.changes()], [[link.command.with.page], {}]);
            }
        });

        it('fills it also when the record opens there, as the page of the last save did', async () => {
            const start = async (saved, record) => {
                const form = await open(id, {saved, record, facts: facts()});
                for (const {on, command} of behaviour.events) if (on === 'open') await form.run(command);
                return form.changes();
            };
            const all = Object.fromEntries(copied.map(([, target, value]) => [target, value]));
            assert.deepEqual([await start(sources, {page: 'page-1'}), await start(sources, {page: 'page-2'}), await start(sources, {page: 'page-3'})], [{}, all, edition ? all : {}]);
            for (const number of [2, 3]) assert.equal(/getProperty\("pg1_ageAtEDD"/.test(whole(page(number)).slice(0, 8000)), number === 2 || edition !== '', 'the page itself, ' + number);
            assert.deepEqual(await start(sources, {page: 'page-2', isReadOnly: true}), {});
            assert.deepEqual(await start({...sources, ...Object.fromEntries(copied.map(([, target, , value]) => [target, value]))}, {page: 'page-2'}), {});
        });

        it('has every link once, and in a record that is only read it opens the page and changes nothing', async () => {
            const counts = Array.from({length: 6}, () => []);
            for (const isReadOnly of [false, true]) {
                const form = await open(id, {saved: sources, record: {isReadOnly}, facts: facts()});
                const every = [[1, 2], [1, 3], [2, 1], [2, 3], [3, 1], [3, 2]].map(([from, to]) => shown(form, 'page-' + from, 'page-' + to));
                every.forEach((shownLinks, at) => counts[at] = [...counts[at], shownLinks.length]);
                for (const link of every.flat()) if (isReadOnly) assert.equal(link.command.name, 'page');
            }
            for (const [normal, reading] of counts) assert.ok(normal > 0 && normal === reading, counts.join('; '));
        });

        it('comes back to the page of the last save, with the word that each page of the original saved', () => {
            for (const number of [1, 2, 3]) assert.match(whole(page(number)), new RegExp(`name="c_lastVisited" value="pg${number}"`));
            assert.deepEqual(read(id, 'storage').record.page, {column: 'c_lastVisited', codes: {'page-1': 'pg1', 'page-2': 'pg2', 'page-3': 'pg3'}});
            assert.deepEqual(read(id, 'layout').navigation.initial, {record: 'page'});
        });
    });

    describe('gestational age of a visit', () => {
        const visits = [2, 3].flatMap(number => [1, 9, VISITS].map(visit => [number, visit]));
        const weeks = (number, visit, date, end, root = 1) => original(page(number), ['getDateField', 'calcWeek'], `calcWeek(pg${number}_gest${visit})`,
            {c_EDD: end, [`pg${number}_date${visit}`]: date, [`pg${number}_gest${visit}`]: ''}, {root}).values[`pg${number}_gest${visit}`];

        it('is counted from 280 days before the due date', async () => {
            for (const [number, visit] of visits) for (const passed of [0, 6, 7, 60, 100, 139, 140, 200, 279, 280, 287, 301]) for (const end of [day(2027, 8, 22), day(2026, 3, 1), day(2028, 3, 1)]) {
                const date = typed(plus(end, passed - 280));
                const form = await open(id, {answers: {c_EDD: typed(end), [`pg${number}_date${visit}`]: date}});
                assert.deepEqual(await form.press(`pg${number}_gest${visit}`), []);
                assert.equal(form.text(`pg${number}_gest${visit}`), `${Math.floor(passed / 7)}w+${passed % 7}`);
                assert.equal(form.text(`pg${number}_gest${visit}`), weeks(number, visit, date, typed(end)), `${date} ${typed(end)}`);
            }
        });

        it('says why there is none, instead of the nonsense of the page before the first day', async () => {
            assert.equal(weeks(2, 3, '10/11/2026', '22/08/2027'), '-1w+-5');
            const early = await open(id, {answers: {c_EDD: '22/08/2027', pg2_date3: '10/11/2026'}});
            assert.match((await early.press('pg2_gest3'))[0][1], /before the first day of the pregnancy/);
            assert.equal(early.text('pg2_gest3'), null);
            for (const [answers, wanted] of [[{pg2_date3: '10/12/2026'}, /The EDD holds no valid date/], [{c_EDD: '22/08/2027'}, /The date of this visit holds no valid date/], [{c_EDD: '22/08/2027', pg2_date3: '31/11/2026'}, /The date of this visit holds no valid date/]]) {
                const form = await open(id, {answers});
                assert.match((await form.press('pg2_gest3'))[0][1], wanted);
            }
        });
    });

    describe('pounds, feet and inches, and BMI', () => {
        const boxes = ['c_ppWt', 'pg2_wt1', 'pg2_wt' + VISITS, 'pg3_wt1', 'pg3_wt' + VISITS];
        const metric = (box, weight, options) => original(page(box.startsWith('pg') ? box[2] : metricOn), [...box.startsWith('pg') || metricOn > 1 ? ['isNumber'] : [], 'wtEnglish2Metric'], `wtEnglish2Metric(${box})`, {[box]: weight}, options);

        it('turns pounds into kilograms after the question of the page', async () => {
            for (const box of boxes) for (const weight of ['150', '99.5', '220', '1', '123.4', '0', '312']) for (const agreed of [true, false]) {
                const form = await open(id, {answers: {[box]: weight}});
                const said = await form.press(box, agreed);
                const then = metric(box, weight, {replies: [agreed]});
                assert.deepEqual([said, form.text(box)], [then.said, String(then.values[box])]);
            }
            const every = await open(id);
            for (let tenths = 800; tenths <= 3500; tenths += 3) {
                await every.type('c_ppWt', String(tenths / 10));
                await every.press('c_ppWt');
                assert.equal(every.text('c_ppWt'), String(metric('c_ppWt', String(tenths / 10)).values.c_ppWt), String(tenths / 10));
            }
        });

        it('writes no weight for a blank box, words or a sign (the page offered 0 kg for a blank box)', async () => {
            assert.deepEqual(metric('c_ppWt', ''), {said: [['confirm', 'Are you sure you want to change  pounds to 0kg?']], values: {c_ppWt: 0}});
            for (const box of boxes) for (const weight of ['', '150 lbs', '-10', '+150', '1 50', '1.5.0']) {
                const form = await open(id, {answers: weight ? {[box]: weight} : {}});
                assert.deepEqual(await form.press(box), [['alert', 'Enter the weight in pounds, with digits and one decimal point only, before converting it to kilograms.']], `${box} ${weight}`);
                assert.equal(form.text(box), weight || null);
            }
            assert.deepEqual(metric('pg2_wt1', '-10').said, [['alert', 'Invalid -10 in field pg2_wt1']], 'the page refused it at a visit');
        });

        it('turns feet and inches into centimetres', async () => {
            const metres = (height, replies) => original(page(metricOn), ['htEnglish2Metric'], 'htEnglish2Metric()', {c_ppHt: height}, {replies});
            for (const height of [`5'6"`, `5'6`, `5'`, `4'11"`, `6'2.5"`, `5'0"`, `4'10`]) for (const agreed of [true, false]) {
                const form = await open(id, {answers: {c_ppHt: height}});
                const then = metres(height, [agreed]);
                assert.deepEqual([await form.press('c_ppHt', agreed), form.text('c_ppHt')], [then.said, String(then.values.c_ppHt)], height);
            }
            assert.equal(metres(`5'x`).values.c_ppHt.toString(), 'NaN');
            for (const height of ['', '168', `5'x`, `'6`, '66"', `5'6"1`, `5"6'`, `5'6'`, `-5'4`, `5'-4`, `5' 6`, `5'6""`, `5.5.1'`]) {
                const form = await open(id, {answers: height ? {c_ppHt: height} : {}});
                assert.match((await form.press('c_ppHt'))[0][1], /Enter the height in feet and inches/, height);
                assert.equal(form.text('c_ppHt'), height || null);
            }
        });

        it('offers the conversion only where the page did', async () => {
            const field = file => [...file.replace(/<%[\s\S]*?%>/g, '').matchAll(/<input[^>]*name="c_ppHt"[^>]*>/g)].map(([tag]) => /ondblclick/i.test(tag));
            let places = 0;
            for (const number of [1, 2, 3]) for (const converts of field(whole(page(number)))) {
                const form = await open(id, {answers: {c_ppHt: `5'6"`}});
                assert.deepEqual([(await form.pressOn('page-' + number, 'c_ppHt', true)).length, form.text('c_ppHt')], converts ? [1, '167.6'] : [0, `5'6"`], 'page ' + number);
                places++;
            }
            assert.ok(places > 0);
        });

        it('calculates the BMI before the pregnancy', async () => {
            const index = (weight, height) => original(page(metricOn), [...metricOn > 1 ? ['isNumber'] : [], 'calcBMIMetric'], 'calcBMIMetric()', {c_ppWt: weight, c_ppHt: height, c_ppBMI: ''}).values.c_ppBMI.toString();
            const form = await open(id);
            for (let weight = 40; weight <= 160; weight += 1.7) for (let height = 140; height <= 192; height += 3.5) {
                const [kilograms, centimetres] = [String(Math.round(weight * 10) / 10), String(height)];
                await form.type('c_ppWt', kilograms);
                await form.type('c_ppHt', centimetres);
                assert.deepEqual(await form.press('c_ppBMI'), []);
                assert.equal(form.text('c_ppBMI'), index(kilograms, centimetres), `${kilograms} kg, ${centimetres} cm`);
            }
            for (const [weight, height] of [['', '168'], ['68', ''], ['0', '168'], ['68', '0'], ['68kg', '168'], ['68', `5'6"`]]) {
                const none = await open(id, {answers: {c_ppWt: weight, c_ppHt: height, c_ppBMI: '24.1'}});
                assert.deepEqual(await none.press('c_ppBMI'), [['alert', 'Please input a valid weight and height (units must be metric)']]);
                assert.deepEqual([none.text('c_ppBMI'), index(weight, height)], ['24.1', '']);
            }
        });

        it('tells a result that does not fit into the box, and leaves the box as it was', async () => {
            for (const [item, answers, result] of [
                ['c_ppBMI', {c_ppWt: '160', c_ppHt: '16'}, '6250'], ['c_ppBMI', {c_ppWt: '68', c_ppHt: '1.68'}, '240929.7'], ['c_ppWt', {c_ppWt: '99999'}, '45359.5'], ['c_ppHt', {c_ppHt: "990'"}, '30175.2'],
                ...behaviour.commands.calculateAge ? [['pg1_ageAtEDD', {pg1_dateOfBirth: '1902-05-01', c_EDD: '2027-08-22'}, '125']] : []]) {
                const form = await open(id, {answers: {[item]: '7', ...answers}});
                const before = form.text(item), told = await form.press(item, true), width = questions.find(({id: other}) => other === item).maxLength;
                assert.equal(form.text(item), result.length > width ? before : result);
                assert.deepEqual(told.map(([kind, text]) => kind === 'alert' && text.startsWith(`The result does not fit into this box: ${result}. Check `)), result.length > width ? [true] : [], item);
            }
        });

        if (has('pg2_bmi1')) it('calculates the BMI of a visit with the height of page 1', async () => {
            const names = {2: 'height', 3: 'height'};
            const visit = (number, at, weight, height, replies) => original(page(number), ['isNumber', 'calcBMI'], `calcBMI(pg${number}_bmi${at}, pg${number}_wt${at})`,
                {[`pg${number}_wt${at}`]: weight, [`pg${number}_bmi${at}`]: '', [names[number]]: height}, {replies});
            for (const [number, at] of [[2, 1], [2, 16], [3, 1], [3, 16]]) for (const [weight, height] of [['68', '167.6'], ['70.5', '160'], ['102.3', '155'], ['45', '181.2'], ['', '160'], ['70', ''], ['0', '160'], ['70', '0']]) for (const agreed of [true, false]) {
                const form = await open(id, {answers: {c_ppHt: height, [`pg${number}_wt${at}`]: weight}});
                const said = await form.press(`pg${number}_bmi${at}`, agreed);
                const then = visit(number, at, weight, height, [agreed]);
                assert.deepEqual([said, form.text(`pg${number}_bmi${at}`) ?? ''], [then.said, String(then.values[`pg${number}_bmi${at}`])], `${weight} ${height}`);
            }
        });
    });

    describe('lists and defaults', () => {
        /** Lines of a list as the page has them. Hindi stands for the "Hindu" of the page (COR-74). */
        const lines = (number, layer) => [...whole(page(number)).matchAll(new RegExp(`insertBox1?\\('([^']*)',\\s*(?:'[^']*',\\s*)?'${layer}'\\)`, 'g'))].map(([, line]) => line === 'Hindu' ? 'Hindi' : line);
        const visits = stem => [2, 3].flatMap(number => range(VISITS).map(at => [number, `pg${number}_${stem}${at}`]));

        for (const [name, layer, boxes] of [...lists, ['origin of the mother', 'Origdiv', [[1, 'pg1_ethOrig']]], ['origin of the father', 'Origdiv1', [[1, 'pg1_faEthOrig']]],
            ['language', 'Langdiv', [[1, 'pg1_langPref']]], ['place of birth', 'BirthPlacediv', [[2, 'ar2_inBirthPlace'], [3, 'ar2_inBirthPlace']]],
            ['urine', 'UrineDiv', [...visits('urine'), ...visits('urineG')]], ['position', 'Langdiv', visits('pos')]])
            it(`offers the ${name} of the page, and the choice replaces what was there`, async () => {
                for (const [number, box] of boxes) {
                    const wanted = lines(number, layer);
                    assert.ok(wanted.length > 1, layer);
                    const form = await open(id, {answers: {[box]: 'FAKE'}});
                    for (const line of wanted) {
                        const before = form.text(box);
                        const [[kind, , offered, now]] = await form.press(box, line);
                        assert.deepEqual([kind, offered, now, form.text(box)], ['choose', wanted, wanted.includes(before) ? [before] : [], line]);
                    }
                    const [[, , , marked]] = await form.press(box);
                    assert.deepEqual([marked, form.text(box)], [[wanted.at(-1)], wanted.at(-1)], 'closing the list changes nothing');
                    assert.deepEqual(form.errors(), [], 'every line fits');
                }
            });

        it('keeps a language that was saved as "Hindu" (COR-74)', async () => {
            const form = await open(id, {saved: {pg1_langPref: 'Hindu'}, facts: facts()});
            assert.deepEqual([form.text('pg1_langPref'), form.changes(), form.errors()], ['Hindu', {}, []]);
        });

        it('writes A&W and NAD', async () => {
            const wanted = [...whole(page(1)).matchAll(/name="(\w+)"[^<]*?onDblClick='showDef\("([^"]+)", this\);'/g)].map(([, name, text]) => [columns[name.toLowerCase()], text]);
            assert.equal(wanted.length, 13);
            const form = await open(id);
            for (const [box, text] of wanted) {
                await form.press(box);
                assert.equal(form.text(box), text);
            }
        });

        it('writes the day of the clinic into the date of a visit', async () => {
            for (const [, box] of visits('date')) {
                const form = await open(id, {facts: {today: '2026-02-03'}});
                await form.press(box);
                assert.deepEqual(form.changes(), {[box]: '2026-02-03'});
                assert.equal(original(page(2), ['calToday'], 'calToday(box)', {box: ''}, {today: '2026-02-03T10:00:00'}).values.box, '03/02/2026');
            }
        });

        it('has a command for every double click and every change of the pages, also with Alt+Enter', () => {
            const atPlace = [];
            const walk = node => { if (node.commands) atPlace.push(node); (node.items ?? []).forEach(walk); };
            read(id, 'layout').pages.forEach(walk);
            const answers = (type, item) => behaviour.events.some(event => event.on === type && event.items?.includes(item))
                || atPlace.some(node => node.item === item && (type === 'key' ? node.commands.key?.['Alt+Enter'] : node.commands[type]));
            let found = 0;
            for (const number of [1, 2, 3]) for (const [, attributes] of whole(page(number)).replace(/<%[\s\S]*?%>/g, '').matchAll(/<(?:input|select|textarea)\b([^>]*)>/g)) {
                const name = /name="([^"]+)"/.exec(attributes)?.[1];
                if (/ondblclick/i.test(attributes)) {
                    const item = columns[name.toLowerCase()];
                    assert.ok(item && answers('doubleClick', item) && answers('key', item), name);
                    found++;
                } else if (/onchange/i.test(attributes) && !/_EPDS|_tweak/.test(name)) assert.ok(answers('change', columns[name.toLowerCase()]), name);
            }
            assert.ok(found > 230, String(found));
        });
    });

    describe('saving', () => {
        it('refuses a fundal height that is no number, as the page did, and names the visit', async () => {
            for (const [text, isTaken] of [['28', true], ['28.5', true], ['.', true], ['28-29', false], ['28 cm', false], ['S=D', false], ['', true]]) for (const [number, visit] of [[2, 1], [2, VISITS], [3, 4]]) {
                const box = `pg${number}_ht${visit}`;
                const form = await open(id, {answers: {[box]: text}});
                const errors = form.errors();
                const then = original(page(number), ['isNumber'], `isNumber(${box})`, {[box]: text}).said;
                assert.deepEqual([errors.length, then.length], isTaken ? [0, 0] : [1, 1], text);
                if (!isTaken) assert.match(errors[0].text, new RegExp(`^Page ${number}, visit ${visit}: ${weeksName}`));
            }
            const old = await open(id, {saved: {pg2_ht1: '28-29'}, facts: facts()});
            await old.type('pg1_summary', 'FAKE');
            assert.deepEqual([old.text('pg2_ht1'), old.errors()], ['28-29', []], 'what is stored already stops nobody');
        });

        it('refuses an impossible date on every page (COR-12)', async () => {
            const dates = questions.filter(({type}) => type === 'date').map(({id: item}) => item);
            assert.ok(dates.length > 45);
            for (const item of dates) {
                for (const wrong of ['31/02/2026', '32/01/2026', '01/13/2026', 'soon']) assert.deepEqual((await open(id, {answers: {[item]: wrong}})).errors().map(({items}) => items), [[item]], item);
                assert.deepEqual((await open(id, {answers: {[item]: '28/02/2026'}})).errors(), []);
            }
            const old = await open(id, {saved: {c_EDD: '2026-02-28'}, facts: facts()});
            assert.deepEqual(old.errors(), []);
        });

        it('takes any words for the date of an earlier pregnancy and for its gestational age', async () => {
            const form = await open(id, {answers: {pg1_obHistDate1: 'summer 19', pg1_obHistDate2: 'Mar 2021', pg1_deliWeek1: '38 1/2', pg1_laboHr1: '6-7'}});
            assert.deepEqual(form.errors(), []);
            for (const row of [1, 2, 3, 4, 5]) assert.equal(read(id, 'layout').controls['pg1_obHistDate' + row].date.writes, 'MMM yyyy');
        });

        if (edition) it('does not list the 0 of a column that no page used as an answer', () => {
            for (const root of [0, 1]) for (const number of [1, 2, 3]) assert.doesNotMatch(whole(page(number), root), /pg1_IFVpregnancy"/);
            const kept = Object.fromEntries(read(id, 'storage').retained.map(({column, ...more}) => [column, more]));
            assert.equal(kept.pg1_IFVpregnancy.default, '0');
            assert.equal(kept.pg1_IFVpregnancySpec.default, undefined, 'a text there is still shown');
        });

        it('changes nothing by opening a record', async () => {
            const saved = await open(id, {saved: {...PERSON_HERE, pg1_birthWeit1: '3.4', pg2_ht1: 'S=D', pg1_langPref: 'Hindu', c_ppBMI: '99', pg1_eddByDate: '2027-09-21', pg1_lmp: '2026-11-15'}, facts: facts()});
            assert.deepEqual(saved.changes(), {});
        });
    });

    describe('person', () => {
        it('comes from the chart', () => {
            for (const [fact, item] of Object.entries(CHART_HERE)) assert.deepEqual(behaviour.prefill.find(({item: other}) => other === item).value, {fact}, item);
        });

        const starts = async (item, given) => {
            const prefill = behaviour.prefill.find(({item: other}) => other === item), form = await open(id, {facts: facts(given)});
            return {value: form.model.value(prefill.value, {}), said: prefill.missing && form.say(prefill.missing)};
        };

        it('takes the name of the mother as far as the chart has it', async () => {
            for (const [last, first, name] of [['FAKE-Moss', 'Robin', 'FAKE-Moss, Robin'], [null, 'Robin', 'Robin'], ['FAKE-Moss', null, 'FAKE-Moss'], [null, null, null]])
                assert.equal((await starts('pg1_moName', {'patient.lastName': last, 'patient.firstName': first})).value, name);
        });

        it('says which parts of the date of birth the chart has (G46), calculates nothing from them, and keeps what was saved', async () => {
            const parts = (year, month, date) => ({'patient.birthDate': null, 'patient.birthYear': year, 'patient.birthMonth': month, 'patient.birthDay': date});
            for (const [given, known] of [[parts('1995', '02', '30'), ' (year 1995, month 02, day 30)'], [parts('1995', '02', null), ' (year 1995, month 02)'], [parts(null, null, null), '']])
                assert.deepEqual(await starts('pg1_dateOfBirth', given), {value: null, said: `The chart has no complete date of birth${known}. Correct it in the chart, then open this form again.`});
            assert.equal((await starts('pg1_dateOfBirth', {'patient.birthDate': '1995-02-03'})).value?.day, 3);
            for (const date of ['0000-00-00', '1995-02-00']) {
                const form = await open(id, {saved: {pg1_dateOfBirth: date, c_EDD: '2027-08-22'}, facts: facts({'patient.birthDate': '1995-02-03'})});
                if (behaviour.commands.calculateAge) assert.match((await form.press('pg1_ageAtEDD'))[0][1], /^The date of birth holds no valid date/);
                assert.deepEqual([form.text('pg1_dateOfBirth'), form.changes(), form.errors()], [date, {}, []], 'the chart of today does not replace it');
            }
        });

        it('stays as it was saved until "Synchronize", which is there only while something differs', async () => {
            assert.equal(behaviour.chartRefresh.mode, 'command');
            assert.deepEqual(Object.fromEntries(behaviour.chartRefresh.items.map(({item, value}) => [value.fact, item])), CHART_HERE);
            const buttons = [];
            const walk = node => { if (node.command === 'refreshChart') buttons.push(node); (node.items ?? []).forEach(walk); };
            read(id, 'layout').pages.forEach(walk);
            assert.equal(buttons.length, edition ? 3 : 1, 'formbcarpg1.jsp 783: only the first page of 2003 had it');
            for (const {when} of buttons) {
                assert.equal((await open(id, {saved: PERSON_HERE, facts: facts()})).holds(when), false);
                for (const [fact, item] of Object.entries(CHART_HERE)) {
                    const form = await open(id, {saved: PERSON_HERE, facts: facts({[fact]: 'FAKE-New'})});
                    assert.equal(form.holds(when), true, item);
                    assert.equal(form.text(item), PERSON[item]);
                }
            }
        });
    });

    describe('names', () => {
        const name = item => questions.find(({id: other}) => other === item).text;

        it('are different for every question', () => {
            const seen = new Map();
            for (const {id: item, text} of questions) seen.set(text, [...seen.get(text) ?? [], item]);
            assert.deepEqual([...seen].filter(([, items]) => items.length > 1), []);
        });

        it('say "No" where the box means no', () => {
            for (const item of nos) {
                assert.match(name(item + 'N'), /: No$/);
                assert.match(name(item + 'Y'), /: Yes$/);
                assert.equal(name(item + 'N').slice(0, -2), name(item + 'Y').slice(0, -3));
            }
            // Columns headed "no" and "yes (specify)": the box means that the woman does not have it.
            const headed = questions.filter(({id: item, type}) => /^pg1_/.test(item) && type === 'boolean' && /^(Present pregnancy|Family history|Medical history|Past illness): /.test(name(item)));
            assert.ok(headed.length >= 27);
            for (const {id: item} of headed) {
                assert.match(name(item), /: No$/, item);
                assert.equal(name(item + 'Spec'), name(item).replace(/No$/, 'yes (specify)'));
            }
            if (edition) for (const item of ['pg1_alcoBinge', 'pg1_subUse', 'pg1_secSmoke']) assert.match(name(item + 'No') + '|' + name(item + 'Yes'), /: no\|.*: yes$/);
        });
    });

    describe('print', () => {
        const {selections} = read(id, 'reports').reports.print;

        if (selections.pair) it('has the third page in both combined prints when something is recorded on it, but not for its date alone (COR-47)', async () => {
            for (const [saved, third] of [[{}, false], [{pg3_date1: '2026-12-01'}, true], [{pg3_wt7: '68'}, true], [{[`pg3_comment${VISITS}`]: 'FAKE'}, true], [{pg3_probComment: 'FAKE'}, true]]) {
                const form = await open(id, {saved, facts: facts()});
                await form.run('printPair');
                await form.run('printAll');
                assert.deepEqual(form.printed, third ? ['pair3', 'all3'] : ['pair', 'all'], JSON.stringify(saved));
                for (const name of form.printed) assert.equal(selections[name].sheets.includes('page3'), third);
            }
            assert.doesNotMatch(JSON.stringify([selections.pair3.when, selections.all3.when]), /pg3_formDate/, 'the page fills its date by itself');
            assert.deepEqual([selections.pair.sheets, selections.all.sheets], [['page1', 'page2'], ['page1', 'page2', 'risk', 'scores']]);
        });

        it('has a sheet of its own for every Print button of the pages', async () => {
            const form = await open(id, {facts: facts()});
            for (const [command, sheets] of [['printPage1', ['page1']], ['printPage2', ['page2']], ['printPage3', ['page3']], ['printRisk', ['risk']], ...edition ? [['printScores', ['scores']]] : []]) {
                await form.run(command);
                assert.deepEqual(selections[form.printed.pop()].sheets, sheets);
            }
        });

        it('takes a tick away for good, in the record and on paper, also before the save (COR-125)', async () => {
            const ticks = questions.filter(({id: item, type}) => type === 'boolean' && item.startsWith('ar2_')).map(({id: item}) => item);
            assert.equal(ticks.length, {'': 50, 2007: 78, 2012: 80}[edition]);
            for (const number of [1, 2, 3]) assert.match(whole(page(number)), /name="commonField" value="ar2_"/, 'FrmAction kept a tick with this beginning');
            const form = await open(id, {facts: facts()});
            const save = () => form.model.saved(form.model.snapshot(), {rowKeys: {}, waiting: {}});
            const crosses = item => read(id, 'reports').reports.print.sheets.flatMap(sheet => sheet.marks).filter(({when}) => when?.item === item);
            for (const item of ticks) await form.type(item, true);
            assert.deepEqual(ticks.filter(item => form.changes()[item] !== true && form.changes()[item] !== 'true'), []);
            save();
            assert.deepEqual(form.changes(), {});
            for (const item of ticks) {
                assert.ok(crosses(item).length > 0 && crosses(item).every(({when}) => form.holds(when)), item);
                await form.type(item, false);
                assert.ok(!crosses(item).some(({when}) => form.holds(when)), item);
            }
            assert.deepEqual([Object.keys(form.changes()).sort(), [...new Set(Object.values(form.changes()))].filter(value => value === true || value === 'true')], [[...ticks].sort(), []]);
            save();
            assert.deepEqual([form.changes(), ticks.filter(item => form.cell(item).value === true)], [{}, []]);
            assert.equal(read(id, 'reports').reports.print.shows, 'current');
        });

        it('draws the fundal height into the chart of the second part, in every print (COR-126)', () => {
            const {sheets} = read(id, 'reports').reports.print;
            assert.deepEqual(sheets.filter(({marks}) => marks.some(({kind}) => kind === 'plot')).map(sheet => sheet.id), ['page2', 'page3']);
            if (edition) for (const name of ['pair', 'pair3', 'all', 'all3']) assert.ok(selections[name].sheets.includes('page2'), name);
        });

        it('names a visit on paper as the page does', () => {
            const said = Object.values(read(id, 'reports').plots).flatMap(({series}) => series.flatMap(({points}) => points)).map(({label, y}) => [label, JSON.stringify(y).match(/"item": ?"([^"]+)"/)[1]]);
            assert.ok(said.length >= 2 * VISITS);
            for (const [label, item] of said) assert.ok(questions.find(({id: other}) => other === item).text.startsWith(label + ':'), `${label} for ${item}`);
        });

        it('puts the cross of "No" beside "No"', () => {
            const marks = read(id, 'reports').reports.print.sheets.flatMap(sheet => sheet.marks.map(mark => ({...mark, sheet: sheet.id})));
            const place = item => marks.filter(({kind, when}) => kind === 'mark' && when?.item === item).map(({sheet, x, y}) => `${sheet} ${x},${y}`);
            for (const item of nos) {
                const [no, yes] = [place(item + 'N'), place(item + 'Y')];
                assert.ok(no.length > 0, item);
                assert.equal(no.length, yes.length);
                for (const one of no) assert.ok(!yes.includes(one), `${item} ${one}`);
            }
        });
    });
}

module.exports = {CHART, PERSON, answered, facts, range, suite};
