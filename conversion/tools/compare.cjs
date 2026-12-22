/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
// compare.cjs [--print] [layout name ...]: shows every page of a form in the previous renderer and in the new runtime
// counts the pixels that differ and compares the size, font and colour of every control and cell. Pictures of a page with a difference are kept in build/compare/.
const fs = require('node:fs');
const path = require('node:path');
const {launchBrowser, payloads, mount} = require('./oldview.cjs');
const home = path.join(__dirname, '..');
const runtime = JSON.parse(fs.readFileSync(path.join(home, 'local.json'), 'utf8')).runtime;
const {start} = require(path.join(runtime, 'scripts/native-form-browser/server.js'));
const {STYLES, measure, compareMeasures} = require('./measure.js');
const {pageData} = require(path.join(runtime, 'scripts/native-form-browser/page-data.js'));
const args = process.argv.slice(2);
const media = args.includes('--print') ? 'print' : 'screen';
const why = args.includes('--why');
const names = args.filter(arg => !arg.startsWith('--'));
const jobs = JSON.parse(fs.readFileSync(path.join(home, 'build/jobs.json'))).filter(job => !job.controller && (!names.length || names.includes(job.name)));
const out = path.join(home, 'build/compare');
const WIDTH = 1280;

/** An alternate shares every file that it does not have. */
function directory(job) {
    const root = path.join(home, job.out, job.id);
    if (!job.suffix) return root;
    const name = /^-[a-z]/i.test(job.suffix) ? job.suffix.slice(1) : 'build' + job.suffix;
    const merged = path.join(home, 'build/alternates', job.name);
    fs.rmSync(merged, {recursive: true, force: true});
    fs.cpSync(root, merged, {recursive: true, filter: file => !file.includes('alternates')});
    const own = path.join(root, 'alternates', name);
    const base = JSON.parse(fs.readFileSync(path.join(root, 'form.json')));
    fs.cpSync(own, merged, {recursive: true});
    fs.writeFileSync(path.join(merged, 'form.json'), JSON.stringify({...base, ...JSON.parse(fs.readFileSync(path.join(own, 'form.json')))}));
    return merged;
}

/** Media of a package are `assets/<name>` there and `media/<name>` in its authoring directory. */
function served(root) {
    const target = path.join(home, 'build/served', path.basename(root));
    fs.rmSync(target, {recursive: true, force: true});
    fs.mkdirSync(target, {recursive: true});
    if (fs.existsSync(path.join(root, 'media'))) fs.cpSync(path.join(root, 'media'), path.join(target, 'assets'), {recursive: true});
    return target;
}

/** Words, controls and pictures of the sheet in order, each with its place and the style of the elements around it. */
function outline(root) {
    const base = root.getBoundingClientRect(), out = [];
    let isOpen = false; // the last text ended within a word, which can go on in the next element
    const add = (text, box, element) => {
        if (box.width || box.height) out.push({text, box: [box.x - base.x, box.y - base.y, box.width, box.height].map(value => Math.round(value * 10) / 10), element});
    };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeType !== 3) {
            if (!node.matches('span,b,i,u,em,strong,small,big,font,sup,sub,label')) isOpen = false;
            if (node.matches('input,select,textarea,img,button,hr')) add('<' + node.localName + '>' + (node.localName === 'button' ? node.textContent.trim() : ''), node.getBoundingClientRect(), node);
        } else if (!node.parentElement.closest('option,textarea,button,script,style')) {
            const range = document.createRange();
            for (const word of node.data.matchAll(/\S+/g)) {
                range.setStart(node, word.index);
                range.setEnd(node, word.index + word[0].length);
                if (isOpen && !word.index && out.length) out.at(-1).text += word[0];
                else add(word[0], range.getBoundingClientRect(), node.parentElement);
            }
            if (node.data) isOpen = !/\s$/.test(node.data);
        }
    }
    window.__outline = out.map(({element}) => element);
    return out.map(({text, box}) => ({text, box}));
}

/** Styles of the elements around the numbered items. */
function chains(indexes) {
    return indexes.map(index => {
        const chain = [];
        for (let at = window.__outline[index]; at && !at.matches('#sheet, .nf-sheet'); at = at.parentElement) {
            const style = getComputedStyle(at), rect = at.getBoundingClientRect();
            chain.push({tag: at.localName, size: [rect.width, rect.height].map(Math.round), style: Object.fromEntries([...style].filter(name => !name.startsWith('--')).map(name => [name, style.getPropertyValue(name)]))});
        }
        return chain;
    });
}

/** Numbers of the first items that moved, changed their words or their colour. Items after a changed word are not compared. */
function moved(before, after) {
    const found = [];
    for (let index = 0; index < Math.max(before.length, after.length) && found.length < 2; index++) {
        const [a, b] = [before[index], after[index]];
        if (!a || !b || a.text !== b.text) return {found, words: `#${index} ${JSON.stringify(a?.text.slice(0, 60))} is now ${JSON.stringify(b?.text.slice(0, 60))} after ${JSON.stringify(before.slice(Math.max(0, index - 4), index).map(item => item.text).join(' '))}`};
        if (a.box.some((value, side) => Math.abs(value - b.box[side]) > 0.15)) found.push(index);
    }
    return {found};
}

/** What differs in the styles around one item that moved. */
function explain(a, b, before, after) {
    const ignored = /^(block-size|inline-size|width|height|perspective-origin|transform-origin|.*-block.*|.*-inline.*|user-select|-webkit-user-select|cursor|appearance|-webkit-(?!border).*|caret-color|column-rule.*|text-emphasis.*|unicode-bidi|isolation|position|outline.*|text-decoration|caption-side|top|left|right|bottom|overflow-.|background-color|border-image.*)$/;
    const parts = [];
    for (let depth = 0; depth < Math.min(before.length, after.length) && depth < 7; depth++) {
        const [x, y] = [before[depth], after[depth]];
        const silent = name => {
            const side = /^border-(top|right|bottom|left)-(style|color)$/.exec(name);
            return side && x.style[`border-${side[1]}-width`] === '0px' && y.style[`border-${side[1]}-width`] === '0px' ||
                name === 'box-sizing' && ['padding-left', 'padding-top', 'border-left-width', 'border-top-width'].every(part => parseFloat(x.style[part]) === 0 && parseFloat(y.style[part]) === 0);
        };
        const different = Object.keys(x.style).filter(name => !ignored.test(name) && !silent(name) && x.style[name] !== y.style[name]);
        if (different.length || x.tag !== y.tag || x.size.join() !== y.size.join())
            parts.push(`      ${x.tag}/${y.tag} ${x.size.join('x')} -> ${y.size.join('x')} ${different.slice(0, 7).map(name => `${name}: ${x.style[name].slice(0, 60)} -> ${y.style[name].slice(0, 60)}`).join('; ')}`);
    }
    return `${a.text.slice(0, 50)} [${a.box}] -> [${b.box}]\n` + parts.join('\n');
}

const settle = page => page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => image.complete ? null : new Promise(done => { image.onload = image.onerror = done; })));
});

/** Number of the page on the screen, from 0. */
const shownPage = page => page.locator('#sheet > section').evaluateAll(list => list.findIndex(section => !section.hidden));

/** Turns to a page with the form's own control, as a user does. Anything else could leave the first page on the screen unnoticed. */
async function turn(page, index) {
    const id = await page.locator('#sheet > section').nth(index).getAttribute('id');
    const tab = page.locator('#pages:not([hidden]) button').nth(index);
    const direct = page.locator(`#sheet button[aria-controls="${id}"]:not([data-aid])`).first();
    for (let at = await shownPage(page); at !== index; at = await shownPage(page)) {
        const step = page.locator(`#sheet [data-step=${at < index ? 'next' : 'previous'}]:visible`).first();
        if (await tab.count() && await tab.isVisible()) await tab.click();
        else if (await step.count()) await step.click();
        else {
            if (await direct.count() && !await direct.isVisible()) await page.locator('#sheet button[aria-expanded=false]').first().click();
            await direct.click({timeout: 5000});
        }
        if (await shownPage(page) === at) throw new Error(`page ${index + 1} cannot be reached from page ${at + 1} in the previous renderer`);
    }
}

/** What identifies a page to a person: its questions and its words. Values and buttons are left out. */
function identity(root) {
    const shown = node => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden';
    const questions = [...root.querySelectorAll('input,select,textarea')].filter(node => shown(node) && (node.dataset.item || node.dataset.binding || node.name))
        .map(node => node.dataset.item || node.dataset.binding || node.name);
    const words = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode())
        if (node.data.trim() && !node.parentElement.closest('option,textarea,button,script,style') && shown(node.parentElement)) words.push(...node.data.trim().split(/\s+/));
    return {questions: [...new Set(questions)], words};
}

/** Null when both sides show the same page, else what differs. No picture is compared before this. */
function otherPage(before, after, keys) {
    const link = name => keys[name] ?? name;
    const [one, two] = [new Set(before.questions.map(link)), new Set(after.questions)];
    const lost = [...one].filter(id => !two.has(id)), added = [...two].filter(id => !one.has(id));
    if (lost.length || added.length) return `other questions: ${lost.length} only before (${lost.slice(0, 8)}), ${added.length} only now (${added.slice(0, 8)})`;
    const heading = side => side.words.slice(0, 4).join(' ');
    if (heading(before) !== heading(after)) return `other heading: "${heading(before)}" is now "${heading(after)}"`;
    const left = new Map();
    for (const word of after.words) left.set(word, (left.get(word) ?? 0) + 1);
    const missing = before.words.filter(word => { const n = left.get(word) ?? 0; left.set(word, n - 1); return n <= 0; });
    if (missing.length > before.words.length / 20) return `other words: ${missing.length} of ${before.words.length} are missing (${missing.slice(0, 12).join(' ')})`;
    return null;
}

/** Shows one page after the other. The browser page stays as it is until the next one is asked for. */
async function* oldPages(browser, job, kept, words) {
    for (const payload of payloads(job)) {
        payload.values = {};
        if (payload.context.rowDetails) payload.context.rowDetails = {...payload.context.rowDetails, ...words};
        else Object.assign(payload.context, words);
        const {page} = await mount(browser, payload, {viewport: {width: WIDTH, height: 960}});
        const mode = payload.context.geometry?.navigation.mode;
        const wanted = payload.context.pageNumber ? [payload.context.pageNumber - 1] : [...payload.definition.pages.keys()].filter(index => kept.includes(index + 1));
        for (const index of wanted) {
            await page.emulateMedia({media: 'screen'});
            if (mode !== 'spread' && !payload.context.pageNumber && payload.definition.pages.length > 1) await turn(page, index);
            await page.evaluate(() => {
                document.activeElement?.blur();
                scrollTo(0, 0);
                for (const node of document.querySelectorAll('.native-counter, .native-counter-summary, .native-note-slot')) node.remove();
            });
            await page.emulateMedia({media});
            await settle(page);
            yield await taken(page, '#sheet');
            if (mode === 'spread') break;
        }
        await page.close();
    }
}

async function taken(page, selector) {
    const sheet = page.locator(selector);
    return {page, picture: await sheet.screenshot({animations: 'disabled'}), identity: await sheet.evaluate(identity), outline: await sheet.evaluate(outline), measures: await sheet.evaluate(measure, STYLES)};
}

/**
 * A record whose printed values all differ, for both sides: the old renderer gets the text by its own name, the new runtime the
 * stored columns. A value that the converter took for fixed words, or bound to the wrong column, then shows in the comparison.
 */
function record(root, displays, facts) {
    const form = JSON.parse(fs.readFileSync(path.join(root, 'form.json')));
    const types = Object.fromEntries(form.pages.flatMap(page => page.items ?? []).map(item => [item.id, item.type]));
    const values = {}, words = {};
    for (const [name, parts] of Object.entries(displays)) {
        words[name] = parts.map(part => {
            if (typeof part !== 'string') part = part.sample ?? '';
            if (!part.startsWith('\u27e6')) return part;
            const column = part.slice(1, -1), number = Object.keys(values).length;
            values[column] ??= types[column] === 'date' ? `2011-02-${String(number % 28 + 1).padStart(2, '0')}` : `Zq${number}`;
            return types[column] === 'date' ? values[column].replaceAll('-', '/') : values[column];
        }).join('');
    }
    return {values, words, facts};
}

async function* newPages(browser, server, job, problems, given) {
    const root = directory(job);
    const first = pageData(root, {facts: {...job.studyID ? {'enrolment.studyId': job.studyID} : {}, ...given.facts},
        answers: {values: Object.fromEntries(Object.entries(given.values).map(([key, value]) => [key, ['VALUE', value]])), rows: {}}});
    const assets = served(root);
    const spread = first.layout.navigation?.show === 'spread' || first.layout.navigation?.show === 'all';
    for (const {id} of spread ? first.layout.pages.slice(0, 1) : first.layout.pages) {
        const data = structuredClone(first);
        if (data.layout.pages.length > 1) data.layout.navigation = {...data.layout.navigation, initial: id};
        const page = await browser.newPage({viewport: {width: WIDTH + 24, height: 960}, locale: 'en-CA', timezoneId: 'America/Toronto', deviceScaleFactor: 1});
        page.on('pageerror', error => problems.push(error.message));
        page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(message.text().slice(0, 300)); });
        await page.goto(server.origin + server.backend.add(data, {assets}));
        await page.waitForSelector('#native-form[data-state]', {timeout: 20000});
        await page.evaluate(() => document.activeElement?.blur());
        await page.emulateMedia({media});
        await settle(page);
        if (!await page.locator('.nf-sheet').count()) throw new Error('not shown: ' + problems.join('; '));
        // The title and the notices of the program stand above the sheet. They are not part of the form.
        await page.evaluate(() => { for (const node of document.querySelectorAll('.nf-header, .nf-notices')) node.style.display = 'none'; });
        yield await taken(page, '.nf-sheet');
        await page.close();
    }
}

/** Number of pixels that differ visibly, with a picture of the differences. */
async function difference(page, before, after) {
    return page.evaluate(async ([one, two]) => {
        const load = async data => createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob());
        const [a, b] = [await load(one), await load(two)];
        const [width, height] = [Math.max(a.width, b.width), Math.max(a.height, b.height)];
        const pixels = image => {
            const context = Object.assign(document.createElement('canvas'), {width, height}).getContext('2d');
            context.drawImage(image, 0, 0);
            return context.getImageData(0, 0, width, height);
        };
        const [p, q] = [pixels(a), pixels(b)];
        const result = new ImageData(width, height);
        let count = 0, top = height, bottom = 0;
        for (let i = 0; i < p.data.length; i += 4) {
            const gap = Math.max(...[0, 1, 2, 3].map(k => Math.abs(p.data[i + k] - q.data[i + k])));
            const shade = 255 - (255 - p.data[i]) / 5;
            result.data.set(gap > 24 ? [255, 0, 0, 255] : [shade, shade, shade, 255], i);
            if (gap > 24) { count++; const y = Math.floor(i / 4 / width); top = Math.min(top, y); bottom = Math.max(bottom, y); }
        }
        const canvas = Object.assign(document.createElement('canvas'), {width, height});
        canvas.getContext('2d').putImageData(result, 0, 0);
        return {count, top, bottom, before: [a.width, a.height], after: [b.width, b.height], picture: canvas.toDataURL('image/png').split(',')[1]};
    }, [before.toString('base64'), after.toString('base64')]);
}

async function examine(desk, name, number, before, after, keys, result, problems) {
    const stem = path.join(out, name);
    const keep = found => {
        fs.writeFileSync(stem + '-old.png', before.picture);
        fs.writeFileSync(stem + '-new.png', after.picture);
        if (found) fs.writeFileSync(stem + '-diff.png', Buffer.from(found.picture, 'base64'));
    };
    for (const end of ['old', 'new', 'diff']) fs.rmSync(`${stem}-${end}.png`, {force: true});
    const other = otherPage(before.identity, after.identity, keys);
    if (other) {
        result.push('other page');
        problems.push(`page ${number}: NOT COMPARED, ${other}`);
        return keep();
    }
    const {found: places, words} = moved(before.outline, after.outline);
    if (words) problems.push(`page ${number}: ${words}`);
    const sizes = compareMeasures(before.measures, after.measures, name => keys[name] ?? name);
    if (sizes.problems.length) problems.push(`page ${number}: ${sizes.controls} of ${sizes.of[0]} controls and ${sizes.cells} of ${sizes.of[1]} cells differ, ${sizes.problems.slice(0, why ? 4 : 2).join(' | ')}`);
    const found = await difference(desk, before.picture, after.picture);
    result.push(found.count);
    if (!found.count) return;
    keep(found);
    problems.push(`page ${number}: ${found.count} pixels, rows ${found.top}-${found.bottom}, ${found.before.join('x')} -> ${found.after.join('x')}, ${places.length ? 'something moved' : 'nothing moved'}`);
    if (why) {
        const [one, two] = [await before.page.evaluate(chains, places), await after.page.evaluate(chains, places)];
        places.forEach((index, at) => problems.push(explain(before.outline[index], after.outline[index], one[at], two[at])));
    }
}

(async () => {
    fs.mkdirSync(out, {recursive: true});
    const browser = await launchBrowser({});
    const server = await start();
    const desk = await browser.newPage();
    let failed = 0;
    const table = fs.existsSync(path.join(home, 'build/compare.json')) ? JSON.parse(fs.readFileSync(path.join(home, 'build/compare.json'))) : {};
    for (const job of jobs) {
        const problems = [], result = [];
        try {
            if (!fs.existsSync(path.join(home, job.out, job.id, 'form.json'))) continue;
            const {keys, pages: kept, displays, facts} = JSON.parse(fs.readFileSync(path.join(home, 'build/merged.json')))[job.name];
            const given = record(directory(job), displays, facts);
            const [old, now] = [oldPages(browser, job, kept, given.words), newPages(browser, server, job, problems, given)];
            for (let number = 1; ; number++) {
                const [{value: before, done: isOldDone}, {value: after, done: isNewDone}] = [await old.next(), await now.next()];
                if (isOldDone && isNewDone) break;
                if (isOldDone || isNewDone) { problems.push(`page ${number} exists only ${isOldDone ? 'now' : 'before'}`); break; }
                await examine(desk, `${job.name}${media === 'print' ? '-print' : ''}-${number}`, number, before, after, keys, result, problems);
            }
        } catch (error) {
            problems.push('FAILED ' + error.message.slice(0, 500));
        }
        (table[job.name] ??= {})[media] = problems.length ? {pages: result, problems: [...new Set(problems)].slice(0, 12)} : {pages: result};
        if (problems.length) failed++;
        console.log(job.name, media, problems.length ? '\n    ' + [...new Set(problems)].slice(0, why ? 20 : 8).join('\n    ') : 'identical');
    }
    fs.writeFileSync(path.join(home, 'build/compare.json'), JSON.stringify(table, null, 1));
    await browser.close();
    await server.stop();
    process.exitCode = failed ? 1 : 0;
})();
