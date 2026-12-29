/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * 2 minute walk test against form2minwalk.jsp of OSCAR 19 and of original CARLOS.
 *
 *   node --test tests/2minwalk.test.js          FORMS=<directory> tests other packages
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const {before, describe, it} = require('node:test');
const {names} = require('./original-page.cjs');
const {asked, pair} = require('./study-form.cjs');
const {begin, directory, open, read} = require('./visits-form.cjs');

const ID = '2minwalk';
const EDITIONS = ['oscar', 'carlos'];
const {drawn, draw, page, form} = pair(ID, 'form2minwalk.jsp', {});
const behaviour = () => read(ID, 'behaviour');
const [INCOMPLETE, FORMAT] = ['You have not filled in all the question(s). Are you sure you want to continue?', 'The input distance must be in ####.# format'];
const TICKS = {Q1tried: true, Q3Unable: true};
/** What stops a save, in the words of the package. */
const stopped = made => made.model.findings(['save', 'complete'], {submission: 'save'}).filter(({severity}) => severity === 'error').map(({message}) => message);

before(draw);

describe('names', () => {
    it('are the part of the test and the words beside each box of OSCAR 19', () => {
        const given = names(process.env.FORMS ? path.join(process.env.FORMS, ID) : directory(ID)), wrong = [];
        for (const {name, type, index, before: words, after} of drawn.oscar) {
            if (!['text', 'checkbox'].includes(type)) continue;
            const part = index === 6 ? '2 Minute Walk' : index < 13 ? 'Balance' : index < 16 ? 'Measured Walk (May use walking aids)' : 'Chair Stands';
            const expected = `${part} ${type === 'checkbox' ? after : words}${index === 6 ? ' ' + after : ''}`;
            const {name: said, label = {}} = given.get(name);
            if (said !== expected) wrong.push(`${name}: "${said}" instead of "${expected}"`);
        }
        assert.deepEqual(wrong, []);
        assert.equal(new Set([...given.values()].map(({name}) => name)).size, given.size);
    });

    it('of the comments differ in every language', () => {
        for (const language of ['en', 'fr', 'es', 'pl', 'pt-BR']) {
            const given = names(directory(ID), language);
            assert.equal(new Set(['Q1Cmt', 'Q2Cmt', 'Q3Cmt'].map(id => given.get(id).label ?? given.get(id).name)).size, 3, language);
        }
    });
});

describe('distance', () => {
    it('is saved only in the format of the original, with its words', async () => {
        for (const text of ['', '1.0', '12.3', '120.5', '9999.9', '0.0', '120', '120.', '.5', '120.55', '12345.6', '-5.0', '1.2.3', '12,5', '12.x', 'a1.2', ' 12.3', '12.3 m', '1e.5', '..1', '1..1']) {
            const made = await form('page1', {distance: text, ...TICKS, Q1Cmt: 'FAKE', Q2time1: '4', Q2time2: '5'});
            const here = stopped(made);
            for (const edition of EDITIONS) {
                const there = page(edition, 'page1', {distance: text, ...TICKS, Q1Cmt: 'FAKE', Q2time1: '4', Q2time2: '5'});
                there.call('checkBeforeSave()');
                // Original CARLOS refused the same texts with other words.
                if (edition === 'oscar') assert.deepEqual(here, there.said.alerted, `"${text}"`);
                assert.equal(here.length, there.said.alerted.length, `${edition} "${text}"`);
            }
        }
    });

    it('of an old visit in another format does not keep the visit from being saved until it is changed', async () => {
        const made = await open(ID, {saved: {distance: '120', Q1Cmt: 'FAKE'}});
        assert.deepEqual(stopped(made), []);
        await made.type('Q1Cmt', 'FAKE more');
        assert.deepEqual(stopped(made), []);
        await made.type('distance', '130');
        assert.deepEqual(stopped(made), [FORMAT]);
    });
});

describe('missing answers', () => {
    it('are fewer than two ticks or fewer than three texts, whichever they are, at Save and at Save and Exit', async () => {
        assert.deepEqual(behaviour().lifecycle.completeOn, ['save', 'saveExit']);
        for (const given of [{}, {Q1tried: true, Q2time1: '4', Q2time2: '5'}, {...TICKS}, {...TICKS, Q2time1: '4'}, {...TICKS, Q1Cmt: 'FAKE', Q2time1: '4'}, {...TICKS, Q2Cmt: 'FAKE', Q3Cmt: 'FAKE'}, {Q1Cmt: 'FAKE', Q2Cmt: 'FAKE', Q3Cmt: 'FAKE'},
            {...TICKS, Q1Cmt: 'a', Q2time1: '4', Q2time2: '5', Q2Cmt: 'b', Q3Cmt: 'c'}]) {
            const all = {distance: '120.5', ...given};
            const here = asked(await form('page1', all), ['save', 'complete']);
            for (const edition of EDITIONS) {
                const there = page(edition, 'page1', all);
                there.call('checkBeforeSave()');
                assert.equal(here.length, Math.min(1, there.said.asked.length), `${edition} ${Object.keys(given)}`);
                assert.ok(there.said.asked.every(words => words === INCOMPLETE));
            }
        }
        assert.deepEqual(behaviour().checks.map(({message}) => message).sort(), [FORMAT, INCOMPLETE].sort());
    });
});

describe('page', () => {
    it('shows the number in the study beside the buttons, or N/A, and keeps the number of a saved visit', async () => {
        const {actions, pages, controls} = read(ID, 'layout');
        const {items} = actions.items.at(-1);
        for (const [language, words] of [['en', 'Study ID'], ['fr', "ID de l'\u00e9tude"]]) {
            const {messages} = read(ID, `locale/${language}`);
            assert.equal(items.map(node => node.kind === 'value' ? `<${node.value.item}>` : node.kind === 'text' ? messages[node.text.text] : node).join(''), `${words}: <studyID>`);
        }
        assert.deepEqual([pages[0].items.at(-1), controls.studyID.control], [{kind: 'field', item: 'studyID'}, 'hidden']);
        assert.equal((await begin(ID)).text('studyID'), 'N/A');
        const [{value}] = behaviour().prefill;
        for (const [rows, shown] of [[[{id: '123'}], '123'], [[], 'N/A']]) {
            const {model} = await open(ID, {results: {study: {state: 'ok', rows, message: null}}, types: {results: {study: {id: 'text'}}}});
            assert.equal(model.value(value, {}), shown);
        }
        assert.equal((await open(ID, {saved: {studyID: '123'}})).text('studyID'), '123');
        assert.equal(read(ID, 'storage').fields.studyID.column, 'studyID');
        assert.match(drawn.oscar.find(({type}) => type === 'submit').line.join(), /Study ID:/);
    });

    it('takes one answer to the balance and one to the chair stands', async () => {
        const groups = [[7, 11], [16, 20]].map(([from, to]) => drawn.oscar.slice(from, to + 1).map(({name}) => name).join());
        assert.deepEqual(behaviour().choices.map(({members}) => members.join()).sort(), groups.sort());
    });

    it('says when a text is longer than its column, instead of cutting it', async () => {
        const made = await form('page1', {Q1Cmt: 'F'.repeat(255), Q3Cmt: 'F'.repeat(256)});
        assert.deepEqual(made.model.findings(['save']).filter(({kind}) => kind === 'length').map(({params, cells}) => [cells[0].id, params.limit]), [['Q3Cmt', 255]]);
    });

    it('asks before both ways to save, in the words of the original', () => {
        const words = read(ID, 'locale/en').messages, {confirmSave} = behaviour().lifecycle;
        const there = page('oscar', 'page1');
        for (const [submission, name] of [['save', 'onSave()'], ['saveExit', 'onSaveExit()']]) {
            there.call(name);
            assert.deepEqual(there.said.asked, [words[confirmSave[submission].text]]);
        }
    });

    it('has the same rules for the visits of other editions', () => {
        for (const alternate of ['unmarked']) {
            const {confirmSave, ...lifecycle} = read(ID, `alternates/${alternate}/behaviour`).lifecycle;
            assert.deepEqual([read(ID, `alternates/${alternate}/behaviour`).checks, lifecycle, Object.keys(confirmSave)], [behaviour().checks, {completeOn: ['save', 'saveExit']}, ['save', 'saveExit']]);
            assert.deepEqual(read(ID, `alternates/${alternate}/behaviour`).dependencies, behaviour().dependencies);
            assert.deepEqual(read(ID, `alternates/${alternate}/layout`).actions, read(ID, 'layout').actions);
        }
    });
});
