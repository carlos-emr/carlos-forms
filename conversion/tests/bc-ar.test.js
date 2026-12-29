/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Antenatal record of 2003 against the scripts of formbcarpg1.jsp to formbcarpg3.jsp in OSCAR 19 and in original CARLOS.
 *
 *   node --test tests/bc-ar.test.js
 */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {open, read, whole} = require('./antenatal-form.cjs');

require('./antenatal-suite.cjs').suite('bc-ar', '', {
    visits: 17, metricOn: 2, weeksName: 'fundal height', nos: ['ar2_labHivTest', 'ar2_labGBSTest'], lists: [['GBS result', 'GBSdiv', [[2, 'ar2_labGBSRes'], [3, 'ar2_labGBSRes']]]]
});

describe('only in the edition of 2003', () => {
    it('offers the delivery types of the page, and says which of them the record cannot keep', async () => {
        const wanted = [...whole('formbcarpg1.jsp').matchAll(/insertBox1\('([^']*)','Delidiv'\)/g)].map(([, line]) => line);
        assert.deepEqual(wanted, ['SVD', 'C-section', 'Vacuum', 'Forceps', 'Vacuum and Forceps', 'Forceps Trial and C-section']);
        for (const row of [1, 2, 3, 4, 5]) for (const line of wanted) {
            const box = 'pg1_deliType' + row;
            const form = await open('bc-ar', {answers: {[box]: 'FAKE'}});
            const [[, , offered], ...more] = await form.press(box, line);
            assert.deepEqual(offered, wanted);
            assert.equal(form.text(box), line.length > 15 ? 'FAKE' : line);
            assert.deepEqual(more, line.length > 15 ? [['alert', `"${line}" is longer than the 15 characters that this record can keep here. Type a shorter form.`]] : []);
        }
    });

    it('writes the hospital of the clinic, if the clinic has set one', async () => {
        assert.match(whole('formbcarpg1.jsp'), /getProperty\("BCAR_hospital"\)==null\? " ": \("class=\\"spe\\" onDblClick='showDef/);
        const shaded = [];
        const walk = node => { if (node.item === 'c_hospital') shaded.push(node.styleWhen[0].when); (node.items ?? []).forEach(walk); };
        read('bc-ar', 'layout').pages.forEach(walk);
        assert.equal(shaded.length, 3);
        const set = await open('bc-ar', {facts: {'site.setting.BCAR_hospital': 'FAKE General'}, answers: {c_hospital: 'x'}});
        await set.press('c_hospital');
        assert.equal(set.text('c_hospital'), 'FAKE General');
        const unset = await open('bc-ar', {facts: {'site.setting.BCAR_hospital': null}, answers: {c_hospital: 'x'}});
        await unset.press('c_hospital');
        assert.equal(unset.text('c_hospital'), 'x');
        for (const when of shaded) assert.deepEqual([set.holds(when), unset.holds(when)], [true, false]);
    });

    it('copies LMP and age also when a record opens on the second page, as the page did', async () => {
        const saved = {pg1_lmp: '2026-11-15', pg1_ageAtEDD: '32'};
        const [{command}] = read('bc-ar', 'behaviour').events.filter(({on}) => on === 'open');
        for (const [record, wanted] of [[{page: 'page-2'}, {ar2_lmpDate: '2026-11-15', ar2_age: '32'}], [{page: 'page-1'}, {}], [{page: 'page-3'}, {}], [{page: null}, {}], [{page: 'page-2', isReadOnly: true}, {}]]) {
            const form = await open('bc-ar', {saved, record});
            await form.run(command);
            assert.deepEqual(form.changes(), wanted, JSON.stringify(record));
        }
    });

    it('takes words for the date on which contraception was stopped', async () => {
        assert.deepEqual((await open('bc-ar', {answers: {pg1_stopDate: 'Jan 2003'}})).errors(), []);
    });
});
