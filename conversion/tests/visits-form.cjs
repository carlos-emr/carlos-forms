/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/**
 * Runs a converted form with the evaluator, the model and the commands of CARLOS, and the functions of the original page beside it.
 * Every person in these tests is made up (FAKE).
 */
const fs = require('node:fs');
const path = require('node:path');
const {Readable} = require('node:stream');

const HOME = path.join(__dirname, '..');
const LOCAL = JSON.parse(fs.readFileSync(path.join(HOME, 'local.json'), 'utf8'));
// FORM_RUNTIME: another checkout of the browser code than local.json says, for a branch that is not merged yet.
const RUNTIME = process.env.FORM_RUNTIME ?? LOCAL.runtime;
const MODULES = path.join(RUNTIME, 'src/main/webapp/js/native-form/');
const {markup, resources} = require('./original-page.cjs');
const harness = require(path.join(RUNTIME, 'scripts/native-form-browser/server.js'));
/** Forms under another licence stand in a directory of their own beside forms/. */
const directory = id => ['forms', ...fs.readdirSync(HOME)].map(name => path.join(HOME, name, id)).find(name => fs.existsSync(path.join(name, 'form.json')));
const read = (id, name) => JSON.parse(fs.readFileSync(path.join(directory(id), name + '.json'), 'utf8'));
const load = name => import(MODULES + name + '.js');

const TYPES = {today: 'date', 'patient.birthDate': 'date'};
const texts = values => Object.fromEntries(Object.entries(values).map(([id, text]) => [id, text === null ? ['NULL', null] : text === '' ? ['BLANK', ''] : ['VALUE', String(text)]]));

/**
 * Page data as the server sends them.
 *
 * @param saved answers of a saved record; without them the record is new
 * @param initial answers that a new record starts with
 */
function data(id, {saved, initial = {}, facts = {}, record = {}, change, ...more} = {}) {
    const known = new Set(read(id, 'form').pages.flatMap(({items = []}) => items.map(item => item.id))), unknown = Object.keys({...saved, ...initial}).filter(item => !known.has(item));
    if (unknown.length) throw new Error(`${id} has no question ${unknown.join(', ')}`);
    const made = harness.pageData(directory(id), {facts, types: {facts: TYPES}, answers: saved && {values: texts(saved), rows: {}},
        record: saved ? {id: '41', isNew: false, created: '2026-01-05', edited: '2026-01-05', ...record} : {firstRelease: read(id, 'form').release, ...record}, ...more});
    made.initial = texts(initial);
    change?.(made);
    return made;
}

/** Facts of a made-up chart: everything that the forms of these tests ask for. */
const CHART = {
    'patient.firstName': 'FAKE-Robin', 'patient.lastName': 'FAKE-Moss', 'patient.sex': 'F', 'patient.birthDate': '1966-03-04', 'patient.address': '1 FAKE Street', 'patient.city': 'FAKE-Ville',
    'patient.province': 'ON', 'patient.postal': 'A1A 1A1', 'patient.phone': '555-0100', 'patient.phoneWork': '555-0101', 'patient.hin': '1234567890', 'patient.hinVersion': 'AB', 'patient.hinType': 'ON',
    'patient.familyDoctor.number': '012345', 'provider.firstName': 'FAKE-Anna', 'provider.lastName': 'FAKE-Muster',
    'clinic.name': 'FAKE Clinic', 'clinic.address': '2 FAKE Road', 'clinic.city': 'FAKE-Town', 'clinic.province': 'ON', 'clinic.postal': 'B2B 2B2', 'clinic.phone': '555-0200', 'clinic.fax': '555-0201'};

/** A new record as the server makes it: every prefill is calculated from the chart and the lookups. */
async function begin(id, {facts = {}, ...options} = {}) {
    const given = {...options, facts: Object.fromEntries(Object.entries({...CHART, ...facts}).filter(([, value]) => value !== null))};
    const {formatValue} = await load('expression');
    const {model} = await open(id, given);
    const initial = {};
    for (const {item, value, when, overflow} of read(id, 'behaviour').prefill ?? []) {
        if (when && model.value(when, {}) !== true) continue;
        const made = model.value(value, {});
        const text = made === null || typeof made === 'string' ? made : formatValue(made);
        if (text !== null) initial[item] = overflow === 'cut' ? [...text].slice(0, model.question(item).maxLength).join('') : text;
    }
    return open(id, {...given, initial: {...initial, ...options.initial}});
}

/** The form without a page: answers are typed, commands run, and what would be said is collected. */
async function open(id, options) {
    const [{FormModel, answer}, {Commands}] = await Promise.all([load('model'), load('commands')]);
    const all = data(id, options);
    const model = new FormModel(all);
    const view = {settled() {}, nameOf: cell => cell.id, setIssue() {}, announce() {}, textOf: finding => finding.message, wording: message => message};
    const commands = new Commands(all, model, view, {record: all.record, fail(error) { throw error; }, invoke: options?.invoke ?? (() => null)});
    const events = (type, item) => all.behaviour.events?.filter(event => event.on === type && event.items?.includes(item)) ?? [];
    const form = {
        data: all, model, commands,
        text: item => model.cell(item).answer.text,
        isYes: item => model.cell(item).value === true,
        /** What a clinician does in one box: the answer changes, then the commands of that change run. */
        async type(item, text) {
            const cell = model.cell(item);
            model.edit([[cell, text === false && cell.question.type === 'boolean' ? model.unset(cell) : answer(text === null ? null : String(text))]]);
            for (const {command} of events('change', item)) await commands.execute(command, {items: {item: cell}});
        },
        run: (name, given) => commands.execute({name, with: given}, {}),
        /** Findings after a change of this one answer. */
        after: item => model.findings(['change'], {counts: cell => cell.id === item}).map(({id, severity, message}) => ({id, severity, message})),
        findings: (events, submission) => model.findings(events, {submission}).map(({id, kind, severity, cells}) => ({id: id ?? kind, severity, items: cells.map(cell => cell.id)})),
        changes: () => model.patch().set,
        /** What the next windows of a command are answered with: a text to type, or a function that picks from the choices. */
        reply(...replies) {
            for (const kind of ['ask', 'choose']) commands[kind] = async (step, scope) => {
                const reply = replies.shift();
                if (reply === undefined) throw new Error('An unexpected window: ' + JSON.stringify(step));
                const choices = kind === 'choose' ? (step.options ?? model.value(step.from, scope)).map(row => ({row, label: step.label ? model.value(step.label, {...scope, variables: {...scope.variables, row}}) : row})) : [];
                const value = typeof reply === 'function' ? reply(kind === 'ask' ? step.value === undefined ? null : model.value(step.value, scope) : choices) : reply;
                if (value === undefined) return false;
                scope.variables[step.as] = value;
                return true;
            };
        }
    };
    return form;
}

/** Source of functions of an original page. A function ends at its last closing bracket. */
function originalScript(file, names, root = 1) {
    const page = fs.readFileSync(path.join(LOCAL.originalPages[root], file), 'utf8');
    return names.map(name => {
        const start = page.search(new RegExp('function\\s+' + name + '\\s*\\('));
        if (start < 0) throw new Error(`${file} has no function ${name}`);
        let depth = 0;
        let at = page.indexOf('{', start);
        do {
            if (page[at] === '{') depth++;
            else if (page[at] === '}') depth--;
            at++;
        } while (depth);
        return page.slice(start, at);
    }).join('\n');
}

/** Opens the page in a real browser. Nothing listens on a port: the answers of the server come from the same test back end. */
async function browse(id, options) {
    const {chromium} = require('playwright');
    const started = await harness.start();
    await started.stop();
    const {backend} = started;
    const browser = await chromium.launch(options?.launch);
    const context = await browser.newContext({viewport: {width: 1280, height: 1000}});
    const faults = [];
    await context.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        const asked = Object.assign(Readable.from(request.postDataBuffer() ? [request.postDataBuffer()] : []), {url: url.pathname + url.search, method: request.method(), headers: await request.allHeaders()});
        const reply = {status: 200, headers: {}, writeHead(status, headers) { Object.assign(this, {status, headers}); }, end(body) { route.fulfill({status: this.status, headers: this.headers, body}).catch(() => {}); }, destroy() { route.abort(); }};
        await backend.handle(asked, reply);
    });
    const page = await context.newPage();
    page.on('pageerror', error => faults.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) faults.push(message.text()); });
    const all = data(id, options);
    await page.goto('http://carlos.invalid' + backend.add(all, {assets: directory(id)}));
    await page.waitForSelector('#native-form[data-state]', {timeout: 15000}).catch(error => { throw new Error([...faults, error.message].join('\n')); });
    const field = item => page.locator(`#native-form [data-item="${item}"]`).first();
    return {page, context, backend, faults, field, dialog: () => page.locator('dialog.nf-dialog[open]').last(), close: () => browser.close()};
}

/**
 * Types a date that does not exist in each of these boxes and presses Save: nothing may be sent, and nothing may be asked, as with valDate of the original pages.
 *
 * @return the problems that the page lists, by box
 */
async function wrongDates(id, items, options) {
    const {page, field, faults, close} = await browse(id, options);
    const found = {}, posts = [];
    page.on('request', request => { if (request.method() === 'POST') posts.push(new URL(request.url()).pathname); });
    try {
        for (const item of items) {
            const before = await field(item).inputValue();
            await field(item).fill('2026/02/30');
            await page.locator('#native-form').getByRole('button', {name: 'Save', exact: true}).first().click();
            const problems = page.locator('.nf-problems');
            await problems.waitFor();
            found[item] = (await problems.innerText()).replace(/\s+/g, ' ');
            if (await page.locator('dialog.nf-dialog[open]').count()) throw new Error('a question although the date is wrong');
            await field(item).fill(before);
            await field(item).blur();
        }
        if (posts.some(name => /save/i.test(name)) || faults.length) throw new Error([...posts, ...faults].join(', '));
        return found;
    } finally {
        await close();
    }
}

const ENTITIES = {nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"'};

/** What an original page shows, in its order: its words without white space, and the names of its boxes. */
function originalPage(file, edition) {
    const html = markup(file, edition).replace(/^[^]*?<body\b[^>]*>/i, '');
    const names = [...html.matchAll(/<(input|textarea|select)\b([^>]*)>/gi)].map(([, tag, attributes]) => [/type\s*=\s*"?(\w+)/i.exec(attributes)?.[1].toLowerCase() ?? tag.toLowerCase(), /\bname\s*=\s*"(\w+)"/i.exec(attributes)?.[1]])
        .filter(([type]) => !['hidden', 'button', 'submit'].includes(type)).map(([, name]) => name);
    // Some words of the pages contain a "<" that is no tag, such as "< 45 years".
    const words = html.replace(/<\/?[a-z][^>]*>/gi, ' ').replace(/&(\w+);/g, (whole, name) => ENTITIES[name] ?? whole);
    return {names, words: words.replace(/[\s\u00a0]+/g, '')};
}

/**
 * The same of a page tree of a package. Notices are new and have a class of their own.
 *
 * @param messages the words of the package in one language
 */
function shown(items, messages = {}) {
    const names = [], words = [], said = text => typeof text === 'string' ? text : messages[text.text];
    const visit = node => {
        if (typeof node === 'string') words.push(node);
        else if (node.kind === 'text') words.push(said(node.text));
        else if (node.classes?.includes('notice')) return;
        else if (['field', 'mirror'].includes(node.kind)) names.push(node.item);
        else if (node.kind === 'value') names.push(JSON.stringify(node.value).match(/"item":"(\w+)"/)[1]);
        else if (node.kind === 'button') { if (node.appearance !== 'button' && node.label) words.push(`{${said(node.label)}}`); }
        else (node.items ?? []).forEach(visit);
    };
    items.forEach(visit);
    return {names, words: words.join('').replace(/[\s\u00a0]+/g, '')};
}

const ORIGINALS = {carlos: 0, oscar: 1};
const LANGUAGES = {en: 'en', fr: 'fr', es: 'es', pl: 'pl', 'pt-BR': 'pt_BR'};

/** Words of a package in one language. A language says only what differs from English. */
const messages = (id, language) => ({...read(id, 'locale/en').messages, ...read(id, 'locale/' + language).messages});

/**
 * Looks for every translated text of an original page in the package, in its order.
 *
 * @param places keys of texts that stand there with other words, because a correction or OSCAR 19 changed them
 * @param items another page tree than that of the screen
 * @return {language: keys that are not found}
 */
function untranslated(id, page, file, edition, {places = [], items = read(id, 'layout').pages[page].items} = {}) {
    const root = LOCAL.originalPages[ORIGINALS[edition]];
    const source = fs.readFileSync(path.join(root, file), 'latin1').replace(/<%--[^]*?--%>|<!--[^]*?-->|<title\b[^]*?<\/title>|<script\b[^]*?<\/script>|<input\b[^>]*<(?:fmt|bean):message[^>]*>[^>]*>/gi, '');
    const keys = [...source.matchAll(/<(?:fmt|bean):message\s+key\s*=\s*["']([^"']+)/g)].map(([, key]) => key).filter(key => !places.includes(key));
    const plain = text => text.replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16))).replace(/<\/?[a-z][^>]*>/gi, '').replace(/&(\w+);/g, (whole, name) => ENTITIES[name] ?? whole).replace(/[\s\u00a0\u0000-\u001f]+/g, '');
    const english = resources(root);
    return Object.fromEntries(Object.entries(LANGUAGES).map(([language, name]) => {
        const words = resources(root, name), made = shown(items, messages(id, language)).words;
        let at = 0;
        return [language, keys.filter(key => {
            const text = plain(words.get(key) ?? english.get(key)), found = made.indexOf(text, at);
            if (found >= 0) at = found + text.length;
            return found < 0;
        })];
    }));
}

module.exports = {CHART, LOCAL, begin, browse, data, directory, load, messages, open, originalPage, originalScript, read, shown, untranslated, wrongDates};
