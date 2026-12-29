/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/**
 * Tests that the three editions of the laboratory requisition share. The pages of OSCAR 19 run beside the converted form where they
 * have a function; the rules of the record classes (Java) are repeated here from the lines that each test names and looks up.
 * Every person in these tests is made up (FAKE).
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {LOCAL, browse, load, notices, originalControls, originalPage, page, presetRows, presets, read, rows, start, open} = require('./labs-form.cjs');

const TODAY = '2026-06-15';
const PATIENT = {'patient.lastName': 'FAKE-Moss', 'patient.firstName': 'FAKE-Robin', 'patient.sex': 'F', 'patient.birthDate': '1980-03-04', 'patient.hin': '9990001112', 'patient.hinVersion': 'AB',
    'patient.address': '1 FAKE Street', 'patient.city': 'FAKE Town', 'patient.province': 'ON', 'patient.postal': 'K0K 0K0', 'patient.phone': '555-0100', 'patient.chartNo': '4711', 'patient.rosterStatus': 'RO'};
const CLINIC = {'clinic.name': 'FAKE Clinic', 'clinic.address': '2 FAKE Road', 'clinic.city': 'FAKE City', 'clinic.province': 'ON', 'clinic.postal': 'K1K 1K1'};
const chart = (facts = {}) => Object.fromEntries(Object.entries({today: TODAY, ...PATIENT, ...CLINIC, ...facts}).filter(([, value]) => value !== null));

/** Result of directory.orderingPractitioner@1 by the rules of the operation: one person or nobody. */
function ordering(user, mrp, site, unnumbered) {
    if (site?.name && site?.number) return {name: site.name, siteNumber: site.number, source: 'site'};
    const row = site ? {siteWarning: 'siteSettingIncomplete'} : {};
    const describe = ({name, ohip, specialty}) => ({name, billingNumber: ohip, ...specialty ? {specialty} : {}});
    if (user.ohip) return {...row, ...describe(user), source: 'user'};
    if (mrp?.ohip) return {...row, ...describe(mrp), source: 'chartProvider', warning: 'chartProviderNumber'};
    return {...row, ...unnumbered === 'user' ? {name: user.name} : {}, source: 'none', warning: 'noNumber'};
}

const SOURCES = [path.join(LOCAL.originalPages[1], '../../java/oscar/form'), path.join(LOCAL.originals, 'src/main/java/io/github/carlos_emr/carlos/form')];
/** The line of a record class that a rule of this test repeats. When it reads otherwise, the test says so. */
function cites(file, words, root = 0) {
    const source = fs.readFileSync(path.join(SOURCES[root], file), 'utf8').replace(/\s+/g, ' ');
    assert.ok(source.includes(words), `${file} does not have: ${words}`);
}

const USER = {name: 'FAKE-Doc, Ada', ohip: '111111', specialty: '26'};
const MRP = {name: 'FAKE-Family, Max', ohip: '222222'};
const RESIDENT = {name: 'FAKE-Resident, Zoe'};
const LONG = 'FAKE '.repeat(40).trim();

const BOXES = 'The paper has boxes only for F and M. Nothing is ticked for ';

/** The questions before a print, in the words of the page. */
function asked(form) {
    return form.model.findings(['print'], {}).map(({severity, message}) => {
        assert.equal(severity, 'confirm');
        const {text, with: values = {}} = typeof message === 'string' ? {text: message} : message;
        return Object.entries(values).reduce((words, [name, value]) => words.replaceAll(`{${name}}`, form.model.value(value, {})), form.data.messages[text] ?? text);
    });
}

/** Another edit sends that edit alone: a saved contradiction is never repaired or changed. */
async function untouched(form, saved) {
    await form.type('aci', 'FAKE other edit');
    assert.deepEqual(form.model.patch().set, {aci: 'FAKE other edit'}, JSON.stringify(saved));
}

// box, name, question for a name without a tick, question for a tick without a name
const BLANK_LINE = ['m_blank', 'm_blankText', 'Microbiology: \u201cFAKE test\u201d is written beside a box that is not ticked. The order will show the name without a tick.',
    'Microbiology: the box beside the empty line is ticked, but no test is named.'];

/**
 * @param id form
 * @param file page of the original
 * @param record record class of the original
 * @param unnumbered who is named when nobody has a number: 'user' or 'blank'
 * @param dates {question: name in the message of the original}
 * @param excepted presets with something that this form does not fill in, and what it says: {name: [{question: answer}, notices]}
 * @param strangePresets how many delivered presets are for later editions only in part
 * @param print file with the places of the original print
 * @param elsewhere entries of that file whose answer stands at another place on the paper
 * @param birthParts whether the order keeps year, month and day of the birth beside the date
 * @param payments tests with a choice of who pays
 * @param named tests that the clinician names, each with its box and its two questions
 * @param cutFields {question: length} of the chart values that are shortened when each is too long
 */
function requisition(id, {file, record, unnumbered, dates, excepted, cutFields, sexMarks = true, confirms, clinicCode = true, strangePresets, print, elsewhere = [], named = [BLANK_LINE], birthParts = true, payments = ['psa']}) {
    const behaviour = read(id, 'behaviour');
    const fresh = ({facts, practitioner = ordering(USER, MRP, null, unnumbered), preset, results, ...more} = {}) =>
        start(id, {facts: chart(facts), results: {practitioner: rows(practitioner), ...preset ? {preset: presetRows(preset)} : {}, ...results}, ...more});

    describe(`${id}: ordering clinician (COR-01, COR-02, lab-req-7)`, () => {
        it('names one person with the number of that person', async () => {
            const cases = [
                [USER, MRP, null], [{...USER, specialty: undefined}, null, null], [RESIDENT, MRP, null], [RESIDENT, {name: MRP.name}, null], [RESIDENT, null, null],
                [USER, MRP, {name: 'FAKE Lab Lead', number: '0000-999999-00'}], [USER, MRP, {name: 'FAKE Lab Lead'}], [RESIDENT, MRP, {number: '0000-999999-00'}]];
            for (const [user, mrp, site] of cases) {
                const form = await fresh({practitioner: ordering(user, mrp, site, unnumbered)});
                // OSCAR 19: the setting when both parts are there, else the user, else the practitioner of the patient; "0000-" number "-" specialty or 00.
                const isSite = site?.name && site?.number;
                const person = isSite ? null : user.ohip ? user : mrp?.ohip ? mrp : null;
                const expected = isSite ? [site.name, site.number] : person ? [person.name, `0000-${person.ohip}-${person.specialty ?? '00'}`] : [unnumbered === 'user' ? user.name : null, null];
                assert.deepEqual([form.text('reqProvName'), form.text('practitionerNo')], expected, JSON.stringify([user, mrp, site]));
            }
        });
        it('says when the order is in another name, or has no number, or the setting is incomplete', async () => {
            const said = async (...given) => notices(await fresh({practitioner: ordering(...given, unnumbered)}));
            assert.deepEqual(await said(USER, MRP, null), []);
            assert.match((await said(RESIDENT, MRP, null)).join(), /^You have no practitioner number\. The order is in the name of the patient’s practitioner\.$/);
            assert.match((await said(RESIDENT, null, null)).join(), unnumbered === 'user' ? /The order has no number\.$/ : /The order names no clinician and has no number\.$/);
            assert.match((await said(USER, MRP, {name: 'FAKE Lab Lead'})).join(), /only one of the two.*Neither of them was used\.$/);
        });
        it('a patient without a practitioner does not empty the order (lab-req-7)', () => assert.equal(behaviour.operations.practitioner.input.requireChartProvider, undefined));
        it('a saved order keeps its clinician and its clinic', async () => {
            const saved = {reqProvName: 'FAKE-Former, Eve', practitionerNo: '0000-333333-00', clinicAddress: '9 FAKE Old Road', clinicCity: 'FAKE Oldtown ON', clinicPC: 'K9K 9K9'};
            const form = await open(id, {saved, facts: chart()});
            for (const [item, text] of Object.entries(saved)) assert.equal(form.text(item), text, item);
            assert.deepEqual(form.changes(), {});
            assert.deepEqual(behaviour.operations.practitioner.when, {record: 'isNew'});
            const today = [];
            const walk = (list, isNewOnly) => {
                for (const node of list ?? []) {
                    if (typeof node !== 'object') continue;
                    const isNew = isNewOnly || JSON.stringify(node.when ?? '').includes('{"record":"isNew"}');
                    if (node.kind === 'value' && /"clinic\./.test(JSON.stringify(node.value))) today.push(isNew);
                    walk(node.items, isNew);
                }
            };
            form.data.layout.pages.forEach(one => walk(one.items, false));
            assert.ok(today.every(Boolean), 'the clinic of today is shown only on a new order');
        });
    });

    if (sexMarks) describe(`${id}: sex (COR-22)`, () => {
        it('ticks female or male only for F or M', async () => {
            for (const [sex, female, male] of [['F', true, false], ['M', false, true], ['X', false, false], ['U', false, false], ['O', false, false], [null, false, false], ['Female', true, false], ['f', false, false]]) {
                const form = await fresh({facts: {'patient.sex': sex}});
                assert.deepEqual([form.isYes('female'), form.isYes('male'), form.text('sex')], [female, male, sex], String(sex));
            }
            cites(record, 'if( sex.startsWith("F") ) { props.setProperty("female", "on"); } else { props.setProperty("male", "on"); }');
        });
        it('says on the page that nothing is ticked for another sex', async () => {
            for (const [sex, expected] of [['F', []], ['M', []], [null, []], ['Female', []], ['X', [BOXES + 'X.']], ['U', [BOXES + 'U.']], ['f', [BOXES + 'f.']]])
                assert.deepEqual(notices(await fresh({facts: {'patient.sex': sex}})), expected, String(sex));
            assert.deepEqual(notices(await open(id, {saved: {sex: 'X', male: 'false', female: 'false'}, facts: chart()})), [BOXES + 'X.']);
        });
        it('tells two ticks, and a tick against the sex, on the page and before the print, and leaves the saved order as it is', async () => {
            const against = (tick, sex) => `This saved order has the tick at ${tick}, although the sex is ${sex}. The paper has this tick. Compare it with the chart.`;
            const both = 'This saved order has a tick at F and a tick at M. The paper has both. Compare them with the chart.';
            for (const [sex, female, male, expected] of [['X', false, true, against('M', 'X')], ['X', true, false, against('F', 'X')], ['F', false, true, against('M', 'F')], ['M', true, false, against('F', 'M')],
                ['F', true, true, both], [null, true, true, both], ['X', true, true, both], ['F', true, false], ['m', false, true]]) {
                const form = await open(id, {saved: {sex, female: String(female), male: String(male)}, facts: chart()});
                assert.deepEqual([notices(form), asked(form)], [expected ? [expected] : [], expected ? [expected] : []], `${sex} ${female} ${male}`);
                await untouched(form, {sex, female, male});
            }
        });
        it('says that a tick without a recorded sex cannot be verified, and prints it without a question (convert-93)', async () => {
            for (const sex of [null, '']) for (const [female, male, letter] of [[true, false, 'F'], [false, true, 'M'], [false, false]]) {
                const form = await open(id, {saved: {sex, female: String(female), male: String(male)}, facts: chart()});
                assert.deepEqual([notices(form), asked(form)], [letter ? [`This saved order has the tick at ${letter}, but no sex is recorded with it, so the tick cannot be verified. The paper has it. Compare it with the chart.`] : [], []], `${sex} ${letter}`);
                await untouched(form, {sex, female, male});
            }
        });
        it('makes no additional page for another sex, and still lists a tick that contradicts F or M', async () => {
            const [rule] = read(id, 'reports').reports.print.unplaced.filter(({item}) => item === 'sex');
            for (const [sex, tick, isLeftOut] of [['X', null, true], ['U', 'male', true], ['f', null, true], ['F', 'female', true], ['M', 'male', true], ['F', 'male', false], ['M', 'female', false], ['F', null, false]]) {
                const form = await open(id, {saved: {sex, male: 'false', female: 'false', ...tick ? {[tick]: 'true'} : {}}, facts: chart()});
                assert.equal(rule.print === 'omit' && form.model.holds(rule.when, {}), isLeftOut, `${sex} ${tick}`);
            }
        });
        it('nobody can type the sex', () => {
            for (const root of [0, 1]) assert.ok(!('sex' in originalControls(file, {}, root)), 'a hidden box in both originals');
            assert.equal(read(id, 'layout').controls.sex.control, 'readout');
        });
    });

    if (birthParts) describe(`${id}: two dates of birth`, () => {
        const said = boxes => `This saved order has two dates of birth: 1980/03/04, and ${boxes} in the boxes of the paper. The boxes are printed as they are, and the other date stands on an additional page. Compare them with the chart.`;
        const {sheets: [{marks}], unplaced} = read(id, 'reports').reports.print;
        const rule = unplaced.find(({item}) => item === 'birthDate');
        it('are told on the page and before the print, and both stand on the paper; missing parts come from the date', async () => {
            for (const [year, month, day, isDifferent, printed] of [['1980', '03', '04', false], ['1980', '3', '4', false, ['1980', '3', '4']], [null, null, null, false, ['1980', '03', '04']], ['', ' ', '4', false, ['1980', '03', '4']], [' ', '3', ' ', false, ['1980', '3', '04']],
                ['1980', '04', '03', true], ['1981', null, null, true, ['1981', '03', '04']], ['1980', '03', 'FAKE', true], [null, '13', null, true, ['1980', '13', '04']]]) {
                const saved = {birthDate: '1980-03-04', patientBirthYear: year, patientBirthMth: month, patientBirthDay: day};
                const form = await open(id, {saved, facts: chart()});
                const name = JSON.stringify([year, month, day]);
                const expected = isDifferent ? [said([year, month, day].map(part => part?.trim() || '\u2013').join('/'))] : [];
                assert.deepEqual([notices(form), asked(form)], [expected, expected], name);
                assert.deepEqual(['patientBirthYear', 'patientBirthMth', 'patientBirthDay'].map(item => form.model.value(marks.find(({value}) => value && JSON.stringify(value).includes(`"${item}"`)).value, {})), printed ?? [year, month, day], name);
                assert.equal(form.model.holds(rule.when, {}), !isDifferent, name + ': listed on the additional page');
                await untouched(form, saved);
            }
        });
        it('parts without the date beside them are printed as they are, and are told when no calendar has them (convert-77)', async () => {
            for (const [year, month, day, isWrong] of [['2020', '02', '29'], ['2020', '2', ' '], ['1980', null, null], [null, '02', '29'], [null, null, '31'], [null, null, null], ['1980', '12', '31'],
                ['2019', '02', '29', true], ['1980', '04', '31', true], ['1980', '13', null, true], [null, '02', '30', true], [null, null, '0', true], ['80', '4', '3', true], ['1980', 'FAKE', '3', true]]) {
                const saved = {birthDate: null, patientBirthYear: year, patientBirthMth: month, patientBirthDay: day};
                const form = await open(id, {saved, facts: chart()});
                const name = JSON.stringify([year, month, day]);
                const expected = isWrong ? [`This saved order has a date of birth that is not in the calendar: ${[year, month, day].map(part => part?.trim() || '\u2013').join('/')}. The boxes are printed as they are. Compare it with the chart.`] : [];
                assert.deepEqual([notices(form), asked(form)], [expected, expected], name);
                assert.deepEqual(['patientBirthYear', 'patientBirthMth', 'patientBirthDay'].map(item => form.model.value(marks.find(({value}) => value && JSON.stringify(value).includes(`"${item}"`)).value, {})), [year, month, day].map(part => part?.trim() || null), name);
                await untouched(form, saved);
            }
        });
    });

    if (payments.length) describe(`${id}: who pays for a test (G43)`, () => {
        const CHOOSE = {psa: '\u201cUninsured test\u201d or \u201cInsured test\u201d', vitd: '\u201cUninsured\u201d or \u201cInsured\u201d'};
        const TITLE = {psa: 'PSA', vitd: 'Vitamin D'};
        const all = payments.flatMap(test => [test + '_insured', test + '_uninsured']);
        const wants = test => `The preset \u201cFAKE own\u201d has an entry about who pays for ${test === 'psa' ? 'PSA' : 'vitamin D'}. It was not used, because this is a decision of the patient. Choose ${CHOOSE[test]} yourself.${test === 'psa' ? '' : ' Without a choice vitamin D is not ordered.'}`;
        const withPreset = preset => fresh({preset, parameters: {labType: 'FAKE own'}});
        const refused = form => read(id, 'reports').reports.print.checks.filter(({refuseWhen}) => form.model.holds(refuseWhen, {})).map(({message}) => message.split(':')[0]);
        it('no prefill gives a payment, and a new order opens without one', async () => {
            assert.deepEqual(behaviour.prefill.filter(({item}) => all.includes(item)), []);
            assert.deepEqual([all.filter((await fresh()).isYes), notices(await fresh())], [[], []]);
        });
        it('a preset never chooses the payment, and the page says so once for each test', async () => {
            for (const test of payments) for (const entries of [[[test + '_insured', 'checked']], [[test + '_uninsured', "checked='checked'"]], [[test + '_insured', '1'], [test + '_uninsured', 'on']], [[test + '_insured', 'unexpected']],
                [[test + '_insured', 'checked'], [test + '_insured', 'off']]]) {
                const form = await withPreset([...entries, ['b_vitaminB12', 'checked'], ...test === 'psa' ? [['psa_total', 'checked']] : []]);
                assert.deepEqual([all.filter(form.isYes), form.isYes('b_vitaminB12'), notices(form)], [[], true, [wants(test)]], JSON.stringify(entries));
                await form.type(test + '_insured', 'true');
                assert.deepEqual(notices(form), [], 'the clinician has chosen');
            }
            const both = await withPreset(all.map(item => [item, 'checked']));
            assert.deepEqual([all.filter(both.isYes), notices(both)], [[], payments.map(wants)]);
        });
        it('an entry that is off says nothing', async () => {
            for (const value of ['', 'off', '0']) assert.deepEqual(notices(await withPreset(all.map(item => [item, value]))), [], value);
        });
        for (const test of payments) it(`${TITLE[test]}: a saved order keeps both ticks through another edit, is refused with both and printed with one`, async () => {
            const both = {[test + '_insured']: 'true', [test + '_uninsured']: 'true'};
            const form = await open(id, {saved: {...both, aci: 'FAKE old'}, facts: chart()});
            assert.deepEqual([notices(form), refused(form)], [['Choose only one. The order cannot be printed with both.'], [TITLE[test]]]);
            await form.type('aci', 'FAKE new');
            assert.deepEqual(form.model.patch().set, {aci: 'FAKE new'});
            assert.deepEqual([form.isYes(test + '_insured'), form.isYes(test + '_uninsured')], [true, true]);
            await form.type(test + '_uninsured', 'false');
            assert.deepEqual([notices(form), refused(form)], [[], []]);
        });
    });

    describe(`${id}: a named test and its box (COR-45)`, () => {
        for (const [box, name, unticked, unnamed] of named) it(`${name}: asks before the print, and never refuses the paper`, async () => {
            for (const [tick, words, expected] of [['true', 'FAKE test', []], ['false', null, []], [null, null, []], ['false', 'FAKE test', [unticked]], [null, 'FAKE test', [unticked]], ['true', null, [unnamed]]]) {
                const form = await open(id, {saved: {[box]: tick, [name]: words}, facts: chart()});
                assert.deepEqual(asked(form), expected, `${tick} ${words}`);
                assert.deepEqual(form.findings(['change', 'save'], 'save'), []);
                assert.deepEqual((read(id, 'reports').reports.print.checks ?? []).filter(({refuseWhen}) => form.model.holds(refuseWhen, {})), [], 'the paper is not refused');
            }
        });
    });

    describe(`${id}: chart values (lab-req-1)`, () => {
        it('a value that is longer than the column is shortened and the order can be saved', async () => {
            const facts = Object.fromEntries(['patient.lastName', 'patient.firstName', 'patient.address', 'patient.city', 'patient.postal', 'patient.phone', 'patient.hin', 'patient.hinVersion',
                'clinic.name', 'clinic.address', 'clinic.city', 'clinic.postal', 'mrp.formattedName'].map(name => [name, LONG]));
            const form = await fresh({facts});
            const widths = Object.fromEntries(form.shortened.map(item => [item, form.model.question(item).maxLength]));
            assert.deepEqual(widths, cutFields);
            for (const item of form.shortened) {
                assert.match(form.text(item), /^(MRP: )?FA/, item);
                assert.equal(form.text(item).length, widths[item], item);
            }
            assert.deepEqual(form.findings(['change', 'save'], 'save'), []);
        });
        it('a number of a clinician is never shortened: a part of it is the number of somebody else', async () => {
            const form = await fresh({practitioner: {name: 'FAKE-Doc, Ada', siteNumber: '0000-1234567890-1234567890', source: 'site'}});
            assert.equal(form.text('practitionerNo'), null);
            assert.deepEqual(form.shortened, ['practitionerNo']);
        });
        it('the health number is the chart number for a patient with the UHIP status, as in the record class', async () => {
            const uhip = {'site.setting.demo_uhip_status': 'UH'};
            for (const [facts, isUhip] of [[{}, false], [{...uhip, 'patient.rosterStatus': 'UH'}, true], [uhip, false], [{'patient.rosterStatus': null}, false], [{...uhip, 'patient.rosterStatus': null}, false]]) {
                const form = await fresh({facts});
                assert.deepEqual([form.text('healthNumber'), form.text('version')], isUhip && id !== 'lab-req' ? ['UHIP#:WO4711', null] : ['9990001112', 'AB'], JSON.stringify(facts));
            }
        });
    });

    describe(`${id}: presets (G7, 2007-1, 2007-2, Q-16 to Q-19)`, () => {
        const all = presets();
        const questions = Object.fromEntries(read(id, 'form').pages.flatMap(({items}) => items).map(one => [one.id, one]));
        it('has the delivered table', () => assert.deepEqual([all.size, [...all.values()].flat().length], [30, 193]));
        it('fills in for every delivered preset what the page showed, and says what it does not fill in', async () => {
            let filled = 0;
            const differences = {};
            for (const [name, entries] of all) {
                // FrmLabReqPreSetDaoImpl.fillPropertiesByLabType: the later row wins.
                const last = Object.fromEntries(entries);
                const shown = originalControls(file, last);
                const form = await fresh({preset: entries, parameters: {labType: name}, facts: {'site.setting.clinic_code': null}});
                const found = {};
                for (const item of new Set([...entries.map(([question]) => question), ...Object.keys(shown)])) {
                    if (!questions[item]) { assert.ok(!(item in shown), `${name}: the page had ${item}`); continue; }
                    if (questions[item].readOnly || !(item in last) && questions[item].type !== 'boolean') continue;
                    const now = questions[item].type === 'boolean' ? form.isYes(item) : form.text(item) ?? '';
                    const then = shown[item] ?? last[item].trim();
                    if (now !== then) found[item] = now;
                    if (now) filled++;
                }
                const told = notices(form);
                if (Object.keys(found).length || told.length) differences[name] = [found, told];
            }
            const isOnPage = item => page(file).includes(`name="${item}"`);
            const strange = [...all].map(([name, entries]) => [name, [...new Set(entries.map(([question]) => question))].filter(item => !isOnPage(item)).sort()]).filter(([, items]) => items.length)
                .map(([name, items]) => [name, [{}, [`The preset “${name}” has entries that this form cannot take. They were not used: ${items.join(', ')}.`]]]);
            assert.deepEqual(differences, {...Object.fromEntries(strange), ...excepted});
            assert.equal(strange.length, id === 'lab-req' ? strangePresets : 1);
            assert.ok(filled > (id === 'lab-req' ? 40 : 60), String(filled));
        });
        it('takes a preset that the clinic made itself, and any way in which the page read a tick', async () => {
            const tick = Object.keys(originalControls(file, {})).find(item => questions[item]?.type === 'boolean');
            for (const value of ['checked', 'CHECKED', 'checked="checked"', "checked='checked'", 'on', '1', 'yes', 'pap', 'off', '0', '']) {
                const form = await fresh({preset: [[tick, value]], parameters: {labType: 'FAKE own'}});
                assert.equal(form.isYes(tick), originalControls(file, {[tick]: value})[tick], value);
                assert.equal(notices(form).length, ['on', '1', 'yes', 'pap'].includes(value) ? 1 : 0, value);
            }
        });
        it('opens an empty order with a notice for a name that nobody has made, such as CHF', async () => {
            const form = await fresh({preset: [], parameters: {labType: 'CHF'}});
            assert.deepEqual(notices(form), ['The clinic keeps no preset with the name “CHF”. The order starts without tests.']);
            assert.deepEqual(read(id, 'registration').parameters.labType, {type: 'text', maxLength: 255});
            assert.deepEqual(notices(await fresh()), []);
        });
        it('is not used for a saved order', () => assert.deepEqual(behaviour.operations.preset.when.and[0], {record: 'isNew'}));
        if (clinicCode) it('puts the code of the site into the clinical information unless the preset has its own', async () => {
            const facts = {'site.setting.clinic_code': 'FAKE-77'};
            assert.equal((await fresh({facts})).text('aci'), ' \nFAKE-77');
            assert.equal((await fresh({facts, parameters: {labType: 'FAKE own'}, preset: [['aci', 'FAKE reason']]})).text('aci'), 'FAKE reason');
            assert.equal((await fresh()).text('aci'), null);
            assert.match(page(file), /out\.print\(" \\n" \+ oscarProps\.getProperty\("clinic_code"\)\)/);
        });
    });

    describe(`${id}: dates and questions before a save`, () => {
        it('accepts and refuses the dates of the original', async () => {
            const {typedAnswer} = await load('controls');
            const form = await fresh();
            for (const item of Object.keys(dates)) for (const text of ['', '2026/06/15', '2026/6/5', '2026-06-15', '2024/02/29', '2026/02/29', '2026/04/31', '2026/13/01', '2026/00/10', '2026/10/00', '1899/12/31', '1900/01/01', '3100/12/31', '3101/01/01',
                '26/06/15', '15/06/2026', '2026/06', '2026', 'FAKE', '2026/6/x']) {
                const {run, told} = originalPage(file, ['isInteger', 'stripCharsInBag', 'daysInFebruary', 'DaysArray', 'isDate', 'valDate', 'checkAllDates'], {[item]: text});
                run.checkAllDates();
                const cell = form.model.cell(item);
                cell.reset({state: 'NULL', text: null});
                const wasRefused = told.some(([, message]) => message.includes(dates[item]));
                // The oldest page took only "/". The engine stores every date in one way, so "-" does no harm.
                if (id === 'lab-req' && text === '2026-06-15') continue;
                assert.equal(typedAnswer(cell, text).state === 'INVALID', wasRefused, `${item} "${text}" ${JSON.stringify(told)}`);
            }
        });
        it('asks the questions of the original', () => {
            const words = {save: 'Are you sure you want to save this form?', saveExit: 'Are you sure you wish to save and close this window?'};
            const keys = {save: 'global.msgWannaSave', saveExit: 'global.msgSaveExit'};
            const asked = {};
            for (const [submission, name] of [['save', 'onSave'], ['saveExit', 'onSaveExit']]) {
                const {run, told} = originalPage(file, [name], {}, {globals: {checkAllDates: () => true}});
                run[name]();
                if (told.length) asked[submission] = told[0][1];
            }
            assert.deepEqual(asked, Object.fromEntries(confirms.map(name => [name, words[name]])));
            assert.deepEqual(behaviour.lifecycle.confirmSave, Object.fromEntries(confirms.map(name => [name, {text: keys[name]}])));
        });
    });

    describe(`${id}: paper`, () => {
        // name : align, x, y, turn, font, size, glyph or "_" and the box of a longer text
        const config = fs.readFileSync(path.join(LOCAL.originalPages[1], '../../resources/oscar/form/prop', print), 'utf8');
        const places = [...config.matchAll(/^(\w+) *: *(.*)$/gm)].map(([, name, rest]) => [name, rest.split(',').map(part => part.trim())]);
        const questions = Object.fromEntries(read(id, 'form').pages.flatMap(({items}) => items).map(one => [one.id, one]));
        const isAt = (mark, ranges) => ranges.every((range, at) => { const [from, to] = range.map(Number).sort((one, other) => one - other); return [mark.x, mark.y][at] >= from - [1, 4][at] && [mark.x, mark.y][at] <= to + [1, 4][at]; });
        it('has a tick or a text where the original print had one, for every answer alone', async () => {
            const missing = [];
            const tooMany = [];
            let checked = 0;
            const {marks} = read(id, 'reports').reports.print.sheets[0];
            for (const [name, [, x, y, , , , glyph = '', x2, y2]] of places) {
                if (!questions[name]) continue;
                const type = questions[name].type;
                const text = type === 'boolean' ? 'true' : type === 'date' ? '2026-06-15' : name === 'patientBirthYear' ? '1980' : /^patientBirth/.test(name) ? '03' : 'FAKE';
                const form = await open(id, {saved: {[name]: text}, facts: chart({'site.setting.lab_req_include_chartno': 'true'})});
                const ticks = marks.filter(({kind, when}) => kind === 'mark' && form.model.holds(when, {}));
                if (type === 'boolean' && ticks.length !== 1) tooMany.push(`${name} ${ticks.length}`);
                const isThere = marks.some(mark => isAt(mark, glyph === '_' ? [[x, x2], [y, y2]] : [[x, x], [y, y]])
                    && (mark.when === undefined || form.model.holds(mark.when, {}))
                    && (mark.kind === 'mark') === /^\\u/.test(glyph) && (mark.kind === 'mark' || ![null, ''].includes(form.model.value(mark.value, {}))));
                checked++;
                if (!isThere) missing.push(`${name} ${x} ${y} ${glyph}`);
            }
            assert.ok(checked > 50, String(checked));
            assert.deepEqual([missing, tooMany], [elsewhere, []]);
        });
    });

    describe(`${id}: Print Pdf of an order that nobody has saved (convert-104)`, () => {
        it('saves a new order first, as "printall" of the original did, and makes no copy of a saved order without a change', async () => {
            for (const root of [0, 1]) assert.match(page(file, root), /submit\.value\s*=\s*"printall"/);
            cites('FrmAction.java', 'newID = rec.saveFormRecord(props);');
            const printing = form => read(id, 'behaviour').commands.printForm.steps.filter(({when}) => form.model.holds(when, {})).map(({do: what, report, save}) => [what, report, save]);
            assert.deepEqual(printing(await fresh({preset: [['b_glucose', 'checked']], parameters: {labType: 'FAKE own'}})), [['print', 'print', 'always']]);
            assert.deepEqual(printing(await open(id, {saved: {b_glucose: 'true'}, facts: chart()})), [['print', 'print', 'changed']]);
        });
        if (process.env.LABS_BROWSER) for (const [name, options, expected] of [['a new order that nobody touched is saved once and printed once', {}, ['nativeSave', 'nativeReport']],
            ['a saved order without a change is only printed', {saved: {patientName: 'FAKE-Moss, FAKE-Robin'}}, ['nativeReport']]]) it('in Chromium: ' + name, async () => {
            const {page: shown, dialog, faults, close} = await browse(id, {facts: chart(), ...options});
            const sent = [];
            shown.on('request', request => { if (request.method() === 'POST') sent.push(new URL(request.url()).pathname.split('/').pop()); });
            try {
                await shown.getByRole('button', {name: 'Print Pdf'}).first().click();
                // The first window that opens is that of the finished paper, not a question.
                await dialog().waitFor({timeout: 15000});
                assert.match(await dialog().innerText(), /Download/);
                assert.deepEqual([sent, faults], [expected, []]);
            } finally { await close(); }
        });
    });

    describe(`${id}: addresses`, () => {
        it('opens an order without its Save buttons for readOnly=true (lab-req-6)', () => {
            const {paths} = read(id, 'registration').aliases;
            const at = paths.findIndex(({query}) => query?.readOnly === 'true');
            assert.equal(paths[at].view, 'print');
            assert.ok(paths.findIndex(one => one.path === paths[at].path && !one.query) > at, 'the general address stands behind the special one');
            assert.match(page(file), /request\.getParameter\("readOnly"\)\s*!=\s*null/);
        });
    });
    return {behaviour, fresh};
}

module.exports = {CLINIC, LONG, PATIENT, TODAY, chart, cites, requisition};
