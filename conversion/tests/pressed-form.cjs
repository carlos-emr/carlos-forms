/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/**
 * A converted form as a clinician uses it: what is typed, double-clicked and printed, and what the page asks and says. The functions of the original pages run beside it.
 * For the growth charts, the health passport and the forms of the Mental Health Act. Every person in these tests is made up (FAKE).
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {registerHooks} = require('node:module');
const path = require('node:path');
const {CHART, LOCAL, begin, browse, load, open, read} = require('./visits-form.cjs');

// The questions of the page are answered by the test: this module stands in for its dialogs.
const talk = globalThis.pressedTalk = {said: [], replies: []};
const DIALOGS = `const talk = globalThis.pressedTalk;
export const isDialogOpen = () => false;
export function tickButtons() { throw new Error('Unexpected selection buttons'); }
export async function inform(message) { talk.said.push(['alert', [].concat(message).join(' ')]); return true; }
export async function confirm(message) { talk.said.push(['confirm', message]); return talk.replies.length ? talk.replies.shift() : true; }
export function showDialog() { throw new Error('An unexpected window'); }`;
registerHooks({load: (url, context, next) => url.endsWith('/native-form/dialogs.js') ? {format: 'module', source: DIALOGS, shortCircuit: true} : next(url, context)});

/** @param options as for open; without saved answers the record is new and starts with the answers of the chart */
async function use(id, options = {}) {
    const [{wording, show, useMessages}, {canonicalAnswer}] = await Promise.all(['messages', 'controls'].map(load));
    const form = await (options.saved ? open : begin)(id, options);
    const {data: all, model, commands} = form;
    useMessages(all.messages, 'en');
    const say = (message, scope = {}) => wording(message, json => show(model.value(json, scope)));
    Object.assign(commands.view, {wording: say, textOf: ({message}) => say(message), nameOf: cell => cell.question.text});
    const printed = [];
    commands.session.printReport = async given => { printed.push(given.selection); return true; };
    /** The page asks which of these; the reply is a label, or nothing to cancel. */
    commands.choose = async ({title, options: choices, as}, scope) => {
        talk.said.push(['choose', say(title, scope), choices.map(({label}) => say(label, scope))]);
        const chosen = choices.find(({label}) => say(label, scope) === talk.replies[0]);
        talk.replies.shift();
        if (chosen) scope.variables[as] = chosen.value;
        return Boolean(chosen);
    };
    const talkOf = async (work, replies) => {
        talk.said.length = 0;
        talk.replies = replies;
        await work();
        return talk.said.splice(0);
    };
    const happen = async (type, item) => {
        for (const event of all.behaviour.events ?? []) if (event.on === type && event.items?.includes(item)) await commands.execute(event.command, {items: {item: model.cell(item)}});
    };
    return Object.assign(form, {
        printed, say,
        /** Reads what is typed as the box of the question does. */
        async type(item, text) {
            const cell = model.cell(item);
            model.edit([[cell, canonicalAnswer(cell, String(text))]]);
            await happen('change', item);
        },
        async fill(values) { for (const [item, text] of Object.entries(values)) await form.type(item, text); },
        /** Double click in a box. The replies answer the questions of the page in turn. */
        press: (item, ...replies) => talkOf(() => happen('doubleClick', item), replies),
        push: (command, ...replies) => talkOf(() => commands.execute({name: command}, {}), replies),
        /** What stops or warns when this happens: [[severity, words]] */
        problems: event => model.findings([event], {submission: event === 'print' ? undefined : event}).map(({severity, message, kind}) => [severity, message ? say(message) : kind])
    });
}

/** Source of functions of an original page without the lines that are comments: their brackets do not count. */
function source(file, names, root) {
    const page = fs.readFileSync(path.join(LOCAL.originalPages[root], file), 'utf8').split(/\r?\n/).filter(line => !line.trim().startsWith('//')).join('\n');
    return names.map(name => {
        const start = page.search(new RegExp('function\\s+' + name + '\\s*\\('));
        if (start < 0) throw new Error(`${file} has no function ${name}`);
        let depth = 0, at = page.indexOf('{', start);
        do {
            if (page[at] === '{') depth++;
            else if (page[at] === '}') depth--;
            at++;
        } while (depth);
        return page.slice(start, at);
    }).join('\n');
}

/** The words that CARLOS keeps outside its pages. */
const bundle = () => Object.fromEntries(fs.readFileSync(path.join(LOCAL.originals, 'src/main/resources/oscarResources_en.properties'), 'utf8').split(/\r?\n/)
    .filter(line => /^[\w.]+\s*=/.test(line)).map(line => [line.split('=')[0].trim(), line.slice(line.indexOf('=') + 1).trim()]));

/**
 * Functions of an original page with boxes that hold these values.
 *
 * @param root 0 for original CARLOS, 1 for OSCAR 19
 * @param written what the server wrote into the script: {expression of the page: text}
 * @param globals variables of the page that these functions use, as the page declares them
 */
function original(file, names, values, {root = 1, written = {}, agrees = true, globals = ''} = {}) {
    const said = [];
    const boxes = Object.entries(values).map(([name, value]) => ({name, value, focus() {}}));
    const byName = Object.fromEntries(boxes.map(box => [box.name, box]));
    const script = source(file, names, root).replace(/<carlos:encode value='(<%=.*?%>)'[^>]*?\/>/g, '$1').replace(/<fmt:message key='([^']*)'\/>/g, (_, key) => bundle()[key])
        .replace(/<%=\s*([\s\S]*?)\s*%>/g, (_, code) => {
        const key = Object.keys(written).find(name => code.includes(name));
        if (!key) throw new Error(`${file}: ${code} is not given`);
        return written[key];
    });
    const run = new Function('document', 'alert', 'confirm', `var height, weight, weightM, feet, inch;\n${globals}\n${script}\nreturn {${names}};`)({forms: [Object.assign(Object.create(byName), {elements: boxes})]},
        message => said.push(['alert', message]), message => { said.push(['confirm', message]); return agrees; });
    return {boxes: byName, said, call: (name, box) => box === undefined ? run[name]() : run[name](byName[box])};
}

/** The page in a real browser. The answers of a new record are the ones that the server would have taken from the chart. */
async function seen(id, options, work) {
    const form = options.saved ? null : await begin(id, options);
    const initial = form ? Object.fromEntries(read(id, 'form').pages.flatMap(({items}) => items).map(({id: item}) => [item, form.text(item)]).filter(([, text]) => text !== null)) : {};
    const opened = await browse(id, {...options, facts: Object.fromEntries(Object.entries({...CHART, ...options.facts}).filter(([, value]) => value !== null)), initial});
    const {page, dialog} = opened, sent = [];
    page.on('request', request => { if (request.method() === 'POST') sent.push(new URL(request.url()).pathname); });
    try {
        await work(Object.assign(opened, {
            sent: name => sent.filter(address => new RegExp(name, 'i').test(address)).length,
            button: name => page.locator('#native-form').getByRole('button', {name, exact: true}).first(),
            /** What the page asks; the reply is the name of a button. */
            async answer(words, reply) {
                await dialog().getByText(words).waitFor({timeout: 10000});
                await dialog().getByRole('button', {name: reply, exact: true}).click();
            }}));
        assert.deepEqual(opened.faults, []);
    } finally {
        await opened.close();
    }
}

module.exports = {CHART, LOCAL, begin, browse, load, open, original, read, seen, use};
