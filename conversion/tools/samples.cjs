/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
// samples.cjs: writes build/samples.json, every value of every test record that a form was opened with. None of them may
// appear in a package.
const fs = require('node:fs');
const path = require('node:path');
const {payloads, lib} = require('./oldview.cjs');
const home = path.join(__dirname, '..');
const OF_RECORD = /^(rowDetails|birthDate|today|studyID|sex|age|name|choiceLists|(?!about)[a-zA-Z0-9]*Url|pageUrls)$/; // everything else in the context describes the form
const found = {};
const collect = (value, at, list) => {
    if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) { if (key !== 'familyTitle') collect(child, [...at, key], list); } // the title is a caption that the server chose
    else if (typeof value === 'string' && value.trim()) (list[value.trim()] ??= at.join('.'));
};
for (const job of JSON.parse(fs.readFileSync(path.join(home, 'build/jobs.json'))).filter(job => !job.controller)) {
    for (const payload of payloads(job)) {
        const context = Object.fromEntries(Object.entries(payload.context).filter(([key]) => OF_RECORD.test(key)));
        collect({...context, values: payload.values, extensions: payload.extensions}, [], found[job.name] ??= {});
    }
}
fs.writeFileSync(path.join(home, 'build/samples.json'), JSON.stringify(found, null, 1));
