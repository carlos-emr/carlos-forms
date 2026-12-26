/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
// Opens one form of the previous package format in the previous renderer, without a server or a patient.
// The payload is the one that the previous engine's own offline screen checks build.
const {readFileSync, existsSync} = require('node:fs');
const {join, dirname} = require('node:path');
const Module = require('node:module');
const engine = JSON.parse(readFileSync(join(__dirname, '../local.json'), 'utf8')).previousEngine;
const lib = require(join(engine, 'scripts/lib/native-form-browser-checks.cjs'));
const {launchBrowser} = require(join(engine, 'scripts/lib/playwright-harness'));

function exposed(file, names) {
    const mod = new Module(file, module);
    mod.filename = file;
    mod.paths = Module._nodeModulePaths(dirname(file));
    mod._compile(readFileSync(file, 'utf8') + '\nObject.assign(module.exports, {' + names.join(',') + '});', file);
    return mod.exports;
}
const {screensForLayout} = exposed(join(engine, 'scripts/native-form-screen-checks.cjs'), ['screensForLayout']);
const root = join(engine, 'src/main/webapp');
const jspSource = readFileSync(join(root, 'WEB-INF/jsp/form/structured/native.jsp'), 'utf8');
const body = jspSource.slice(jspSource.indexOf('<body>'), jspSource.indexOf('</body>')).replace(/\$\{[^}]+}/g, '');
const pinned = lib.pinnedAssets(jspSource);

/** Every asset of the package, with the parts of the selected layout under their ordinary names. */
function assetsOf(job, tokens) {
    const assets = new Map();
    const put = (name, file) => {
        const bytes = readFileSync(file);
        if (name.endsWith('.json')) assets.set(name, JSON.parse(bytes));
        else if (name.endsWith('.png')) assets.set(name, 'data:image/png;base64,' + bytes.toString('base64'));
        else assets.set(name, true);
    };
    for (const name of job.files) put(name, join(job.path, name));
    const localized = JSON.parse(readFileSync(job.labels));
    assets.set('form.json', tokens && localized.tokens || localized.definition);
    for (const role of ['geometry', 'presentation', 'screen']) {
        if (job.assets[role]) put('assets/' + role + '.json', join(job.path, job.assets[role]));
        else assets.delete('assets/' + role + '.json');
    }
    // The questionnaire repeats the layout. The localized words would differ from it, and nothing here reads it.
    const geometry = assets.get('assets/geometry.json');
    const layout = {format: 1, template: {id: localized.definition.id, edition: localized.definition.edition}, geometry};
    for (const part of ['screen', 'presentation', 'scoring', 'rules'])
        if (assets.has('assets/' + part + '.json')) layout[part] = assets.get('assets/' + part + '.json');
    if (!geometry) delete layout.geometry;
    assets.set('assets/questionnaire.json', {resourceType: 'Questionnaire', extension: [{
        url: 'https://carlos-emr.github.io/native-forms/StructureDefinition/native-layout',
        valueAttachment: {contentType: 'application/json', data: Buffer.from(JSON.stringify(layout)).toString('base64')}}]});
    return {assets, localized};
}

function payloads(job, tokens = false) {
    const {assets, localized} = assetsOf(job, tokens);
    const screens = screensForLayout(assets);
    for (const screen of screens) {
        screen.context.labels = localized.labels;
        screen.context.layout = localized.layout;
        if (job.studyID) screen.context.studyID = job.studyID;
        Object.assign(screen.context, job.context);
    }
    return screens;
}

/** Marks every rendered node with the package node that produced it, so that a converter can tell them apart. */
function instrument() {
    const mark = (node, source) => { if (node) node.__source = {...node.__source, ...source}; return node; };
    const wrap = (type, name) => {
        const original = type.prototype[name];
        type.prototype[name] = function (n, page) {
            const node = original.call(this, n, page);
            return typeof n === 'string' ? node : mark(node, {...n, items: undefined, page});
        };
    };
    wrap(FormView, 'layout');
    wrap(NativeGeometry, 'render');
    const slot = NativeGeometry.prototype.slot;
    NativeGeometry.prototype.slot = function (kind, key, control) {
        const source = this.slots.get(kind + ':' + key)?.__source;
        slot.call(this, kind, key, control);
        mark(control, {...source, slot: kind, slotKey: key});
    };
    const select = FormView.prototype.select;
    FormView.prototype.select = function (index) { window.__view = this; return select.call(this, index); };
    Node.prototype.normalize = function () {}; // keep a displayed value apart from the words around it
}

async function mount(browser, payload, {marks = false, viewport = {width: 1280, height: 960}, media = 'screen'} = {}) {
    const page = await browser.newPage({viewport, locale: 'en-CA', timezoneId: 'America/Toronto', deviceScaleFactor: 1});
    const errors = [];
    page.setDefaultTimeout(20000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await page.route('**/*', async route => {
        if (route.request().url() === 'http://fixture.invalid/form/launch')
            return route.fulfill({contentType: 'text/html', body: '<!doctype html>' + body + '</body>'});
        const file = lib.iconPath(route.request());
        if (file) return route.fulfill({path: file});
        return route.abort();
    });
    await page.goto('http://fixture.invalid/form/launch');
    await lib.loadStyles(page, payload.context.geometry);
    await page.evaluate(({data, studyID}) => {
        document.getElementById('structured-data').dataset.payload = data;
        const form = document.getElementById('native-form');
        form.elements.namedItem('demographic_no').value = '42';
        form.elements.namedItem('form_link').value = 'sample.jsp';
        form.elements.namedItem('formId').value = '99';
        if (studyID !== undefined) form.elements.namedItem('studyID').value = studyID;
        form.elements.namedItem('structuredEditor').value = 'fixture';
        form.addEventListener('submit', event => event.preventDefault());
    }, {data: JSON.stringify(payload), studyID: payload.context.studyID});
    for (const [url, asset] of pinned) {
        if (!asset.script) continue;
        if (marks && url.includes('js/native-forms/native.js')) await page.evaluate(instrument);
        await page.addScriptTag({path: asset.path});
    }
    if (await page.locator('#native-form').evaluate(node => node.inert))
        throw new Error('Did not start: ' + await page.locator('#status').textContent() + ' ' + errors.join('; '));
    if (media !== 'screen') await page.emulateMedia({media});
    return {page, errors};
}
module.exports = {engine, lib, launchBrowser, payloads, mount, existsSync, exposed, instrument};
