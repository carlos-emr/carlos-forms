/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Four questionnaires changed their words between two editions, and an old visit does not say which edition asked. It is shown with neutral
 * words, never with the words of today. tests/java/KeptRecordsIntegrationTest.java opens such visits with the engine, before and after an edit.
 */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {read} = require('./visits-form.cjs');

const OLD = 'alternates/unmarked/';
/** The questions whose words differ: what an old visit says, and what a new one says. */
const CHANGED = {
    '2minwalk': {keys: /^Q3Unable$/, count: 1, old: /^Chair Stands Unable to stand \(arm use criterion unknown\)$/, today: /without using arms$/},
    'home-fast': {keys: /^lighting9(Y|N|NA)$/, count: 3, old: /^Outdoor paths, steps and entrances at night\. Check whether .* presence or adequacy of lighting\./, today: /well lit at night\?/},
    'risk-assessment': {count: 20, old: /^Wording unknown\. This may have asked /, today: /^(In the previous 12 months|Have you ever had|Is there a friend)/},
    sf36: {keys: /^Q5[a-c]/, count: 18, old: /^The original wording of question 5 is unknown\. .*physical health or emotional problems/, today: /as a result of any emotional problems/}
};
const questions = items => items.flatMap(item => [...item.id ? [[item.id, item.text]] : [], ...questions(item.items ?? [])]);
const texts = (id, place = '') => new Map(questions(Object.values(read(id, place + 'form')).find(Array.isArray)));
/** Every sentence that the layout shows, in English. */
function shown(id, place = '') {
    const words = read(id, 'locale/en').messages, found = [];
    const walk = node => {
        if (Array.isArray(node)) return node.forEach(item => typeof item === 'string' ? found.push(item) : walk(item));
        if (!node || typeof node !== 'object') return;
        if (node.kind === 'text') found.push(words[node.text?.text] ?? node.text);
        Object.values(node).forEach(walk);
    };
    walk(read(id, place + 'layout').pages);
    return found.join('\n');
}

for (const [id, {keys = /./, count, old, today}] of Object.entries(CHANGED)) {
    describe(id, () => {
        it('has neutral words for every visit of the earlier program, and nothing that no record can reach (G39)', () => {
            assert.deepEqual(read(id, 'registration').presentations, [{alternate: 'unmarked', origins: ['oscar19', 'unknown']}]);
        });

        it('asks an old visit in neutral words, on the page and in every name', () => {
            const [now, then] = [texts(id), texts(id, OLD)], changed = [...now.keys()].filter(key => now.get(key) !== then.get(key));
            assert.deepEqual([...then.keys()], [...now.keys()]);
            assert.equal(changed.length, count);
            for (const key of changed) {
                assert.match(key, keys);
                assert.match(now.get(key), today);
                assert.match(then.get(key), old);
                assert.doesNotMatch(then.get(key), today);
            }
            const [page, earlier] = [shown(id), shown(id, OLD)], words = now.get(changed[0]);
            const said = new RegExp(today.source.replace(/[$^]/g, ''));
            assert.match(page, said, words);
            assert.doesNotMatch(earlier, said);
        });
    });
}
