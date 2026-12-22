/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/** Runs the script of an original questionnaire page beside the converted form. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {controls, resources} = require('./original-page.cjs');
const {LOCAL, browse, load, open, read} = require('./visits-form.cjs');

const ROOTS = {oscar: 1, carlos: 0};

/** The page's own functions and those of formScripts.js, without the parts that the server filled in. */
function script(file, edition) {
    const root = LOCAL.originalPages[ROOTS[edition]];
    const words = resources(root);
    const page = fs.readFileSync(path.join(root, file), 'utf8').replace(/<%--[\s\S]*?--%>/g, '').replace(/<(?:fmt|bean):message\s+key\s*=\s*["']([^"']+)["']\s*\/>/g, (_, key) => words.get(key))
        .replace(/<%[\s\S]*?%>/g, '');
    const own = [...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(([, body]) => body);
    if (!page.includes('formScripts.js')) return own.join('\n;\n');
    const shared = [root, root.replace('/WEB-INF/jsp', '')].map(folder => path.join(folder, 'formScripts.js')).find(name => fs.existsSync(name));
    return [...own, fs.readFileSync(shared, 'utf8')].join('\n;\n');
}

/**
 * An original page whose controls are plain objects.
 *
 * @param elements result of controls() for this page
 * @param shown id of the part of the page that is shown at first; the others are out of sight
 * @param isOpened the page was just opened: its first part has no style yet, and is not "block"
 */
function original(file, edition, elements, {shown, parts = [], accept = true, isOpened = false} = {}) {
    const boxes = elements.map(({name, type, length}) => ({name, type, value: '', checked: false, maxLength: length ?? -1, style: {}, className: '', focus() {}}));
    const said = {asked: [], alerted: [], opened: [], closed: 0, printed: 0};
    const places = Object.fromEntries(parts.map(id => [id, {id, style: {display: id !== shown ? 'none' : isOpened ? '' : 'block'}}]));
    const byName = new Proxy(boxes, {get: (all, name) => name in all ? all[name] : all.find(box => box.name === name)});
    const form = new Proxy({}, {get: (_, name) => name === 'elements' ? byName : boxes.find(box => box.name === name), set: (_, name, value) => { said[name] = value; return true; }});
    const document = {forms: [form], getElementById: id => places[id] ?? boxes.find(box => box.name === id) ?? (places[id] = {id, style: {}}), all: places, write() {}};
    const context = vm.createContext({document, self: {}, console, Array, Math, parseFloat, parseInt, isNaN, setTimeout() {},
        confirm(message) { said.asked.push(message); return typeof accept === 'function' ? accept(message) : accept; }, alert(message) { said.alerted.push(message); },
        window: {open(url, name, look) { said.opened.push({url, look}); return {focus() {}}; }, close() { said.closed++; }, print() { said.printed++; }}});
    // "submit" of the form is one of its hidden boxes.
    vm.runInContext(script(file, edition), context, {filename: file});
    return {
        said, boxes, places,
        set(name, value = true) { const box = byName[name]; if (!box) throw new Error(`${file} has no ${name}`); if (typeof value === 'boolean') box.checked = value; else box.value = value; },
        text: name => byName[name].value,
        call(source) { said.asked.length = said.alerted.length = 0; return vm.runInContext(source, context); },
        shown: () => parts.filter(id => places[id].style.display !== 'none')
    };
}

/**
 * The converted form and its original with the same answers.
 *
 * @param pages {part of the original page: page of the package}
 */
function pair(id, file, pages) {
    const drawn = {};
    return {
        drawn,
        async draw() { const [oscar, carlos] = await controls([file, 'oscar'], [file, 'carlos']); Object.assign(drawn, {oscar, carlos}); },
        /** @param given {name: true or text} */
        page(edition, shown, given = {}, options = {}) {
            const made = original(file, edition, drawn[edition], {shown, parts: Object.keys(pages), ...options});
            for (const [name, value] of Object.entries(given)) made.set(name, value);
            return made;
        },
        async form(shown, given = {}, options) {
            const made = await open(id, options);
            for (const [name, value] of Object.entries(given)) await made.type(name, value);
            if (pages[shown]) made.model.setPage(pages[shown]);
            return made;
        }
    };
}

/** Ids of the questions that CARLOS asks at these events, before it goes on. */
const asked = (made, events) => made.findings(events).filter(({severity}) => severity === 'confirm').map(({id}) => id);

/** What the box makes of a typed text: {text} that will be stored, or {problem} with the words at the box. */
async function typed(made, item, text) {
    const {typedAnswer} = await load('controls');
    const cell = made.model.cell(item);
    const {text: stored, problem} = typedAnswer({question: cell.question, base: cell.base}, text);
    return problem ? {problem} : {text: stored};
}

/** Leaves the text in the box as a clinician does. A text that is no date or number stays there as a problem. */
async function enter(made, item, text) {
    const {typedAnswer} = await load('controls');
    const cell = made.model.cell(item);
    made.model.edit([[cell, typedAnswer({question: cell.question, base: cell.base}, text)]]);
}

/** Texts of a package in the other languages that are neither English nor in the message files of CARLOS or OSCAR 19. */
function translatedAnew(id) {
    const plain = text => text.replace(/<[^>]*>/g, ' ').replace(/[\s:]+/g, ' ').trim().toLowerCase(), english = read(id, 'locale/en').messages;
    return ['fr', 'es', 'pl', 'pt-BR'].flatMap(language => {
        const known = new Set(Object.values(ROOTS).flatMap(index => [...resources(LOCAL.originalPages[index], language.replace('-', '_')).values()].map(plain)));
        return Object.entries(read(id, `locale/${language}`).messages).filter(([key, text]) => text !== english[key] && !known.has(plain(text))).map(([key, text]) => `${language} ${key}: ${text}`);
    });
}

/**
 * Types a date that does not exist and presses Print twice: the first question is answered with Cancel, the second with "Print as it is".
 *
 * @return {asked: words of the question, printed: [prints after Cancel, prints after the other answer], posts: what was sent, shown: the text in the box afterwards, faults}
 */
async function printWithWrongDate(id, item, text) {
    const {page, field, dialog, faults, close} = await browse(id);
    const posts = [], printed = [];
    page.on('request', request => { if (request.method() === 'POST') posts.push(new URL(request.url()).pathname); });
    let asked;
    try {
        await page.evaluate(() => { window.papers = 0; window.print = () => { window.papers++; }; window.presses = []; for (const type of ['pointerdown', 'pointerup', 'click']) addEventListener(type, event => window.presses.push([type, event.target.textContent?.trim().slice(0, 20), Math.round(scrollY)]), true); });
        await field(item).fill(text);
        for (const answer of ['Cancel', 'Print as it is']) {
            await page.locator('#native-form').getByRole('button', {name: 'Print', exact: true}).first().click();
            await dialog().waitFor().catch(async error => {
                const state = await page.evaluate(() => ({presses: window.presses, papers: window.papers, scrolled: Math.round(scrollY), dialogs: [...document.querySelectorAll('dialog')].map(node => [node.open, node.innerText]), problems: document.querySelector('.nf-problems')?.innerText}));
                throw new Error(`no question before "${answer}": ${JSON.stringify(state)}\n${faults.join('\n')}\n${error.message}`);
            });
            asked = (await dialog().innerText()).replace(/\s+/g, ' ');
            await dialog().getByRole('button', {name: answer, exact: true}).click();
            // The window has gone before its command has ended, and a button does nothing while its own command runs.
            await page.locator('dialog.nf-dialog').waitFor({state: 'detached'});
            printed.push(await page.evaluate(() => window.papers));
        }
        return {asked, printed, posts: posts.filter(name => /save/i.test(name)), shown: await field(item).inputValue(), faults};
    } finally { await close(); }
}

module.exports = {ROOTS, asked, controls, enter, original, pair, printWithWrongDate, script, translatedAnew, typed};
