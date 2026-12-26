/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/* Averages of the rehabilitation forms (COR-04, COR-90): node --test tests/scores.test.js. Every person in these tests is made up (FAKE). */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {load, open} = require('./visits-form.cjs');

const HAND = ['dom1', 'dom2', 'dom3'];
async function score(id, answers, output) {
    const form = await open(id);
    const {typedAnswer} = await load('controls');
    for (const [item, text] of Object.entries(answers)) form.model.edit([[form.model.cell(item), typedAnswer(form.model.cell(item), text)]]);
    const refused = form.findings(['save'], 'save').filter(({severity}) => severity === 'error' || severity === undefined);
    return [form.text(output) || null, refused];
}
const items = (names, texts) => Object.fromEntries(names.map((name, index) => [name, texts[index] ?? null]).filter(([, text]) => text !== null));

describe('grip strength, COR-90', () => {
    for (const [trials, average] of [[['30', '31', '34'], '31.67'], [['30', '31'], null], [['100', '101', '100'], '100.3'], [['12.5', '13', '12'], '12.5'], [['9999', '9999', '9998'], '9999']])
        it(`${trials.join(', ')} gives ${average ?? 'no average'} and can be saved`, async () => assert.deepEqual(await score('grip-strength', items(HAND, trials), 'domAvg'), [average, []]));
    // allAreNumeric of formScripts.js took only digits and the point, and refused the save.
    for (const typed of ['n/a', '-30']) it(`${typed} is refused as a reading`, async () => {
        const [average, refused] = await score('grip-strength', items(HAND, ['30', '31', typed]), 'domAvg');
        assert.equal(average, null);
        assert.equal(refused.length, 1);
    });
    it('one hand only can be saved', async () => assert.deepEqual(await score('grip-strength', items(HAND, ['30', '31', '34']), 'nonDomAvg'), [null, []]));
});

describe('scales with several questions, COR-04', () => {
    const cases = [
        ['self-efficacy', ['ex1', 'ex2', 'ex3'], 'exerScore', [['7', '8', '9'], '8'], [['7', '8'], '7.5'], [['7'], null]],
        ['self-efficacy', ['disease1'], 'diseaseScore', [['7'], '7'], [[], null]],
        ['self-efficacy', ['manageDisease1', 'manageDisease2', 'manageDisease3', 'manageDisease4', 'manageDisease5'], 'manDiseaseScore', [['1', '2', '3', '4', '5'], '3'], [['1', '2', '4'], '2.33'], [['1', '2'], null]],
        ['self-management', ['cog1', 'cog2', 'cog3', 'cog4', 'cog5', 'cog6'], 'cogScore', [['1', '1', '2', '1'], '1.25'], [['1', '1', '2'], null]],
        ['self-management', ['communicate1', 'communicate2', 'communicate3'], 'communicateScore', [['1', '2'], '1.5'], [['3'], null]]];
    for (const [id, names, output, ...expected] of cases) for (const [answers, result] of expected)
        it(`${output}: ${answers.join(', ') || 'nothing'} gives ${result ?? 'no score'}`, async () => {
            const [text] = await score(id, items(names, answers), output);
            assert.equal(text === null ? null : Number(text), result === null ? null : Number(result));
        });
});
