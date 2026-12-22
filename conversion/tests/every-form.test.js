/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * What holds for every form, whatever its rules are: node --test tests/every-form.test.js     FORMS="id id" takes only these, BROWSER=1 also opens each form in a browser
 *
 * COR-43 a text keeps every character, COR-89 a text that is longer than its column is not stored and the clinician is told, COR-95 and COR-28 a date question refuses what is no date,
 * keeps the typed text, and does not hold back a save because of a date that was stored before. COR-133 and RCOR-19 a date can be read in its box. COR-125 a tick that is taken away
 * is stored as not ticked.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {browse, load, read, use} = require('./pressed-form.cjs');

const ROOT = path.join(__dirname, '..');
const forms = fs.readdirSync(ROOT, {withFileTypes: true}).filter(folder => folder.isDirectory() && !['build', 'node_modules'].includes(folder.name))
    .flatMap(({name}) => fs.readdirSync(path.join(ROOT, name)).filter(form => fs.existsSync(path.join(ROOT, name, form, 'storage.json'))));
const only = process.env.FORMS?.split(' ');
/** Boxes for a month and a year ("Aug 2026"), which cut a whole date a little, as the original does. */
const MONTHS = /^pg1_obHistDate[1-5]$/;
const SPECIAL = `FAKE "a" 'b' <i>&é%;\\`;

for (const id of forms.filter(form => !only || only.includes(form))) describe(id, () => {
    const {controls} = read(id, 'layout');
    const all = read(id, 'form').pages.flatMap(({items}) => items ?? []).flatMap(item => item.items ? [] : [item]);
    const texts = all.filter(({id: item, type, readOnly}) => ['string', 'text'].includes(type) && !readOnly && controls[item] && !controls[item].number && !controls[item].date
        && !['hidden', 'readout', 'time', 'select'].includes(controls[item].control));
    const results = new Set(read(id, 'behaviour').calculations?.map(({item}) => item));  // what is typed beside them changes them
    const cut = ({maxLength = 1000}, text) => [...text].slice(0, maxLength).join('').trim();

    /** A form with these answers typed at once, as [cell, text] for each box that is open. */
    const typed = async (form, questions, textOf) => {
        const {canonicalAnswer} = await load('controls');
        const pairs = questions.map(question => [form.model.cell(question.id), textOf(question)]).filter(([cell, text]) => text && form.model.gate(cell).enabled && !form.model.gate(cell).locked);
        form.model.edit(pairs.map(([cell, text]) => [cell, canonicalAnswer(cell, text)]));
        return pairs.filter(([cell]) => form.model.gate(cell).enabled && !results.has(cell.id));
    };

    const ticks = all.filter(({type}) => type === 'boolean').map(({id: item}) => [item, read(id, 'storage').fields[item]]).filter(([, field]) => field);
    it('stores a tick that is taken away as not ticked, or without its row where a tick has a row of its own (COR-125)', {skip: !ticks.length || read(id, 'storage').backend === 'continued'}, () => {
        const wrong = ticks.filter(([, field]) => field.cleared !== (field.child ? 'remove' : field.codec === 'flagText' ? field.cleared : 'zero'));
        assert.deepEqual(wrong, []);
    });

    it('keeps every character of a text (COR-43)', {skip: !texts.length}, async () => {
        const form = await use(id), pairs = await typed(form, texts, question => cut(question, SPECIAL)), saved = {};
        for (const [cell, text] of pairs) {
            assert.equal(cell.answer.text, text, cell.id);
            saved[cell.id] = text;
        }
        const again = await use(id, {saved});
        for (const [item, text] of Object.entries(saved)) assert.equal(again.text(item), text, item);
        assert.deepEqual(again.changes(), {}, 'opening changes nothing');
    });

    it('tells about a text that is longer than its column, and does not cut it (COR-89)', async () => {
        const short = texts.filter(({maxLength}) => maxLength && maxLength < 5000), form = await use(id);
        for (const [cell, text] of await typed(form, short, ({maxLength}) => 'x'.repeat(maxLength + 15))) {
            assert.equal(cell.answer.text, text, cell.id);
            assert.ok(form.model.problem(cell), `${cell.id} takes ${text.length} characters`);
        }
    });

    it('has rules whose types fit, as the compiler of the engine demands', async test => {
        const {compile} = await load('expression'), {checks = [], calculations = [], derived = {}} = read(id, 'behaviour');
        const kinds = Object.fromEntries(all.map(({id: item, type}) => [item, ['boolean', 'integer', 'date', 'decimal'].includes(type) ? type : controls[item]?.number ? 'decimal' : 'text']));
        // Only the types of the answers are looked at. A form that takes facts or results into a rule is left to the compiler of the engine.
        const named = JSON.stringify([derived, checks, calculations]).match(/"(fact|result|var|column|parameter|group|savedBefore)":/);
        if (named) return test.skip(`uses ${named[1]}`);
        const none = () => null, scope = {item: item => kinds[item], stored: item => kinds[item], derived: name => derived[name]?.type, fact: none, column: none, parameter: none, result: none, variable: none, isGroup: () => false, inside: none};
        for (const [name, {type, value}] of Object.entries(derived)) compile(value, {scope, expected: type, pointer: `derived ${name}`});
        for (const {id: name, valid} of checks) compile(valid, {scope, expected: 'boolean', pointer: `check ${name}`});
        for (const {item, value} of calculations) compile(value, {scope, pointer: `calculation ${item}`});
    });

    it('refuses what is no date, keeps what was typed (COR-95) and leaves an old date alone (COR-28)', async () => {
        const dates = all.filter(({id: item, type, readOnly}) => type === 'date' && !readOnly && controls[item]?.control !== 'hidden');
        for (const wrong of ['2026/02/30', '31/31/2026', 'unknown', '2026']) {
            const form = await use(id);
            for (const [cell, text] of await typed(form, dates, () => wrong)) {
                assert.equal(cell.answer.text, text, cell.id);
                assert.ok(form.model.problem(cell), `${cell.id} takes ${wrong}`);
            }
        }
        const old = await use(id, {saved: Object.fromEntries(dates.map(({id: item}) => [item, '1066-10-14']))}), other = texts.find(({id: item}) => old.model.gate(old.model.cell(item)).enabled);
        if (!other) return;
        await old.type(other.id, cut(other, 'FAKE'));
        assert.deepEqual(old.model.findings(['save'], {submission: 'save'}).filter(({cells}) => cells.some(cell => dates.some(({id: item}) => item === cell.id))).map(({id: check, cells}) => [check, cells.map(cell => cell.id)]), []);
    });

    const dates = all.filter(({id: item, type}) => (type === 'date' || controls[item]?.date) && controls[item] && !['hidden', 'readout'].includes(controls[item].control) && !MONTHS.test(item));
    it('shows all ten characters of a date (COR-133)', {skip: !process.env.BROWSER || !dates.length}, async () => {
        const {field, close} = await browse(id, {}), cut = [];
        try {
            for (const {id: item} of dates) {
                const [needed, there] = await field(item).evaluate((box, text) => {
                    // A box of a page that is not on show has no size, so its page is shown for the measurement.
                    for (let up = box; up; up = up.parentElement) if (getComputedStyle(up).display === 'none') { up.hidden = false; up.style.setProperty('display', 'block', 'important'); }
                    box.value = text;
                    return [box.scrollWidth, box.clientWidth];
                }, controls[item].date?.order === 'day-first' ? '28/08/2026' : '2026/08/28');
                assert.ok(there > 0, `${item} was measured`);
                if (needed > there) cut.push(`${item} needs ${needed} pixels and has ${there}`);
            }
        } finally {
            await close();
        }
        assert.deepEqual(cut, []);
    });
});

describe('inventory.json', () => {
    const folders = [...new Set(fs.readdirSync(ROOT).filter(folder => fs.existsSync(path.join(ROOT, folder, 'inventory.json'))))];

    it('has every table that a form names, with the same columns and restrictions', () => {
        for (const folder of folders) {
            const sources = new Map(JSON.parse(fs.readFileSync(path.join(ROOT, folder, 'inventory.json'), 'utf8')).sources.map(source => [source.key, source]));
            for (const id of fs.readdirSync(path.join(ROOT, folder)).filter(form => forms.includes(form))) {
                const {source, backend, record, children = {}} = read(id, 'storage'), {access} = read(id, 'registration'), {relations, write, access: site} = sources.get(source);
                assert.deepEqual([relations.record.id, relations.record.patient, relations.record.author], [record.id, record.patient, record.author?.column], id);
                assert.equal(write, backend === 'continued' ? 'frozen' : 'append', id);
                assert.deepEqual(Object.keys(relations).slice(1), Object.keys(children).filter(name => children[name].kind !== 'list'), id);
                for (const [name, {owner, patient, match}] of Object.entries(relations).slice(1)) assert.deepEqual([owner, patient, match], [children[name].owner, children[name].patient, children[name].match], id);
                // A restriction has to hold after the package is gone, too.
                assert.deepEqual([site?.require, site?.denyWhenExcluded, site?.authorOnly], [access?.require?.map(({object}) => object), access?.denyWhenExcluded, access?.authorOnly], id);
                for (const {input} of Object.values(read(id, 'behaviour').operations ?? {})) if (input?.source) assert.ok(sources.has(input.source), `${id} reads ${input.source}`);
            }
        }
    });
});
