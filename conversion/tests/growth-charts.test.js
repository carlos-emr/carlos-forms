/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/* Growth chart of 2 to 19 years against formGrowthChart.jsp of original CARLOS and OSCAR 19. node --test tests/growth-charts.test.js */
const {BORN, EDITIONS, growth, plus, slashes} = require('./growth.cjs');
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {original, use} = require('./pressed-form.cjs');

const ID = 'growth-charts';
const FILE = 'formGrowthChart.jsp';
growth({id: ID, file: FILE, rows: 42, lengths: ['stature'], coloured: 7, checked: {age: 'error', stature: 'error', bmi: 'error', weight: 'warning'},
    selections: Object.fromEntries(['Stature', 'Bmi'].flatMap(name => [1, 2, 3, 4, 5, 6].map(number => ['print' + name + number, name.toLowerCase() + number]))),
    papers: {stature: {file: sex => `growthChart${sex}Print`, size: 7, count: 6}, bmi: {file: sex => `growthChart${sex}BMIPrint`, size: 7, count: 6}}});

const fresh = facts => use(ID, {facts: {'patient.birthDate': BORN, ...facts}});

describe(ID + ': age', () => {
    it('is counted in years of 365 days from birth, as both pages did', async () => {
        const form = await fresh();
        // Every day of the third year, because a tenth of a year begins on day 73, 146, 219 and 292. The last days are an age of 100 years, the longest that somebody can have.
        const days = [...Array(1460).keys().map(day => 5 * day), ...Array(365).keys().map(day => 730 + day), ...Array(73).keys().map(day => 36500 + 5 * day), 36864];
        for (const [, root] of EDITIONS) for (const day of days) {
            const date = plus(BORN, day);
            const page = original(FILE, ['calcAge', 'getDataField'], {age_40: '', date_40: slashes(date)}, {root, written: {dateOfBirth: slashes(BORN)}});
            page.call('calcAge', 'age_40');
            await form.type('date_40', slashes(date));
            assert.deepEqual(await form.press('age_40'), []);
            assert.equal(form.text('age_40'), page.boxes.age_40.value, date);
        }
    });
    it('is not written before birth or without a date of birth', async () => {
        const form = await fresh();
        await form.type('date_1', '2017/01/01');
        assert.deepEqual(await form.press('age_1'), [['alert', 'The date of this row is before 2017/02/03, from which the age is counted. The age was not calculated.']]);
        for (let day = 0; day < 370; day += 9) {
            const date = slashes(plus('3017-01-01', day));
            const page = original(FILE, ['calcAge', 'getDataField'], {age_1: '', date_1: date}, {root: 1, written: {dateOfBirth: slashes(BORN)}});
            page.call('calcAge', 'age_1');
            await form.type('date_1', date);
            assert.deepEqual(await form.press('age_1'), [['alert', `The result ${page.boxes.age_1.value} does not fit into this box. Check the values of this row. Nothing was changed.`]]);
        }
        const unborn = await fresh({'patient.birthDate': null});
        await unborn.type('date_1', '2018/01/01');
        assert.deepEqual(await unborn.press('age_1'), [['alert', 'The chart has no complete date of birth. The age was not calculated. Correct the date of birth in the chart.']]);
        assert.deepEqual([form.text('age_1'), unborn.text('age_1')], [null, null]);
    });
});

describe(ID + ': body mass index', () => {
    const mass = (stature, weight, root = 1) => {
        const page = original(FILE, ['calcBMIMetric', 'getDataField'], {bmi_9: '', stature_9: stature, weight_9: weight}, {root});
        page.call('calcBMIMetric', 'bmi_9');
        return String(page.boxes.bmi_9.value);
    };
    it('is calculated from stature and weight of its row without a question, as both pages did', async () => {
        const form = await fresh();
        for (const [, root] of EDITIONS) for (let stature = 70; stature < 205; stature += 3.7) for (let weight = 5; weight < 140; weight += 6.3) {
            const [tall, heavy] = [stature.toFixed(1), weight.toFixed(1)];
            await form.fill({stature_9: tall, weight_9: heavy, bmi_9: ''});
            assert.deepEqual(await form.press('bmi_9'), []);
            assert.equal(form.text('bmi_9'), mass(tall, heavy, root), `${tall} ${heavy}`);
        }
    });
    it('stays as it is without stature or weight, and is never NaN or an infinite number', async () => {
        const form = await fresh();
        for (const [stature, weight] of [['', '20'], ['110', ''], ['0', '20'], ['110', '0'], ['', '']]) {
            await form.fill({stature_9: stature, weight_9: weight, bmi_9: '17'});
            assert.deepEqual([await form.press('bmi_9'), form.text('bmi_9')], [[], '17']);
            assert.equal(mass(stature, weight), '');
        }
        assert.equal(mass("4'2", '20'), 'NaN');
        for (const [stature, weight, wrong] of [["4'2", '20', "4'2"], ['110', '20 kg', '20 kg']]) {
            await form.fill({stature_9: stature, weight_9: weight});
            assert.deepEqual([await form.press('bmi_9'), form.text('bmi_9')], [[['alert', `Invalid ${wrong}. Nothing was changed.`]], '17']);
        }
        await form.fill({stature_9: '1.1', weight_9: '20'});
        assert.equal(mass('1.1', '20'), '165289.3');
        assert.deepEqual([await form.press('bmi_9'), form.text('bmi_9')], [[['alert', 'The result 165289.3 does not fit into this box. Check the values of this row. Nothing was changed.']], '17']);
    });
});

describe(ID + ': before saving and printing', () => {
    const refused = (column, value, root) => original(FILE, ['checkAllDates', 'isNumber'], {[column + '_7']: value}, {root}).call('checkAllDates') === false;
    it('stops an age, a stature or an index that is no number, as OSCAR 19 did', async () => {
        for (const column of ['age', 'stature', 'bmi']) for (const value of ['', '6', '6.5', '0', '6,5', 'six', '6 m', '-1']) for (const event of ['save', 'print']) {
            const form = await fresh();
            await form.type(column + '_7', value);
            assert.equal(form.problems(event).some(([severity]) => severity === 'error'), refused(column, value, 1), `${event} ${column} ${value}`);
        }
    });
    it('only warns about a weight, which original CARLOS refused and OSCAR 19 saved', async () => {
        for (const value of ['', '20', '20.5', '0.5', '0.001', '0.000', '0', '20 kg', 'x', '-1']) for (const event of ['save', 'print']) {
            const form = await fresh();
            await form.type('weight_7', value);
            assert.equal(refused('weight', value, 1), false);
            const said = form.problems(event);
            assert.equal(said.length > 0, refused('weight', value, 0), value);
            for (const [severity, words] of said) assert.deepEqual([severity, words], ['warning', `${value} in Weight (kg) row 7 is no weight in kilograms. It is saved as typed, but the chart cannot show it.`]);
        }
    });
    it('a saved record with such a value can still be saved and printed', async () => {
        const form = await use(ID, {saved: {age_7: '6 y', weight_7: 'x'}, facts: {'patient.sex': 'F'}});
        for (const event of ['save', 'print']) assert.deepEqual(form.problems(event), []);
    });
});
