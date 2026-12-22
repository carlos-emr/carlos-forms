/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
// capture.cjs <jobs.json> <output directory> [id ...]: writes the rendered tree of every page of every layout.
const {readFileSync, writeFileSync, mkdirSync} = require('node:fs');
const {join} = require('node:path');
const {launchBrowser, payloads, mount} = require('./oldview.cjs');
const collect = readFileSync(join(__dirname, 'collect.js'), 'utf8').replace("'use strict';", '');
const states = [
    {name: 'disabled', from: ':disabled', to: ':enabled'},
    {name: 'hover', from: ':hover', to: ':not(:hover)'},
    {name: 'focus', from: ':focus', to: ':not(:focus)'}
];

async function captureLayout(browser, job) {
    const pages = [];
    const screens = payloads(job, true);
    for (const [number, payload] of screens.entries()) {
        const {page} = await mount(browser, payload, {marks: true});
        await page.evaluate(collect + '\nwindow.collectSheet = collectSheet;');
        const count = payload.definition.pages.length;
        const mode = payload.context.geometry?.navigation.mode;
        const wanted = payload.context.pageNumber ? [payload.context.pageNumber - 1] : [...Array(count).keys()];
        for (const index of wanted) {
            await page.emulateMedia({media: 'screen'});
            if (mode !== 'spread' && !payload.context.pageNumber && count > 1) await page.evaluate(i => window.__view.select(i), index);
            const roots = ['#sheet'];
            if (!payload.context.pageNumber || mode === 'rows') roots.push('nav#pages:not([hidden])');
            const ignore = '#sheet > section[hidden], .native-counter, .native-counter-summary, .native-note-slot';
            const shot = {index, mode, spread: mode === 'spread'};
            shot.screen = await page.evaluate(options => window.collectSheet(options), {roots, ignore, states});
            await page.emulateMedia({media: 'print'});
            shot.print = await page.evaluate(options => window.collectSheet(options), {roots, ignore, states: []});
            pages.push(shot);
            if (mode === 'spread') break;
        }
        await page.close();
    }
    return pages;
}

async function main() {
    const [jobsFile, out, ...ids] = process.argv.slice(2);
    const jobs = JSON.parse(readFileSync(jobsFile)).filter(job => !ids.length || ids.includes(job.id) || ids.includes(job.name));
    mkdirSync(out, {recursive: true});
    const browser = await launchBrowser({});
    let failed = 0;
    for (const job of jobs) {
        if (job.controller) continue;
        const start = Date.now();
        try {
            const pages = await captureLayout(browser, job);
            writeFileSync(join(out, job.name + '.json'), JSON.stringify(pages));
            console.log(job.name, 'pages', pages.length, 'styles', pages.map(p => p.screen.styles.length).join(','), 'gaps',
                JSON.stringify([...new Set(pages.flatMap(p => p.screen.gaps.map(g => g[0].slice(-60))))]).slice(0, 300), (Date.now() - start) + 'ms');
        } catch (error) {
            failed++;
            console.log('FAILED', job.name, String(error.message).slice(0, 600));
        }
    }
    await browser.close();
    process.exitCode = failed ? 1 : 0;
}
main();
