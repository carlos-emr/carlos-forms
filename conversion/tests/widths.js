/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/**
 * node tests/widths.js [form ...]
 *
 * Looks for two traps in every calculation of the converted forms: a result that its column cannot hold, which would refuse the save or be cut, and an average or a sum
 * that is shown although one of its answers is missing. It tries the smallest and the greatest answers that the page takes and prints what a person has to judge.
 */
const fs = require('node:fs');
const path = require('node:path');
const {open, read, load} = require('./visits-form.cjs');

const HOME = path.join(__dirname, '../forms');
const ROUNDS = 400;
/** The same choice on every run. */
let seed = 7;
const any = list => list[(seed = seed * 48271 % 2147483647) % list.length];

function candidates(question, control) {
    if (question.type === 'boolean') return ['true', 'false'];
    if (question.options?.length) return question.options.map(({code}) => code);
    if (question.type === 'date' || control.date) return ['1900-01-01', '1990-06-15', '2026-06-15', '2035-01-01'];
    const longest = Math.min(question.maxLength ?? 4, 6), nines = '9'.repeat(longest);
    return ['0', '1', '-1', '0.1', nines, nines.slice(0, 2), nines.slice(0, 3), '1/2', 'n/a'].filter(text => text.length <= longest);
}

/** Questions that a value reads, also through derived values. */
function inputs(value, derived, found = new Set(), seen = new Set()) {
    if (Array.isArray(value)) value.forEach(part => inputs(part, derived, found, seen));
    else if (value && typeof value === 'object') {
        if (typeof value.item === 'string') found.add(value.item);
        if (Array.isArray(value.items)) value.items.forEach(item => typeof item === 'string' && found.add(item));
        if (typeof value.derived === 'string' && !seen.has(value.derived)) {
            seen.add(value.derived);
            inputs(derived[value.derived].value, derived, found, seen);
        }
        Object.values(value).forEach(part => inputs(part, derived, found, seen));
    }
    return found;
}

async function look(id) {
    const behaviour = read(id, 'behaviour'), {controls = {}} = read(id, 'layout');
    if (!behaviour.calculations) return 0;
    const {textOf, answer} = await load('model');
    const form = await open(id);
    let count = 0;
    for (const {item, value} of behaviour.calculations) {
        const question = form.model.question(item), used = [...inputs(value, behaviour.derived ?? {})];
        const choices = used.map(key => candidates(form.model.question(key), controls[key] ?? {}));
        const tooLong = new Map(), partial = [];
        for (let round = 0; round < ROUNDS; round++) {
            const given = Object.fromEntries(used.map((key, index) => [key, any(choices[index])]));
            const isPartial = round % 4 === 0 && used.length > 1;
            if (isPartial) given[any(used)] = null;
            form.model.edit(Object.entries(given).map(([key, text]) => [form.model.cell(key), answer(text)]));
            const text = textOf(question, form.model.value(value));
            if (text !== null && question.maxLength && [...text].length > question.maxLength) tooLong.set(text, given);
            if (text !== null && isPartial) partial.push(given);
        }
        if (tooLong.size) {
            const [text, given] = [...tooLong].sort(([a], [b]) => a.length - b.length)[0];
            console.log(`${id} ${item}: ${tooLong.size} results are longer than ${question.maxLength}, for example "${text}" from ${JSON.stringify(given)}`);
        }
        if (partial.length) console.log(`${id} ${item}: a result with a missing answer (${Object.entries(partial[0]).find(([, text]) => text === null)[0]})`);
        count += Boolean(tooLong.size);
    }
    return count;
}

(async () => {
    let count = 0;
    for (const id of process.argv.length > 2 ? process.argv.slice(2) : fs.readdirSync(HOME).filter(id => fs.existsSync(path.join(HOME, id, 'behaviour.json')))) {
        try { count += await look(id); } catch (error) { console.log(id + ': ' + error.stack.slice(0, 300)); count++; }
    }
    console.log(count ? count + ' results do not fit' : 'every result fits its column');
    process.exitCode = count ? 1 : 0;
})();
