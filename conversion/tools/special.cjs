/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
// Opens the forms that had a page of their own in the previous engine: medication review, vascular tracker, WCB report, Rh immune globulin.
// The records are the made-up ones of the previous engine's own browser checks.
const {join} = require('node:path');
const {engine, payloads, exposed, instrument} = require('./oldview.cjs');
const checks = exposed(join(engine, 'scripts/lib/native-specialized-browser-checks.cjs'), ['mountSpecialized', 'cases']);

/** [{payload, index, open(browser)}] of every screen of the form */
function screens(job) {
    const [data] = payloads(job, true);
    const assets = new Map(job.files.filter(name => name.endsWith('.json')).map(name => [name, require(join(job.path, name))]));
    const all = checks.cases(assets.get('assets/workflow.json')).filter(({saved}) => !saved);
    return all.map(({formClass, path, context, record, index}) => {
        const payload = {...data, readOnly: false, record: {...data.record, ...record}, context: {...data.context, ...context}};
        return {payload, index: index - 1, async open(browser) {
            const marked = {async newPage(options) {
                const page = await browser.newPage(options);
                // The page builds itself when the document is ready; this listener is the first one.
                await page.addInitScript(`document.addEventListener('DOMContentLoaded', () => (${instrument})(), {once: true})`);
                return page;
            }};
            return checks.mountSpecialized(marked, formClass, path, payload);
        }};
    });
}
module.exports = {screens};
