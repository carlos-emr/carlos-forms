/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Intake information against formintakeinfo.jsp of OSCAR 19 and of original CARLOS.
 *
 *   node --test tests/intake-information.test.js          FORMS=<directory> tests other packages; BROWSER=1 also opens the form in Chromium
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const {before, describe, it} = require('node:test');
const {names} = require('./original-page.cjs');
const {asked, pair, translatedAnew, typed} = require('./study-form.cjs');
const {begin, browse, directory, open, read} = require('./visits-form.cjs');

const ID = 'intake-information';
const EDITIONS = ['oscar', 'carlos'];
const {drawn, draw, page, form} = pair(ID, 'formintakeinfo.jsp', {page1: 'page-1', page2: 'page-2', page3: 'page-3', page4: 'page-4', page5: 'page-5'});
const behaviour = () => read(ID, 'behaviour');
const INCOMPLETE = 'You have not filled in all the question(s). Are you sure you want to continue?';

/** Ranges of document.forms[0].elements of which only one may be ticked: choiceFormat of the original. */
const GROUPS = [11, 15, 16, 22, 24, 26, 37, 45, 46, 53, 54, 56, 62, 63, 66, 67, 70, 71, 72, 73, 74, 77, 78, 81, 82, 85, 86, 89, 90, 93, 94, 97, 98, 101, 102, 105, 106, 109, 110, 113, 114, 117, 118, 121, 122, 125, 126, 129,
    130, 133, 134, 137, 138, 141, 142, 145, 146, 149, 150, 153];
const group = index => drawn.oscar.slice(GROUPS[2 * index], GROUPS[2 * index + 1] + 1).map(({name}) => name);
/** The n-th answer of each of these groups. */
const ticks = (from, to, n = 0) => Object.fromEntries(Array.from({length: to - from + 1}, (_, index) => [group(from + index)[n % group(from + index).length], true]));
/** Complete answers of each page. */
const FULL = () => ({
    page1: {...ticks(0, 2), helpRelationshipSpouse: true, otherSupportFriends: true, nbpplInHousehold: '3'},
    page2: {...ticks(3, 5, 1), ActPaidWk: '10', ActUnpaidWk: '0', ActVolunteering: '50', ActCaregiving: '1'},
    page3: {...ticks(6, 12, 2), anyHealthPb: 'FAKE'},
    page4: ticks(13, 21, 3),
    page5: {...ticks(22, 29, 1), weight: '70.5', height: '1.71'}
});
const without = (answers, count = 1) => Object.fromEntries(Object.entries(answers).slice(count));

before(draw);

describe('names', () => {
    /** The words of the original page around each tick: number and question before the group, answer beside the box. */
    function printed(elements) {
        const found = new Map();
        let question, number;
        for (const {name, type, index, before: words, after, line, above} of elements) {
            if (type !== 'checkbox') continue;
            if (/[?.]\)?$|\.\.\.$/.test(words) && (elements[index - 1].type !== 'checkbox' || words !== elements[index - 1].after)) { question = words.replace(' ,', ','); number = /^\d+\.$/.test(above[0]) ? above[0] + ' ' : ''; }
            // "Yes No" stands in one place beside two boxes that stand in another.
            const answer = line.join() === 'Yes No' ? /N$/.test(name) ? 'No' : 'Yes' : after;
            found.set(name, {question, number, answer});
        }
        return found;
    }

    it('are the question and the answer beside each tick of the original pages', () => {
        const given = names(process.env.FORMS ? path.join(process.env.FORMS, ID) : directory(ID));
        const wrong = [];
        for (const edition of EDITIONS) {
            const all = printed(drawn[edition]);
            assert.equal(all.size, drawn[edition].filter(({type}) => type === 'checkbox').length);
            for (const [name, {question, number, answer}] of all) {
                assert.ok(question && answer, name);
                const words = question.replace('such as as', 'such as'), said = given.get(name).name;
                const right = edition === 'carlos' && name === 'incomeDoNotKnow' ? 'Do not know' : answer;
                if (!said.startsWith(number) || !said.endsWith(`${words} ${right}`)) wrong.push(`${name}: "${said}" instead of "${number}${words} ${right}"`);
            }
        }
        assert.equal(wrong.length, 0, `${wrong.length} of 268 names are wrong, for example\n${wrong.slice(-3).join('\n')}`);
        assert.equal(new Set([...given.values()].map(({name}) => name)).size, given.size, 'no two questions have the same name');
    });

    it('tell present from former smoking, and what the hours are', () => {
        const given = names(directory(ID)), of = id => given.get(id).name;
        assert.deepEqual(['nbCigarettes', 'howLongSmk', 'didNbCigarettes', 'didHowLongSmk', 'ActPaidWk'].map(of), ['Do you smoke cigarettes? How many cigarettes per day?', 'Do you smoke cigarettes? How long have you smoked?',
            'Did you ever smoke cigarettes regularly? How many cigarettes per day?', 'Did you ever smoke cigarettes regularly? How long have you smoked?', 'How many hours per week are you involved in each activity? Paid work']);
        for (const {name, type, before: words} of drawn.oscar) if (type === 'text' && words !== 'Weight:' && words !== 'Height:') assert.ok(of(name).toLowerCase().includes(words.replace(/:$/, '').toLowerCase()), `${name}: ${of(name)}`);
    });

    it('come from form.json in every language', () => {
        for (const language of ['en', 'fr', 'es', 'pl', 'pt-BR']) for (const [id, {label}] of names(directory(ID), language)) assert.equal(label, undefined, `${language} ${id}`);
    });
});

describe('answers', () => {
    it('exclude each other in exactly the thirty questions of the original', async () => {
        assert.deepEqual(behaviour().choices.map(({members}) => members.join()).sort(), Array.from({length: 30}, (_, index) => group(index).join()).sort());
        const made = await form('page1', {helpRelationshipSpouse: true, helpRelationshipFriend: true, helpY: true, helpN: true});
        assert.deepEqual(['helpRelationshipSpouse', 'helpRelationshipFriend', 'helpY', 'helpN'].map(made.isYes), [true, true, false, true]);
    });

    it('of a whole number are refused in the box when they are not digits, as "Only numeric value is valid" did, or have decimals, which the column cannot hold', async () => {
        const made = await open(ID);
        for (const item of ['nbpplInHousehold', 'ActPaidWk', 'ActUnpaidWk', 'ActVolunteering', 'ActCaregiving', 'nbCigarettes', 'didNbCigarettes']) {
            for (const [text, isAccepted] of [['0', true], ['12', true], ['999', true], ['-1', false], ['six', false], ['12.5', false]]) {
                assert.equal((await typed(made, item, text)).problem === undefined, isAccepted, `${item} ${text}`);
                if (text === '12.5') continue; // the original stored 13
                const there = page('oscar', 'page1', {[item]: text});
                assert.equal(there.call('onSave()'), isAccepted, `${item} ${text}`);
            }
        }
        assert.deepEqual(await typed(made, 'nbpplInHousehold', '2.5'), {problem: 'Enter a whole number.'});
    });

    it('of weight and height are digits with a point, as they are typed', async () => {
        const made = await open(ID, {saved: {weight: 'FAKE 70 kg'}});
        for (const item of ['weight', 'height']) for (const [text, isAccepted] of [['70', true], ['70.50', true], ['070', true], ['', true], ['70 kg', false], ['-70', false], ['70,5', false]]) {
            const {problem, text: stored} = await typed(made, item, text);
            assert.deepEqual([problem === undefined, stored ?? ''], [isAccepted, isAccepted ? text : ''], `${item} ${text}`);
            assert.equal(page('oscar', 'page5', {[item]: text}).call('onSaveExit()'), isAccepted, `${item} ${text}`);
        }
        assert.deepEqual([await typed(made, 'weight', 'FAKE 70 kg'), made.changes()], [{text: 'FAKE 70 kg'}, {}], 'an old text is never refused');
    });

    it('start with sex, birth date and phone of the chart', async () => {
        const made = await begin(ID);
        assert.deepEqual(['sex', 'dob', 'phone', 'contact', 'nbpplInHousehold'].map(made.text), ['F', '1966-03-04', '555-0100', null, null]);
    });
});

describe('missing answers', () => {
    const NEXT = {page1: 'goToPage2()', page2: 'goToPage3()', page3: 'goToPage4()', page4: 'goToPage5()'};
    it('are asked for at Next, with the limits of each page', async () => {
        const full = FULL();
        for (const [shown, next] of Object.entries(NEXT)) {
            const all = full[shown], last = Object.fromEntries(Object.entries(all).slice(0, -1));
            for (const given of [{}, all, without(all), last, without(all, 3), Object.fromEntries(Object.entries(all).filter(([, value]) => value !== true)), Object.fromEntries(Object.entries(all).filter(([, value]) => value === true))]) {
                const here = asked(await form(shown, given), ['leavePage', 'nextPage']).filter(id => id === shown.replace('page', 'page-') + '-complete');
                for (const edition of EDITIONS) {
                    const there = page(edition, shown, given);
                    there.call(next);
                    // Page 3 of the original asks twice: for the text and for the ticks.
                    assert.equal(here.length, Math.min(1, there.said.asked.length), `${edition} ${shown} ${Object.keys(given)}`);
                    assert.ok(there.said.asked.every(words => words === INCOMPLETE));
                }
            }
        }
        for (const {id, message} of behaviour().checks) if (/complete/.test(id)) assert.equal(message, INCOMPLETE);
    });

    it('are not asked for when going back', async () => {
        for (const [shown, back] of [['page2', 'backToPage1()'], ['page3', 'backToPage2()'], ['page4', 'backToPage3()'], ['page5', 'backToPage4()']]) {
            assert.deepEqual(asked(await form(shown, {nbpplInHousehold: '9', ActPaidWk: '99'}), ['leavePage']), []);
            for (const edition of EDITIONS) {
                const there = page(edition, shown, {nbpplInHousehold: '9', ActPaidWk: '99'});
                there.call(back);
                assert.deepEqual([there.said.asked, there.shown().length], [[], 1]);
            }
        }
    });

    it('are asked for at Save and Exit on page 2 or 5 only while it is shown, else on all five', async () => {
        const full = FULL(), all = Object.assign({}, ...Object.values(full));
        for (const shown of Object.keys(full)) for (const given of [{}, full[shown], all, {...all, ...Object.fromEntries(Object.keys(full[shown]).slice(0, 1).map(name => [name, typeof all[name] === 'string' ? '' : false]))}]) {
            const here = asked(await form(shown, given), ['save', 'complete']);
            for (const edition of EDITIONS) {
                // Page 1 as it is when the form has just been opened.
                const there = page(edition, shown, given, {isOpened: shown === 'page1'});
                there.call('checkBeforeSave()');
                // With seven answers of seven the original still asked for an eighth on page 3.
                const isAskedInVain = given === all && ['page1', 'page3', 'page4'].includes(shown);
                assert.equal(there.said.asked.length > 0, here.length > 0 || isAskedInVain, `${edition} ${shown} ${Object.keys(given).length}: ${here}`);
                if (isAskedInVain) assert.deepEqual(here, []);
            }
        }
    });

    it('of page 3 are complete with seven ticks and the text', async () => {
        const {page3} = FULL();
        assert.equal(Object.values(page3).filter(value => value === true).length, 7);
        assert.equal(asked(await form('page3', page3), ['nextPage']).includes('page-3-complete'), false);
        assert.equal(asked(await form('page3', without(page3)), ['nextPage']).includes('page-3-complete'), true);
        const there = page('oscar', 'page3', page3);
        assert.deepEqual([there.call('isFormCompleted(62,85,7,0)'), there.said.asked.length], [true, 0]);
        assert.deepEqual([there.call('isFormCompleted(62,85,8,0)'), there.said.asked.length], [true, 1]);
    });
});

describe('unlikely numbers', () => {
    const [household, activity] = ['household-large', 'activity-long'];
    it('are asked about at Next, on both sides of the limits of the original', async () => {
        const full = FULL();
        for (const [shown, next, item, id] of [['page1', 'goToPage2()', 'nbpplInHousehold', household], ['page2', 'goToPage3()', 'ActPaidWk', activity], ['page2', 'goToPage3()', 'ActCaregiving', activity]]) {
            for (const text of ['', '0', '5', '6', '50', '51', '99', '168']) {
                const given = {...full[shown], [item]: text};
                const here = asked(await form(shown, given), ['nextPage']).filter(name => name === id);
                const words = behaviour().checks.find(check => check.id === id).message;
                for (const edition of EDITIONS) {
                    const there = page(edition, shown, given);
                    there.call(next);
                    assert.equal(here.length, there.said.asked.filter(said => said === words).length, `${edition} ${item} ${text}`);
                }
            }
        }
    });

    it('are asked about at Save and Exit on their own page, and never at Save', async () => {
        const all = {...Object.assign({}, ...Object.values(FULL())), nbpplInHousehold: '6', ActPaidWk: '51', ActCaregiving: '60'};
        const words = Object.fromEntries(behaviour().checks.map(({id, message}) => [message, id]));
        for (const shown of ['page1', 'page2', 'page3', 'page4', 'page5']) {
            const made = await form(shown, all);
            assert.deepEqual(asked(made, ['save']), []);
            for (const edition of EDITIONS) {
                const there = page(edition, shown, all);
                there.call('checkBeforeSave()');
                assert.deepEqual(asked(made, ['save', 'complete']), there.said.asked.map(said => words[said]).filter(id => !/complete/.test(id)), `${edition} ${shown}`);
            }
        }
    });
});

describe('page', () => {
    it('asks before both ways to save, in the words of the original', () => {
        const words = read(ID, 'locale/en').messages, {confirmSave} = behaviour().lifecycle;
        const there = page('oscar', 'page1');
        for (const [submission, name] of [['save', 'onSave()'], ['saveExit', 'onSaveExit()']]) {
            there.call(name);
            assert.deepEqual(there.said.asked, [words[confirmSave[submission].text]]);
        }
    });

    it('prints the page that is shown', () => assert.equal(read(ID, 'layout').sheet.print.pages, 'current'));

    it('says "Do not know" beside the income as OSCAR 19 does, and keeps the words of an old visit', async () => {
        const words = async record => {
            const {model} = await open(ID, record), words = read(ID, 'locale/en').messages, found = [];
            const walk = node => { if (node.kind === 'text' && node.when && model.value(node.when) === true) found.push(words[node.text.text]); (node.items ?? []).forEach(walk); };
            read(ID, 'layout').pages.forEach(walk);
            return found;
        };
        assert.deepEqual([await words({record: {firstRelease: '3.0.0'}}), await words({saved: {incomeDoNotKnow: '1'}, record: {firstRelease: null}})], [['Do not know'], ["Don't Know"]]);
        assert.deepEqual([drawn.oscar, drawn.carlos].map(all => all.find(({name}) => name === 'incomeDoNotKnow').after), ['Do not know', "Don't Know"]);
    });

    it('has the answers "Refused" and "Don\'t Know" in the languages of original CARLOS (G27)', () => {
        const layout = JSON.stringify(read(ID, 'layout').pages), expected = {fr: ['Refus\u00e9', 'Je ne sais pas'], es: ['Rechazado', 'No sabe'], pl: ['Odmowa', 'Nie wiem'], 'pt-BR': ['Recusado', 'Nao sei']};
        for (const [language, texts] of Object.entries(expected)) {
            const {messages} = read(ID, `locale/${language}`);
            assert.deepEqual([messages['global.refused'], messages['global.dontKnow'], messages['global.dontKnow.oscar19']], [...texts, texts[1]]);
        }
        assert.deepEqual([layout.split('"global.refused"').length - 1, layout.includes('"Refused"'), layout.includes("\"Don't Know\"")], [drawn.oscar.filter(({name}) => /Refused$/.test(name ?? '')).length, false, false]);
        assert.deepEqual(translatedAnew(ID), []);
    });
});

describe('in the browser', {skip: !process.env.BROWSER}, () => {
    it('goes through the five pages, marks a wrong number at once and asks where the original asked', async () => {
        const {page: window, field, dialog, faults, close} = await browse(ID, {record: {firstRelease: '3.0.0'}});
        const press = name => window.locator('#native-form').getByRole('button', {name, exact: true}).locator('visible=true').first().click();
        const at = item => field(item).waitFor({state: 'visible', timeout: 5000});
        const goOn = async words => {
            await dialog().getByText(words).waitFor();
            await dialog().getByRole('button').last().click();
        };
        try {
            await field('nbpplInHousehold').fill('2.5');
            await field('contact').click();
            assert.equal(await field('nbpplInHousehold').getAttribute('aria-invalid'), 'true');
            assert.match(await window.locator('.nf-live').first().textContent(), /Enter a whole number/);
            await field('nbpplInHousehold').fill('6');
            await press('Next Page >>');
            await dialog().getByText(INCOMPLETE).waitFor();
            await goOn('Are you sure that there are more than 5 people living in your household?');
            await at('ActPaidWk');
            assert.equal(await window.getByText('Do not know', {exact: true}).locator('visible=true').count(), 1);
            await press('<< Previous Page');
            await at('nbpplInHousehold');
            await press('Next Page >>');
            for (const item of ['anyHealthPb', 'highBPY', 'weight']) {
                await window.waitForTimeout(100);
                if (await field(item).isVisible()) continue;
                await press('Next Page >>');
                await goOn(INCOMPLETE);
                await at(item);
            }
            if (process.env.BROWSER !== '1') await window.screenshot({path: process.env.BROWSER + '-intake-information.png', fullPage: true});
            assert.equal(await field('weightY').evaluate(box => box.labels?.[0]?.textContent || box.getAttribute('aria-label')), '20. (Has a doctor ever told you that you had...) problems with your weight? Yes');
            assert.deepEqual(faults, []);
        } finally {
            await close();
        }
    });
});
