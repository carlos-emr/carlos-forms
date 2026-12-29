/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');

const source = process.env.FORMS || path.join(__dirname, '../../authoring');
const read = name => JSON.parse(readFileSync(path.join(source, name, 'layout.json'), 'utf8'));

test('the walk assessment reserves viewport space on screen only in both presentations', () => {
    for (const form of ['2minwalk', '2minwalk/alternates/unmarked']) {
        const {sheet, styles} = read(form);
        assert.equal(sheet.style.height, undefined);
        const heights = styles.filter(rule => rule.set.height?.endsWith('vh'));
        assert.deepEqual(heights.map(rule => [rule.media, rule.select, rule.set.height]), [['screen', '.legacy', '91vh']]);
    }
});

test('ALPHA starts its second printed section before the abuse history row to keep its prompts with the answer', () => {
    const {pages, styles} = read('alpha');
    const breaks = styles.filter(rule => rule.set['break-before'] === 'page');
    assert.deepEqual(breaks.map(rule => [rule.media, rule.select]), [['print', '.break-before']]);
    const starts = [];
    function visit(node) {
        if (node.classes?.includes('break-before')) starts.push(node);
        node.items?.forEach(visit);
    }
    pages.forEach(visit);
    assert.equal(starts.length, 1);
    assert.equal(starts[0].tag, 'tr');
    assert.equal(starts[0].items[1].items[0].item, 'womanAbuse');
});
