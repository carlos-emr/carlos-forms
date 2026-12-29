/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
// Compares the converted CHF estimate with the previous one for every creatinine, age and sex that the original accepts.
// usage: node chf-egfr.mjs <worktree with js/native-form/expression.js> <previous engine>
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {estimate} from './chf-egfr-expression.mjs';
const [, , fresh, previous] = process.argv;
const {compile, evaluate, parseValue} = await import(pathToFileURL(fresh + '/src/main/webapp/js/native-form/expression.js'));
const tools = readFileSync(previous + '/src/main/webapp/js/native-forms/tools.js', 'utf8');
const body = name => {
    const start = tools.indexOf('static ' + name + '(');
    let depth = 0, i = tools.indexOf('{', start);
    do { if (tools[i] === '{') depth++; else if (tools[i] === '}') depth--; i++; } while (depth);
    return tools.slice(start, i);
};
const Old = new Function('Definition', 'class NativeObservations {' + body('validCreatinine') + body('mdrd') + '} NativeObservations.formats = {whole: [/^\\d{2,3}$/]}; return NativeObservations;')(
    {calendarDate: text => /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : ''});
const formula = compile(estimate);
let compared = 0, different = 0, estimated = 0;
for (const sex of ['F', 'M']) for (let age = 17; age <= 86; age++) for (let creatinine = 10; creatinine <= 999; creatinine++) {
    const old = Old.mdrd(String(creatinine), sex, (2026 - age) + '-06-15', '2026-03-01');
    const answers = {creatinine: String(creatinine), sex, age: parseValue('decimal', String(age))};
    const now = evaluate(formula, {item: name => answers[name], derived: name => answers[name]});
    compared++;
    if (old) estimated++;
    if (String(now ?? '') !== old && different++ < 20) console.log({sex, age, creatinine, old, now: String(now)});
}
console.log({compared, estimated, different});
process.exitCode = different ? 1 : 0;
