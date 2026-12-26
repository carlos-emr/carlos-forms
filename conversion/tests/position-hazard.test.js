/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Position hazard communication form against formPositionHazard.jsp of OSCAR 19 and of original CARLOS.
 *
 *   node --test tests/position-hazard.test.js          FORMS=<directory> tests other packages
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const {before, describe, it} = require('node:test');
const {names, resources} = require('./original-page.cjs');
const {ROOTS, pair} = require('./study-form.cjs');
const {LOCAL, directory, open, originalScript, read} = require('./visits-form.cjs');

const ID = 'position-hazard', FILE = 'formPositionHazard.jsp';
const {drawn, draw, form} = pair(ID, FILE, {});
const behaviour = () => read(ID, 'behaviour');
const plain = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

before(draw);

describe('names', () => {
    it('contain the words before each box of the original pages, and who is meant', () => {
        const given = names(process.env.FORMS ? path.join(process.env.FORMS, ID) : directory(ID)), wrong = [];
        for (const edition of ['oscar', 'carlos']) for (const {name, type, index, before: words} of drawn[edition]) {
            if (!name || !['text', 'textarea', 'checkbox'].includes(type)) continue;
            const said = given.get(name).name;
            // The box of the legend stands inside "O =Other( )".
            const expected = name === 'OtherCode' ? 'O = Other' : words;
            const who = /^supervisor/.test(name) ? 'Chair/Supervisor' : ['staffName', 'staffPosition', 'staffDept', 'staffPhone', 'staffEmail'].includes(name) ? 'Staff' : name === 'Nanotechnology' ? 'Nanotechnology' : '';
            if (!plain(said).includes(plain(expected)) || !plain(said).startsWith(plain(who))) wrong.push(`${edition} ${name} (${index}): "${said}" instead of "${who} ${expected}"`);
        }
        assert.deepEqual(wrong, []);
        assert.equal(new Set([...given.values()].map(({name}) => name)).size, given.size, 'no two questions have the same name');
    });
});

describe('page', () => {
    it('asks before Save and Exit only, in the words of the original', () => {
        const words = read(ID, 'locale/en').messages, {confirmSave} = behaviour().lifecycle;
        assert.deepEqual(Object.keys(confirmSave), ['saveExit']);
        for (const edition of ['oscar', 'carlos']) {
            const asked = [], source = originalScript(FILE, ['onSave', 'onSaveExit'], ROOTS[edition]).replace(/<fmt:message key=["'](.+?)["']\/>/g, (_, key) => resources(LOCAL.originalPages[ROOTS[edition]]).get(key));
            const run = name => new Function('temp', 'document', 'confirm', `${source}; return ${name}();`)('', {forms: [{submit: {}}]}, message => { asked.push(message); return true; });
            assert.equal(run('onSave'), true);
            assert.deepEqual(asked, []);
            assert.equal(run('onSaveExit'), true);
            assert.deepEqual(asked, [words[confirmSave.saveExit.text]], edition);
        }
    });

    it('checks nothing, because the original checked nothing, and says when a text does not fit its box or column', async () => {
        assert.deepEqual([behaviour().checks, behaviour().choices, behaviour().calculations], [undefined, undefined, undefined]);
        const questions = new Map(read(ID, 'form').pages.flatMap(({items}) => items).map(question => [question.id, question]));
        for (const {name, type, length} of drawn.oscar) if (type === 'text' && length) assert.equal(questions.get(name).maxLength, length, name);
        const made = await form('page1', {Lead: 'HD', staffName: 'F'.repeat(501), staffDept: 'F'.repeat(500), Asbestos: 'O'});
        assert.deepEqual(made.model.findings(['save']).map(({kind, cells, params}) => [kind, cells[0].id, params.limit]), [['length', 'staffName', 500], ['length', 'Lead', 1]]);
    });

    it('names the patient of the chart and the assessed person on the additional page', async () => {
        const {header} = read(ID, 'reports').reports.print.continuation;
        const {model} = await open(ID, {facts: {'patient.firstName': 'FAKE-FIRST', 'patient.lastName': 'FAKE-LAST'}, saved: {staffName: 'FAKE STAFF'}});
        assert.deepEqual(header.map(({label, value}) => [label, model.value(value, {})]), [['Patient', 'FAKE-LAST, FAKE-FIRST'], ['Staff name', 'FAKE STAFF']]);
    });

    it('starts empty, and Print Pdf prints what is on the page without saving it', async () => {
        assert.deepEqual((await open(ID)).changes(), {});
        assert.equal(behaviour().prefill, undefined);
        const {commands} = behaviour(), {items} = read(ID, 'layout').actions;
        const print = items.find(({label}) => label === 'Print Pdf').command;
        assert.deepEqual(commands[print].steps, [{do: 'print', report: 'print', save: 'never'}]);
        const printed = JSON.stringify(read(ID, 'reports').reports.print);
        for (const [id, {type}] of names(directory(ID))) assert.ok(printed.includes(`{"item":"${id}"}`), `${id} (${type}) is on the paper`);
    });
});
