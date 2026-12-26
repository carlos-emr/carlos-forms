/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * The mental health record against its three pages, their print pages, the lists of words and FrmMentalHealthRecord.java of OSCAR 19.
 *
 *   node --test tests/mental-health.test.js
 *   LABS_BROWSER=1 NODE_PATH=<directory with playwright> node --test tests/mental-health.test.js   also in a browser
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {LOCAL, browse, load, nodes, notices, open, originalPage, page, read, start, wordsOf} = require('./labs-form.cjs');

const ID = 'mental-health';
const PAGES = ['referral', 'assessment', 'outcome'];
const file = (name, print = '') => `formmh${name}${print}.jsp`;
const LISTS = {
    r_rps: 'mhReferral/PsychiatricSymptoms', r_rpi: 'mhReferral/PsychosocialIssues', r_rmpi: 'mhReferral/MedPhyIssues', r_ir: 'mhReferral/InterventionsRequested', r_arm: 'mhReferral/AdviceRegardingManagement',
    a_aps: 'mhAssessment/PsychiatricSymptoms', a_api: 'mhAssessment/PsychosocialIssues', a_ampi: 'mhAssessment/MedPhyIssues', a_tp: 'mhAssessment/TreatmentPlan',
    o_sp: 'mhOutcome/ServicesProvided', o_pe: 'mhOutcome/ProblemsEncountered', o_d: 'mhOutcome/Disposition', o_pns: 'mhOutcome/PatientNotSeen'};
const PAGE_OF = {r: 'referral', a: 'assessment', o: 'outcome'};
/** The spelling that COR-78 corrects, and nothing else. */
const SPELLING = [['Somatci', 'Somatic'], ['Homocidal', 'Homicidal'], ['substancd', 'substance'], ['councelling', 'counselling'], ['cousellor', 'counsellor'], ['assisstance', 'assistance']];
const CHART = {today: '2026-06-15', 'patient.lastName': 'FAKE-Moss', 'patient.firstName': 'FAKE-Robin', 'patient.sex': 'F', 'patient.birthDate': '1980-03-04', 'patient.address': '1 FAKE Street',
    'patient.city': 'FAKE Town', 'patient.province': 'ON', 'patient.postal': 'K0K 0K0', 'patient.phone': '555-0100', 'patient.rosterStatus': 'RO', 'provider.lastName': 'FAKE-Doc', 'provider.firstName': 'Ada'};
const facts = (changes = {}) => Object.fromEntries(Object.entries({...CHART, ...changes}).filter(([, value]) => value !== null));

const HOMES = [path.join(LOCAL.originalPages[1], '../../resources/oscar/form/dataFiles'), path.join(LOCAL.originals, 'src/main/resources/oscar/form/dataFiles')];
/** EctFileUtil.loadData(): one entry for each line of the file. */
const listOf = (name, home = HOMES[0]) => fs.readFileSync(path.join(home, LISTS[name] + '.txt'), 'utf8').replace(/\r?\n$/, '').split(/\r?\n/);
const corrected = line => SPELLING.reduce((text, [wrong, right]) => text.replaceAll(wrong, right), line);
const boxes = name => [1, 2, 3].map(slot => name + slot);
const ALL = Object.keys(LISTS).flatMap(boxes);
const linesOf = (form, name) => [...nodes(form.data.layout, node => node.command?.name === 'chooseLine' && node.command.with.first === name + '1')].map(({node}) => node);

describe('lists of words (mental-health-1, COR-78, Q-42)', () => {
    it('show every line of the original files at its place, with only the corrected spelling', async () => {
        const form = await open(ID, {facts: facts()});
        let count = 0;
        const changed = new Set();
        for (const name of Object.keys(LISTS)) {
            const original = listOf(name);
            assert.deepEqual(listOf(name, HOMES[1]), original, 'both references have the same list');
            const lines = linesOf(form, name);
            assert.deepEqual(lines.map(node => (typeof node.label === 'string' ? node.label : wordsOf(form, node)).replace(/\s+/g, ' ').trim()), original.map((line, index) => `${index + 1}. ${corrected(line)}`), name);
            assert.deepEqual(lines.map(node => node.command.with), original.map((_, index) => ({first: name + 1, second: name + 2, third: name + 3, line: String(index + 1)})), name);
            original.filter(line => corrected(line) !== line).forEach(line => SPELLING.filter(([wrong]) => line.includes(wrong)).forEach(([wrong]) => changed.add(wrong)));
            count += lines.length;
        }
        assert.equal(count, 200);
        assert.deepEqual([...changed].sort(), SPELLING.map(([wrong]) => wrong).sort(), 'every correction is used');
        assert.deepEqual([listOf('o_pns')[0], listOf('r_rpi')[29], listOf('r_rpi')[30]], ['Patient Not Seen:', 'communication problem', 'communication problem']);
    });
    it('stand on the page and below the boxes of the original, which take what the original took', () => {
        for (const [name, list] of Object.entries(LISTS)) {
            const source = page(file(PAGE_OF[name[0]]));
            assert.ok(source.includes(`"${list}.txt"`), list);
            assert.match(source, new RegExp(`insert\\('${name}', <%=i\\+1%>\\)`));
        }
        const form = read(ID, 'form');
        form.pages.forEach((one, index) => assert.deepEqual(one.items.map(({id}) => id).filter(id => ALL.includes(id)).sort(), ALL.filter(id => PAGE_OF[id[0]] === PAGES[index]).sort()));
        for (const one of form.pages.flatMap(({items}) => items)) if (ALL.includes(one.id)) assert.deepEqual([one.type, one.maxLength], ['string', 2], one.id);
    });
    it('put the number into the first empty box as insert() did, and nowhere when all are full', async () => {
        const states = [['', '', ''], ['4', '', ''], ['', '5', ''], ['', '', '6'], ['4', '5', ''], ['4', '', '6'], ['', '5', '6'], ['4', '5', '6'], ['0', '', ''], [' ', '', '']];
        for (const name of Object.keys(LISTS)) for (const state of states) {
            const line = listOf(name).length;
            const {run, controls} = originalPage(file(PAGE_OF[name[0]]), ['insert'], Object.fromEntries(boxes(name).map((id, at) => [id, state[at]])));
            run.insert(name, line);
            const form = await open(ID, {facts: facts()});
            for (const [at, id] of boxes(name).entries()) if (state[at]) await form.type(id, state[at]);
            await form.run('chooseLine', linesOf(form, name)[line - 1].command.with);
            assert.deepEqual(boxes(name).map(id => form.text(id) ?? ''), boxes(name).map((id, at) => String(controls[id]?.value ?? state[at])), `${name} ${state}`);
        }
    });
});

describe('numbers in the boxes (mental-health-7)', () => {
    it('accepts and refuses on Save and Print what the original did, for every text of one or two characters', async () => {
        const letters = Array.from({length: 95}, (_, at) => String.fromCharCode(32 + at));
        const texts = ['', ...letters, ...letters.flatMap(one => letters.map(two => one + two))];
        const isRefused = {};
        const form = await open(ID, {facts: facts()});
        const [cell, {answer}] = [form.model.cell('o_pe2'), await load('model')];
        const check = form.data.behaviour.checks.find(one => one.id === 'numeric-o_pe2');
        const {run, told, controls} = originalPage(file('outcome'), ['numvalidate', 'bringthToAttentionth'], {});
        controls.o_pe2 ??= {name: 'o_pe2', value: '', focus() {}};
        const differences = [];
        for (const text of texts) {
            controls.o_pe2.value = text;
            told.length = 0;
            isRefused[text] = run.numvalidate() === false;
            assert.equal(told.length, isRefused[text] ? 1 : 0);
            cell.reset(text.trim() ? answer(text) : {state: 'NULL', text: null});
            if (form.model.value(check.valid, {}) === false !== isRefused[text]) differences.push(text);
        }
        assert.deepEqual(differences, []);
        assert.deepEqual(['12', '1.', '.5', '-1', '+1', '0', ' 7', '7 ', '1e', 'ab', '1,', '0x', '.', '-'].filter(text => isRefused[text]), ['1e', 'ab', '1,', '0x', '.', '-']);
    });
    it('checks all 39 boxes with the words of the original', async () => {
        const {checks} = read(ID, 'behaviour');
        const numeric = checks.filter(({id}) => id.startsWith('numeric-'));
        assert.deepEqual(numeric.map(({items: [item]}) => item).sort(), [...ALL].sort());
        for (const {items: [item], valid} of numeric) assert.equal(JSON.stringify(valid).replaceAll(`"${item}"`, '"o_pe2"'), JSON.stringify(numeric.find(({id}) => id === 'numeric-o_pe2').valid), item);
        for (const name of PAGES) {
            const own = ALL.filter(id => PAGE_OF[id[0]] === name);
            for (const id of own) {
                const {run, told} = originalPage(file(name), ['numvalidate', 'bringthToAttentionth'], {[id]: 'ab'});
                assert.equal(run.numvalidate(), false, id);
                const form = await open(ID, {facts: facts()});
                await form.type(id, 'ab');
                for (const submission of ['save', 'saveExit', 'print']) assert.deepEqual(form.findings([submission === 'print' ? 'print' : 'save'], submission), [{id: 'numeric-' + id, severity: 'error', items: [id]}], `${id} ${submission}`);
                assert.deepEqual([...new Set(numeric.map(({message}) => form.data.messages[message.text ?? message] ?? message.text ?? message))], [told[0][1]]);
                await form.type(id, '12');
                assert.deepEqual(form.findings(['save'], 'save'), []);
            }
        }
    });
    it('does not hold up a save because of an old answer that nobody touched', async () => {
        const form = await open(ID, {saved: {r_rps1: 'ab', r_refComments: 'FAKE old'}, facts: facts()});
        await form.type('r_refComments', 'FAKE new');
        assert.deepEqual(form.findings(['save'], 'save'), []);
        assert.deepEqual(Object.keys(form.changes()), ['r_refComments']);
        await form.type('r_rps1', 'cd');
        assert.equal(form.findings(['save'], 'save').length, 1);
    });
});

describe('a new form (mental-health-3, -4, -8, -9, COR-35)', () => {
    it('takes the patient from the chart and the clinician who opened it', async () => {
        const form = await start(ID, {facts: facts()});
        assert.deepEqual(form.initial, {c_pName: 'FAKE-Moss, FAKE-Robin', c_sex: 'F', c_address: '1 FAKE Street, FAKE Town, ON K0K 0K0', c_homePhone: '555-0100', c_birthDate: '1980-03-04',
            c_referralDate: '2026-06-15', c_referredBy: 'FAKE-Doc, Ada', a_formDate: '2026-06-15'});
        assert.deepEqual(form.findings(['change', 'save'], 'save'), []);
        const record = fs.readFileSync(path.join(LOCAL.originalPages[1], '../../java/oscar/form/FrmMentalHealthRecord.java'), 'utf8');
        assert.match(record, /CONCAT\(last_name, ', ', first_name\) AS provName "\s*\+ "FROM provider WHERE provider_no/);
        assert.match(record, /"sex, CONCAT\(address, ', ', city, ', ', province, ' ', postal\) AS address, "/);
    });
    it('joins only the parts of the address that the chart has', async () => {
        const parts = ['patient.address', 'patient.city', 'patient.province', 'patient.postal'];
        const values = parts.map(name => CHART[name]);
        for (let mask = 0; mask < 16; mask++) {
            const kept = parts.map((_, at) => mask & 1 << at ? values[at] : null);
            const [street, city, province, postal] = kept;
            const complete = `${street}, ${city}, ${province} ${postal}`;  // CONCAT of the original, which gave nothing when a part was missing
            const expected = mask === 15 ? complete : [[street, city, province].filter(Boolean).join(', '), postal].filter(Boolean).join(' ') || null;
            for (const blank of [null, '']) assert.equal((await start(ID, {facts: facts(Object.fromEntries(parts.map((name, at) => [name, kept[at] ?? blank])))})).text('c_address'), expected, String(kept));
        }
    });
    it('shortens a long chart value to its column, as the database did, and can be saved', async () => {
        const long = 'FAKE-' + 'x'.repeat(200);
        const form = await start(ID, {facts: facts(Object.fromEntries(['patient.lastName', 'patient.address', 'patient.phone', 'patient.sex', 'provider.lastName'].map(name => [name, long])))});
        assert.deepEqual(Object.fromEntries(form.shortened.map(item => [item, form.text(item).length])), {c_pName: 60, c_sex: 6, c_address: 80, c_homePhone: 40, c_referredBy: 30});
        assert.deepEqual(form.findings(['change', 'save'], 'save'), []);
    });
    it('dates the assessment when its page is still empty, also in a saved referral, and never the outcome', () => {
        const {prefill} = read(ID, 'behaviour');
        assert.deepEqual(prefill.filter(({item}) => item === 'a_formDate'), [{item: 'a_formDate', value: {fact: 'today'}, record: 'page'}]);
        assert.deepEqual(prefill.filter(({item}) => /^(o_|a_specialist)/.test(item)), []);
const source = page(file('assessment'));
        assert.ok(source.includes('if (props.getProperty("a_formDate","").equals("")){') && source.includes('props.setProperty("a_formDate", oscar.util.UtilDateUtilities.DateToString(new java.util.Date(), "yyyy/MM/dd"));'));
    });
});

describe('roster status (mental-health-5)', () => {
    const file1 = page(file('referral'));
    it('says it on the referral page for every status but RO, for new and for saved forms', async () => {
        assert.match(file1, /demo_roster_status"\)!=null && !props\.getProperty\("demo_roster_status"\)\.equalsIgnoreCase\("RO"\)/);
        const [, words] = file1.match(/out\.println\("alert\(\\"(.*?)\\\\n\(Roster Status/);
        for (const [status, isSaid] of [['RO', false], ['ro', false], ['Ro', false], ['TE', true], ['NR', true], ['', true], [null, true], ['ROX', true], ['R', true]]) for (const saved of [undefined, {c_pName: 'FAKE-Moss, FAKE-Robin'}]) {
            const form = await open(ID, {saved, facts: facts({'patient.rosterStatus': status})});
            assert.deepEqual(notices(form), isSaid ? [`${words} (Roster Status: \u201c${status ?? ''}\u201d)`] : [], String(status));
        }
        const form = await open(ID, {facts: facts({'patient.rosterStatus': 'TE'})});
        assert.equal(JSON.stringify(form.data.layout.pages.slice(1)).includes('notRostered'), false);
    });
    it('does not hold up a save, as in the original', async () => {
        const form = await start(ID, {facts: facts({'patient.rosterStatus': 'TE'})});
        await form.type('r_rps1', '3');
        assert.deepEqual(form.findings(['save'], 'save'), []);
    });
});

describe('dates, questions and access (labs-1, mental-health-6, mental-health-10)', () => {
    it('checks the date of the outcome and no other date', async () => {
        const {typedAnswer} = await load('controls');
        const form = await open(ID, {facts: facts()});
        const {run, told, controls} = originalPage(file('outcome'), ['isInteger', 'stripCharsInBag', 'daysInFebruary', 'DaysArray', 'isDate', 'valDate', 'checkAllDates'], {});
        controls.o_formDate ??= {name: 'o_formDate', value: '', focus() {}};
        for (const text of ['', '2026/06/15', '2026/6/5', '2024/02/29', '2026/02/29', '2026/04/31', '2026/13/01', '1899/12/31', '1900/01/01', '3100/12/31', '3101/01/01', '26/06/15', '2026/06', 'FAKE']) {
            told.length = 0;
            controls.o_formDate.value = text;
            const wasRefused = run.checkAllDates() === false;
            const cell = form.model.cell('o_formDate');
            cell.reset({state: 'NULL', text: null});
            assert.equal(typedAnswer(cell, text).state === 'INVALID', wasRefused, text);
        }
        for (const name of ['referral', 'assessment']) assert.doesNotMatch(page(file(name)).replace(/\/\/.*$/gm, ''), /=\s*checkAllDates\(\)/);
        const types = Object.fromEntries(read(ID, 'form').pages.flatMap(({items}) => items).filter(({id}) => /Date$/.test(id)).map(({id, type}) => [id, type]));
        assert.deepEqual(types, {c_birthDate: 'date', c_referralDate: 'date', a_formDate: 'date', o_formDate: 'date'});
        const {controls: made} = read(ID, 'layout');
        assert.deepEqual(['c_birthDate', 'c_referralDate', 'a_formDate', 'o_formDate'].map(id => made[id].date), [{}, {}, {}, {minYear: 1900, maxYear: 3100}].map(limits => ({order: 'year-first', separator: '/', ...limits})));
    });
    it('asks before it saves', () => {
        for (const [name, own] of [['referral', 'Are you sure you wish to save and close this window?'], ['outcome', null]]) {
            const {run, told} = originalPage(file(name), ['onSave', 'onSaveExit'], {}, {globals: {checkAllDates: () => true, mainAction: '', mainTarget: ''}});
            run.onSave();
            run.onSaveExit();
            assert.equal(told.length, 2, name);
            assert.equal(told[0][1], 'Are you sure you want to save this form?');
            if (own) assert.equal(told[1][1], own);
        }
        assert.deepEqual(Object.keys(read(ID, 'behaviour').lifecycle.confirmSave).sort(), ['save', 'saveExit']);
    });
    it('is closed to a role with the right "o" on _formMentalHealth', () => {
        assert.match(page('formmentalhealth.jsp'), /objectName="_formMentalHealth" rights="o" reverse="<%=true%>"/);
        assert.deepEqual(read(ID, 'registration').access, {denyWhenExcluded: ['_formMentalHealth']});
    });
    it('keeps the page of the last save with the codes of the original', () => {
        assert.deepEqual(read(ID, 'storage').record.page, {column: 'c_lastVisited', codes: {'page-1': 'referral', 'page-2': 'assessment', 'page-3': 'outcome'}});
        for (const name of PAGES) assert.ok(page(file(name)).includes(`props.setProperty("c_lastVisited", "${name}")`));
        assert.match(page('formmentalhealth.jsp'), /"formmh" \+ props\.getProperty\("c_lastVisited", "referral"\)/);
    });
});

describe('paper (mental-health-2, COR-50)', () => {
    const {print} = read(ID, 'reports').reports;
    const slashed = text => text.replace(/\b(\d{4})-(\d\d)-(\d\d)\b/g, '$1/$2/$3');
    const words = (form, sheet) => {
        const lines = [];
        const walk = list => {
            for (const node of list ?? []) {
                if (typeof node !== 'object' || node.when !== undefined && !form.model.holds(node.when, {})) continue;
                if (['h1', 'h2', 'tr', 'div'].includes(node.tag) && !node.classes?.includes('list')) lines.push(wordsOf(form, node).replace(/ +/g, ' ').trim());
                else if (node.tag === 'div') walk(node.items);
                else if (node.kind === 'value') lines.push(wordsOf(form, node));
                else walk(node.items);
            }
        };
        walk(sheet.body);
        // The report writes a date as its box does (ReportValues.java).
        return lines.map(slashed);
    };
    /** The same page of the original with these answers: its expressions run, its tags fall away. */
    const originalPaper = (name, answers) => {
        const source = page(file(name, 'print')).replace(/^[^]*?<\/head>/, '').replace(/<%--.*?--%>|<!--.*?-->/gs, '');
        const lists = Object.fromEntries([...source.matchAll(/String\[\] (\w+) = list\.loadData\("([\w/]+)\.txt"/g)].map(([, id, list]) => [id, listOf(Object.keys(LISTS).find(key => LISTS[key] === list))]));
        const props = {getProperty: (key, usual) => answers[key] && slashed(answers[key]) || (ALL.includes(key) ? '' : usual)};  // the page sent every box
        const Integer = {parseInt: text => { if (!/^[+-]?\d+$/.test(text)) throw new Error('NumberFormatException'); return Number(text); }};
        const at = new Function('props', 'Integer', ...Object.keys(lists), 'code', 'return eval(code)');
        return source.replace(/<%=(.*?)%>/gs, (_, code) => {
            const shown = at(props, Integer, ...Object.values(lists), code.replace(/\.equals\("(.*?)"\)/g, '=== "$1"').replace(/(\w+)\[/g, '$1['));
            if (shown === undefined) throw new Error('ArrayIndexOutOfBoundsException');
            return String(shown);
        }).replace(/<%.*?%>/gs, '').replace(/&nbsp;/g, ' ').replace(/<[^>]*>/g, '\n').split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
    };
    const ANSWERS = {c_pName: 'FAKE-Moss, FAKE-Robin', c_sex: 'F', c_address: '1 FAKE Street', c_homePhone: '555-0100', c_birthDate: '1980-03-04', c_referralDate: '2026-06-15', c_referredBy: 'FAKE-Doc, Ada',
        a_formDate: '2026-06-16', a_specialist: 'FAKE Assessor', o_numVisits: '71', o_formDate: '2026-06-17', o_specialist: 'FAKE Closer', r_refComments: 'FAKE reason', a_assComments: 'FAKE plan', o_outComments: 'FAKE end'};
    const pages = ['page1', 'page2', 'page3'];

    it('prints for every line of every list the words that the original printed', async () => {
        for (const [index, name] of PAGES.entries()) {
            const own = Object.keys(LISTS).filter(list => PAGE_OF[list[0]] === name);
            const longest = Math.max(...own.map(list => listOf(list).length));
            for (let line = 1; line <= longest; line++) {
                const saved = {...ANSWERS};
                own.forEach(list => boxes(list).forEach((id, at) => { saved[id] = String((line + at - 1) % listOf(list).length + 1); }));
                const form = await open(ID, {saved, facts: facts()});
                const then = originalPaper(name, saved).map(corrected);
                const now = words(form, print.sheets[index]).join('\n');
                for (const list of own) boxes(list).forEach((id, at) => {
                    const expected = `${at + 1}. ${corrected(listOf(list)[saved[id] - 1])}`;
                    assert.ok(now.includes(expected), `${id} ${saved[id]}`);
                    assert.ok(then.join(' ').includes(expected.slice(3)), `original ${id} ${saved[id]}`);
                });
            }
        }
    });
    it('has the captions of the original in its order, and the 18 texts that it left out (COR-50)', async () => {
        const others = Object.fromEntries(Object.keys(LISTS).map((name, at) => [name + 'Other', `FAKE other ${String.fromCharCode(65 + at)}`]));
        const saved = {...ANSWERS, ...others};
        const form = await open(ID, {saved, facts: facts()});
        const added = [];
        for (const [index, name] of PAGES.entries()) {
            const now = words(form, print.sheets[index]);
            const then = originalPaper(name, saved).map(line => line.replace('Dispostion', 'Disposition'));
            const captions = then.filter(line => line.endsWith(':') && !/^(Date)/.test(line));
            let from = 0;
            for (const caption of captions) {
                const at = now.findIndex((line, place) => place >= from && line.startsWith(caption.replace(/ ?:$/, '')));
                assert.ok(at >= 0, `${name}: ${caption}`);
                from = at;
            }
            const text = then.join('\n');
            for (const [item, answer] of Object.entries(saved).map(([id, one]) => [id, slashed(one)])) {
                const isHere = now.join('\n').includes(answer);
                if (text.includes(answer)) assert.ok(isHere, `${name} ${item}`);
                else if (isHere) added.push(item);
            }
        }
        assert.deepEqual(added.filter(item => item !== 'o_formDate').sort(), [...Object.keys(others), 'a_formDate', 'a_specialist', 'o_numVisits', 'o_specialist'].sort());
        assert.ok(added.includes('o_formDate'));
        for (const [item, answer] of Object.entries(others)) {
            const alone = await open(ID, {saved: {[item]: answer}, facts: facts()});
            assert.deepEqual(print.sheets.flatMap(sheet => words(alone, sheet)).filter(line => line.startsWith('Other')), [`Other: ${answer}`], item);
        }
    });
    it('prints a number without a line with a remark, where the original failed or printed nothing', async () => {
        const say = async number => {
            const form = await open(ID, {saved: {...ANSWERS, r_rps1: number}, facts: facts()});
            return words(form, print.sheets[0]).find(line => line.startsWith('1. '))?.slice(3) ?? '';
        };
        const lines = listOf('r_rps').map(corrected);
        assert.deepEqual([await say('1'), await say('01'), await say('27')], [lines[0], lines[0], lines[26]]);
        for (const number of ['0', '28', '99', 'ab', '-1', '.5']) assert.equal(await say(number), `${number} (this number is not in the list)`);
        for (const number of ['ab', '99', '0']) assert.throws(() => originalPaper('referral', {...ANSWERS, r_rps1: number}), number);
        // Q-42: two lines of the original have the same words. The paper says which of them was recorded.
        const twice = await open(ID, {saved: {...ANSWERS, r_rpi1: '30', r_rpi2: '31', r_rpi3: '29'}, facts: facts()});
        const [first, second, third] = [30, 31, 29].map(line => corrected(listOf('r_rpi')[line - 1]));
        assert.equal(first, second);
        for (const line of [`1. ${first} (30)`, `2. ${second} (31)`, `3. ${third}`]) assert.ok(words(twice, print.sheets[0]).includes(line), line);
        const form = await open(ID, {saved: ANSWERS, facts: facts()});
        assert.ok(words(form, print.sheets[0]).includes('1.'), 'an empty box prints its number alone, as the original');
    });
    it('prints the page of its button', () => {
        assert.deepEqual(Object.entries(print.selections).map(([id, {sheets}]) => [id, sheets]), pages.map(id => [id, [id]]));
        const {commands} = read(ID, 'behaviour');
        const used = read(ID, 'layout').pages.map(one => {
            const found = new Set();
            const walk = list => { for (const node of list ?? []) if (typeof node === 'object') { if (node.command) for (const step of commands[node.command.name ?? node.command]?.steps ?? []) if (step.do === 'print') found.add(`${step.report} ${step.selection?.text ?? JSON.stringify(step.selection)}`); walk(node.items); } };
            walk(one.items);
            return [...found];
        });
        assert.deepEqual(used, pages.map(id => [`print ${JSON.stringify(id)}`]));
    });
});

if (process.env.LABS_BROWSER) describe('in a browser', () => {
    it('fills the boxes by mouse and by keyboard, and reads the lists on every page', async () => {
        const view = await browse(ID, {facts: facts({'patient.rosterStatus': 'TE'})});
        try {
            const press = name => view.page.getByRole('button', {name, exact: true}).first();
            await press('19. "Depressed mood, depression, dysthemia"').click();
            await press('4. Excessive Somatic symptoms').focus();
            await view.page.keyboard.press('Enter');
            assert.deepEqual([await view.field('r_rps1').inputValue(), await view.field('r_rps2').inputValue(), await view.field('r_rps3').inputValue()], ['19', '4', '']);
            assert.equal(await view.page.getByText('Only rostered patients can be referred to Social Worker.').isVisible(), true);
            await press('Assessment').click();
            await press('9. Other').click();
            assert.equal(await view.field('a_tp1').inputValue(), '9');
            await press('Outcome').click();
            await press('6. HSO Group').click();
            assert.equal(await view.field('o_d1').inputValue(), '6');
            await press('Referral').click();
            assert.equal(await view.field('r_rps1').inputValue(), '19', 'the page keeps what was entered');
            assert.deepEqual(view.faults, []);
        } finally {
            await view.close();
        }
    });
});
