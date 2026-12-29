/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Every changed word of corrections/<form>.json is on the page of the form, in the names of its questions or on its paper, and the wrong one is nowhere:
 * node --test tests/corrections.test.js. What a stored value or the name of a column says is not changed and not looked at.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {LOCAL} = require('./visits-form.cjs');

const HERE = path.join(__dirname, '..');
const NAMES = new Set(['id', 'item', 'code', 'command', 'select', 'set', 'classes', 'for', 'calendar', 'tag', 'kind', 'column', 'asset', 'page', 'region', 'operation', 'link']);
/** Every text that a person reads, with blanks that do not break as ordinary ones */
function* words(value) {
    if (typeof value === 'string') yield value.replaceAll('\u00a0', ' ');
    else if (Array.isArray(value)) for (const child of value) yield* words(child);
    else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) if (!NAMES.has(key)) yield* words(child);
}
const list = directory => fs.existsSync(directory) ? fs.readdirSync(directory).filter(name => name.endsWith('.json')).map(name => path.join(directory, name)) : [];
const beside = Object.keys(LOCAL.repositories).flatMap(name => list(path.join(HERE, name, 'conversion/corrections')));

for (const file of [...list(path.join(HERE, 'corrections')), ...beside]) {
    const id = path.basename(file, '.json'), roots = Object.entries(LOCAL.repositories).flatMap(([name, root]) => [path.join(HERE, name, id), path.join(root, 'authoring', id)]);
    const form = roots.find(root => fs.existsSync(path.join(root, 'form.json')));
    describe(id, {skip: !form}, () => {
        const shown = !form ? [] : [form, path.join(form, 'locale')].flatMap(list).filter(name => !/(storage|registration)\.json$/.test(name)).map(name => [path.basename(name, '.json'), [...words(JSON.parse(fs.readFileSync(name, 'utf8')))]]);
        for (const {id: number, old, new: right, after, before, done, right: kept = [], not = []} of JSON.parse(fs.readFileSync(file, 'utf8')).filter(entry => 'old' in entry)) it(`${number}: ${right}`, () => {
            const has = (text, wanted) => text.includes(wanted);
            assert.ok(shown.some(([, texts]) => texts.some(text => has(text, right.replaceAll('\u00a0', ' ')))) || after || before, 'the right words are missing');
            if (after || before) return; // the same words are right in another place; the test of the form looks at this one
            // Where the earlier package was right already, the wrong words may still belong to the page of an older visit, which shares the files of the languages.
            for (const [name, texts] of shown) if (!kept.includes(name) && !not.includes(name) && !(done && !['form', 'layout', 'reports'].includes(name))) {
                const wrong = texts.filter(text => has(right.includes(old) ? text.replaceAll(right, '') : text, old));
                assert.deepEqual(wrong, [], name);
            }
        });
    });
}
