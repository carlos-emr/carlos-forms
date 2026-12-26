/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/* Growth chart of the first 36 months against formGrowth0_36.jsp of original CARLOS and OSCAR 19. node --test tests/growth-0-36m.test.js */
const {BORN, EDITIONS, growth, plus, slashes} = require('./growth.cjs');
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {original, use} = require('./pressed-form.cjs');

const ID = 'growth-0-36m';
const FILE = 'formGrowth0_36.jsp';
growth({id: ID, file: FILE, rows: 20, lengths: ['length', 'headCirc'], coloured: 3, checked: {age: 'error'},
    selections: {printLength1: 'length1', printLength2: 'length2', printHead1: 'head1', printHead2: 'head2', printHead3: 'head3', printHead4: 'head4'},
    papers: {length: {file: sex => `growth${sex}Length0_36Print`, size: 10, count: 2, below: [10]}, head: {file: sex => `growth${sex}Head0_36Print`, size: 5, count: 4}}});

const fresh = facts => use(ID, {facts: {'patient.birthDate': BORN, ...facts}});
const age = (date, due, root) => {
    const page = original(FILE, ['calcAge', 'getDataField'], {age_4: '', date_4: date, edc: due}, {root, written: {dateOfBirth: slashes(BORN)}});
    page.call('calcAge', 'age_4');
    return page.boxes.age_4.value;
};

describe(ID + ': age', () => {
    it('is counted in months of 30.5 days from birth, as both pages did', async () => {
        const form = await fresh();
        // The last days are ages of 100 and of 999 months, the longest that fit into the box.
        const days = [...Array(1200).keys(), ...Array(31).keys().map(day => 3050 + day), ...Array(31).keys().map(day => 30469 + day)];
        for (const [, root] of EDITIONS) for (const day of days) {
            const date = plus(BORN, day);
            await form.type('date_4', slashes(date));
            assert.deepEqual(await form.press('age_4'), []);
            assert.equal(form.text('age_4'), age(slashes(date), '', root), date);
        }
    });
    it('is counted from the due date as soon as one is typed (Q-27)', async () => {
        const form = await fresh();
        await form.type('edc', '2017/03/30');
        for (const [, root] of EDITIONS) for (let day = 0; day < 1200; day += 7) {
            const date = plus('2017-03-30', day);
            await form.type('date_4', slashes(date));
            assert.deepEqual(await form.press('age_4'), []);
            assert.equal(form.text('age_4'), age(slashes(date), '2017/03/30', root), date);
        }
    });
    it('is not written where the page wrote a negative number or NaN', async () => {
        assert.match(age('2017/01/01', ''), /^-/);
        assert.match(age('2018/01/01', 'March 2017'), /NaN/);
        const form = await fresh();
        assert.deepEqual([await form.press('age_4'), form.text('age_4')], [[], null], 'without a date nothing happened');
        await form.type('date_4', '2017/01/01');
        assert.deepEqual(await form.press('age_4'), [['alert', 'The date of this row is before 2017/02/03, from which the age is counted. The age was not calculated.']]);
        for (const due of ['', '2017', '2017/02']) {
            await form.fill({date_4: '2018/01/01', edc: due});
            assert.deepEqual(await form.press('age_4'), []);
            assert.equal(form.text('age_4'), age('2018/01/01', due), 'the page took no text of less than ten characters for a due date either');
        }
        // A text that is no date stays in the box and stops saving. An age beside it is still counted from birth: no expression can tell such a text from an empty box yet.
        for (const due of ['March 2017', '30/03/2017', '2017/13/45']) {
            await form.type('edc', due);
            assert.equal(form.text('edc'), due);
            assert.equal(form.problems('save').length, 1, due);
        }
        // The box and its column take five characters. The page put a longer age into the box all the same.
        // 30500 days are the first age that does not fit, 1000.0.
        for (let day = 30500; day < 30531; day++) {
            const date = slashes(plus(BORN, day)), long = age(date, '');
            await form.fill({date_4: date, edc: ''});
            assert.equal(long.length, 6);
            assert.deepEqual(await form.press('age_4'), [['alert', `The result ${long} does not fit into this box. Check the values of this row. Nothing was changed.`]]);
        }
        const unborn = await fresh({'patient.birthDate': null});
        await unborn.type('date_4', '2018/01/01');
        assert.deepEqual(await unborn.press('age_4'), [['alert', 'The chart has no complete date of birth. The age was not calculated. Correct the date of birth in the chart.']]);
        await unborn.type('edc', '2017/03/30');
        assert.deepEqual(await unborn.press('age_4'), []);
        assert.deepEqual([unborn.text('age_4'), form.text('age_3')], [age('2018/01/01', '2017/03/30'), null]);
    });
});

describe(ID + ': before saving and printing', () => {
    const refused = (value, column, root) => {
        const page = original(FILE, ['checkAllDates', 'isNumber'], {[column + '_7']: value}, {root});
        return page.call('checkAllDates') === false;
    };
    it('stops an age that is no number, as both pages did, and nothing else', async () => {
        for (const [, root] of EDITIONS) for (const column of ['age', 'length', 'weight', 'headCirc']) for (const value of ['', '6', '6.5', '0', '6,5', 'six', '6 m', '-1']) {
            const form = await fresh();
            await form.type(column + '_7', value);
            for (const event of ['save', 'saveExit', 'print']) assert.equal(form.problems(event === 'saveExit' ? 'save' : event).length > 0, refused(value, column, root), `${event} ${column} ${value}`);
        }
        const form = await fresh();
        await form.type('age_7', '6 m');
        assert.deepEqual(form.problems('print'), [['error', 'Invalid 6 m in Age in months row 7. Use only digits and a point.']]);
        await form.type('age_7', '1.2.3');
        assert.equal(form.problems('print').length, 1, 'both pages let it pass and their print failed');
    });
    it('a saved record with such an age can still be saved and printed', async () => {
        const form = await use(ID, {saved: {age_7: '6 m'}, facts: {'patient.sex': 'F'}});
        for (const event of ['save', 'print']) assert.deepEqual(form.problems(event), []);
    });
});
