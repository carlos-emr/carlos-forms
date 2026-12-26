/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/**
 * The report to WorkSafeBC beside formwcb.jsp, ViewWCBAction, WCBForm and WCBAction2. Every person, employer and number is made up (FAKE).
 * Nothing is sent and no bill is made: the only thing that a save of this form writes is its own row.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {LOCAL, begin, browse, load, open, originalScript, read} = require('./visits-form.cjs');

const ID = 'bc-wcb', TODAY = '2026-06-15', PAGE = '../billing/CA/BC/formwcb.jsp';
const behaviour = read(ID, 'behaviour'), layout = read(ID, 'layout'), storage = read(ID, 'storage'), registration = read(ID, 'registration'), questions = read(ID, 'form').pages[0].items;
const FACTS = {today: TODAY, 'patient.phone': '604-555-0123', 'provider.ohipNumber': '91234', 'provider.billingNumber': '81234'};
const TYPES = {facts: {today: 'date', 'patient.birthDate': 'date'}, parameters: {provNo: 'text', hideToBill: 'text'}, results: {claims: {injuryDate: 'date'}, searchFee: {more: 'boolean'}}};
const ok = rows => ({state: 'ok', message: null, rows});
const CLAIMS = [
    {number: '12345678', diagnosis: '8472', bodyPart: '11000', side: 'L', natureOfInjury: '02100', employer: 'FAKE Mill', employerAddress: '1 FAKE Road', employerCity: 'FAKEtown', employerArea: '250', employerPhone: '5550199', injuryDate: '2026-04-02'},
    {number: '222', diagnosis: '', bodyPart: '', side: 'N', natureOfInjury: '', employer: '', employerAddress: '', employerCity: '', employerArea: '', employerPhone: '', injuryDate: null}];
const EMPLOYERS = [{name: 'FAKE Mill', address: '1 FAKE Road', city: 'FAKEtown', area: '250', phone: '5550199'}];
/** A stored report of OSCAR 19: the tick was never stored. */
const SAVED = {formNeeded: false, w_lname: 'FAKE-Moss', w_servicedate: '2026-04-05', w_doi: '2026-04-02', w_dob: '1966-03-04', w_reporttype: 'F', w_rphysician: 'Y', w_duration: '9', w_diagnosis: 'FAKE strain', w_estimate: '9'};

const options = ({facts, parameters = {}, claims = [], employers = [], practitioner = [], ...more} = {}) => ({...more, types: TYPES, parameters, facts: {...FACTS, ...facts},
    results: {claims: ok(claims), employers: ok(employers), practitioner: ok(practitioner)}});
const fresh = given => begin(ID, options(given));
const saved = (answers, given) => open(ID, options({...given, saved: {...SAVED, ...answers}}));
const refused = form => form.findings(['save'], 'save').filter(({severity}) => severity === 'error').map(({id}) => id);
const answers = form => Object.fromEntries(questions.map(({id}) => [id, form.text(id)]));

/** Every node of the page with the conditions around it. */
function* nodes(items = layout.pages[0].items, around = []) {
    for (const node of items) {
        if (typeof node === 'string') { yield {words: node, around}; continue; }
        const inside = node.when === undefined ? around : [...around, node.when];
        yield {node, around: inside};
        yield* nodes(node.items ?? [], inside);
    }
}
const isShown = ({model}, around) => around.every(when => model.holds(when, {variables: {}}));
const shownBoxes = form => new Set([...nodes()].filter(({node, around}) => node?.kind === 'field' && isShown(form, around)).map(({node}) => node.item));
const shownWords = form => [...nodes()].filter(({words, around}) => words !== undefined && isShown(form, around)).map(({words}) => words).join('').replace(/\s+/g, ' ');
const shownButtons = form => [...nodes()].filter(({node, around}) => node?.kind === 'button' && isShown(form, around)).map(({node}) => node.label);

/** formwcb.jsp as a small document: boxes with a value, rows that are shown or not. */
function original(boxes) {
    const display = {}, alerts = [];
    const page = {WCBForm: Object.fromEntries(Object.entries(boxes).map(([name, value]) => [name, typeof value === 'boolean' ? {checked: value} : {value, focus() {}}])), getElementById: id => page.WCBForm[id]};
    const rows = ['HideElementById', 'ShowElementById'].map((name, at) => `function ${name}(id) { display[id] = ${at === 1}; }`).join('\n');
    const names = ['isformNeeded', 'validateForm', 'checkAskiiData', 'validChar', 'setClaim', 'setEmployer', 'quickPickWCBcode'];
    const source = originalScript(PAGE, names) + '\n' + rows + '\nfunction setStateofConditionalElements() {}\nfunction isNumericInt(text) { return [...text].every(sign => "0123456789".includes(sign)); }';
    const script = new Function('document', 'display', 'alert', source + `\nreturn {${names.join(', ')}};`)(page, display, text => alerts.push(text));
    return {...script, display, alerts, value: name => page.WCBForm[name].value};
}

describe('new report', () => {
    it('is filled from the chart as ViewWCBAction did', async () => {
        const form = await fresh();
        assert.deepEqual(Object.fromEntries(['w_lname', 'w_fname', 'w_gender', 'w_phn', 'w_dob', 'w_address', 'w_city', 'w_opcity', 'w_postal', 'w_area', 'w_phone', 'w_servicedate'].map(id => [id, form.text(id)])),
            {w_lname: 'FAKE-Moss', w_fname: 'FAKE-Robin', w_gender: 'F', w_phn: '1234567890', w_dob: '1966-03-04', w_address: '1 FAKE Street', w_city: 'FAKE-Ville', w_opcity: 'FAKE-Ville', w_postal: 'A1A1A1',
                w_area: '604', w_phone: '5550123', w_servicedate: TODAY});
        assert.deepEqual(['w_doi', 'w_workdate', 'w_estimatedate', 'w_rehabtype', 'w_mname', 'w_diagnosis', 'w_feeitem'].map(form.text).filter(text => text), []);
    });

    it('starts with the answers of WCBForm 80-103', async () => {
        const form = await fresh();
        assert.equal(form.isYes('formNeeded'), true);
        assert.equal(['w_reporttype', 'w_rphysician', 'w_duration', 'w_work', 'w_capability', 'w_estimate', 'w_rehab', 'w_tofollow', 'w_wcbadvisor', 'w_side'].map(form.text).join(''), 'FY1YY0NNNN');
    });

    it('takes the numbers of the practitioner whom the address names, otherwise of the one who is signed in', async () => {
        const numbers = form => ['w_pracno', 'w_payeeno'].map(form.text);
        assert.deepEqual(numbers(await fresh()), ['91234', '81234']);
        assert.deepEqual(numbers(await fresh({parameters: {provNo: '101'}, practitioner: [{number: '101', ohipNumber: '55555', billingNumber: '66666'}]})), ['55555', '66666']);
        assert.deepEqual(numbers(await fresh({parameters: {provNo: '101'}, practitioner: []})).filter(text => text), [], 'never those of somebody else');
        assert.deepEqual(behaviour.operations.practitioner.input, {number: {parameter: 'provNo'}});
    });

    it('splits a telephone number of ten digits, and shows any other instead of cutting it', async () => {
        for (const [phone, area, number] of [['604-555-0123', '604', '5550123'], ['(604) 555 0123', '604', '5550123'], ['1-250-555-0123', '250', '5550123'], ['+1 250.555.0123', '250', '5550123']]) {
            const form = await fresh({facts: {'patient.phone': phone}});
            assert.deepEqual([form.text('w_area'), form.text('w_phone')], [area, number], phone);
            assert.doesNotMatch(shownWords(form), /does not have ten digits/);
        }
        for (const phone of ['555-0123', '604-555-0123 x12', '+44 20 5550 0123', '0123456789012']) {
            const form = await fresh({facts: {'patient.phone': phone}});
            assert.deepEqual([form.text('w_area') || '', form.text('w_phone') || ''], ['', ''], phone);
            assert.match(shownWords(form), /does not have ten digits/, phone);
        }
        assert.doesNotMatch(shownWords(await fresh({facts: {'patient.phone': null}})), /does not have ten digits/);
    });
});

describe('Form Needed', () => {
    const ROWS = {reportTypeSection: ['w_reporttype'], employerSection: ['w_empname', 'w_opaddress', 'w_opcity', 'w_emparea', 'w_empphone'], workersAddressSection: ['w_area', 'w_phone', 'w_address', 'w_city', 'w_postal'],
        secondSection1: ['w_rphysician'], secondSection2: ['w_duration'], secondSection3: ['w_ftreatment'], secondSection4: ['w_problem'], thirdSection1: ['w_diagnosis'], thirdSection8: ['w_work'], thirdSection9: ['w_workdate'],
        thirdSection10: ['w_clinicinfo'], forthSection1: ['w_capability'], forthSection2: ['w_capreason'], forthSection3: ['w_estimate'], forthSection4: ['w_rehab'], forthSection5: ['w_rehabtype'], forthSection6: ['w_wcbadvisor'],
        forthSection7: ['w_estimatedate'], forthSection8: ['w_tofollow']};

    it('hides the rows that the script of the original hid, and no other', async () => {
        const script = original({formNeeded: false, w_feeitem: '', w_extrafeeitem: ''});
        script.isformNeeded();
        const hidden = Object.keys(script.display).filter(id => script.display[id] === false);
        const rows = hidden.filter(id => ROWS[id]);
        assert.deepEqual(hidden.filter(id => !ROWS[id]).sort(), ['employerSectionTitle', 'forthSectionTitle', 'secondSectionHeader', 'thirdSectionHeader']);
        const form = await fresh();
        await form.type('formNeeded', false);
        const wanted = new Set(rows.flatMap(id => ROWS[id]));
        assert.deepEqual([...shownBoxes(form)].sort(), questions.map(({id}) => id).filter(id => !wanted.has(id)).sort());
        assert.doesNotMatch(shownWords(form), /Return to Work Planning|Employer's Info/);
        await form.type('formNeeded', true);
        assert.match(shownWords(form), /Employer's Info.*Return to Work Planning/);
    });

    it('shows the four dependent rows only with their answer, and empties none', async () => {
        const form = await fresh();
        for (const [box, owner, shown, hidden] of [['w_duration', 'w_rphysician', 'Y', 'N'], ['w_workdate', 'w_work', 'Y', 'N'], ['w_capreason', 'w_capability', 'N', 'Y'], ['w_rehabtype', 'w_rehab', 'Y', 'N']]) {
            await form.type(owner, shown);
            assert.ok(shownBoxes(form).has(box), box);
            const given = {w_duration: '2', w_workdate: '2026-05-01', w_capreason: 'FAKE restriction', w_rehabtype: 'O'}[box];
            await form.type(box, given);
            await form.type(owner, hidden);
            assert.ok(!shownBoxes(form).has(box), box);
            assert.equal(form.text(box), given);
        }
        const before = answers(form);
        await form.type('formNeeded', false);
        assert.deepEqual({...answers(form), formNeeded: null}, {...before, formNeeded: null});
    });

    it('moves the service code as the original did when the tick is taken away', async () => {
        for (const [code, service] of [['', '19944'], ['19937', '19944'], ['19937', ''], ['', '']]) {
            const script = original({formNeeded: false, w_feeitem: code, w_extrafeeitem: service});
            script.isformNeeded();
            const form = await fresh();
            await form.type('w_feeitem', code || null);
            await form.type('w_extrafeeitem', service || null);
            await form.type('formNeeded', false);
            assert.deepEqual([form.text('w_feeitem') || '', form.text('w_extrafeeitem') || ''], [script.value('w_feeitem'), script.value('w_extrafeeitem')]);
            await form.type('formNeeded', true);
            assert.equal(form.text('w_feeitem') || '', script.value('w_feeitem'), 'setting the tick moves nothing back');
        }
    });

    it('never hides a part of a saved report, and says why the tick is missing', async () => {
        const old = await saved(), later = await saved({formNeeded: true});
        const always = questions.map(({id}) => id).filter(id => !['w_workdate', 'w_capreason', 'w_rehabtype'].includes(id)).sort();
        for (const form of [old, later]) assert.deepEqual([...shownBoxes(form)].sort(), always);
        assert.match(shownWords(old), /stored without the tick\. OSCAR 19 never stored it, so all parts/);
        assert.doesNotMatch(shownWords(later) + shownWords(await fresh()), /OSCAR 19/);
        assert.equal(old.isYes('formNeeded'), false, 'the stored answer itself stays as it is');
    });
});

describe('lists', () => {
    it('fills every box of an earlier claim, also with an empty value', async () => {
        for (const claim of CLAIMS) {
            const names = ['w_wcbno', 'w_empname', 'w_opaddress', 'w_opcity', 'w_emparea', 'w_empphone', 'w_icd9', 'w_bp', 'w_side', 'w_noi', 'w_doi'];
            const script = original(Object.fromEntries(names.map(name => [name, 'before'])));
            script.setClaim(claim.number, claim.employer, claim.employerAddress, claim.employerCity, claim.employerArea, claim.employerPhone, claim.diagnosis, claim.bodyPart, claim.side, claim.natureOfInjury, claim.injuryDate ?? '');
            const form = await fresh({claims: CLAIMS, employers: EMPLOYERS});
            for (const name of names) await form.type(name, {w_side: 'R', w_doi: '2026-01-01'}[name] ?? '7');
            form.reply(choices => choices.find(({row}) => row.number === claim.number).row);
            await form.run('chooseClaim');
            assert.deepEqual(names.map(name => form.text(name) || ''), names.map(script.value));
        }
    });

    it('fills the employer alone', async () => {
        const form = await fresh({claims: CLAIMS, employers: EMPLOYERS});
        form.reply(([first]) => { assert.equal(first.label, 'FAKE Mill \u00b7 1 FAKE Road \u00b7 FAKEtown \u00b7 250-5550199'); return first.row; });
        await form.run('chooseEmployer');
        assert.deepEqual(['w_empname', 'w_opaddress', 'w_opcity', 'w_emparea', 'w_empphone', 'w_wcbno'].map(id => form.text(id) || ''), ['FAKE Mill', '1 FAKE Road', 'FAKEtown', '250', '5550199', '']);
    });

    it('are links only when there is something to choose', async () => {
        const links = ['WCB Claim Number:', "Employer's Name:"];
        const none = await fresh(), some = await fresh({claims: CLAIMS, employers: EMPLOYERS}), old = await saved({}, {claims: CLAIMS, employers: EMPLOYERS});
        for (const [form, count] of [[none, 0], [some, 2], [old, 0]]) {
            assert.equal(shownButtons(form).filter(label => links.includes(label)).length, count);
            for (const words of links) assert.equal(shownWords(form).includes(words), count === 0, 'the words stand there once in every case');
        }
    });

    it('offers the seven codes of the original', async () => {
        const page = fs.readFileSync(path.join(LOCAL.originalPages[0], PAGE), 'utf8');
        const wanted = [...page.matchAll(/quickPickWCBcode\('(\d+)'\)[^>]*>\s*\1\s*<\/a>[^]*?<td colspan="2"[^>]*>\s*([^<]+?)\s*<\/td>/g)].map(([, code, words]) => `${code} ${words.replace(/\s+/g, ' ')}`);
        assert.equal(wanted.length, 7);
        const form = await fresh();
        form.reply(choices => { assert.deepEqual(choices.map(({row}) => row.label), wanted); return choices[6].row.value; });
        await form.run('chooseFee');
        assert.equal(form.text('w_feeitem'), '19944');
    });

    it('searches with what is in the box, otherwise asks for it', async () => {
        const asked = [];
        const found = [{code: '19944', description: 'FAKE report', group: null, note: null, more: false}];
        const systems = {w_feeitem: 'fee', w_extrafeeitem: 'fee', w_icd9: 'diagnosis', w_bp: 'bodyPart', w_noi: 'natureOfInjury'};
        for (const [box, system] of Object.entries(systems)) {
            const {command} = behaviour.events.find(({on, key, items}) => on === 'key' && key === 'Enter' && items.includes(box));
            assert.equal(behaviour.operations[command.name].input.system, system);
            const form = await begin(ID, {...options(), invoke: (name, input) => { asked.push([name, input.query]); return {rows: found}; }});
            await form.type(box, '199');
            form.reply(choices => choices[0].row);
            await form.run(command.name, command.with);
            assert.deepEqual(asked.pop(), [command.name, '199']);
            assert.equal(form.text(box), '19944');
            await form.type(box, null);
            form.reply('report', choices => choices[0].row);
            await form.run(command.name, command.with);
            assert.deepEqual(asked.pop(), [command.name, 'report']);
        }
    });
});

describe('before a save', () => {
    const complete = async (more = {}) => {
        const form = await fresh();
        for (const [id, text] of Object.entries({w_doi: '2026-06-10', ...more})) await form.type(id, text);
        return form;
    };

    it('refuses the claim number that the original refused', async () => {
        for (const text of ['', '123', '12-3', '12 3', 'A1', '1.5']) {
            const script = original({w_wcbno: text, w_problem: '', w_diagnosis: '', w_clinicinfo: '', w_capreason: ''});
            const isRight = script.validateForm();
            assert.deepEqual(refused(await complete({w_wcbno: text || null})), isRight ? [] : ['claim-number'], text);
            if (!isRight) assert.equal(behaviour.checks.find(({id}) => id === 'claim-number').message, script.alerts[0]);
        }
    });

    it('refuses the characters that the original refused, in the same four texts, also when they are hidden', async () => {
        for (const box of ['w_problem', 'w_diagnosis', 'w_clinicinfo', 'w_capreason']) for (const text of ['plain ~ text', 'two\r\nlines', 'caf\u00e9', '\u201cquoted\u201d', 'tab\there', '38 \u00b0C', '\u4e2d']) {
            if (box === 'w_diagnosis' && text.includes('\n')) continue;  // one line
            const script = original({w_wcbno: '', w_problem: '', w_diagnosis: '', w_clinicinfo: '', w_capreason: '', [box]: text});
            const form = await complete({[box]: text});
            assert.deepEqual(refused(form), script.validateForm() ? [] : ['characters-' + box.replace('_', '-')], box + text);
        }
        assert.deepEqual(refused(await complete({w_ftreatment: 'FAKE-Zo\u00eb'})), [], 'the original did not look at the other boxes');
    });

    it('COR-100: asks for the two dates and suggests none for the injury', async () => {
        const form = await fresh();
        assert.deepEqual(refused(form), ['missing-w-doi']);
        assert.equal(behaviour.prefill.some(({item}) => item === 'w_doi'), false);
        await form.type('w_servicedate', null);
        assert.deepEqual(refused(form).sort(), ['missing-w-doi', 'missing-w-servicedate']);
        await form.type('w_servicedate', '2026-06-15');
        await form.type('w_doi', '2026-06-01');
        assert.deepEqual(refused(form), []);
        assert.deepEqual(['missing-w-doi', 'missing-w-servicedate'].map(name => behaviour.checks.find(({id}) => id === name).message), ['Enter the date of injury.', 'Enter the date of service.']);
    });

    it('COR-100: an old report without a valid date opens, says so and is not changed', async () => {
        for (const date of [null, '0000-00-00']) {
            const form = await saved({w_doi: date});
            assert.match(shownWords(form), /Date of Injury: +no valid date stored/, String(date));
            assert.deepEqual(form.changes(), {});
        }
        const form = await saved({w_doi: '2000-01-01'});
        assert.equal(form.text('w_doi'), '2000-01-01');
        assert.doesNotMatch(shownWords(form), /no valid date/);
    });

    it('says what is missing when the chart has no birth date', async () => {
        const form = await fresh({facts: {'patient.birthDate': null}});
        await form.type('w_doi', '2026-06-10');
        assert.deepEqual(refused(form), ['missing-w-dob']);
    });
});

describe('what a save writes', () => {
    it('is one row of the table wcb and nothing else', () => {
        assert.deepEqual([storage.source, storage.record.patient, storage.record.author], ['wcb', 'demographic_no', {column: 'provider_no', set: 'revision'}]);
        assert.deepEqual(storage.columns, {status: {set: 'create', value: 'W'}, w_servicelocation: {set: 'create', value: ''}});
        assert.equal(storage.xmlArchive, undefined);
        assert.deepEqual(behaviour.effects ?? [], []);
        assert.doesNotMatch(JSON.stringify([behaviour, layout]), /claimReport@/);
    });

    it('keeps the codes of the original', () => {
        const codes = Object.fromEntries(questions.filter(({type}) => type === 'choice').map(({id, options}) => [id, options.map(({code}) => code).join('')]));
        const page = fs.readFileSync(path.join(LOCAL.originalPages[0], PAGE), 'utf8'), wanted = {w_side: 'NLRB'};
        for (const [tag] of page.matchAll(/<input type="radio"[^]*?name="\w+"/g)) wanted[/name="(\w+)"/.exec(tag)[1]] = (wanted[/name="(\w+)"/.exec(tag)[1]] ?? '') + /value="(\w)"/.exec(tag)[1];
        assert.deepEqual(codes, wanted);
        assert.equal(questions.find(({id}) => id === 'w_estimate').options[4].display, '> 20 days');
    });

    it('cannot be changed afterwards and offers the bill instead', async () => {
        assert.equal(behaviour.lifecycle.readOnlyAfterSave, true);
        const last = form => shownButtons(form).filter(label => /^(Save|Bill|Cancel|Print)/.test(label));
        assert.deepEqual(last(await fresh()), ['Save', 'Save and Close', 'Save and Bill', 'Cancel', 'Print']);
        assert.deepEqual(last(await fresh({parameters: {hideToBill: 'true'}})), ['Save', 'Save and Close', 'Cancel', 'Print']);
        assert.deepEqual(last(await saved()), ['Bill', 'Cancel', 'Print']);
        assert.deepEqual(last(await saved({}, {parameters: {hideToBill: 'true'}})), ['Cancel', 'Print']);
        assert.deepEqual(behaviour.links.bill.with, {claimReport: {record: 'id'}});
        assert.deepEqual(registration.access.require, [{object: '_billing', read: true, write: true}]);
    });
});

describe('in the browser', () => {
    const initial = async () => Object.fromEntries(Object.entries(answers(await fresh())).filter(([, text]) => text));

    it('COR-100: a save without the date of injury is refused and the draft keeps the report', async () => {
        let kept;
        const {page, field, backend, faults, close} = await browse(ID, {...options(), initial: await initial(), change: all => { all.behaviour.lifecycle.autosave.seconds = 1; }});
        try {
            await field('w_diagnosis').fill('FAKE strain of the wrist');
            await page.getByRole('button', {name: 'Save', exact: true}).click();
            const problems = page.locator('.nf-problems');
            await problems.waitFor();
            assert.match(await problems.innerText(), /Enter the date of injury\./);
            assert.equal(backend.bodies('nativeSave').length, 0);
            assert.equal(await field('w_diagnosis').inputValue(), 'FAKE strain of the wrist');
            const draft = () => backend.bodies('nativeDraft').at(-1);
            for (let turn = 0; turn < 80 && !draft(); turn++) await page.waitForTimeout(100);
            assert.match(JSON.stringify(draft()), /FAKE strain of the wrist/);
            assert.deepEqual(faults, []);
            kept = draft();
        } finally { await close(); }
        // The window was closed. The next one offers what was typed.
        const again = await browse(ID, {...options(), initial: await initial(), draft: {saved: '2026-06-15T10:20:30', page: null, isOlder: false, set: kept.set, rows: {}}});
        try {
            await again.page.getByRole('button', {name: 'Use them'}).click();
            await again.page.waitForFunction(() => document.querySelector('[data-item="w_diagnosis"]').value === 'FAKE strain of the wrist');
            assert.equal(await again.field('w_doi').inputValue(), '');
            assert.equal(again.backend.bodies('nativeSave').length, 0);
            assert.deepEqual(again.faults, []);
        } finally { await again.close(); }
    });

    it('Enter searches, a date is picked, and the save sends the report once', async () => {
        const {page, field, backend, faults, dialog, close} = await browse(ID, {...options({claims: CLAIMS}), initial: await initial()});
        try {
            assert.equal(await page.locator('.nf-calendar-button:visible').count(), 4, 'one calendar for each date');
            await page.getByRole('button', {name: 'WCB Claim Number:'}).click();
            await dialog().getByText('12345678').click();
            await dialog().waitFor({state: 'detached'}).catch(() => {});
            assert.equal(await field('w_doi').inputValue(), '2026-04-02');
            backend.invoked.searchDiagnosis = ok([{code: '847', description: 'FAKE sprain', more: true}, {code: '8472', description: 'FAKE sprain, lower', more: true}]);
            await field('w_icd9').fill('847');
            await field('w_icd9').press('Enter');
            await dialog().getByText(/more codes than can be listed/).waitFor();
            await page.keyboard.press('Enter');
            await dialog().getByText('8472 \u00b7 FAKE sprain, lower').click();
            await page.waitForFunction(() => document.querySelector('[data-item="w_icd9"]').value === '8472');
            assert.deepEqual(backend.bodies('nativeInvoke').map(({operation, input}) => [operation, input]), [['searchDiagnosis', {query: '847'}]], 'the system is fixed in the package and never comes from the page');
            await field('w_doi').press('Delete');
            assert.equal(await field('w_doi').inputValue(), '');
            await field('w_doi').press('Enter');
            await page.locator('dialog[open]').last().waitFor();
            await page.keyboard.press('Enter');
            await page.waitForFunction(() => /^\d{4}-\d\d-\d\d$/.test(document.querySelector('[data-item="w_doi"]').value));
            await page.getByRole('button', {name: 'Save', exact: true}).click();
            for (let turn = 0; turn < 50 && !backend.bodies('nativeSave').length; turn++) await page.waitForTimeout(100);
            assert.equal(backend.bodies('nativeSave').length, 1);
            assert.match(JSON.stringify(backend.bodies('nativeSave')[0]), /12345678/);
            assert.deepEqual(faults, []);
        } finally { await close(); }
    });
});
