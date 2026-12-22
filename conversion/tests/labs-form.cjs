/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/**
 * What the tests of the laboratory requisitions, the mental health record and the counselling note share: a new record with its first
 * answers, the presets that CARLOS delivers and the tags of the original pages. Every person in these tests is made up (FAKE).
 */
const fs = require('node:fs');
const path = require('node:path');
const {LOCAL, browse, load, open, originalScript, read} = require('./visits-form.cjs');

const page = (file, root = 1) => fs.readFileSync(path.join(LOCAL.originalPages[root], file), 'utf8');
const rows = (...entries) => ({state: 'ok', rows: entries, message: null});

/** Answers with which the server starts a new record: the prefills of the package, shortened or left out as RecordOpener.fitting does. */
async function firstAnswers(id, options = {}) {
    const [{model}, {textOf}] = await Promise.all([open(id, options), load('model')]);
    const initial = {};
    const shortened = [];
    for (const {item, value, when, overflow = 'refuse'} of read(id, 'behaviour').prefill) {
        if (!model.isTrue(when)) continue;
        const question = model.question(item);
        let text = textOf(question, model.value(value));
        if (text === null) continue;
        if (question.maxLength && [...text].length > question.maxLength && overflow !== 'refuse') {
            shortened.push(item);
            if (overflow === 'blank') continue;
            text = [...text].slice(0, question.maxLength).join('');
        }
        initial[item] = text;
    }
    return {initial, shortened};
}

/** A new record of the converted form as the clinician sees it. */
async function start(id, options = {}) {
    const {initial, shortened} = await firstAnswers(id, options);
    return Object.assign(await open(id, {...options, initial}), {initial, shortened});
}

/** Tables of the delivered Ontario data: {lab type: [[question, value]]}, in the order of their numbers. */
function presets() {
    const seed = fs.readFileSync(path.join(LOCAL.originals, 'database/mysql/migration/on/V1.0.2__on_data.sql'), 'utf8');
    const block = seed.slice(seed.indexOf('INSERT INTO `frm_labreq_preset`')).split(';\n')[0];
    const found = new Map();
    for (const [, name, question, value] of block.matchAll(/\(\d+,'([^']*)','([^']*)','((?:[^'\\]|\\.|'')*)',1\)/g)) {
        if (!found.has(name)) found.set(name, []);
        found.get(name).push([question, value.replaceAll('\\n', '\n').replaceAll("''", "'").replaceAll("\\'", "'")]);
    }
    return found;
}

/** Rows of preset.answers@1 for these entries, by the rules of PresetAnswersOperation. */
function presetRows(entries) {
    const values = new Map();
    for (const [question, value] of entries) values.set(question, [...new Set([...values.get(question) ?? [], value.trim()])]);
    return rows(...[...values].sort(([one], [other]) => one < other ? -1 : 1).map(([question, all]) => all.length > 1 ? {question, issue: 'conflict', values: all}
        : {question, value: all[0] || null, checked: /^(checked(=.checked.)?|on|1)$/.test(all[0]) ? true : /^(|off|0)$/.test(all[0]) ? false : null}));
}

/** What a browser shows for a control of the original page after the page put these properties into it: a tick or a text. */
function originalControls(file, properties, root = 1) {
    const filled = page(file, root).replace(/<%--.*?--%>|<!--.*?-->/gs, '').replace(/<%=\s*props\.getProperty\("(\w+)",\s*"([^"]*)"\)\s*%>/g, (_, name, usual) => properties[name] ?? usual);
    const shown = {};
    for (const [, tag] of filled.matchAll(/<input\b((?:<%.*?%>|[^<>])*)>/gs)) {
        const attributes = Object.fromEntries([...tag.matchAll(/([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)].map(([, name, one, two, three]) => [name.toLowerCase(), one ?? two ?? three ?? '']));
        if (!attributes.name || attributes.type === 'hidden' || attributes.type === 'submit') continue;
        shown[attributes.name] = attributes.type?.toLowerCase() === 'checkbox' ? 'checked' in attributes : attributes.value ?? '';
    }
    return shown;
}

/** Runs functions of the original page over controls with these values, and tells what the page said and asked. */
function originalPage(file, names, values, {root = 1, replace = text => text, globals = {}, agrees = true} = {}) {
    const told = [];
    const controls = {};
    const control = name => controls[name] ??= {name, value: values[name] ?? '', checked: values[name] === true, focus() {}};
    const document = {forms: [new Proxy({}, {get: (_, name) => control(name), set() { return true; }})]};
    const script = replace(originalScript(file, names, root));
    const run = new Function('document', 'alert', 'confirm', 'window', ...Object.keys(globals), `var temp = '', dtCh = '/', minYear = 1900, maxYear = 3100;\n${script}\nreturn {${names}};`)(
        document, message => told.push(['alert', message]), message => { told.push(['confirm', message]); return agrees; }, {open() {}, close() {}}, ...Object.values(globals));
    return {run, told, controls};
}

/** Every node of the page that fits. */
function* nodes(layout, fits) {
    const walk = function* (list, within) {
        for (const node of list ?? []) {
            if (typeof node !== 'object') continue;
            if (fits(node)) yield {node, within};
            yield* walk(node.items, [...within, node]);
        }
    };
    for (const one of layout.pages) yield* walk(one.items, []);
}

/** Words of a node as the page shows them: a text, a message of the package with values, or a value. */
function wordsOf(form, node, scope = {}) {
    if (typeof node === 'string') return node;
    if (node.when !== undefined && !form.model.holds(node.when, scope)) return '';
    const show = value => value === null ? '' : String(value);
    if (node.kind === 'text') {
        const {text, with: values = {}} = typeof node.text === 'string' ? {text: node.text} : node.text;
        const words = form.data.messages[text] ?? text;
        return Object.entries(values).reduce((made, [name, value]) => made.replaceAll('{' + name + '}', show(form.model.value(value, scope))), words);
    }
    if (node.kind === 'value') return show(form.model.value(node.value, scope));
    if (node.kind === 'each') return form.model.value(node.from, scope).map(row => node.items.map(item => wordsOf(form, item, {...scope, variables: {...scope.variables, [node.as]: row}})).join('')).join('\n');
    return (node.items ?? []).map(item => wordsOf(form, item, scope)).join('');
}

const BORDER = '1px solid #b45f06';
/** Every warning that the page shows now. */
function notices(form) {
    const shown = [];
    const walk = (list, scope) => {
        for (const node of list ?? []) {
            if (typeof node !== 'object' || node.when !== undefined && !form.model.holds(node.when, scope)) continue;
            if (node.style?.border === BORDER) shown.push(wordsOf(form, node, scope));
            else if (node.kind === 'each') for (const row of form.model.value(node.from, scope)) walk(node.items, {...scope, variables: {...scope.variables, [node.as]: row}});
            else walk(node.items, scope);
        }
    };
    for (const one of form.data.layout.pages) walk(one.items, {});
    return shown;
}

/** Runs a command and takes the row that the test names wherever the page would ask for one. */
async function runWith(form, name, pick) {
    const offered = [];
    form.commands.choose = async (step, scope) => {
        for (const row of form.model.value(step.from, scope)) offered.push([form.model.value(step.label, {...scope, variables: {row}}), row]);
        const found = offered.find(([label, row]) => pick(row, label));
        if (!found) return false;
        scope.variables[step.as] = found[1];
        return true;
    };
    await form.run(name);
    return offered.map(([label]) => label);
}

module.exports = {LOCAL, browse, firstAnswers, load, nodes, notices, open, originalControls, originalPage, originalScript, page, presetRows, presets, read, rows, runWith, start, wordsOf};
