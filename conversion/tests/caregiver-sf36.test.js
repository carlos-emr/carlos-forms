/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/* caregiver-sf36 against formSF36caregiver.jsp: node --test tests/caregiver-sf36.test.js */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {elements, enter, exclusive, messages, names, opened, page, read, save, shared, shows} = require('./scores-page.cjs');

const ID = 'caregiver-sf36';
const FILE = 'formSF36caregiver.jsp';

describe('ticks', () => {
    exclusive(ID, FILE);
    it('for "prefer not to answer" and for an answer can both be given, as in the original', async () => {
        const [old, form] = [page(FILE), await opened(ID)];
        for (const name of ['Q12aNotAns', 'Q12aSome']) { old.type(name, true); await enter(form, name, true); }
        assert.deepEqual([old.press('Save').goesOn, form.isYes('Q12aNotAns'), form.isYes('Q12aSome'), save(form, 1, 'save')], [true, true, true, [[], []]]);
    });
    it('"limited a lot" for bathing has its column; the box of the original had another name and was never stored', () => {
        for (const edition of ['oscar', 'carlos']) assert.deepEqual(elements(FILE, edition).filter(({name}) => /^Q3j\w*Lot$/.test(name)).map(({name}) => name), ['Q3jesLot']);
        assert.ok(names(ID).Q3jYesLot);
    });
    it('"limited a lot" for bathing is ticked again after saving (COR-97)', async () => {
        const form = await opened(ID);
        await enter(form, 'Q3jYesLot', true);
        assert.deepEqual([form.isYes('Q3jYesLot'), save(form, 2, 'save')], [true, [[], []]]);
        assert.equal(read(ID, 'storage').fields.Q3jYesLot.column, 'Q3jYesLot');
        const again = await opened(ID, {saved: {Q3jYesLot: 'true'}});
        assert.deepEqual([again.isYes('Q3jYesLot'), again.isYes('Q3jNo')], [true, false]);
    });
});

describe('words', () => {
    it('name the box "prefer not to answer" by its own caption in every language', () => {
        const label = read(ID, 'layout').controls.Q12aNotAns.label;
        assert.ok(names(ID).Q12aNotAns.endsWith('please check this box:'));
        for (const language of ['en', 'fr', 'es', 'pl', 'pt-BR']) {
            const words = messages(ID, language), own = typeof label === 'string' ? label : words[label.text];
            assert.match(own, /:$/);
            if (words['sf36.q12a']) assert.ok(!own.includes(words['sf36.q12a']), language);
        }
        assert.equal(new Set(Object.values(names(ID))).size, Object.keys(names(ID)).length, 'no two questions have the same name');
    });
    it('of a new visit say "how well you are able", as OSCAR 19 does', () => assert.match(shows(ID), /how you feel and how well you are able to do/));
    it('have COR-98 everywhere, and no other change of spelling', () => {
        const all = JSON.stringify([names(ID), messages(ID), shows(ID), shows(ID, 'en', false)]);
        for (const wrong of ['Some the', 'Some what', 'problmes', 'one blocks', 'A litte']) assert.ok(!all.includes(wrong), wrong);
        const own = Object.values(names(ID));
        for (const id of [...'abcdefghi'].map(part => `Q9${part}Some`).concat('Q10Some')) assert.match(names(ID)[id], /Some of the Time$/, id);
        assert.ok(names(ID).Q12aSome.endsWith('Somewhat') && own.some(name => name.includes('Walking one block')) && own.some(name => name.includes('any of the following problems')));
    });
    it('of question 5 are about emotional problems, for a new visit and for one from before', () => {
        for (const isNew of [true, false]) {
            const all = shows(ID, 'en', isNew), begin = all.indexOf('as a result of any emotional problems');
            const heading = all.slice(all.lastIndexOf('following problems', begin), all.indexOf('?', begin));
            assert.ok(begin > 0 && heading.length < 200 && !/physical health|unknown/i.test(heading), heading);
            assert.equal(all.split('as a result of any emotional problems').length, 2);
        }
    });
    it('print the open page only', () => assert.equal(read(ID, 'layout').sheet.print.pages, 'current'));
    it('have the links to the other pages in every language; the original had them in English only', () => {
        const labels = [];
        const look = node => { if (['nextPage', 'previousPage'].includes(node?.command)) labels.push([node.command, node.label]); node?.items?.forEach?.(look); };
        read(ID, 'layout').pages.forEach(look);
        assert.equal(labels.length, 10);
        const wanted = {en: ['Next Page >>', '<< Previous Page'], fr: ['Page suivante >>', '<< Page pr\u00e9c\u00e9dente'], es: ['P\u00e1gina siguiente >>', '<< P\u00e1gina anterior'],
            pl: ['Nast\u0119pna strona >>', '<< Poprzednia strona'], 'pt-BR': ['Pr\u00f3xima p\u00e1gina >>', '<< P\u00e1gina anterior']};
        for (const [language, [next, previous]] of Object.entries(wanted))
            for (const [command, label] of labels) assert.equal(messages(ID, language)[label.text], command === 'nextPage' ? next : previous, language);
    });
});

shared(ID, FILE, {last: 6, rounds: 15, values: (name, type, pick, given, isFull) => {
    if (type !== 'checkbox') return pick(4) ? undefined : 'FAKE comment';
    const question = /^Q\d+[a-z]?(?=[A-Z])/.exec(name)?.[0] ?? name;
    if (name === 'Q3jesLot' || isFull && name === 'Q12aNotAns' || [...given].some(other => !other.endsWith('Cmt') && (/^Q\d+[a-z]?(?=[A-Z])/.exec(other)?.[0] ?? other) === question)) return undefined;
    return pick(3) > 0 || undefined;
}});
