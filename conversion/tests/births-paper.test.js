/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Corrections of the paper of the BC birth summary and newborn records: what stands where for an answer. node --test tests/births-paper.test.js     The answers are made up (FAKE).
 */
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {it} = require('node:test');
const {LOCAL, read, use} = require('./pressed-form.cjs');

/** [words or symbol, x, y] of everything that one sheet prints for these answers */
async function drawn(id, sheet, saved) {
    const {model} = await use(id, {saved});
    return Object.values(read(id, 'reports').reports)[0].sheets.find(entry => entry.id === sheet).marks.filter(({when}) => !when || model.holds(when, {}))
        .map(({symbol, value, text, x, y}) => [symbol ?? text ?? (value && model.value(value, {})), x, y]).filter(([words]) => words);
}
const only = (marks, words) => marks.filter(([said]) => String(said).startsWith(words)).map(([, x, y]) => [x, y]);

it('the second indication stands behind its caption, the number inserted on its line (COR-49, COR-119)', async () => {
    const marks = await drawn('bc-birth-sum-2008', 'page1', {labOther2: 'FAKE X', labIndication2: 'FAKE postdates', labNumInserted: '2'});
    assert.deepEqual([only(marks, 'FAKE X'), only(marks, 'FAKE postdates'), only(marks, '2')], [[[355, 160]], [[455, 160]], [[306, 160]]]);
    const {x, width} = Object.values(read('bc-birth-sum-2008', 'reports').reports)[0].sheets[0].marks.find(({value}) => value?.item === 'labOther2');
    assert.ok(x + width <= 382, 'and ends before "Primary Indication:"');
});

it('every Yes and No of section 7 has its own column (COR-113)', async () => {
    for (const question of ['Macerated', 'IUGR', 'RetroplacentalClot', 'EvidenceofAnemia', 'AutopsyConsented', 'ObviousAnomaly']) for (const [answer, column] of [['Yes', 214], ['No', 197]]) {
        const marks = await drawn('bc-newborn-2008', 'page1', {[`Section7${question}${answer}`]: 'true'});
        assert.deepEqual(marks.filter(([, x, y]) => [197, 214].includes(x) && y >= 657 && y <= 704).map(([words, x]) => [words, x]), [['x', column]], question + answer);
    }
    assert.deepEqual((await drawn('bc-newborn-2008', 'page1', {})).filter(([words, x, y]) => words === 'x' && [197, 214].includes(x) && y >= 657 && y <= 704), []);
});

it('page 3 of the newborn record prints its own date, notes and signature (COR-114)', async () => {
    const saved = {};
    for (const page of [2, 3]) Object.assign(saved, {[`pg${page}_formDate`]: `2026-03-0${page}`, [`pg${page}_11List1`]: `FAKE note ${page}`, [`pg${page}_Signature`]: `FAKE hand ${page}`});
    for (const page of [2, 3]) {
        const found = await drawn('bc-newborn', `page${page}`, saved), marks = JSON.stringify(found), other = 5 - page;
        for (const words of ['FAKE note ', 'FAKE hand ']) assert.deepEqual([marks.includes(words + page), marks.includes(words + other)], [true, false], `${words}${page}`);
        assert.deepEqual(found.map(([said]) => said.day).filter(day => day), [page], 'the date of this page');
    }
});

it('the paper itself has the box DEFERRED, and a tick puts a cross into it (COR-115)', async () => {
    const paper = path.join(LOCAL.previousEngine, 'src/main/resources/oscar/form/prop/bcnewborn2.pdf');
    assert.match(execFileSync('pdftotext', ['-layout', paper, '-'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}), /DEFERRED/);
    const media = path.join(__dirname, '../build/packed/forms/bc-newborn/assets/print/bcnewborn2.pdf');
    if (fs.existsSync(media)) assert.ok(fs.readFileSync(media).equals(fs.readFileSync(paper)), 'the package has this paper');
    for (const sheet of ['page2', 'page3']) for (const [saved, cross] of [[{ar2_9Test1a: 'true'}, [['x', 109, 43]]], [{}, []]]) {
        const marks = await drawn('bc-newborn', sheet, saved);
        assert.deepEqual([marks.filter(([, x, y]) => x === 109 && y === 43), only(marks, 'DEFERRED')], [cross, []], sheet);
    }
});

it('the city has a line of its own on every sheet (COR-116)', async () => {
    for (const sheet of ['page1', 'page2', 'page3']) {
        const marks = await drawn('bc-newborn-2008', sheet, {c_address: 'FAKE street 1', c_city: 'FAKE City', c_province: 'BC', c_postal: 'V0V 0V0'});
        const [street, city, province, postal] = ['FAKE street', 'FAKE City', 'BC', 'V0V'].map(words => only(marks, words)[0]);
        assert.ok(street[1] < city[1] && city[1] < province[1] && province[1] === postal[1] && province[0] < postal[0], `${sheet}: ${JSON.stringify([street, city, province, postal])}`);
    }
});

it('the renamed columns are read and stored (COR-24)', () => {
    const columns = id => new Set(Object.values(read(id, 'storage').fields).map(({column}) => column));
    for (const name of ['Section8DATE', 'Section8SIGNATURE']) assert.ok(columns('bc-newborn-2008').has(name), name);
});

it('a saved tick can be taken away, on the page, in the record and on paper (COR-125)', async () => {
    for (const id of ['bc-newborn', 'bc-newborn-2008']) {
        const {fields} = read(id, 'storage'), reports = Object.values(read(id, 'reports').reports), sheets = reports.flatMap(report => report.sheets).flatMap(({marks}) => marks);
        assert.ok(reports.every(({shows}) => shows === 'current'), `${id}: the paper shows the page, not the saved record`);
        const ticks = read(id, 'form').pages.flatMap(({items}) => items ?? []).filter(({type}) => type === 'boolean').map(({id: item}) => item);
        const form = await use(id, {saved: Object.fromEntries(ticks.map(item => [item, 'true']))}), printed = item => sheets.filter(({kind, when}) => kind === 'mark' && when?.item === item && form.model.holds(when, {})).length;
        const before = Object.fromEntries(ticks.map(item => [item, printed(item)]));
        let taken = 0, shown = 0;
        for (const item of ticks) {
            if (!form.model.gate(form.model.cell(item)).enabled) continue;
            await form.type(item, 'false');
            assert.equal(form.isYes(item), false, item);
            assert.equal(printed(item), 0, `${item} is not on the paper before the save (it was there ${before[item]} times)`);
            assert.ok(item in form.changes(), `${item} is part of the save`);
            // Without a rule of its own a cleared tick is stored as its "no", never left as it was.
            assert.notEqual(fields[item].cleared, 'keep', item);
            taken++;
            shown += before[item] > 0;
        }
        assert.deepEqual([taken, shown], [ticks.length, ticks.length], 'every tick was on the paper and was taken away');
        assert.equal(ticks.length, {'bc-newborn': 144, 'bc-newborn-2008': 264}[id]);
    }
});

it('a time that nobody typed stays empty, and an old midnight stays midnight (COR-123)', async () => {
    const times = ['pg1_delRomBirthTime', 'pg1_routProEyeTime', 'pg1_routProVitTime', 'pg1_Time', 'ar2_9Test1Time'], fresh = await use('bc-newborn'), {fields} = read('bc-newborn', 'storage');
    for (const item of times) {
        assert.equal(fresh.text(item), null, item);
        // The engine writes NULL into a column that is not text, unless the package says something else.
        assert.deepEqual([fields[item].unset, fields[item].cleared], [undefined, undefined], item);
    }
    const old = await use('bc-newborn', {saved: Object.fromEntries(times.map(item => [item, '00:00:00']))});
    for (const item of times) assert.equal(old.text(item), '00:00:00', item);
    assert.deepEqual([old.changes(), old.problems('save')], [{}, []]);
});
