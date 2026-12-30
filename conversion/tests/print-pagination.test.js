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

test('BC-AR 2007 keeps the alternate phone caption clear of both answers on all three record pages', () => {
    const {reports: {print}} = JSON.parse(readFileSync(path.join(source, 'bc-ar-2007', 'reports.json'), 'utf8'));
    const pages = print.sheets.filter(sheet => sheet.marks.some(mark => mark.value?.item === 'c_phoneAlt1'));
    assert.deepEqual(pages.map(sheet => sheet.id), ['page1', 'page2', 'page3']);
    // The caption in the engine's DejaVu Sans has 13,927 advance units per 1,000 units of type size.
    const captionWidth = 13927 / 1000;
    for (const {id, marks} of pages) {
        const label = marks.find(m => m.kind === 'caption' && m.text === 'Alternate phone number(s):');
        const first = marks.find(m => m.value?.item === 'c_phoneAlt1');
        const second = marks.find(m => m.value?.item === 'c_phoneAlt2');
        assert.equal(label.y, first.y, id);
        assert.equal(first.y, second.y, id);
        const font = {...print.font, ...label.font};
        assert.equal(font.family, 'sans', id);
        assert.ok(!font.bold && !font.italic, id);
        const end = label.x + captionWidth * font.size;
        assert.ok(end + 1 <= first.x, `${id} needs space after the alternate phone caption`);
        assert.ok(first.x + first.width < second.x, id);
    }
});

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
