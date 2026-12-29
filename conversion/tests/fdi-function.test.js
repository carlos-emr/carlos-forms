/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Late Life FDI, function component, against formlatelifeFDIfunction.jsp of OSCAR 19 and of original CARLOS.
 *
 *   node --test tests/fdi-function.test.js          FORMS=<directory> tests other packages; BROWSER=1 also opens the form in Chromium
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const {before, describe, it} = require('node:test');
const {names} = require('./original-page.cjs');
const {controls, original, translatedAnew} = require('./study-form.cjs');
const {browse, directory, open, read} = require('./visits-form.cjs');

const ID = 'fdi-function';
const PAGE = 'formlatelifeFDIfunction.jsp';
const EDITIONS = ['oscar', 'carlos'];
const PARTS = ['instruction', 'page1', 'page2', 'page3', 'page4', 'page5', 'totalScore'];
const ANSWERS = ['None', 'ALittle', 'Some', 'ALot', 'Cannot'];
const HERE = {instruction: 'page-1', page1: 'page-2', page2: 'page-3', page3: 'page-4', page4: 'page-5', totalScore: 'page-6', page5: 'page-7'};
const CORE = Array.from({length: 32}, (_, index) => 'F' + (index + 1));
const DEVICE = [7, 8, 14, 15, 26, 29, 30, 32].map(number => 'FD' + number);
const behaviour = () => read(ID, 'behaviour');
const drawn = {};

before(async () => { const [oscar, carlos] = await controls([PAGE, 'oscar'], [PAGE, 'carlos']); Object.assign(drawn, {oscar, carlos}); });

/** Ticks for the first n questions of a list, one answer each. */
const ticks = (questions, answer = index => ANSWERS[index % 5]) => questions.map((question, index) => question + answer(index));
const page = (edition, shown, chosen, accept = true) => {
    const made = original(PAGE, edition, drawn[edition], {shown, parts: PARTS, accept});
    for (const name of chosen) made.set(name);
    return made;
};
const form = async (shown, chosen, options = {}) => {
    const made = await open(ID, options);
    for (const name of chosen) await made.type(name, true);
    made.model.setPage(HERE[shown]);
    return made;
};
const asked = (made, events) => made.findings(events).filter(({severity}) => severity === 'confirm').map(({id}) => id);

describe('names', () => {
    it('are the number, the activity and the answer beside each box of the original pages', () => {
        const given = names(process.env.FORMS ? path.join(process.env.FORMS, ID) : directory(ID));
        const wrong = [];
        for (const {name} of drawn.oscar.filter(({type}) => type === 'checkbox')) {
            const number = /^FD?\d+/.exec(name)[0];
            if (!given.get(name).name.startsWith(number + '. ')) wrong.push(`${name}: "${given.get(name).name}"`);
        }
        assert.equal(wrong.length, 0, `${wrong.length} of 200 ticks have the name of another question, for example\n${wrong.slice(0, 3).join('\n')}`);
        for (const edition of EDITIONS) {
            const boxes = drawn[edition].filter(({type}) => type === 'checkbox');
            assert.equal(boxes.length, 200);
            for (const {name, line: [number, activity], above: [answer]} of boxes) {
                const said = given.get(name).name.toLowerCase();
                const wanted = `${number} ${activity} - ${number.startsWith('FD') ? 'with walking device - ' : ''}difficulty: ${answer}`.toLowerCase();
                if (said !== wanted) wrong.push(`${edition} ${name}: "${said}" instead of "${wanted}"`);
            }
        }
        assert.equal(wrong.length, 0, `${wrong.length} of 400 names are wrong, for example\n${wrong.slice(0, 3).join('\n')}`);
        assert.equal(new Set([...given.values()].map(({name}) => name)).size, given.size, 'no two questions have the same name');
    });

    it('come from form.json in every language', () => {
        for (const language of ['en', 'fr', 'es', 'pl', 'pt-BR'])
            for (const [id, {label}] of names(directory(ID), language)) assert.equal(label, undefined, `${language} ${id}`);
    });
});

describe('menu', () => {
    const words = language => ({...read(ID, 'locale/en').messages, ...language && read(ID, 'locale/' + language).messages});
    const wording = (label, language) => typeof label === 'object' ? words(language)[label.text] : label;
    const buttons = node => [...node.kind === 'button' ? [node] : [], ...(node.items ?? []).flatMap(buttons)];
    it('leads to the same places as the links of the original, on every page', () => {
        for (const {id, items} of read(ID, 'layout').pages) {
            const said = node => typeof node === 'string' ? node : (node.items ?? []).map(said).join('');
            const found = Object.fromEntries(items.flatMap(buttons).map(({label, command, attributes, ...node}) => [wording(label) ?? said(node), [command?.with?.page ?? command, attributes?.title]]));
            assert.deepEqual(found.Instructions, ['page-1', undefined], id);
            assert.deepEqual(found['\u2022 Core'], ['page-2', 'Core questions'], id);
            assert.deepEqual(found['\u2022 Additional'], ['page-7', 'Additional questions for users of assistive devices'], id);
            assert.deepEqual([found['Visual Aid 1'], found['Visual Aid 2'], found.Questionnaire], [['aid1', 'for core questions'], ['aid2', 'for additional device questions'], ['sections', undefined]], id);
        }
        for (const edition of EDITIONS) {
            const made = page(edition, 'instruction', []);
            for (const [name, part] of [['goToPage1()', 'page1'], ['goToPage5()', 'page5'], ['goToInstructions()', 'instruction']]) {
                made.call(name);
                assert.deepEqual([made.shown(), made.said.asked], [[part], []]);
            }
        }
    });

    it('has the words of original CARLOS in every language', () => {
        const expected = {en: ['Instructions', 'Questionnaire', 'Calculate Total Score'], fr: ['Instructions', 'Questionnaire', 'Calculer le score total'], es: ['Instrucciones', 'Cuestionario', 'Calcular puntuacion total'],
            pl: ['Instrukcje', 'Kwestionariusz', 'Oblicz wynik calkowity'], 'pt-BR': ['Instru\u00e7\u00f5es', 'Question\u00e1rio', 'Calcular pontuacao total']};
        const labels = read(ID, 'layout').pages.flatMap(({items}) => items.flatMap(buttons)).map(({label}) => label);
        for (const [language, texts] of Object.entries(expected)) for (const text of texts) assert.ok(labels.some(label => wording(label, language) === text), `${language}: ${text}`);
    });

    it('opens the pictures in a window beside the form', () => {
        const {commands} = behaviour();
        for (const edition of EDITIONS) {
            const made = page(edition, 'page1', []);
            made.call('goToVisualAid1(); goToVisualAid2()');
            assert.equal(made.said.opened.length, 2);
        }
        for (const name of ['aid1', 'aid2']) assert.deepEqual([commands[name].readOnly, commands[name].steps[0].do, commands[name].steps[0].window], [true, 'help', {width: 640, height: 768}]);
    });
});

describe('missing answers', () => {
    const NEXT = [['page1', 'goToPage2()', 0], ['page2', 'goToPage3()', 8], ['page3', 'goToPage4()', 16], ['page4', 'calculateScore()', 24]];
    it('are asked for at Next when fewer than eight rows of the page are answered', async () => {
        for (const [shown, next, first] of NEXT) for (const count of [0, 1, 4, 7, 8]) {
            const chosen = ticks(CORE.slice(first, first + count));
            const here = asked(await form(shown, chosen), ['leavePage', 'nextPage']).filter(id => id === HERE[shown] + '-complete');
            for (const edition of EDITIONS) {
                const there = page(edition, shown, chosen);
                there.call(next);
                assert.equal(there.said.asked.length, here.length, `${edition} ${shown} ${count}`);
                assert.equal(here.length, count < 8 ? 1 : 0);
                for (const words of there.said.asked) assert.equal(words, behaviour().checks[0].message);
            }
        }
    });

    it('are not asked for when the page is left in another way', async () => {
        for (const [shown, back] of [['page2', 'backToPage1()'], ['page3', 'backToPage2()'], ['page4', 'backToPage3()'], ['page5', 'goToPage1()'], ['page3', 'goToInstructions()'], ['page4', 'goToPage5()']]) {
            assert.deepEqual(asked(await form(shown, ['F9None', 'F10Some', 'F11ALot']), ['leavePage']), []);
            for (const edition of EDITIONS) {
                const there = page(edition, shown, ['F9None', 'F10Some', 'F11ALot']);
                there.call(back);
                assert.deepEqual([there.said.asked, there.shown().length], [[], 1]);
            }
        }
    });

    it('are asked for at Save and Exit on the Additional page only while it is shown, else on all five', async () => {
        const some = [[], ticks(CORE), ticks(DEVICE), [...ticks(CORE), ...ticks(DEVICE)], [...ticks(CORE), ...ticks(DEVICE.slice(1))], [...ticks(CORE.slice(1)), ...ticks(DEVICE)], ticks(CORE.slice(8))];
        for (const shown of PARTS) for (const chosen of some) {
            const here = asked(await form(shown, chosen), ['save', 'complete']);
            for (const edition of EDITIONS) {
                const there = page(edition, shown, chosen);
                assert.equal(there.call('checkBeforeSave()'), true);
                assert.equal(here.length, there.said.asked.length, `${edition} ${shown} ${chosen.length}: ${here}`);
            }
        }
    });

    it('counts all eight rows of the Additional page; the original did not count the last box, FD32 Cannot do', async () => {
        const chosen = [...ticks(DEVICE.slice(0, 7)), 'FD32Cannot'];
        assert.deepEqual(asked(await form('page5', chosen), ['save', 'complete']), []);
        const there = page('oscar', 'page5', chosen);
        there.call('checkBeforeSave()');
        assert.equal(there.said.asked.length, 1);
    });

    it('never keeps a record from being saved', () => {
        for (const {severity, on} of behaviour().checks) assert.deepEqual([severity, on.includes('save')], ['confirm', false]);
    });
});

describe('total', () => {
    const scores = [CORE.map(question => question + 'None'), CORE.map(question => question + 'Cannot'), ticks(CORE), ticks(CORE, index => ANSWERS[(index * 3 + 1) % 5]), ticks(CORE.slice(0, 1)), ticks(CORE.slice(5, 20)),
        [...ticks(CORE), ...ticks(DEVICE)]];
    it('is the number of the original', async () => {
        const results = [];
        for (const chosen of scores) {
            const here = (await form('totalScore', chosen)).model.value({derived: 'total'});
            for (const edition of EDITIONS) {
                const there = page(edition, 'page4', chosen);
                there.call('calculateScore()');
                assert.equal(String(here), String(there.text('score')));
            }
            results.push(Number(String(here)));
        }
        assert.deepEqual(results, [160, 32, 99, 95, 5, 45, 99]);
    });

    it('is blank before the first core question is answered (the original wrote 0)', async () => {
        for (const chosen of [[], ticks(DEVICE)]) assert.equal((await form('totalScore', chosen)).model.value({derived: 'total'}), null);
    });

    it('is not given for an old record with two answers to one question, which the original refused to total', async () => {
        const saved = Object.fromEntries([...ticks(CORE), 'F1Cannot'].map(name => [name, 'true']));
        const made = await open(ID, {saved});
        assert.deepEqual([made.model.value({derived: 'conflict'}), made.model.value({derived: 'total'}), made.isYes('F1None'), made.isYes('F1Cannot')], [true, null, true, true]);
        assert.deepEqual(made.changes(), {});
        const there = page('oscar', 'page1', Object.keys(saved));
        there.call('goToPage2()');
        assert.deepEqual([there.said.alerted, there.shown()], [['Please select one item only for each question'], ['page1']]);
    });

    it('goes with one answer to a question: the new one takes the place of the other', async () => {
        const made = await form('page1', ['F1None', 'F1Some', 'FD7None', 'FD7Cannot']);
        assert.deepEqual(['F1None', 'F1Some', 'FD7None', 'FD7Cannot'].map(made.isYes), [false, true, false, true]);
    });
});

describe('page', () => {
    it('asks before both ways to save, in the words of the original', () => {
        const words = read(ID, 'locale/en').messages, {confirmSave} = behaviour().lifecycle;
        const there = page('oscar', 'page1', []);
        for (const [submission, name] of [['save', 'onSave()'], ['saveExit', 'onSaveExit()']]) {
            there.call(name);
            assert.deepEqual(there.said.asked, [words[confirmSave[submission].text]]);
        }
    });

    it('prints the page that is shown', () => assert.equal(read(ID, 'layout').sheet.print.pages, 'current'));

    it('has the words of OSCAR 19 for a new visit and keeps those of a visit from before', async () => {
        const texts = async options => {
            const made = await open(ID, options), {messages} = read(ID, 'locale/en');
            const shown = node => typeof node === 'string' ? [node] : node.when && made.model.value(node.when) !== true ? [] : node.kind === 'text' ? [messages[node.text.text] ?? node.text] : (node.items ?? []).flatMap(shown);
            return read(ID, 'layout').pages.map(({items}) => items.flatMap(shown).join('|'));
        };
        const now = await texts({record: {firstRelease: '3.0.0'}}), earlier = await texts({saved: {F1None: 'true'}, record: {firstRelease: null}}), later = await texts({saved: {F1None: 'true'}, record: {firstRelease: '3.0.0'}});
        const pairs = [[0, 'Instruction for Function Questions', 'Instructions'], [0, 'Please choose from these answers:', 'Choose one answer for each question.'], [0, "Let's begin...", "Let's begin"],
            ...[1, 2, 3, 4].map(index => [index, 'How much difficulty do you have...?', 'Currently, how much difficulty do you have?'])];
        for (const [index, fresh, old] of pairs) for (const [all, has, not] of [[now, fresh, old], [later, fresh, old], [earlier, old, fresh]])
            assert.deepEqual([all[index].split('|').includes(has), all[index].split('|').includes(not)], [true, false], `${index} ${has}`);
    });

    it('has only words of the message files in the other languages (G27)', () => assert.deepEqual(translatedAnew(ID), []));
});

describe('in the browser', {skip: !process.env.BROWSER}, () => {
    it('reaches every page, and the picture stays open beside the questions', async () => {
        const {page: window, context, field, dialog, faults, close} = await browse(ID, {record: {firstRelease: '3.0.0'}});
        const press = name => window.locator('#native-form').getByRole('button', {name, exact: true}).locator('visible=true').first().click();
        const at = () => window.evaluate(() => [...document.querySelectorAll('#native-form [data-item]')].filter(node => node.checkVisibility()).map(node => node.dataset.item).filter(id => /^F/.test(id)).slice(0, 1)[0] ?? null);
        try {
            await press('Questionnaire');
            await press('\u2022 Core');
            assert.equal(await at(), 'F1None');
            for (const question of CORE.slice(0, 8)) await field(question + 'None').check();
            for (const [first, last] of [[8, 'F9None'], [16, 'F17None'], [24, 'F25None']]) {
                await press('Next Page >>');
                assert.equal(await at(), last);
                for (const question of CORE.slice(first, first + 8)) await field(question + 'Some').check();
            }
            await press('<< Previous Page');
            assert.equal(await at(), 'F17None');
            await press('Next Page >>');
            if (process.env.BROWSER !== '1') await window.screenshot({path: process.env.BROWSER + '-fdi-function.png', fullPage: true});
            const [opened] = await Promise.all([context.waitForEvent('page'), press('Visual Aid 1')]);
            await opened.getByText('Function Visual Aid #1').waitFor();
            await field('F25None').check();
            assert.equal(await field('F25None').isChecked(), true);
            await press('Calculate Total Score');
            await window.getByText('Your total raw score is:').locator('visible=true').waitFor();
            assert.match(await window.locator('#native-form').innerText(), /Your total raw score is:\s*114/);
            assert.equal(opened.isClosed(), false);
            await press('\u2022 Additional');
            assert.equal(await at(), 'FD7None');
            await press('Instructions');
            assert.equal(await at(), null);
            assert.equal(await dialog().count(), 0);
            assert.deepEqual(faults, []);
        } finally {
            await close();
        }
    });

    it('shows the total of a locked record, and a warning instead when two stored answers to one question contradict each other', async () => {
        const chosen = CORE.map(question => question + 'Some');
        for (const [names, wanted] of [[chosen, /Your total raw score is:\s*96\s*$/m], [[...chosen, 'F1Cannot'], /Your total raw score is:\s*Score unavailable\. Review conflicting or unrecognized stored selections\./]]) {
            const {page: window, field, faults, close} = await browse(ID, {saved: Object.fromEntries(names.map(name => [name, 'true'])), record: {isReadOnly: true}});
            try {
                const press = name => window.locator('#native-form').getByRole('button', {name, exact: true}).locator('visible=true').first().click();
                await press('Questionnaire');
                await press('\u2022 Core');
                assert.equal(await field('F1Some').isDisabled(), true);
                for (let turn = 0; turn < 3; turn++) await press('Next Page >>');
                await press('Calculate Total Score');
                const total = window.getByText('Your total raw score is:').locator('visible=true');
                await total.waitFor();
                assert.match(await window.locator('#native-form').innerText(), wanted);
                assert.deepEqual(faults, []);
            } finally { await close(); }
        }
    });
});
