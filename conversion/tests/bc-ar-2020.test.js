/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * The antenatal record of British Columbia of 2020 beside js/formBCAR2020Record.js of original CARLOS: node --test tests/bc-ar-2020.test.js
 * Every person in these tests is made up (FAKE). The numbers COR-nn are those of the review ledger.
 */
process.env.TZ = 'America/Toronto';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {markup} = require('./original-page.cjs');
const {LOCAL, read, use} = require('./pressed-form.cjs');

const ID = 'bc-ar-2020', PAGES = LOCAL.originalPages[0];
const SCRIPT = fs.readFileSync(path.join(PAGES, '../../../js/formBCAR2020Record.js'), 'utf8');
const pageOf = number => markup(`formBCAR2020pg${number}.jsp`, 'carlos');
const controls = [1, 2, 3].flatMap(number => [...pageOf(number).matchAll(/<input\b[^>]*>/g)].map(([tag]) => ({name: /\bname="([^"]*)"/.exec(tag)?.[1], title: /\btitle="([^"]*)"/.exec(tag)?.[1], pressed: /\bondblclick="([^"]*)"/i.exec(tag)?.[1], number})));
const behaviour = read(ID, 'behaviour'), layout = read(ID, 'layout'), questions = read(ID, 'form').pages.flatMap(({items}) => items ?? []);
const nodes = function* (value) {
    if (Array.isArray(value)) for (const child of value) yield* nodes(child);
    else if (value && typeof value === 'object') { yield value; yield* nodes(Object.values(value)); }
};
const typed = iso => iso.split('-').reverse().join('/');

/** The functions of the original over boxes with these values: {boxes, said, run(code)} */
function original(values) {
    const said = [];
    const boxes = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, {name, value, title: controls.find(control => control.name === name)?.title}]));
    const $ = selector => {
        const box = boxes[/name="([^"]+)"/.exec(selector)?.[1]];
        return {prop: name => box[name], attr: name => box[name], val: text => text === undefined ? box.value : (box.value = text), on() { return this; }, ready() {}};
    };
    const work = new Function('document', '$', 'alert', 'confirm', 'recheckForm', 'code', `${SCRIPT}\nreturn eval(code);`);
    return {boxes, said, run: (code, target) => work.call(null, {forms: [boxes], ready() {}}, $, text => said.push(['alert', text]), text => { said.push(['confirm', text]); return true; }, () => {},
        code.replace(/\bthis\b/g, `document.forms[0]['${target}']`))};
}

describe(ID, () => {
    it('has the ages, dates and measures of the original page', async () => {
        const dates = {d_LMP: '2025-01-15', d_EDDByUS: '2026-10-08', d_datingUS: '2026-03-04', d_confirmedEDD: '2026-10-08', t_patientDOB: '1994-10-09', d_edinburgDate: '2026-05-01',
            ...Object.fromEntries([1, 2, 3, 4].map(at => ['d_imagingDate' + at, `2026-0${at + 1}-1${at}`])), t_initialExamHT: '163.5', t_initialExamWT: '61'};
        const results = controls.filter(({name, pressed}) => /getGAByFieldDate|calculateBmi|calculateByLMP|calcAgeAtEDD/.test(pressed) && !/VisitGA/.test(name));
        assert.deepEqual(results.map(({name}) => name).sort(), ['d_EDDByLMP', 't_GAByUS', 't_ageAtEDD', 't_edinburgGA', 't_imagingGA1', 't_imagingGA2', 't_imagingGA3', 't_imagingGA4', 't_initialExamBMI']);
        for (const {name, pressed} of results) {
            const form = await use(ID, {initial: {t_patientDOB: typed(dates.t_patientDOB)}});
            for (const [item, text] of Object.entries(dates)) if (item !== 't_patientDOB') await form.type(item, item.startsWith('d_') ? typed(text) : text);
            const page = original({...Object.fromEntries(Object.entries(dates).map(([item, text]) => [item, item.startsWith('t_initial') ? text : typed(text)])), [name]: ''});
            page.run(pressed.startsWith('calcAge') ? `calcAgeAtEDD('${typed(dates.d_confirmedEDD)}', '${typed(dates.t_patientDOB)}', this)` : pressed, name);
            assert.deepEqual(await form.press(name), [], name);
            const made = form.text(name);
            assert.equal(name.startsWith('d_') ? typed(made) : made, String(page.boxes[name].value), name);
        }
    });

    it('asks for what a result needs in the words of the original', async () => {
        for (const [name, code] of [['t_GAByUS', "getGAByFieldDate('t_GAByUS', 'd_EDDByUS', 'd_datingUS')"], ['t_edinburgGA', "getGAByFieldDate('t_edinburgGA', 'd_confirmedEDD', 'd_edinburgDate')"],
            ['d_EDDByLMP', 'calculateByLMP(this)'], ['t_ageAtEDD', "calcAgeAtEDD('', '', this)"], ['t_initialExamBMI', 'calculateBmi(this)']]) {
            const page = original({d_EDDByUS: '', d_datingUS: '', d_confirmedEDD: '', d_edinburgDate: '', d_LMP: '', t_initialExamHT: 'x', t_initialExamWT: '', [name]: ''});
            page.run(code, name);
            assert.deepEqual(await (await use(ID)).press(name), page.said, name);
        }
    });

    it('counts calendar days from the last period, also over a change of the clock (COR-13)', async () => {
        for (const [last, due] of [['2025-04-01', '2026-01-06'], ['2025-01-15', '2025-10-22']]) {
            const form = await use(ID);
            await form.type('d_LMP', typed(last));
            await form.press('d_EDDByLMP');
            assert.equal(form.text('d_EDDByLMP'), due);
        }
        const old = await use(ID, {saved: {d_LMP: '2025-04-01', d_EDDByLMP: '2026-01-05'}});
        await old.type('t_occupation', 'FAKE');
        assert.equal(old.text('d_EDDByLMP'), '2026-01-05', 'a stored date stays');
    });

    it('writes 0w/0d on the first day and refuses an earlier one (COR-14)', async () => {
        const places = [['t_GAByUS', 'd_EDDByUS', 'd_datingUS'], ['t_edinburgGA', 'd_confirmedEDD', 'd_edinburgDate'], ...[1, 4].map(at => ['t_imagingGA' + at, 'd_confirmedEDD', 'd_imagingDate' + at]),
            ...[1, 17, 42].map(at => ['t_prenatalVisitGA' + at, 'd_confirmedEDD', 'd_prenatalVisitDate' + at])];
        for (const [answer, due, day] of places) for (const [date, expected] of [['2026-01-01', '0w/0d'], ['2026-01-02', '0w/1d'], ['2026-04-02', '13w/0d'], ['2025-12-31', null]]) {
            const form = await use(ID);
            await form.fill({[due]: '08/10/2026', [day]: typed(date), [answer]: 'FAKE'});
            const said = await form.press(answer);
            assert.deepEqual([said.length, form.text(answer)], expected ? [0, expected] : [1, 'FAKE'], `${answer} ${date}`);
        }
    });

    it('converts pounds after a question, as the original page did', async () => {
        // FrmBCAR2020Record 261 writes the lines of the visits, each weight with a double click.
        const pressed = behaviour.events.filter(({on, command}) => on === 'doubleClick' && command.name === 'toKilograms').flatMap(({items}) => items);
        assert.deepEqual(pressed, Array.from({length: 42}, (_, at) => 't_prenatalVisitWt' + (at + 1)));
        for (const name of [pressed[0], pressed[16], pressed[41]]) for (const text of ['134', '7.9', '']) {
            const form = await use(ID), page = original({[name]: text});
            await form.type(name, text);
            page.run('wtEnglish2Metric(this)', name);
            assert.deepEqual(await form.press(name), page.said, `${name} ${text}`);
            assert.equal(form.text(name) ?? '', String(page.boxes[name].value), `${name} ${text}`);
        }
    });

    it('starts a new record without a blood pressure, pulse, height or weight (COR-25), and shows a stored 0', async () => {
        const boxes = ['t_initialExamBP', 't_initialExamHR', 't_initialExamHT', 't_initialExamWT'], form = await use(ID);
        const old = await use(ID, {saved: Object.fromEntries(boxes.map(item => [item, '0']))});
        for (const item of boxes) assert.deepEqual([form.text(item), old.text(item)], [null, '0'], item);
    });

    it('keeps three heart conditions side by side until No is ticked (COR-19)', async () => {
        const ticks = ['Hypert', 'PrevHypert', 'Other'].map(name => 'c_medicalHistoryCV' + name), form = await use(ID);
        await form.type('c_medicalHistoryCVYes', 'true');
        for (const item of ticks) await form.type(item, 'true');
        assert.deepEqual(ticks.map(form.isYes), [true, true, true]);
        await form.type('c_medicalHistoryCVNo', 'true');
        assert.deepEqual([...ticks, 'c_medicalHistoryCVYes'].map(form.isYes), [false, false, false, false]);
    });

    it('opens details with a Yes and clears them with a No', async () => {
        const form = await use(ID);
        assert.equal(form.model.isEnabled?.(form.model.cell('t_presentPregnancyBleedingDetails')) ?? false, false);
        await form.type('c_presentPregnancyBleedingYes', 'true');
        await form.type('t_presentPregnancyBleedingDetails', 'FAKE');
        await form.type('c_presentPregnancyBleedingNo', 'true');
        assert.deepEqual([form.isYes('c_presentPregnancyBleedingYes'), form.text('t_presentPregnancyBleedingDetails')], [false, null]);
    });

    it('answers a whole section with No and leaves no Yes beside it', async () => {
        const names = Object.keys(behaviour.commands).filter(name => name.startsWith('all'));
        assert.equal(names.length, 6);
        for (const name of names) {
            const form = await use(ID), set = behaviour.commands[name].steps.flatMap(step => step.assign ?? []).map(({item}) => item);
            const other = behaviour.choices.filter(({members}) => members.some(item => set.includes(item))).flatMap(({members}) => members).filter(item => !set.includes(item));
            for (const item of other) await form.type(item, 'true');
            await form.push(name);
            for (const item of set) assert.equal(form.isYes(item), true, item);
            for (const item of other) assert.equal(form.isYes(item), false, item);
        }
    });

    it('ticks "same as partner" only for two equal names (COR-23)', async () => {
        const same = form => form.model.value({derived: 'fatherIsPartner'}, {});
        const form = await use(ID);
        assert.equal(same(form), false);
        assert.deepEqual((await form.push('fatherIsPartner')).map(([kind]) => kind), ['alert'], 'no partner to copy');
        await form.type('t_partnerName', 'FAKE-Partner');
        assert.deepEqual([same(form), form.text('t_biologicalFatherName')], [false, null]);
        await form.push('fatherIsPartner');
        assert.deepEqual([same(form), form.text('t_biologicalFatherName')], [true, 'FAKE-Partner']);
        await form.push('fatherIsPartner');
        assert.deepEqual([same(form), form.text('t_biologicalFatherName')], [false, null]);
        assert.equal(same(await use(ID, {saved: {t_partnerName: 'FAKE-Bee', t_biologicalFatherName: 'FAKE-Bee'}})), true);
    });

    it('keeps the dates of the influenza and the Tdap vaccine apart (COR-21)', async () => {
        const form = await use(ID, {saved: {d_medicalHistoryImmunizationsFluDate: '2025-10-01', d_medicalHistoryImmunizationsTDAPDate: '2026-01-15'}});
        await form.type('t_occupation', 'FAKE');
        assert.deepEqual([form.text('d_medicalHistoryImmunizationsFluDate'), form.text('d_medicalHistoryImmunizationsTDAPDate'), Object.keys(form.changes())], ['2025-10-01', '2026-01-15', ['t_occupation']]);
        const {fields} = read(ID, 'storage');
        assert.notDeepEqual(fields.d_medicalHistoryImmunizationsFluDate.key, fields.d_medicalHistoryImmunizationsTDAPDate.key);
    });

    it('names the results of rubella and HIV for what is stored (COR-58)', () => {
        const messages = read(ID, 'locale/en').messages, words = node => typeof node === 'string' ? node : node.kind === 'text' ? messages[node.text.text] ?? node.text : '';
        for (const [item, word] of [['RubellaImm', 'Imm'], ['RubellaNonImm', 'Non-imm'], ['HIVNeg', 'Neg'], ['HIVPos', 'Pos']]) {
            const holder = [...nodes(layout.pages)].find(({items}) => items?.some(child => child.item === 'c_investigations' + item));
            const at = holder.items.findIndex(child => child.item === 'c_investigations' + item);
            assert.equal(holder.items.slice(at + 1).map(words).find(text => text.trim()).trim(), word, item);
        }
    });

    it('stores every answer under its whole name and the page of the original (COR-44)', async () => {
        const {fields} = read(ID, 'storage');
        assert.deepEqual([fields.t_obHistoryLabourDuration1.key, fields.t_obHistoryLabourDuration2.key], [[1, 't_obHistoryLabourDuration1'], [1, 't_obHistoryLabourDuration2']]);
        assert.deepEqual([fields.t_patientSurname.key[0], fields.d_confirmedEDD.key[0]], [0, 0], 'shared by the pages');
        const keys = Object.values(fields).filter(({key}) => key).map(({child, key}) => JSON.stringify([child, ...key]));
        assert.equal(new Set(keys).size, keys.length);
        // An imported record with only a part of its page: nothing is filled in, and only what is typed is saved.
        const form = await use(ID, {saved: {t_obHistoryLabourDuration1: '5'}});
        assert.equal(form.text('t_obHistoryLabourDuration2'), null);
        assert.equal(form.isYes('c_presentPregnancyBleedingNo') || form.isYes('c_presentPregnancyBleedingYes'), false);
        await form.type('t_occupation', 'FAKE');
        assert.deepEqual(Object.keys(form.changes()), ['t_occupation']);
    });

    it('prints per week and per day behind a bare number (COR-85)', async () => {
        const marks = [...nodes(read(ID, 'reports'))].filter(({kind}) => kind === 'text');
        for (const [item, unit] of [['t_substance3MoTobaccoNumCig', 'week'], ['t_substancePregTobaccoNumCig', 'week'], ['t_substance3MoCannabisNumUsed', 'day'], ['t_substancePregCannabisNumUsed', 'day']]) {
            const {value} = marks.find(mark => JSON.stringify(mark.value).includes(`"${item}"`));
            for (const [text, expected] of [['20', `20 per ${unit}`], ['5-10', `5-10 per ${unit}`], ['1.5', `1.5 per ${unit}`], ['20/day', '20/day'], ['FAKE', 'FAKE']]) {
                const form = await use(ID, {saved: {[item]: text}});
                assert.equal(form.model.value(value, {}), expected, `${item} ${text}`);
            }
        }
    });

    it('prints the name of the language, not its code', async () => {
        const {value} = [...nodes(read(ID, 'reports'))].find(mark => mark.kind === 'text' && JSON.stringify(mark.value).includes('"s_languagePreferred"'));
        const {options} = questions.find(({id}) => id === 's_languagePreferred');
        for (const {code, display} of options) assert.equal((await use(ID, {saved: {s_languagePreferred: code}})).model.value(value, {}), display, code);
    });

    it('opens an unusual stored date and lets the rest be saved (COR-28)', async () => {
        const dates = questions.filter(({id, type, readOnly}) => type === 'date' && !readOnly);
        assert.ok(dates.length > 60);
        const old = await use(ID, {saved: {d_LMP: '1066-10-14'}});
        await old.type('t_occupation', 'FAKE');
        assert.deepEqual([old.text('d_LMP'), old.problems('save')], ['1066-10-14', []]);
        const form = await use(ID);
        for (const text of ['14/10/1066', '31/02/2026', 'soon']) {
            await form.type('d_LMP', text);
            assert.equal(form.problems('save').length, 1, text);
        }
    });

    it('refers to the attachments page with a double click', async () => {
        for (const item of ['t_medications', 't_allergies']) {
            const form = await use(ID), page = original({[item]: ''});
            page.run('appendNotify(this)', item);
            assert.deepEqual([await form.press(item), form.text(item)], [page.said, page.boxes[item].value]);
        }
    });

    it('adds chart information below what stands there, and says when there is none', async () => {
        const found = {medications: [{instructions: 'FAKEDRUG 5 MG'}, {instructions: 'FAKEDRUG TWO'}], longTermMedications: [{instructions: 'FAKEDRUG LONG'}], otherMedications: [{text: 'FAKE other'}],
            allergies: [{description: 'Fake Nut', reaction: 'Rash'}, {description: 'Fake Dust', reaction: null}], socialHistory: [{text: 'FAKE social'}], riskFactors: []};
        const form = await use(ID, {invoke: operation => ({rows: found[operation] ?? []})});
        await form.fill({c_attMedications: 'true', c_attAllergies: 'true', c_attAdditionalInfo: 'true', mt_attMedications: 'FAKE typed'});
        for (const name of ['addMedications', 'addLongTermMedications', 'addOtherMeds', 'addAllergies', 'addSocialHistory']) assert.deepEqual(await form.push(name), [], name);
        assert.equal(form.text('mt_attMedications'), 'FAKE typed\nFAKEDRUG 5 MG\nFAKEDRUG TWO\nFAKEDRUG LONG' + (form.text('mt_attMedications').includes('FAKE other') ? '\nFAKE other' : ''));
        assert.equal(form.text('mt_attAllergies'), 'Fake Nut Reaction: Rash\nFake Dust');
        assert.match(form.text('mt_attAdditionalInfo'), /FAKE social/);
        assert.deepEqual((await form.push('addRiskFactors')).map(([kind]) => kind), ['alert']);
    });

    it('writes each note on one line, or with its own lines when the clinician prefers that', async () => {
        const note = 'FAKE first\r\nline  two\n\nline three';
        for (const [setting, expected] of [[null, 'FAKE first line two line three'], ['single', 'FAKE first line two line three'], ['SINGLE', 'FAKE first line two line three'], ['multi', note]]) {
            const form = await use(ID, {facts: {'user.setting.consultation_req_paste_fmt': setting}, invoke: () => ({rows: [{text: note}, {text: 'FAKE other'}]})});
            await form.fill({c_attAdditionalInfo: 'true'});
            await form.push('addSocialHistory');
            assert.equal(form.text('mt_attAdditionalInfo'), `${expected}\nFAKE other`, String(setting));
        }
    });

    it('takes several ethnic groups from a list, and keeps what an older record has', async () => {
        const {steps: [{options, multiple, selected}, {assign: [{value}]}]} = behaviour.commands.chooseEthnicity;
        assert.ok(multiple && options.length > 5);
        for (const [stored, ticked, chosen, expected] of [
            ['African,Caribbean', ['African', 'Caribbean'], ['African'], 'African'], ['African, Caribbean', ['African', 'Caribbean'], ['African', 'Caribbean'], 'African,Caribbean'],
            ['African,FAKE own words', ['African', 'FAKE own words'], ['African', 'Latin American'], 'African,Latin American,FAKE own words'], [null, [], ['African'], 'African'],
            ['Asian-South East', ['Asian-South East'], [], null]]) {
            const {model} = await use(ID, {saved: {t_ethnicity: stored}});
            assert.deepEqual((model.value(selected, {}) ?? []).filter(Boolean), ticked, String(stored));
            assert.equal(model.value(value, {variables: {chosen}}), expected, String(stored));
        }
    });

    it('shows a date of birth that is not whole as the chart has it, and counts nothing from it (G46)', async () => {
        const {value} = behaviour.live.find(({item}) => item === 't_patientDOB');
        const parts = (year, month, day) => ({'patient.birthDate': null, 'patient.birthYear': year, 'patient.birthMonth': month, 'patient.birthDay': day});
        for (const [facts, saved, expected] of [[{'patient.birthDate': '1994-10-09'}, '01/01/1990', '09/10/1994'], [parts('1995', '02', '31'), null, '31/02/1995'], [parts('1995', '02', '31'), '03/02/1995', '03/02/1995'],
            [parts('1995', null, null), null, '//1995'], [parts(null, null, null), null, null], [parts(null, null, null), '03/02/1995', '03/02/1995']]) {
            const {model} = await use(ID, {saved: {t_patientDOB: saved, d_confirmedEDD: '2026-10-08'}, facts});
            assert.equal(model.value(value, {}), expected, JSON.stringify(facts));
        }
        const form = await use(ID, {saved: {t_patientDOB: '31/02/1995', d_confirmedEDD: '2026-10-08', t_ageAtEDD: null}});
        assert.match((await form.press('t_ageAtEDD'))[0][1], /^The date of birth is not complete/);
        assert.equal(form.text('t_ageAtEDD'), null);
    });

    it('opens the page of the package for each original address', () => {
        const {aliases: {paths}} = read(ID, 'registration'), ids = layout.pages.map(({id}) => id);
        assert.deepEqual(paths.map(({path: address, page}) => [address.replace('/form/', ''), page]), [['formBCAR2020pg1', undefined], ['BCAR2020', ids[0]], ['formBCAR2020pg2', ids[1]], ['formBCAR2020pg3', ids[2]],
            ['formBCAR2020pg4', ids[3]], ['formBCAR2020pg5', ids[4]], ['formBCAR2020Attachments', ids[5]]]);
    });
});
