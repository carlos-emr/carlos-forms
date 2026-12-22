/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/**
 * Draws an original page in Chromium and reads what stands beside, above and before each of its controls.
 *
 * The page is drawn without its server: scriptlets and scripts are left out, words of the message file are put in, and every part that the page kept out of sight at first is
 * shown. No record is opened and nothing is sent.
 */
const fs = require('node:fs');
const path = require('node:path');
const LOCAL = JSON.parse(fs.readFileSync(path.join(__dirname, '../local.json'), 'utf8'));

/** The two editions: original CARLOS and OSCAR 19, as in local.json. */
const EDITIONS = {carlos: 0, oscar: 1};

function resources(root, language = 'en') {
    const file = path.join(root.replace(/\/src\/main\/.*/, '/src/main/resources'), `oscarResources_${language}.properties`);
    const lines = fs.readFileSync(file, 'latin1').replace(/\\\r?\n[ \t]*/g, '').split(/\r?\n/);
    const plain = text => text.replace(/\\u([0-9a-fA-F]{4})/g, (_, code) => String.fromCharCode(parseInt(code, 16))).replace(/\\(.)/g, '$1');
    return new Map(lines.map(line => /^\s*([\w.\-]+)\s*[=:]\s*(.*?)\s*$/.exec(line)).filter(Boolean).map(([, key, text]) => [key, plain(text)]));
}

/** Source of the page with its words and without its programs. */
function markup(file, edition = 'oscar') {
    const root = LOCAL.originalPages[EDITIONS[edition]];
    const words = resources(root);
    const missing = [];
    const html = fs.readFileSync(path.join(root, file), 'utf8')
        .replace(/<%--[\s\S]*?--%>|<script\b[\s\S]*?<\/script>|<!--[\s\S]*?-->/gi, '')
        .replace(/<(?:fmt|bean):message\s+key\s*=\s*["']([^"']+)["']\s*(?:\/>|>\s*<\/(?:fmt|bean):message>)/g, (_, key) => words.get(key) ?? (missing.push(key), `[${key}]`))
        .replace(/<%[\s\S]*?%>/g, '')
        .replace(/display\s*:\s*none/gi, '')
        .replace(/<(\/?)html:form\b[^>]*>/g, '<$1form>')
        .replace(/<\/?(?:html|bean|fmt|c|security|carlos|e|logic):[^>]*>|<base\b[^>]*>|<link\b[^>]*>/gi, '');
    if (missing.length) throw new Error(`${file}: no words for ${missing.join(', ')}`);
    return html;
}

/* Runs in the page. */
function look() {
    const clean = text => text.replace(/[\s\u00a0]+/g, ' ').trim();
    const seen = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!clean(node.data) || node.parentElement.closest('option, textarea, style, title')) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const box of range.getClientRects()) seen.push({node, box});
    }
    const cellOf = element => element.closest('td, th');
    const rowOf = element => element.closest('tr');
    const words = element => clean([...element.childNodes].map(function read(node) {
        return node.nodeType === 3 ? node.data : node.nodeType !== 1 || node.matches('option, textarea, select, script, style') ? ' ' : node.tagName === 'BR' ? ' ' : [...node.childNodes].map(read).join('') + (node.matches('td, th, tr, div, p') ? ' ' : '');
    }).join(''));
    const isControl = 'input:not([type=hidden]), select, textarea';
    const cells = [...document.querySelectorAll('td, th')].filter(cell => !cell.querySelector(isControl) && !cell.querySelector('td, th') && words(cell)).map(cell => ({box: cell.getBoundingClientRect(), text: words(cell), cell}));
    return [...document.forms[0].elements].map((element, index) => {
        const {type, name} = element;
        if (type === 'hidden') return {index, name, type};
        const box = element.getBoundingClientRect(), x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2;
        const table = element.closest('table');
        // The nearest words after and before the control in reading order, up to the next control.
        const beside = step => {
            const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
            nodes.currentNode = element;
            let text = '';
            for (let node = step > 0 ? nodes.nextNode() : nodes.previousNode(); node; node = step > 0 ? nodes.nextNode() : nodes.previousNode()) {
                if (node.nodeType === 3) {
                    if (node.parentElement.closest('option, textarea')) continue;
                    if (clean(node.data)) text = step > 0 ? text + ' ' + clean(node.data) : clean(node.data) + ' ' + text;
                } else if (node.matches(isControl) || clean(text) && node.matches('br, td, th, tr, table, p, div')) break;
            }
            return clean(text);
        };
        const row = rowOf(element);
        const above = cells.filter(entry => entry.box.bottom <= box.top + 1 && entry.box.left <= x && entry.box.right >= x && entry.cell.closest('table') === table).sort((one, other) => other.box.bottom - one.box.bottom);
        return {index, name, type, page: element.closest('[id^=page]')?.id ?? null, before: beside(-1), after: beside(1),
            line: row ? [...row.cells].filter(cell => !cell.querySelector(isControl)).map(words).filter(Boolean) : [], above: above.map(({text}) => text),
            readOnly: element.readOnly || element.disabled, length: element.maxLength > 0 ? element.maxLength : null};
    });
}

/**
 * Controls of original pages in the order of document.forms[0].elements, which is how the scripts of these pages count them.
 *
 * @param wanted [[file, edition], …]
 */
async function controls(...wanted) {
    const {chromium} = require('playwright');
    const browser = await chromium.launch();
    try {
        const out = [];
        for (const [file, edition] of wanted) {
            const context = await browser.newContext({viewport: {width: 1200, height: 1000}, offline: true});
            const page = await context.newPage();
            await page.setContent(markup(file, edition), {waitUntil: 'domcontentloaded'});
            out.push(await page.evaluate(look));
            await context.close();
        }
        return out;
    } finally {
        await browser.close();
    }
}

/** Name of a question as the page of CARLOS says it: the label of its control first, then the words of form.json. */
function names(directory, language = 'en') {
    const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
    const [form, layout] = [read('form'), read('layout')];
    const root = directory.replace(/\/alternates\/.*/, '');
    const words = file => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).messages : {};
    const messages = {...words(path.join(root, 'locale/en.json')), ...words(path.join(root, `locale/${language}.json`))};
    const text = value => value && typeof value === 'object' ? messages[value.text] : value;
    const out = new Map();
    for (const page of form.pages) for (const question of page.items ?? []) {
        const [label, own] = [text(layout.controls?.[question.id]?.label), text(question.text)];
        out.set(question.id, {name: label ?? own ?? question.id, label, own, type: question.type});
    }
    return out;
}

module.exports = {LOCAL, controls, markup, names, resources};
