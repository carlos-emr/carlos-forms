/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Falls history against formfalls.jsp of OSCAR 19 and of original CARLOS.
 *
 *   node --test tests/falls-history.test.js          FORMS=<directory> tests other packages
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const {before, describe, it} = require('node:test');
const {names} = require('./original-page.cjs');
const {asked, pair} = require('./study-form.cjs');
const {begin, directory, open, read} = require('./visits-form.cjs');

const ID = 'falls-history';
const EDITIONS = ['oscar', 'carlos'];
const {drawn, draw, page, form} = pair(ID, 'formfalls.jsp', {});
const behaviour = () => read(ID, 'behaviour');
const INCOMPLETE = 'You have not filled in all the question(s). Are you sure you want to continue?';
/** choiceFormat of the original: ranges of elements of which only one may be ticked. */
const GROUPS = [[6, 8], [9, 10], [11, 12], [13, 14], [15, 16]];
const group = ([from, to]) => drawn.oscar.slice(from, to + 1).map(({name}) => name);

before(draw);

describe('names', () => {
    it('are the question and the answer beside each tick of the original pages', () => {
        const given = names(process.env.FORMS ? path.join(process.env.FORMS, ID) : directory(ID)), wrong = [];
        const plain = text => text.replace(/\s+/g, ' ').trim();
        for (const edition of EDITIONS) for (const [index, pairs] of GROUPS.entries()) for (const {name, after} of drawn[edition].slice(pairs[0], pairs[1] + 1)) {
            const question = drawn[edition][pairs[0]].above.find(text => text.startsWith(`${index + 1}.`));
            const expected = plain(`${question} ${after}`);
            if (plain(given.get(name).name) !== expected) wrong.push(`${edition} ${name}: "${given.get(name).name}" instead of "${expected}"`);
        }
        assert.deepEqual(wrong, []);
        assert.equal(new Set([...given.values()].map(({name}) => name)).size, given.size);
    });
});

describe('answers', () => {
    it('exclude each other in exactly the questions of the original', async () => {
        assert.deepEqual(behaviour().choices.map(({members}) => members.join()).sort(), GROUPS.map(pairs => group(pairs).join()).sort());
        for (const pairs of GROUPS) {
            const [first, second] = group(pairs), made = await form('page1', {[first]: true, [second]: true});
            assert.deepEqual([first, second].map(made.isYes), [false, true]);
            const there = page('oscar', 'page1', {[first]: true, [second]: true});
            assert.equal(there.call('onSave()'), false);
            assert.deepEqual(there.said.alerted, ['Please select one item only for each question']);
        }
    });
});

describe('page', () => {
    it('asks for missing answers at Save and Exit below two ticks, and never at Save', async () => {
        const all = GROUPS.map(pairs => group(pairs)[0]);
        for (let count = 0; count <= all.length; count++) for (const names of [all.slice(0, count), all.slice(all.length - count)]) {
            const given = Object.fromEntries(names.map(name => [name, true]));
            const made = await form('page1', given), here = asked(made, ['save', 'complete']);
            for (const edition of EDITIONS) {
                const there = page(edition, 'page1', given);
                there.call('checkBeforeSave()');
                assert.equal(here.length, there.said.asked.length, `${edition} ${names}`);
                assert.ok(there.said.asked.every(words => words === INCOMPLETE));
            }
            assert.deepEqual(asked(made, ['save']), []);
        }
        assert.deepEqual(behaviour().checks.map(({message, on}) => [message, on]), [[INCOMPLETE, ['complete']]]);
        assert.equal(behaviour().lifecycle.completeOn, undefined, 'Save and Exit alone is complete');
    });

    it('asks before both ways to save, in the words of the original', () => {
        const words = read(ID, 'locale/en').messages, {confirmSave} = behaviour().lifecycle;
        const there = page('oscar', 'page1');
        for (const [submission, name] of [['save', 'onSave()'], ['saveExit', 'onSaveExit()']]) {
            there.call(name);
            assert.deepEqual(there.said.asked, [words[confirmSave[submission].text]]);
        }
    });

    it('shows the number in the study beside the buttons, or N/A, and keeps the number of a saved visit', async () => {
        const {items} = read(ID, 'layout').actions.items.at(-1), words = read(ID, 'locale/en').messages;
        assert.equal(items.map(node => typeof node === 'string' ? node : node.kind === 'value' ? `<${node.value.item}>` : words[node.text.text]).join(''), 'Study ID: <studyID>');
        assert.match(drawn.oscar.find(({type}) => type === 'submit').line.join(), /Study ID:/);
        assert.equal((await begin(ID)).text('studyID'), 'N/A');
        const {value} = behaviour().prefill.find(({item}) => item === 'studyID');
        const {model} = await open(ID, {results: {study: {state: 'ok', rows: [{id: '123'}], message: null}}, types: {results: {study: {id: 'text'}}}});
        assert.equal(model.value(value, {}), '123');
        assert.equal((await open(ID, {saved: {studyID: '123'}})).text('studyID'), '123');
    });
});
