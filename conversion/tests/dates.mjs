// Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * node tests/dates.mjs <directory of the browser runtime> [form ...]
 *
 * Types the same five texts in every date of a converted form and in the original page, and compares who refuses what. The answer of the original is its own valDate,
 * taken from its page and run here, or "accepted" for a date that the page never checked. The answer of the package is that of the browser runtime. A date that no page
 * checked and that a column of type DATE keeps is a difference that is meant: the original accepted any text and then stored nothing.
 */
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import vm from 'node:vm';

const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const {typedAnswer} = await import(pathToFileURL(resolve(process.argv[2], 'controls.js')));
const json = path => JSON.parse(readFileSync(resolve(here, path), 'utf8'));
const roots = json('local.json').originalPages;
const converted = readdirSync(here, {withFileTypes: true}).filter(folder => folder.isDirectory()).map(({name}) => name).flatMap(folder => readdirSync(resolve(here, folder)).filter(form => existsSync(resolve(here, folder, form, 'form.json'))));
const HELPERS = ['isInteger', 'stripCharsInBag', 'daysInFebruary', 'DaysArray', 'isDate', 'valDate'];
const typed = {'year-first': ['2026/02/30', '2026/02/28'], 'day-first': ['30/02/2026', '28/02/2026'], 'month-first': ['02/30/2026', '02/28/2026']};

/** The date check of an original page as a function of the typed text. */
function original(title) {
    const text = readFileSync(resolve(roots[Number(title[0])], title.slice(2)), 'latin1').replace(/<%[^]*?%>/g, '');
    const source = HELPERS.map(name => {
        const start = text.search(new RegExp('function\\s+' + name + '\\s*\\('));
        if (start < 0) return '';
        let depth = 0, end = text.indexOf('{', start);
        do depth += {'{': 1, '}': -1}[text[end++]] ?? 0; while (depth);
        return text.slice(start, end);
    }).join('\n');
    const context = vm.createContext({alert() {}});
    vm.runInContext('var dtCh="/", minYear=1900, maxYear=9900;' + (/var\s+minYear\s*=\s*\d+/.exec(text)?.[0] ?? '') + ';' + (/var\s+maxYear\s*=\s*\d+/.exec(text)?.[0] ?? '') + ';' + source, context);
    return value => (context.box = {value, name: 'date', focus() {}, select() {}, blur() {}}, vm.runInContext('valDate(box)', context) !== false);
}

let failed = 0, forms = 0, boxes = 0;
for (const form of process.argv.length > 3 ? process.argv.slice(3) : converted) {
    if (!existsSync(resolve(here, 'build/dates', form + '.json'))) {
        console.log(form + ': run python3 tools/found.py ' + form + ' first');
        failed++;
        continue;
    }
    const {root, dates} = json('build/dates/' + form + '.json');
    const questions = Object.fromEntries(json(root + '/form.json').pages.flatMap(({items = []}) => items).map(item => [item.id, item]));
    const controls = existsSync(resolve(here, root, 'layout.json')) ? json(root + '/layout.json').controls ?? {} : {};
    const lines = new Map();
    forms++;
    boxes += Object.keys(dates).length;
    for (const [key, {page, text: isText}] of Object.entries(dates)) {
        const control = controls[key] ?? {}, cell = {question: {...questions[key], control}, base: {text: null}};
        const [impossible, correct] = typed[control.date?.order ?? 'year-first'];
        const check = page ? original(page) : () => true;
        const verdict = ['', impossible, '05/2026', 'end of May', correct].map(text => [text || '(empty)', check(text), typedAnswer(cell, text).state !== 'INVALID']);
        const kind = page ? ' [checked]' : isText ? ' [not checked]' : ' [not checked, DATE column: anything else was lost]';
        const line = verdict.map(([text, before, now]) => text + ' ' + (before ? 'accepted' : 'refused') + (before === now ? '' : ' BUT ' + (now ? 'accepted' : 'refused') + ' now')).join(', ');
        failed += line.includes(' BUT ') && (page !== null || isText);
        lines.set(line + kind, [...lines.get(line + kind) ?? [], key]);
    }
    for (const [line, keys] of lines) console.log(form + ': ' + keys.length + ' dates (' + keys.slice(0, 3).join(', ') + '): ' + line);
}
console.log(`${forms} of ${converted.length} converted forms, ${boxes} dates: ` + (failed ? failed + ' faults' : 'no difference'));
process.exitCode = failed ? 1 : 0;
