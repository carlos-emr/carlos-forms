/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/**
 * The British Columbia antenatal records without a page: what a clinician presses, what is asked and said, and beside it the
 * function of the original page with the same boxes. Every person in these tests is made up (FAKE).
 */
const fs = require('node:fs');
const path = require('node:path');
const {registerHooks} = require('node:module');

const {LOCAL, data, load, read} = require('./visits-form.cjs');

// The questions of a form are answered by the test: this module stands in for the dialogs of the page.
const talk = globalThis.antenatalTalk = {said: [], replies: []};
const DIALOGS = `const talk = globalThis.antenatalTalk;
export const isDialogOpen = () => false;
export async function inform(message) { talk.said.push(['alert', [].concat(message).join(' ')]); return true; }
export async function confirm(message) { talk.said.push(['confirm', message]); return talk.replies.length ? talk.replies.shift() : true; }
export function showDialog({title, body, opened}) {
    return new Promise(resolve => {
        const buttons = body.find(({tag}) => tag === 'ul').children.map(item => item.children[0]);
        talk.said.push(['choose', title, buttons.map(button => button.textContent), buttons.filter(button => button.attributes['aria-current'] === 'true').map(button => button.textContent)]);
        opened({querySelector: () => null}, resolve);
        const reply = talk.replies.shift();
        if (reply === undefined) resolve(null);
        else buttons.find(button => button.textContent === reply).listeners.click();
    });
}`;
registerHooks({load: (url, context, next) => url.endsWith('/native-form/dialogs.js') ? {format: 'module', source: DIALOGS, shortCircuit: true} : next(url, context)});
class Element {
    constructor(tag) { Object.assign(this, {tag, attributes: {}, children: [], listeners: {}, textContent: ''}); }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    addEventListener(type, listener) { this.listeners[type] = listener; }
    append(...children) { this.children.push(...children); }
}
globalThis.document ??= {createElement: tag => new Element(tag)};

/** Opens a record. What is typed is read as the box of the question reads it. `answers` are typed into a new one, `saved` are those of a saved one. */
async function open(id, {answers = {}, ...options} = {}) {
    const [{FormModel}, {Commands}, {wording, show}, {canonicalAnswer}] = await Promise.all(['model', 'commands', 'messages', 'controls'].map(load));
    const all = data(id, options);
    const model = new FormModel(all);
    const opened = [], printed = [];
    const view = {
        layout: all.layout,
        settled() {}, setIssue() {}, announce() {}, nameOf: cell => cell.question.text, controlsOf: () => [], focus() {}, pageOf: () => 'page-1',
        wording: (message, scope) => wording(message, json => show(model.value(json, scope))),
        textOf: ({message}) => view.wording(message, {}),
        pages: {saveOnLeave: 'never', current: 'page-1', isAt: page => page === (opened.at(-1) ?? 'page-1'), has: page => all.layout.pages.some(({id}) => id === page), show: page => opened.push(page)}
    };
    const commands = new Commands(all, model, view, {fail(error) { throw error; }, examine: async () => [], record: all.record, printReport: ({selection}) => { printed.push(selection); return true; }});
    const places = [];
    const walk = (node, page) => { if (node.item) places.push({...node, page}); (node.items ?? []).forEach(child => walk(child, page)); };
    all.layout.pages.forEach(page => walk(page, page.id));
    /** A box can stand on several pages, with commands of its own at each place. Without a page the event happens at the question itself. */
    const happen = async (type, item, page) => {
        const cell = model.cell(item), place = places.find(node => node.item === item && (page ? node.page === page : node.kind === 'field'));
        if (page && !place) throw new Error(`${page} has no box ${item}`);
        if (place?.commands?.[type]) await commands.execute(place.commands[type], {items: {item: cell}});
        for (const event of all.behaviour.events) if (event.on === type && event.items?.includes(item)) await commands.execute(event.command, {items: {item: cell}});
    };
    const form = {
        data: all, model, opened, printed, cell: item => model.cell(item), holds: condition => model.holds(condition, {}),
        text: item => model.cell(item).answer.text,
        texts: items => Object.fromEntries(items.map(item => [item, form.text(item)])),
        async type(item, text) {
            const cell = model.cell(item);
            model.edit([[cell, text === false ? model.unset(cell) : canonicalAnswer(cell, String(text))]]);
            await happen('change', item);
        },
        /** Double click in a box. The replies answer the questions of the form in turn: true, false or a line of a list. */
        async press(item, ...replies) {
            talk.said.length = 0;
            talk.replies = replies;
            await happen('doubleClick', item);
            return talk.said.splice(0);
        },
        /** Double click in the box as it stands on this page. */
        async pressOn(page, item, ...replies) {
            talk.said.length = 0;
            talk.replies = replies;
            await happen('doubleClick', item, page);
            return talk.said.splice(0);
        },
        async change(item, text, ...replies) {
            talk.said.length = 0;
            talk.replies = replies;
            await form.type(item, text);
            return talk.said.splice(0);
        },
        say: message => view.wording(message, {}),
        run: (name, given) => commands.execute({name, with: given}, {}),
        errors: () => model.findings(['save'], {submission: 'save'}).filter(({kind, severity}) => kind !== 'check' || severity === 'error')
            .map(finding => ({kind: finding.id ?? finding.kind, items: finding.cells.map(cell => cell.id), text: finding.message && view.wording(finding.message, {})})),
        changes: () => Object.fromEntries(Object.entries(model.patch().set).map(([item, value]) => [item, Array.isArray(value) ? value[1] : value]))
    };
    model.edit(Object.entries(answers).map(([item, text]) => [model.cell(item), canonicalAnswer(model.cell(item), String(text))]));
    return form;
}

const whole = (file, root = 1) => fs.readFileSync(path.join(LOCAL.originalPages[root], file), 'latin1');
const pages = new Map();
/** Source of a function of an original page, without its comments, which hold brackets of their own. */
function source(file, name, root) {
    const key = root + file;
    if (!pages.has(key)) {
        // What the server wrote into calcWeek is given by the test; its braces belong to the page and not to the script.
        const page = whole(file, root).replace(/<%=\s*sDate\s*%>/g, '__START__').replace(/<%=[^%]*props\.getProperty\("c_EDD", ""\)\)?\s*%>/g, '__EDD__')
            .replace(/<%[\s\S]*?%>/g, '');
        pages.set(key, page.split('\n').filter(line => !line.trim().startsWith('//')).join('\n'));
    }
    const page = pages.get(key);
    const start = page.search(new RegExp('function\\s+' + name + '\\s*\\('));
    if (start < 0) throw new Error(`${file} has no function ${name}`);
    let depth = 0, at = page.indexOf('{', start);
    do {
        if (page[at] === '{') depth++;
        else if (page[at] === '}') depth--;
        at++;
    } while (depth);
    return page.slice(start, at);
}

/** Functions of the page for dates, with the three values that they share. */
const DATES = ['isInteger', 'stripCharsInBag', 'daysInFebruary', 'DaysArray', 'isDate', 'valDate'];
const SHARED = 'var dtCh = "/", minYear = 1900, maxYear = 9900, strYr, month, day, year, height, weight, weightM, feet, inch, varMonth, varDate, fieldObj; function showHideBox() {} function recheckForm() {}';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** FrmGraphicAR.getStartDate: 280 days before the due date, in the wording that the server wrote into the page. */
function startOf(due) {
    const [day, month, year] = due.split('/').map(Number);
    const start = new Date(Date.UTC(year, month - 1, day - 280));
    return `${MONTHS[start.getUTCMonth()]} ${String(start.getUTCDate()).padStart(2, '0')}, ${start.getUTCFullYear()}`;
}

/**
 * Runs functions of an original page with the given boxes.
 *
 * @param call JavaScript text of the call; a box is an object with its value
 * @return the boxes and what was asked and said
 */
function original(file, names, call, boxes, {root = 1, replies = [], savedDue = boxes.c_EDD ?? '', today} = {}) {
    const said = [];
    const form = Object.fromEntries(Object.entries(boxes).map(([name, value]) => [name, typeof value === 'object' ? value : {name, value: String(value), focus() {}, select() {}}]));
    const script = SHARED + names.map(name => source(file, name, root)).join('\n').replaceAll('__START__', savedDue && startOf(savedDue)).replaceAll('__EDD__', savedDue);
    const clock = today ? class extends Date { constructor(...parts) { super(...parts.length ? parts : [today]); } } : Date;
    // The name of a box is also a name of the page, as in the browsers for which these pages were written.
    new Function('form', 'document', 'alert', 'confirm', 'Date', `with (form) { ${script}\n ${call}; }`)(
        form, {forms: [Object.assign(form, {elements: Object.values(form)})], getElementById: name => form[name]}, message => said.push(['alert', message]), message => { said.push(['confirm', message]); return replies.length ? replies.shift() : true; }, clock);
    return {said, values: Object.fromEntries(Object.keys(boxes).map(name => [name, form[name].value]))};
}

module.exports = {DATES, open, original, read, source, whole};
