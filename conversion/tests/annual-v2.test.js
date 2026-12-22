/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Annual V2 against formannualV2.jsp, formannualfemaleV2.jsp, formannualmaleV2.jsp and FrmAnnualV2Record.java.
 *
 *   node --test tests/annual-v2.test.js   with FORM_BROWSER=1 also in Chromium
 */
const assert = require('node:assert/strict');
const {it} = require('node:test');
const {suite} = require('./visits-annual.cjs');
const {begin, messages, read, shown} = require('./visits-form.cjs');

const BOTH = [['Primaryhyperthyroidism', 'Primaryhyperparathyroidism'], ['age>65yes', 'age>65yrs'], ['Age>50yes', 'Age>50yrs'], ['caffine', 'caffeine']];  // COR-63, COR-71, COR-79
suite('annual-v2', {
    pages: ['formannualfemaleV2.jsp', 'formannualmaleV2.jsp'],
    changed: [BOTH, [...BOTH, ['anually', 'annually']]],
    translated: ['carlos', ['formannualfemaleV2.jsp', 'formannualmaleV2.jsp']],
    reworded: [['formAllergies', 'formWeight', 'formHeight', 'formBP', 'msgLifestyleReview', 'formAlcohol', 'osteoporosisCriteria', 'primaryHyperthyroidism', 'excessiveCaffeine'],
        ['formAllergies', 'formWeight', 'formHeight', 'formBP', 'formAlcohol', 'colorectalCa', 'immunization']].map(keys => ['encounter.formFemaleAnnual.btnAnnualReview', 'encounter.formMaleAnnual.btnAnnualReview', ...keys.map(key => 'encounter.formFemaleAnnual.' + key)]),  // the link stands in the bar
    women: {lmp: '2026-05-01', cx: 'FAKE', pap: 'FAKE', toDoMammogram: 'FAKE', cxN: 'true', papAbN: 'true'},
    men: {examGenitalia: 'FAKE', toDoProstateCancer: 'FAKE', examGenitaliaN: 'true', examGenitaliaAbN: 'true'}
});

it('Consult and the planner lead where the original led', async () => {
    const {links, commands} = read('annual-v2', 'behaviour');
    assert.deepEqual(links, {consultation: {to: 'consultation.new'}, planner: {to: 'prevention.planner'}});
    const words = messages('annual-v2', 'en'), buttons = read('annual-v2', 'layout').actions.items.map(({command, label}) => [command, words[label?.text] ?? label]);
    assert.deepEqual(buttons.filter(([command]) => commands[command]), [['openConsultation', 'Consult'], ['openPlanner', 'Annual Review Planner']]);
    assert.ok(await begin('annual-v2'));
});

it('the words of OSCAR 19 and the corrections stand in the other languages too', () => {
    const words = messages('annual-v2', 'fr');
    const spoken = Object.fromEntries(Object.entries(words).map(([key, text]) => [key.replace(/^form\w+\./, ''), text]));
    const [female, male] = read('annual-v2', 'layout').pages.map(({items}) => shown(items, words).words);
    assert.ok(female.includes('Alcool:*') && male.includes('Alcool:*'));
    assert.ok(female.includes('7.Cancercolorectal:') && male.includes('5.Cancercolorectal:'), 'each page has its own numbers');
    assert.equal(spoken.btnAnnualReview, "Planificateur d'examens annuels");
    for (const language of ['fr', 'es', 'pl', 'pt-BR']) {  // a corrected text that nobody translated is English
        const {'formFemaleAnnual.primaryHyperthyroidism': hyper, 'formFemaleAnnual.osteoporosisCriteria': density} = {...messages('annual-v2', 'en'), ...messages('annual-v2', language)};
        assert.deepEqual([hyper, density], ['Primary hyperparathyroidism', "BMD age > 65 yrs or 1 major or 2 minor RF's"], `COR-63, COR-71, ${language}`);
    }
    assert.equal(messages('annual-v2', 'en')['formFemaleAnnual.formAlcohol.oscar19'], 'ETOH:*');
});
