/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/**
 * node tools/rules.cjs <directory of a form> ...
 *
 * Opens each converted form with the evaluator of CARLOS and prints one line of JSON for each: {form, filled, partial}.
 *
 *   filled   {place: value}: what is calculated in a new record that nobody has touched and that knows nothing about the patient
 *   partial  {place: {given, of, example}}: what is calculated although an answer is missing, with the smallest number of answers for which there is a result
 *
 * A place is a calculated question, or "text:<number>" for a value that is only shown. rules.py compares both with the reasons that a form declares.
 */
const fs = require('node:fs');
const path = require('node:path');
const {load, open} = require('../tests/visits-form.cjs');

const CALCULATES = /"(?:add|sum|sumOf|mean|min|max|mul|div|idiv|mod|sub|count|round|bands|map|cases|age|elapsed)"/;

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

function calculates(value, derived, seen = new Set()) {
    const text = JSON.stringify(value);
    return CALCULATES.test(text) || [...text.matchAll(/"derived":"([^"]+)"/g)].some(([, name]) => !seen.has(name) && calculates(derived[name].value, derived, seen.add(name)));
}

function shown(node, found = []) {
    if (Array.isArray(node)) node.forEach(child => shown(child, found));
    else if (node && typeof node === 'object') {
        if (node.kind === 'value' && node.value) found.push(node);
        for (const [name, child] of Object.entries(node)) if (name !== 'value') shown(child, found);
    }
    return found;
}

/** A usual answer. */
function usual({type, options, control}) {
    if (type === 'boolean') return 'true';
    if (options?.length) return options[0].code;
    return type === 'date' || control.date ? '2020-06-15' : '3';
}

async function look(directory) {
    const file = name => { const at = path.join(directory, name + '.json'); return fs.existsSync(at) ? JSON.parse(fs.readFileSync(at, 'utf8')) : {}; };
    const behaviour = file('behaviour'), layout = file('layout'), derived = behaviour.derived ?? {};
    const [{answer, textOf}, form] = [await load('model'), await open(path.relative(path.join(__dirname, '../forms'), path.resolve(directory)))];
    const {model} = form;
    const places = [...(behaviour.calculations ?? []).map(({item, value}) => [item, value]), ...shown(layout.pages).map(({value}, index) => ['text:' + (index + 1), value])]
        .filter(([, value]) => calculates(value, derived));
    const said = value => { const result = model.value(value); return result === null || result === undefined ? '' : String(result); };
    const out = {form: path.basename(directory), filled: {}, partial: {}};
    for (const [place, value] of places) if (said(value) !== '') out.filled[place] = said(value);
    for (const [place, value] of places) {
        const used = [...inputs(value, derived)].filter(key => model.question(key)?.type !== 'boolean');
        if (used.length < 2) continue;
        const cells = used.map(key => model.cell(key));
        const give = count => model.edit(cells.map((cell, index) => [cell, answer(index < count ? usual(cell.question) : null)]));
        give(cells.length);
        const least = said(value) === '' ? null : Array.from({length: cells.length + 1}, (none, count) => count).find(count => { give(count); return said(value) !== ''; });
        if (least !== null && least < cells.length) { give(least); out.partial[place] = {given: least, of: cells.length, example: said(value), inputs: used.slice(0, 4)}; }
        give(0);
    }
    return out;
}

(async () => {
    for (const directory of process.argv.slice(2)) {
        try { console.log(JSON.stringify(await look(directory))); }
        catch (error) { console.log(JSON.stringify({form: path.basename(directory), error: error.stack.split('\n').slice(0, 3).join(' | ')})); }
    }
})();
