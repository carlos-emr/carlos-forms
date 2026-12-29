/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/* Self-assessment against formSelfAssessment.jsp: node --test tests/self-assessment.test.js */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {asksBeforeSaving, elements, names, opened, read, save, shows} = require('./scores-page.cjs');

const ID = 'self-assessment';
const FILE = 'formSelfAssessment.jsp';
const questions = read(ID, 'form').pages.flatMap(({items}) => items);

describe('boxes', () => {
    for (const edition of ['oscar', 'carlos'])
        it(`are those of ${edition}, with their room and read-only where the original has it`, () => {
            const boxes = new Map(elements(FILE, edition).filter(({type}) => ['text', 'textarea'].includes(type)).map(box => [box.name, box]));
            assert.deepEqual(questions.map(({id}) => id).filter(id => !boxes.has(id)), []);
            for (const {id, maxLength, readOnly = false} of questions) {
                assert.equal(readOnly, boxes.get(id).readOnly, id);
                if (boxes.get(id).length) assert.equal(maxLength, boxes.get(id).length, id);
            }
        });
    it('without a limit on the page have that of their column', () => {
        for (const id of ['faculty', 'AcademicYear', 'PTFT']) assert.equal(questions.find(question => question.id === id).maxLength, 255);
    });
});

describe('names', () => {
    it('say the part of the form that an answer belongs to', () => {
        const all = names(ID);
        for (const [id, words] of [['TraumaSexual', /counselling.*Trauma: Sexual/], ['PastPSYCHIATRICTraumaSexual', /PAST PSYCHIATRIC.*Trauma: Sexual/], ['FamilySexual', /Family.*Trauma: Sexual/], ['AgesFather', /ages: Father/],
            ['LivingSituationOther', /Living Situation: Other/], ['Campus', /Living Situation: Off Campus/], ['ReasonsOther', /Reasons for counselling: Other/]]) assert.match(all[id], words);
        assert.equal(new Set(Object.values(all)).size, questions.length, 'no two questions have the same name');
    });
});

describe('words', () => {
    it('are those of the original message files in five languages', () => {
        for (const [language, drinks, mood, name] of [['fr', 'combien de verres prenez-vous par occasion ?', 'Trouble bipolaire', 'Traumatisme: Émotionnel'], ['es', '¿cuántas bebidas toma por ocasión?', 'Trastorno bipolar', 'Trauma: Emocional'],
            ['pl', 'ile drinków wypijasz jednorazowo?', 'dwubiegunow', 'Trauma: '], ['pt-BR', 'quantas doses você toma por ocasião?', 'Transtorno bipolar', 'Trauma: ']]) {
            assert.ok(shows(ID, language).includes(drinks), language);
            assert.ok(shows(ID, language).toLowerCase().includes(mood.toLowerCase()), language);
            assert.ok(names(ID, language).DrinkAlcoholMany.includes(drinks), language);
            assert.ok(names(ID, language).PastPSYCHIATRICTraumaEmotional.includes(name), language);
        }
        assert.ok(shows(ID, 'fr').includes('Psychosis:'), 'the original page has no message for this caption of the family');
    });
    it('have COR-99 in both questions about alcohol', () => {
        const all = JSON.stringify([names(ID), shows(ID)]);
        assert.ok(!all.includes('do yo have'));
        for (const id of ['DrinkAlcoholMany', 'DrinkAlcoholWeekly']) assert.match(names(ID)[id], /how many drinks do you have per (occasion|week)/);
        assert.equal(shows(ID).split('how many drinks do you have per').length, 3);
    });
});

describe('saving', () => {
    asksBeforeSaving(ID, FILE);
    it('has no other check, as the original', async () => assert.deepEqual([save(await opened(ID), 1, 'saveExit'), read(ID, 'behaviour').checks ?? []], [[[], []], []]));
});
