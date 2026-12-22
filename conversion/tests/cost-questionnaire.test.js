/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Cost questionnaire against formcostquestionnaire.jsp of OSCAR 19 and of original CARLOS.
 *
 *   node --test tests/cost-questionnaire.test.js          FORMS=<directory> tests other packages
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const {before, describe, it} = require('node:test');
const {names} = require('./original-page.cjs');
const {asked, pair, translatedAnew, typed} = require('./study-form.cjs');
const {directory, open, read} = require('./visits-form.cjs');

const ID = 'cost-questionnaire';
const EDITIONS = ['oscar', 'carlos'];
const {drawn, draw, page, form} = pair(ID, 'formcostquestionnaire.jsp', {page1: 'page-1', page2: 'page-2', page3: 'page-3'});
const behaviour = () => read(ID, 'behaviour');
const [INCOMPLETE, RANGE] = ['You have not filled in all the question(s). Are you sure you want to continue?', 'The highlighted field(s) is(are) out of Range!'];
/** The ten numbers that goToPage2 counts: elements 6 to 19. */
const VISITS = ['familyPhyVisits', 'specialistVisits', 'visitNurse', 'homeMaker', 'physiotherapist', 'therapist', 'psychologist', 'socialWorker', 'supportGroup', 'mealOnWheels'];
const ANSWERED = {seenDoctorY: true, otherProviderN: true};
const visits = count => Object.fromEntries(VISITS.slice(0, count).map(name => [name, '2']));
const HOSPITAL = {plannedHospN: true, nursingHomeN: true, emergencyY: true, walkinN: true};
const FULL = {...ANSWERED, ...visits(8), ...HOSPITAL, employed: true};

before(draw);

describe('names', () => {
    /** What the page says about a control: its section or question, its row, and the words beside it. */
    function printed(elements) {
        const found = new Map();
        let status, row = 0;
        const tidy = text => text.replace(/\s*[:?]$/, '').replace(/\s+/g, ' ').trim();
        for (const {name, type, index, before: words, after, line, above} of elements) {
            if (!['checkbox', 'text'].includes(type)) continue;
            if (/^(paidService|itemPurchased)\d$/.test(name)) row = name.at(-1);
            if (type === 'checkbox' && index < 51) found.set(name, [tidy(above[0]), words]);
            else if (type === 'checkbox') {
                if (/^(employed|selfEmployed|unemployed|disability|retired|homemakerWithOutPaid)$/.test(name)) found.set(name, [status = tidy(after)]);
                else found.set(name, [status, after]);
            } else if (/^(family|specialist)/.test(name)) found.set(name, [line.at(-2), words]);
            else if (index <= 20) found.set(name, [words, above[0]]);
            else if (/^paidService\d$/.test(name)) found.set(name, [`Paid service ${row}`]);
            else if (/^paidService/.test(name)) found.set(name, [`Paid service ${row}`, words]);
            else if (/^itemPurchased/.test(name)) found.set(name, [`${above[0]} ${row}`]);
            else if (/^itemCost/.test(name)) found.set(name, [`Item Purchased ${row}`, `${above[0]} ${words}`]);
            else found.set(name, [above[1], tidy(words)]);
        }
        return found;
    }

    it('are the question or section and the words beside each box of the original pages', () => {
        const given = names(process.env.FORMS ? path.join(process.env.FORMS, ID) : directory(ID)), wrong = [];
        // The names are in the words of OSCAR 19. The other edition is compared after its shorter words are put in, longest first.
        const words = read(ID, 'locale/en').messages;
        const shorter = Object.keys(words).filter(key => key.endsWith('.oscar19')).map(key => [words[key], words[key.replace('.oscar19', '')]].map(text => text.replace(/[?:]$/, ''))).sort(([a], [b]) => b.length - a.length);
        const plain = text => text.replace('Meal on', 'Meals on').replace(/\s*[?:]/g, '').toLowerCase();
        for (const edition of EDITIONS) for (const [name, parts] of printed(drawn[edition])) {
            let said = given.get(name).name;
            if (edition === 'carlos') for (const [long, short] of shorter) if (said.includes(long)) { said = said.replace(long, short); }
            if (plain(said) !== plain(parts.join(' '))) wrong.push(`${name}: "${said}" instead of "${parts.join(': ')}"`);
        }
        assert.equal(wrong.length, 0, `${wrong.length} of 118 names are wrong, for example\n${wrong.slice(0, 6).join('\n')}`);
        assert.equal(new Set([...given.values()].map(({name}) => name)).size, given.size, 'no two questions have the same name');
    });

    it('come from form.json in every language', () => {
        for (const language of ['en', 'fr', 'es', 'pl', 'pt-BR']) for (const [id, {label}] of names(directory(ID), language)) assert.equal(label, undefined, `${language} ${id}`);
    });
});

describe('words of the page', () => {
    /** The words of every text with an edition that a visit shows. */
    async function shown(record, language = 'en') {
        const {model} = await open(ID, record), words = read(ID, `locale/${language}`).messages, found = [];
        const walk = node => { if (node.kind === 'text' && node.when && model.value(node.when) === true) found.push(words[node.text.text]); (node.items ?? []).forEach(walk); };
        read(ID, 'layout').pages.forEach(walk);
        return found;
    }
    const OSCAR = ['Health and social service provider visits', 'If YES', 'Have you seen any other Health and Social Service providers in the last months?', 'If YES', 'Visiting Nurse (VON, Para med)', 'Home maker (Home care)',
        'Occupational therapist', 'Social worker', 'Use of hospitals and emergency services', 'Total number of days in the hospital?', 'Total number of days?', 'How many times did you go to Emergency?', 'Total number of days?',
        'Please provide your current employment status by checking all of the options that apply to you.', 'Employed:', 'Self-employed:', 'Unemployed:', 'On Disability:'];

    it('are those of OSCAR 19 at a new visit', async () => {
        assert.deepEqual(await shown({record: {firstRelease: '3.0.0'}}), OSCAR);
        const beside = new Set(drawn.oscar.flatMap(({before: words, after, line = [], above = []}) => [words, after, ...line, ...above]).filter(Boolean).map(text => text.replace(/\s*:$/, ':')));
        for (const words of OSCAR) assert.ok(beside.has(words) || beside.has(words + ':'), words);
    });

    it('are those of the message files in the other languages, at every visit (G27)', async () => {
        for (const language of ['fr', 'es', 'pl', 'pt-BR']) assert.deepEqual(await shown({record: {firstRelease: '3.0.0'}}, language), await shown({saved: {employed: '1'}, record: {firstRelease: null}}, language));
        assert.deepEqual(translatedAnew(ID), []);
        assert.deepEqual([read(ID, 'locale/fr').messages['costQuestionnaire.studyId'], read(ID, 'locale/fr').messages['costQuestionnaire.totalDays.oscar19']], ["ID de l'\u00e9tude", 'Nombre total de jours']);
    });

    it('stay as they were at a visit from before', async () => {
        const saved = await shown({saved: {employed: '1'}, record: {firstRelease: null}});
        assert.equal(saved.length, OSCAR.length);
        const beside = new Set(drawn.carlos.flatMap(({before: words, after, line = [], above = []}) => [words, after, ...line, ...above]).filter(Boolean));
        for (const words of saved) assert.ok(beside.has(words) || beside.has(words + ':'), words);
    });
});

describe('answers', () => {
    it('exclude each other in the six yes or no questions only', async () => {
        const groups = [[6, 7], [10, 11], [30, 31], [34, 35], [37, 38], [42, 43]].map(pairs => pairs.map(index => drawn.oscar[index].name).join());
        assert.deepEqual(behaviour().choices.map(({members}) => members.join()).sort(), groups.sort());
        const made = await form('page3', {employed: true, retired: true, employedFullTime: true, employedPartTime: true, walkinY: true, walkinN: true});
        assert.deepEqual(['employed', 'retired', 'employedFullTime', 'employedPartTime', 'walkinY', 'walkinN'].map(made.isYes), [true, true, true, true, false, true]);
    });

    it('that are numbers take the digits and the point that allAreNumeric took; a whole number takes no decimals, which its column cannot hold', async () => {
        const made = await open(ID);
        // elements of allNumericField
        const numeric = [8, 9, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 23, 25, 26, 28, 29, 32, 33, 36, 39, 40, 41, 44, 46, 48, 50].map(index => drawn.oscar[index].name);
        assert.deepEqual(numeric.sort(), read(ID, 'form').pages.flatMap(({items}) => items).filter(({type}) => type === 'decimal').map(({id}) => id).sort());
        for (const item of numeric) for (const text of ['', '0', '12', '99999', '-2', 'two', '1.5', '1,5']) {
            const there = page('oscar', 'page1', {[item]: text});
            const isAccepted = there.call('onSave()') && !(text === '1.5' && !/Cost/.test(item));
            assert.equal((await typed(made, item, text)).problem === undefined, isAccepted, `${item} "${text}"`);
        }
    });

    it('that are costs of a service are rounded to whole dollars once they are entered, as roundCost did', async () => {
        for (const text of ['0', '0.49', '0.5', '12.5', '99.99', '120', '9999.4', '9999.5', '12000.7']) for (const [item, index] of [['paidServiceCost1', 23], ['paidServiceCost2', 26], ['paidServiceCost3', 29]]) {
            const made = await form('page1', {[item]: text});
            for (const edition of EDITIONS) {
                const there = page(edition, 'page1', {[item]: text});
                there.call(`roundCost('${index}')`);
                assert.equal(made.text(item), String(there.text(item)), `${edition} ${item} ${text}`);
            }
        }
        // The cost of an item bought keeps its cents, and a blank cost stays blank. The original wrote 0.
        const made = await form('page2', {itemCost1: '19.99', paidServiceCost1: '5'});
        await made.type('paidServiceCost1', '');
        assert.deepEqual([made.text('itemCost1'), made.text('paidServiceCost1') ?? ''], ['19.99', '']);
    });
});

describe('costs above 9999', () => {
    it('stop at Next of page 1 with the words of the original, and nowhere else', async () => {
        for (const item of ['paidServiceCost1', 'paidServiceCost2', 'paidServiceCost3']) for (const text of ['', '0', '9999', '10000', '12000']) {
            const given = {...ANSWERED, ...visits(10), [item]: text};
            const made = await form('page1', given);
            const stops = made.findings(['leavePage', 'nextPage']).filter(({severity}) => severity === 'error').map(({id}) => behaviour().checks.find(check => check.id === id).message);
            for (const edition of EDITIONS) {
                const there = page(edition, 'page1', given);
                there.call('goToPage2()');
                assert.deepEqual([stops, stops.length ? 'page1' : 'page2'], [there.said.alerted, there.shown()[0]], `${edition} ${item} ${text}`);
                assert.equal(there.call('onSave()'), true);
            }
            assert.deepEqual(made.findings(['save', 'complete']).filter(({severity}) => severity === 'error'), []);
            assert.deepEqual(made.findings(['leavePage']), []);
        }
        assert.deepEqual([...new Set(behaviour().checks.filter(({severity}) => severity === 'error').map(({message}) => message))], [RANGE]);
    });
});

describe('missing answers', () => {
    it('of page 1 are two ticks and eight of the ten visit numbers; other boxes do not count', async () => {
        const other = {other: '1', paidService1: 'FAKE cleaning', paidServiceHour1: '3', paidServiceCost1: '60'};
        for (const given of [{}, ANSWERED, {...ANSWERED, ...visits(7)}, {...ANSWERED, ...visits(8)}, {...ANSWERED, ...visits(10)}, {seenDoctorY: true, ...visits(8)}, {...ANSWERED, ...visits(6), ...other}, {...ANSWERED, ...visits(8), ...other}]) {
            const here = asked(await form('page1', given), ['leavePage', 'nextPage']).filter(id => id === 'page-1-complete');
            for (const edition of EDITIONS) {
                const there = page(edition, 'page1', given);
                there.call('goToPage2()');
                assert.equal(here.length, Math.min(1, there.said.asked.length), `${edition} ${Object.keys(given)}`);
                assert.ok(there.said.asked.every(words => words === INCOMPLETE));
            }
        }
    });

    it('of page 2 are four ticks', async () => {
        for (const given of [{}, HOSPITAL, {...HOSPITAL, walkinN: false}, {plannedHospN: true}, {...HOSPITAL, plannedHospN: false, plannedHospY: true}]) {
            const here = asked(await form('page2', given), ['leavePage', 'nextPage']).filter(id => id === 'page-2-complete');
            for (const edition of EDITIONS) {
                const there = page(edition, 'page2', given);
                there.call('goToPage3()');
                assert.equal(here.length, there.said.asked.length, `${edition} ${Object.keys(given)}`);
            }
        }
    });

    it('are not asked for when going back', async () => {
        for (const [shown, back] of [['page2', 'backToPage1()'], ['page3', 'backToPage2()']]) {
            assert.deepEqual((await form(shown, {paidServiceCost1: '12000'})).findings(['leavePage']), []);
            for (const edition of EDITIONS) {
                const there = page(edition, shown, {paidServiceCost1: '12000'});
                there.call(back);
                assert.deepEqual([there.said.asked, there.said.alerted, there.shown().length], [[], [], 1]);
            }
        }
    });

    it('are asked for at Save and Exit on page 3 only while it is shown, else on all three', async () => {
        const planned = {...FULL, plannedHospN: false, plannedHospY: true};
        for (const shown of ['page1', 'page2', 'page3']) for (const given of [{}, {employed: true}, planned, {...planned, employed: false}, {...planned, walkinN: false}, {...planned, seenDoctorY: false}]) {
            const here = asked(await form(shown, given), ['save', 'complete']);
            for (const edition of EDITIONS) {
                const there = page(edition, shown, given, {isOpened: shown === 'page1'});
                there.call('checkBeforeSave()');
                assert.equal(here.length > 0, there.said.asked.length > 0, `${edition} ${shown} ${Object.keys(given)}: ${here}`);
            }
        }
    });

    it('count the answer No to the planned stay at Save and Exit as at Next; the original left it out there', async () => {
        assert.deepEqual(asked(await form('page2', FULL), ['save', 'complete']), []);
        const there = page('oscar', 'page2', FULL);
        there.call('checkBeforeSave()');
        assert.deepEqual(there.said.asked, [INCOMPLETE]);
        there.call('goToPage3()');
        assert.deepEqual(there.said.asked, []);
        assert.deepEqual([30, 31].map(index => drawn.oscar[index].name), ['plannedHospN', 'plannedHospY']);
    });
});

describe('page', () => {
    it('asks before both ways to save, in the words of the original, and prints the page that is shown', () => {
        const words = read(ID, 'locale/en').messages, {confirmSave} = behaviour().lifecycle;
        const there = page('oscar', 'page1');
        for (const [submission, name] of [['save', 'onSave()'], ['saveExit', 'onSaveExit()']]) {
            there.call(name);
            assert.deepEqual(there.said.asked, [words[confirmSave[submission].text]]);
        }
        assert.equal(read(ID, 'layout').sheet.print.pages, 'current');
    });
});
