/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * The addresses of the original forms, over all packages: every menu entry of both provinces and every original page opens one package, on the page that shows
 * the same part. node --test tests/addresses.test.js needs `previousEngine` and `originalPages` of local.json.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {LOCAL} = require('./visits-form.cjs');

const HERE = path.join(__dirname, '..');
/** The directories with forms: here, or authoring/ of a published repository */
const ROOTS = Object.entries(LOCAL.repositories).map(([name, root]) => [path.join(HERE, name), path.join(root, 'authoring')].find(found => fs.existsSync(found)));
const forms = ROOTS.flatMap(root => fs.readdirSync(root).filter(id => fs.existsSync(path.join(root, id, 'registration.json'))).map(id => {
    const read = name => JSON.parse(fs.readFileSync(path.join(root, id, name + '.json'), 'utf8'));
    return {id, source: read('storage').source, registration: read('registration'), pages: read('layout').pages.map(page => page.id)};
}));
const name = address => address.replace(/\.(jsp|do)$/, '').split('/').pop().toLowerCase();
const entries = forms.flatMap(form => form.registration.aliases.paths.map(entry => ({...entry, form, name: name(entry.path)})));
const originals = fs.readdirSync(LOCAL.originalPages[0]).filter(file => file.endsWith('.jsp')).map(name);

/** Original pages that are no form of their own: parts, messages and windows of other pages, and forms that CARLOS had without a package. */
const NOT_A_FORM = {
    'a part or a small window of another page': ['addrhinjection', 'demographicmeasurementmodal', 'formbcarpg1namepopup', 'formlatelifedisabilityvisualaid1', 'formlatelifedisabilityvisualaid2',
        'formlatelifefunctionvisualaid1', 'formlatelifefunctionvisualaid2', 'graphheadcirc', 'graphlengthweight', 'rhinjectiondisplay'],
    'a step of the old program': ['formsaveandexit', 'formsaved', 'formselect', 'formxmlupload', 'formxmluploadsuccess'],
    'a form that no package replaces': ['formcounsellorassessment', 'formdischargesummary', 'formdischargesummaryprint', 'formreceptionassessment'],
    'reached through SetupForm with its name': ['formvtform']
};

describe('addresses of the original pages', () => {
    it('open exactly one package each', () => {
        const others = Object.values(NOT_A_FORM).flat();
        assert.deepEqual(originals.filter(page => !others.includes(page) && !entries.some(entry => entry.name === page)), [], 'pages without a package');
        assert.deepEqual(others.filter(page => entries.some(entry => entry.name === page) || !originals.includes(page)), [], 'named here without a reason');
        const byAddress = Map.groupBy(entries, ({path: address, query}) => JSON.stringify([address.toLowerCase(), Object.entries(query ?? {}).sort()]));
        assert.deepEqual([...byAddress].filter(([, found]) => found.length > 1).map(([address]) => address), []);
    });

    it('lead to pages and menu entries that the package has', () => {
        for (const {form, name: address, page, entry} of entries) {
            assert.ok(page === undefined || form.pages.includes(page), `${address} ${page}`);
            assert.ok(entry === undefined || form.registration.entries.some(({id}) => id === entry), `${address} ${entry}`);
        }
    });

    it('open the page with the same number, and print where the original printed', () => {
        let count = 0;
        for (const {form, name: address, page, view} of entries) {
            const number = address.match(/(?:p|pg)(\d)(?:print)?$/)?.[1];
            // The first page may stay without a name: a form that remembers its last page opens there.
            if (number && form.pages.length > 1) assert.equal(page ?? 'page-1', `page-${number}`, address, count++);
            if (originals.includes(address)) assert.equal(view === 'print', address.endsWith('print') || view === 'print' && /^formlabreq/.test(address), address);
        }
        assert.ok(count >= 24, String(count));
    });
});

for (const province of ['on', 'bc']) describe(`the menu of ${province.toUpperCase()}`, () => {
    const file = path.join(LOCAL.previousEngine, `database/mysql/migration/${province}/V1.0.2__${province}_data.sql`);
    const menu = fs.readFileSync(file, 'utf8').split('INSERT INTO `encounterForm` VALUES')[1].split(';\n')[0]
        .matchAll(/\('((?:[^'\\]|\\.|'')*)','([^']*)','([^']*)',(\d+)\)/g).map(([, label, address, table, order]) => ({label, address, table, order: Number(order)})).toArray();
    // Forms of CARLOS that no package replaces. V1.0.59.2 took the last one away.
    const OTHERS = ['Discharge Summary', 'ECARES', 'Patient Encounter Worksheet'];

    it('is read completely', () => assert.ok(menu.length >= 40, String(menu.length)));

    it('has one package for each entry that a package replaces, with its table, its name and its preset', () => {
        const missing = [];
        for (const {label, address, table} of menu) {
            const [where, query = ''] = address.split('?'), given = new URLSearchParams(query);
            given.delete('demographic_no');
            const found = entries.filter(entry => entry.name === name(where) && Object.entries(entry.query ?? {}).every(([key, value]) => given.get(key) === value))
                .sort((one, other) => Object.keys(other.query ?? {}).length - Object.keys(one.query ?? {}).length)[0];
            if (!found) { missing.push(label); continue; }
            if (table) assert.equal(found.form.source.toLowerCase(), table.toLowerCase(), label); // only the first of several presets names its table
            assert.ok(found.form.registration.aliases.names.includes(label), `${label} is no name of ${found.form.id}`);
            assert.deepEqual([...given.keys()].filter(key => !(key in (found.query ?? {}))), [], label);
        }
        assert.deepEqual(missing.filter(label => !OTHERS.includes(label)), []);
    });
});
