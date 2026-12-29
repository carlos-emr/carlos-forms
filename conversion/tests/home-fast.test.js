/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * HOME FAST against formhomefalls.jsp of OSCAR 19 and of original CARLOS, for new visits and for visits of unknown origin (alternates/unmarked).
 *
 *   node --test tests/home-fast.test.js          FORMS=<directory> tests other packages
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const {before, describe, it} = require('node:test');
const {names, resources} = require('./original-page.cjs');
const {asked, pair} = require('./study-form.cjs');
const {LOCAL, directory, open, read} = require('./visits-form.cjs');

const ID = 'home-fast';
const EDITIONS = ['oscar', 'carlos'];
const LANGUAGES = ['en', 'fr', 'es', 'pl', 'pt-BR'];
const {drawn, draw, page, form} = pair(ID, 'formhomefalls.jsp', {page1: 'page-1', page2: 'page-2', page3: 'page-3', page4: 'page-4', page5: 'page-5'});
const behaviour = () => read(ID, 'behaviour');
const FIRST = {page1: 1, page2: 5, page3: 10, page4: 16, page5: 21, end: 26};
/** An answer to each of the items from..to. */
const items = (from, to, answer = 'Y') => Object.fromEntries(Array.from({length: to - from + 1}, (_, index) => [drawn.oscar.find(({name}) => new RegExp(`^[a-z]+${from + index}${answer}$`).test(name ?? '')).name, true]));
const onPage = shown => items(FIRST[shown], Object.values(FIRST)[Object.keys(FIRST).indexOf(shown) + 1] - 1);
const without = (answers, name) => Object.fromEntries(Object.entries(answers).filter(([key]) => key !== name));

before(draw);

describe('names', () => {
    it('are the question and the answer beside each tick of OSCAR 19', () => {
        const given = names(process.env.FORMS ? path.join(process.env.FORMS, ID) : directory(ID));
        const clean = text => text.replace(/\/ /g, '/').replace('easiliy', 'easily').replace(/[\s:]+/g, ' ').trim().toLowerCase();
        const wrong = [];
        const ticks = drawn.oscar.filter(({type}) => type === 'checkbox');
        for (const {name, line, after} of ticks) {
            const {above} = ticks.find(tick => tick.name === name.replace(/(Y|NA|N)$/, 'Y'));
            const said = given.get(name).name, answer = {Y: 'Yes', N: 'No', NA: 'N/A'}[/(Y|NA|N)$/.exec(name)[1]];
            const question = clean(said).slice(0, -answer.length - 1);
            const beside = [after, ...line, ...above].map(clean);
            if (!said.endsWith(' ' + answer) || !beside.some(text => text.includes(question)) || !beside.some(text => text.startsWith(clean(answer)))) wrong.push(`${name}: ${said}`);
        }
        assert.deepEqual(wrong, []);
        assert.equal(new Set([...given.values()].map(({name}) => name)).size, given.size);
    });
});

describe('scoring instructions', () => {
    const OLD = 'in addition to other rooms, the kitchen, bathroom and laundry have non-slip';
    /** Words of a key that are shown at this visit. */
    async function shown(record, language) {
        const {model} = await open(ID, record), words = {...read(ID, 'locale/en').messages, ...read(ID, `locale/${language}`).messages}, found = [];
        const walk = node => { if (node.kind === 'text' && /homeFalls\.d[13](\.|$)/.test(node.text.text) && (!node.when || model.value(node.when) === true)) found.push(words[node.text.text]); (node.items ?? []).forEach(walk); };
        read(ID, 'layout').pages.forEach(walk);
        return found;
    }
    it('of items 1 and 3 are corrected at a new visit, in every language (COR-65)', async () => {
        for (const language of LANGUAGES) {
            const [first, third, ...more] = await shown({record: {firstRelease: '3.0.0'}}, language);
            assert.deepEqual(more, []);
            // Only the English words were wrong. The other languages never had the mistake and keep the words of the message files.
            if (language !== 'en') {
                for (const words of [first, third]) assert.ok([...resources(LOCAL.originalPages[0], language.replace('-', '_')).values()].includes(words), `${language}: ${words}`);
                continue;
            }
            assert.ok(first.startsWith('No cords or clutter (e.g. boxes'));
            assert.equal(third, "Score 'no' if lino or tiles are in the kitchen, bathroom or laundry, in addition to any polished floors or tiled/lino surfaces elsewhere. Can only score 'yes' if, in addition to other rooms, the kitchen, bathroom and laundry have non slip or slip resistant floor surfaces.");
        }
    });
    it('stay as they were for a visit from before and for a visit of unknown origin', async () => {
        const original = resources(LOCAL.originalPages[0]);
        for (const record of [{saved: {floor3N: '1'}, record: {firstRelease: null}}, {saved: {floor3N: '1'}, record: {firstRelease: '2.0.0'}}]) {
            const [first, third, ...more] = await shown(record, 'en');
            assert.deepEqual([more.length, first.startsWith('No cords of clutter'), third.includes(OLD)], [0, true, true]);
            assert.ok([...original.values()].includes(third) && [...original.values()].includes(first), 'the words of the original page');
        }
        const layout = JSON.stringify(read(ID, 'alternates/unmarked/layout'));
        assert.deepEqual([layout.includes('"homeFalls.d1"'), layout.includes('"homeFalls.d3"'), layout.includes('.corrected')], [true, true, false]);
        assert.equal(JSON.parse(layout).sheet.print.pages, 'current');
    });
});

describe('missing answers', () => {
    it('are asked for at Next with the number of questions of each page', async () => {
        for (const [shown, next] of [['page1', 'goToPage2()'], ['page2', 'goToPage3()'], ['page3', 'goToPage4()'], ['page4', 'goToPage5()']]) {
            const all = onPage(shown), keys = Object.keys(all);
            for (const given of [{}, {[keys[0]]: true}, without(all, keys[0]), without(all, keys.at(-1)), all]) {
                const here = asked(await form(shown, given), ['leavePage', 'nextPage']).filter(id => id === shown.replace('page', 'page-') + '-complete');
                assert.equal(here.length, Object.keys(given).length < keys.length ? 1 : 0);
                for (const edition of EDITIONS) {
                    const there = page(edition, shown, given);
                    there.call(next);
                    assert.equal(there.said.asked.length, here.length, `${edition} ${shown} ${Object.keys(given)}`);
                }
            }
        }
    });

    it('are not asked for when going back', async () => {
        for (const [shown, back] of [['page2', 'backToPage1()'], ['page3', 'bTackoPage2()'], ['page4', 'backToPage3()'], ['page5', 'backToPage4()']]) {
            assert.deepEqual(asked(await form(shown), ['leavePage']), []);
            for (const edition of EDITIONS) {
                const there = page(edition, shown);
                there.call(back);
                assert.deepEqual([there.said.asked, there.shown().length], [[], 1]);
            }
        }
    });

    it('are asked for at Save and Exit on page 5 only while it is shown, else on all five', async () => {
        const all = items(1, 25);
        assert.equal(Object.keys(all).length, 25);
        for (const shown of Object.keys(FIRST).slice(0, 5)) for (const given of [{}, items(21, 25), all, items(1, 20), without(all, 'floor1Y'), without(all, 'mobility25Y')]) {
            const here = asked(await form(shown, given), ['save', 'complete']);
            for (const edition of EDITIONS) {
                const there = page(edition, shown, given, {isOpened: shown === 'page1'});
                there.call('checkBeforeSave()');
                assert.equal(there.said.asked.length, here.length, `${edition} ${shown} ${Object.keys(given).length}: ${here}`);
            }
        }
    });

    it('are asked for in the same way at a visit of unknown origin', () => {
        const [now, unknown] = [behaviour(), read(ID, 'alternates/unmarked/behaviour')];
        assert.deepEqual([unknown.checks, unknown.lifecycle, unknown.choices], [now.checks, now.lifecycle, now.choices]);
        for (const {severity, on} of now.checks) assert.deepEqual([severity, on.includes('save'), on.includes('leavePage')], ['confirm', false, false]);
    });
});

describe('page', () => {
    it('takes one answer to each of the 25 questions', async () => {
        assert.equal(behaviour().choices.length, 25);
        const made = await form('page1', {floor4Y: true, floor4N: true, floor4NA: true, floor3Y: true});
        assert.deepEqual(['floor4Y', 'floor4N', 'floor4NA', 'floor3Y'].map(made.isYes), [false, false, true, true]);
        const there = page('oscar', 'page1', {...items(1, 4), floor4N: true});
        there.call('goToPage2()');
        assert.deepEqual([there.said.alerted, there.shown()], [['Please select one item only for each question'], ['page1']]);
    });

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
