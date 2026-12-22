/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Heart failure record against the script of formchf.jsp in OSCAR 19 and in original CARLOS.
 *
 *   node --test tests/chf.test.js          with FORM_BROWSER=1 also the dialogs, in Chromium
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {LOCAL, browse, load, open, originalScript, read} = require('./visits-form.cjs');

const TODAY = '2026-06-15';
const YEAR = 2026;
const VISITS = ['1', '2', '3'];
const PAGE = 'formchf.jsp';
const behaviour = read('chf', 'behaviour');
const born = age => ({initial: {birthDate: `${YEAR - age}/03/04`, pName: 'FAKE-Moss, FAKE-Robin'}, facts: {today: TODAY}});
const start = ({sex = 'M', age = 60, ...more} = {}) => { const {initial, facts} = born(age); return open('chf', {initial, ...more, facts: {...facts, ...sex === null ? {} : {'patient.sex': sex}}}); };
const saved = ({sex = 'M', age = 60, answers = {}, ...more} = {}) => open('chf', {saved: {birthDate: `${YEAR - age}/03/04`, pName: 'FAKE-Moss, FAKE-Robin', ...answers}, facts: {today: TODAY, ...sex === null ? {} : {'patient.sex': sex}}, ...more});

class Today extends Date { constructor() { super(YEAR, 5, 15); } }

/** Elements of the original form: names that were asked for exist, with a value or a tick. */
function elements(values = {}) {
    const made = new Proxy({}, {get(all, name) { return all[name] ??= {value: '', checked: false, ...values[name], focus() {}}; }});
    return {made, document: {forms: [new Proxy({}, {get: (_, name) => name === 'elements' ? made : made[name]})]}};
}

/** geteGFR of the page. COR-07 repairs one character of it: "=" for "==" in the question for the sex. */
function originalEstimate(root, {isRepaired = true} = {}) {
    let script = originalScript(PAGE, ['geteGFR'], root);
    assert.match(script, /sex\.value ?= ?"F"/);
    if (isRepaired) script = script.replace(/sex\.value ?= ?"F"/, 'sex.value == "F"');
    return (creatinine, age, sex) => String(new Function('document', 'Date', script + '\nreturn geteGFR;')(
        elements({birthDate: {value: `${YEAR - age}/03/04`}, sex: {value: sex}}).document, Today)(creatinine));
}

describe('eGFR', () => {
    it('gives the number of the original for every creatinine, age and sex (COR-07 applied to both)', async () => {
        const {compile, evaluate, parseValue} = await load('expression');
        const {value} = behaviour.calculations.find(({item}) => item === 'eGFR2');
        const age = behaviour.derived.egfrAge.value;
        const [estimate, ageOf] = [compile(value), compile(age)];
        let compared = 0, given = 0;
        for (const root of [1, 0]) {
            const original = originalEstimate(root);
            for (const sex of ['F', 'M']) for (let years = 16; years <= 87; years++) {
                const today = parseValue('date', TODAY);
                const derived = evaluate(ageOf, {item: () => `${YEAR - years}/03/04`, fact: () => today});
                for (let creatinine = 10; creatinine <= 999; creatinine += root ? 7 : 31) {
                    const now = evaluate(estimate, {item: () => String(creatinine), derived: () => derived, fact: () => sex});
                    const then = original(String(creatinine), years, sex);
                    assert.equal(now === null ? '' : String(now), then, JSON.stringify({sex, years, creatinine}));
                    compared++;
                    if (then) given++;
                }
            }
        }
        assert.ok(compared > 20000 && given > 18000, `${compared} compared, ${given} with a result`);
    });

    for (const [sex, age, creatinine, expected] of [['M', 60, 100, '70'], ['F', 60, 100, '52'], ['M', 60, 150, '44'], ['M', 60, 250, '24'], ['M', 86, 100, null], ['M', 17, 62, null], ['M', 18, 62, '90'], ['F', 85, 85, '59']])
        it(`${sex}, ${age} years, creatinine ${creatinine}: ${expected ?? 'blank'}`, async () => {
            for (const visit of VISITS) {
                const form = await start({sex, age});
                await form.type('creat' + visit, creatinine);
                assert.equal(form.text('eGFR' + visit), expected);
                assert.equal(originalEstimate(1)(creatinine, age, sex), expected ?? '');
                assert.deepEqual(form.after('creat' + visit), []);
                const {['creat' + visit]: typed, ['eGFR' + visit]: result = null, ...others} = form.changes();
                assert.deepEqual([typed, result, others], [String(creatinine), expected, {}], 'no other visit changes');
            }
        });

    it('was calculated for a woman by the original whatever the sex was (COR-07)', () => {
        assert.equal(originalEstimate(1, {isRepaired: false})(100, 60, 'M'), '52');
        assert.equal(originalEstimate(1)(100, 60, 'M'), '70');
    });

    it('takes the sex of the chart for a saved visit and has no question for the stored one (COR-07)', async () => {
        const form = await saved({sex: 'M', answers: {creat1: '90', eGFR1: '58'}});
        await form.type('creat1', '100');
        assert.equal(form.text('eGFR1'), '70');
        assert.deepEqual(Object.keys(form.changes()).sort(), ['creat1', 'eGFR1']);
        assert.equal(form.model.questions.has('sex'), false);
        assert.deepEqual(read('chf', 'storage').columns.sex, {set: 'create', value: {fact: 'patient.sex'}});
    });

    for (const sex of [null, 'X', 'T', 'O', 'U']) it(`gives none and says why when the chart has the sex ${sex} (COR-07)`, async () => {
        const form = await start({sex});
        await form.type('creat1', '100');
        assert.equal(form.text('eGFR1'), null);
        assert.deepEqual(form.after('creat1').map(({id}) => id), ['sex-creat1']);
        await form.type('creat1', '');
        assert.deepEqual(form.after('creat1'), []);
    });

    it('is blank without a creatinine, for zeros and for anything but two or three digits (COR-09, COR-55)', async () => {
        assert.equal(originalEstimate(1)('', 60, 'M'), '90', 'the mistake of the original');
        for (const wrong of ['', '000', '00', '0', '7', '0.1', '1e3', '-90', 'abc', '9.5']) {
            const form = await start();
            await form.type('creat3', '150');
            assert.equal(form.text('eGFR3'), '44');
            await form.type('creat3', wrong);
            assert.equal(form.text('eGFR3'), null, JSON.stringify(wrong));
            assert.deepEqual(form.after('creat3').map(({id, severity}) => [id, severity]), wrong === '' ? [] : [['format-creat3', 'warning']], JSON.stringify(wrong));
        }
    });

    it('is not touched by opening a saved visit, and an own number stays until the creatinine changes', async () => {
        const form = await saved({answers: {creat1: null, eGFR1: '90', creat2: '100', eGFR2: '52'}});
        assert.deepEqual(form.changes(), {});
        await form.type('creat3', '100');
        assert.deepEqual([form.text('eGFR1'), form.text('eGFR2'), form.text('eGFR3')], ['90', '52', '70']);
        await form.type('eGFR3', '68');
        assert.equal(form.text('eGFR3'), '68');
        await form.type('creat3', '150');
        assert.equal(form.text('eGFR3'), '44');
        await form.type('creat2', '');
        assert.equal(form.text('eGFR2'), null, 'the old result does not stay beside another creatinine');
    });

    it('is blank without a date of birth, as before', async () => {
        const form = await open('chf', {facts: {today: TODAY, 'patient.sex': 'M'}});
        await form.type('creat1', '100');
        assert.equal(form.text('eGFR1'), null);
    });
});

describe('NYHA class', () => {
    const SYMPTOMS = ['fatigue', 'dizzy', 'SOBOE', 'SOBresting', 'orthopnea', 'PND'];
    const CLASSES = ['NYHAI', 'NYHAII', 'NYHAIII', 'NYHAIV'];
    const classesOf = (form, visit) => CLASSES.filter(name => form.isYes(name + visit));

    it('follows every combination of symptoms as setNYHA did, at each visit', async () => {
        for (const visit of VISITS) for (let mask = 0; mask < 64; mask++) {
            const form = await saved({answers: {['NYHAII' + visit]: 'true', ['PND' + visit]: mask & 32 ? 'false' : 'true'}});
            for (const [index, name] of SYMPTOMS.entries()) if (form.isYes(name + visit) !== Boolean(mask >> index & 1)) await form.type(name + visit, Boolean(mask >> index & 1));
            const ticked = Object.fromEntries(SYMPTOMS.map((name, index) => [name + visit, {checked: Boolean(mask >> index & 1)}]));
            const {made, document} = elements({...ticked, ['NYHAII' + visit]: {checked: true}});
            new Function('document', 'var i;' + originalScript(PAGE, ['setNYHA']) + '\nreturn setNYHA;')(document)(visit);
            assert.deepEqual(classesOf(form, visit), CLASSES.filter(name => made[name + visit].checked), `visit ${visit}, symptoms ${mask}`);
        }
    });

    it('is one class that the clinician can change or take away', async () => {
        const form = await start();
        await form.type('SOBresting1', true);
        assert.deepEqual(classesOf(form, 1), ['NYHAIV']);
        await form.type('NYHAI1', true);
        assert.deepEqual(classesOf(form, 1), ['NYHAI']);
        await form.type('NYHAI1', false);
        assert.deepEqual(classesOf(form, 1), []);
        assert.equal(form.isYes('SOBresting1'), true);
        await form.type('SOBresting1', false);
        assert.deepEqual(classesOf(form, 1), ['NYHAI'], 'no symptom is class I');
        assert.deepEqual([classesOf(form, 2), classesOf(form, 3)], [[], []]);
    });

    it('is left as it was recorded when a visit is opened (Q-13)', async () => {
        const form = await saved({answers: {NYHAI1: 'true', SOBresting1: 'true', NYHAII2: 'true', NYHAIV2: 'true'}});
        assert.deepEqual(form.changes(), {});
        assert.deepEqual([classesOf(form, 1), classesOf(form, 2)], [['NYHAI'], ['NYHAII', 'NYHAIV']]);
    });
});

describe('yes and no', () => {
    for (const root of [1, 0]) it('are opposite in the 18 pairs of page ' + root, async () => {
        const page = fs.readFileSync(path.join(LOCAL.originalPages[root], PAGE), 'utf8');
        const pairs = [...page.replace(/<!--[\s\S]*?-->/g, '').matchAll(/onClick="(\w+)\.checked=!(\w+)\.checked;"/gi)].map(([, other, box]) => [box, other]);
        assert.equal(pairs.length, 36);
        for (const [box, other] of pairs) {
            const form = await start();
            await form.type(box, true);
            assert.deepEqual([form.isYes(box), form.isYes(other)], [true, false], box);
            await form.type(box, false);
            assert.deepEqual([form.isYes(box), form.isYes(other)], [false, true], box + ' cleared');
            await form.type(box, true);
            assert.deepEqual([form.isYes(box), form.isYes(other)], [true, false], box + ' again');
            assert.equal(Object.keys(form.changes()).every(item => [box, other].includes(item)), true);
        }
    });
});

/** The options of a list on the original page: {text, isTarget}. */
function originalList(root, name) {
    const page = fs.readFileSync(path.join(LOCAL.originalPages[root], PAGE), 'utf8');
    const list = new RegExp(`<select\\s+name="${name}"[\\s\\S]*?</select>`).exec(page)[0];
    return [...list.matchAll(/<option value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/g)].map(([, value, text]) => ({text: text.replace(/\s+/g, ' ').replace('&beta;', '\u03b2').trim(), isTarget: value === 'Target'}));
}

describe('lists of doses', () => {
    const COMMANDS = {ACE: 'pickAceInhibitor', bb: 'pickBetaBlocker', ARB: 'pickArb'};
    const repaired = text => text === 'Carvedilol 6.125mg bid' ? 'Carvedilol 6.25mg bid' : text; // COR-03

    for (const root of [1, 0]) for (const [drug, command] of Object.entries(COMMANDS)) for (const visit of VISITS) it(`${drug} of visit ${visit}, page ${root}`, async () => {
        const [title, ...options] = originalList(root, `${drug}sel${visit}`);
        const [choose, assign] = behaviour.commands[command].steps;
        assert.equal(choose.title, title.text);
        assert.deepEqual(choose.options, options.map(({text}) => repaired(text)));
        for (const before of ['Y', 'N']) for (const {text, isTarget} of options) {
            const form = await saved({answers: {[drug + visit]: 'FAKE drug', [`${drug}target${before}${visit}`]: 'true'}});
            const cells = Object.fromEntries(Object.entries({drug: drug + visit, reached: `${drug}targetY${visit}`, missed: `${drug}targetN${visit}`}).map(([name, item]) => [name, form.model.cell(item)]));
            await form.commands.assign(assign, {items: cells, variables: {dose: repaired(text)}});
            assert.equal(form.text(drug + visit), repaired(text));
            assert.deepEqual([form.isYes(`${drug}targetY${visit}`), form.isYes(`${drug}targetN${visit}`)], [isTarget, !isTarget], text);
        }
    });

    it('keeps the wrong dose of a saved visit (COR-03)', async () => {
        const form = await saved({answers: {bb1: 'Carvedilol 6.125mg bid'}});
        assert.equal(form.text('bb1'), 'Carvedilol 6.125mg bid');
        assert.deepEqual(form.changes(), {});
        assert.equal(JSON.stringify([behaviour, read('chf', 'layout')]).includes('6.125'), false);
    });
});

describe('pounds', () => {
    it('are converted as wtEnglish2Metric did, for every tenth of a pound that fitted into the box', async () => {
        const {compile, evaluate, parseDecimal} = await load('expression');
        const {assign: [{value}]} = behaviour.commands.enterPounds.steps.at(-1);
        const [formula, convert] = [compile(value), new Function('var weight, weightM;' + originalScript(PAGE, ['wtEnglish2Metric', 'isNumber']) + '\nreturn wtEnglish2Metric;')()];
        const different = [];
        for (let tenths = 51; tenths <= 9999; tenths++) {
            const pounds = String(tenths / 10), target = {value: ''};
            convert({value: pounds}, target);
            const now = String(evaluate(formula, {variable: () => parseDecimal(pounds)}));
            if (now !== String(target.value)) different.push([pounds, target.value, now]);
        }
        assert.deepEqual(different, []);
    });

    it('put the kilograms into the visit', async () => {
        for (const [pounds, kilograms] of [['150', '68'], ['220.5', '100'], ['5.1', '2.3'], ['180', '81.6'], ['99.9', '45.3']]) for (const visit of VISITS) {
            const form = await start();
            const {parseDecimal} = await load('expression');
            await form.commands.assign(behaviour.commands.enterPounds.steps.at(-1), {items: {weight: form.model.cell('weight' + visit)}, variables: {pounds: parseDecimal(pounds)}});
            assert.deepEqual(form.changes(), {['weight' + visit]: kilograms});
        }
    });
});

describe('usual values', () => {
    const SAMPLES = ['', '0', '7', '45', '4.5', '4.', '.5', '12.5', '12.55', '150', '1500', '15000', '150.5', '12.3.', '120/80', '120/8', '1200/80', '12080', '120/80/', '/80', '0.1', '0.25', '0.125', '0.0625', '0.06250', '1.125',
        '0.', '0.12a', 'abc', '70 kg', '-70', '7o', '4,5', '1e2', '\u0661\u0662', '99.9', '000', '81', '325'];
    const page = fs.readFileSync(path.join(LOCAL.originalPages[1], PAGE), 'utf8');
    const rules = [...page.matchAll(/name="(\w+)"\s*[^>]*?onchange="(?:if \()?checkIt\(this,'(.*?)','(.*?)'\)/g)].map(([, item, pattern, message]) => ({item, pattern: new Function(`return '${pattern}'`)(), message}));

    it('are asked for in the 26 boxes of the original', () => {
        assert.deepEqual(rules.map(({item}) => item).filter(item => !item.startsWith('date')).sort(),
            ['weight', 'BP', 'Na', 'K', 'creat', 'eGFR', 'spironolactone', 'digoxin', 'ASA'].flatMap(name => VISITS.map(visit => name + visit)).sort());
        assert.deepEqual(rules.map(({item}) => item).filter(item => item.startsWith('date')), ['dateFlu', 'datePneumo', 'dateEcho', 'dateCXR', 'dateEKG']);
    });

    for (const {item, pattern, message} of rules.filter(rule => !rule.item.startsWith('date'))) it(item + ' warns with the words of the original and keeps the answer', async () => {
        const words = message.replace(/\\n\s*/g, ' ');
        const {maxLength} = (await start()).model.question(item);
        for (const sample of SAMPLES.filter(text => text.length <= maxLength)) {
            const form = await start();
            await form.type(item, sample);
            const isFine = sample === '' || new RegExp(pattern).test(sample);
            const isZero = item.startsWith('creat') && isFine && sample !== '' && Number(sample) === 0; // COR-09 no longer accepts 000
            const found = form.after(item);
            assert.deepEqual(found.map(finding => [finding.severity, finding.message]), isFine && !isZero ? [] : [['warning', words]], `${item} = ${JSON.stringify(sample)}`);
            if (sample !== '') assert.equal(form.text(item), sample);
            assert.deepEqual(form.findings(['save'], 'save').filter(({severity}) => severity === 'error'), [], 'a save refuses nothing');
        }
    });

    it('are asked for with the dates too', async () => {
        const form = await start();
        for (const [item, date, isWarned] of [['dateFlu', '1999-12-31', true], ['dateFlu', '2025-11-02', false], ['datePneumo', '1950-01-01', false], ['dateEcho', '2100-01-01', true], ['dateEcho', '1999-01-01', false],
            ['dateCXR', '2100-05-05', true], ['dateEKG', '2100-05-05', true], ['dateEKG', '2026-01-01', false]]) {
            await form.type(item, date);
            assert.deepEqual(form.after(item).map(({id, severity}) => [id, severity]), isWarned ? [['format-' + item, 'warning']] : [], item + ' ' + date);
        }
    });
});

describe('dates', () => {
    const DATES = ['dateFlu', 'datePneumo', 'dateEcho', 'dateCXR', 'dateEKG', 'date1', 'date2', 'date3'];
    const accepted = new Function('digital', `var dtCh = '/'; var strYr, month, day, year = digital.getFullYear(); var minYear = year - 20; var maxYear = year;
        ${originalScript(PAGE, ['isInteger', 'stripCharsInBag', 'daysInFebruary', 'DaysArray', 'isDate'])}
        return text => { const [y, m, d] = text.split('/'); return isDate(m + '/' + d + '/' + y) === true; };`)(new Today());

    it('of another period than the last twenty years are refused, as before', async () => {
        for (const item of DATES) for (const date of ['2005-12-31', '2006-01-01', '2026-06-16', '2026-12-31', '2027-01-01', '2062-12-01', '2016-02-29']) {
            const form = await start();
            await form.type(item, date);
            const refused = form.findings(['save'], 'save').filter(({severity}) => severity === 'error').map(({id}) => id);
            assert.deepEqual(refused, accepted(date.replaceAll('-', '/')) ? [] : ['year-' + item], item + ' ' + date);
        }
    });

    it('of a saved visit never stand in the way of another change', async () => {
        const form = await saved({answers: {date1: '1999-01-05', weight1: '70'}});
        await form.type('weight1', '71');
        assert.deepEqual(form.findings(['save'], 'save'), []);
        await form.type('date1', '1998-01-05');
        assert.deepEqual(form.findings(['save'], 'save').map(({id}) => id), ['year-date1']);
    });
});

describe('page', () => {
    const {actions, pages, controls} = read('chf', 'layout');
    const walk = function* (node) { yield node; for (const child of node.items ?? []) if (typeof child === 'object') yield* walk(child); };
    const nodes = [actions, ...pages].flatMap(part => [...walk(part)]);

    it('has the buttons of the original', () => {
        assert.deepEqual([...walk(actions)].filter(({kind}) => kind === 'button').map(({command}) => command), ['save', 'saveExit', 'exit', 'print', 'showTips', 'openRequisition']);
        const count = name => nodes.filter(({command}) => command?.name === name).length;
        assert.deepEqual(['enterPounds', 'pickAceInhibitor', 'pickBetaBlocker', 'pickArb'].map(count), [3, 3, 3, 3]);
        const given = Object.fromEntries(nodes.filter(({command}) => command?.with).map(({command, attributes}) => [attributes['aria-label'], command.with]));
        for (const visit of VISITS) {
            assert.deepEqual(given[`Enter weight in pounds, visit ${visit}`], {weight: 'weight' + visit});
            for (const [drug, title] of [['ACE', '- pick ACE / dose / frequency -'], ['bb', 'pick \u03b2blocker/dose/frequency'], ['ARB', '- pick ARB / dose / frequency -']])
                assert.deepEqual(given[`${title}, visit ${visit}`], {drug: drug + visit, reached: `${drug}targetY${visit}`, missed: `${drug}targetN${visit}`});
        }
        assert.deepEqual(behaviour.links.requisition, {to: 'form', with: {name: read('lab-req-2007', 'registration').names.en}});
    });

    it('shows the tips word for word', () => {
        const words = node => typeof node === 'string' ? node : (node.items ?? []).map(words).join(' ');
        const squeeze = text => text.replace(/\s+/g, '');
        for (const root of [1, 0]) {
            const page = fs.readFileSync(path.join(LOCAL.originalPages[root], 'chf.html'), 'utf8');
            const plain = /<body[^>]*>([\s\S]*)<\/body>/.exec(page)[1].replace(/<[^>]*>/g, '').replace(/&beta;/g, '\u03b2').replace(/&phi;/g, '\u03c6').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, '').replace(/&amp;/g, '&');
            assert.equal(squeeze(behaviour.commands.showTips.steps[0].items.map(words).join('')), squeeze(plain));
        }
    });

    it('names every answer with its meaning and its visit', () => {
        const names = Object.entries(controls).filter(([item]) => /[A-Za-z][123]$/.test(item)).map(([item, {label}]) => [item, label]);
        for (const [item, label] of names) assert.ok(label.endsWith(', visit ' + item.at(-1)), item + ': ' + label);
        for (const [item, label] of names.filter(([name]) => /(no|targetN)\d$/.test(name))) assert.match(label, /\bno\b/, item);
        assert.equal(controls.JVPyes1.label, 'JVP elevation, yes, visit 1');
        assert.equal(new Set(names.map(([, label]) => label)).size, names.length);
    });

    it('has the unit of the formula beside the creatinine and nowhere else (COR-55)', () => {
        const text = JSON.stringify(pages);
        assert.equal(text.match(/\u00b5mol\/L/g).length, 3);
        assert.equal(text.match(/mmol\/L/g).length, 6);
    });

    it('takes what the columns hold', () => {
        const questions = new Map(read('chf', 'form').pages.flatMap(({items}) => items).map(question => [question.id, question]));
        assert.deepEqual(['spironolactone1', 'spironolactone2', 'spironolactone3'].map(item => questions.get(item).maxLength), [4, 10, 10]);
    });

    it('keeps the visits to the emergency room (COR-30) and the challenges (COR-31) in their own columns, and a blank stays a blank', async () => {
        const {fields} = read('chf', 'storage'), items = ['ervisits1', 'ervisits2', 'ervisits3', 'challange1', 'challange2', 'challange3'];
        assert.deepEqual(items.map(item => [fields[item].column, fields[item].unset]), items.map(item => [item, 'blank']));
        const placed = JSON.stringify(read('chf', 'layout').pages);
        for (const item of items) assert.ok(placed.includes(`"kind":"field","item":"${item}"`), item);
        const form = await open('chf', {saved: {ervisits1: '2', challange1: 'FAKE salt'}});
        assert.deepEqual(items.map(form.text), ['2', null, null, 'FAKE salt', null, null]);
    });

    it('asks only before the window is saved and closed', () => {
        assert.deepEqual(Object.keys(behaviour.lifecycle.confirmSave), ['saveExit']);
        assert.equal(read('chf', 'locale/en').messages[behaviour.lifecycle.confirmSave.saveExit.text], 'Are you sure you wish to save and close this window?');
    });
});

describe('in the browser', {skip: !process.env.FORM_BROWSER}, () => {
    it('picks, converts, warns and opens as a clinician does it', async () => {
        const {page, field, dialog, faults, close} = await browse('chf', {initial: born(60).initial, facts: {today: TODAY, 'patient.sex': 'M'}});
        const press = name => dialog().getByRole('button', {name, exact: true}).click();
        try {
            await page.getByRole('button', {name: '- pick ACE / dose / frequency -, visit 2'}).click();
            assert.equal(await dialog().locator('.nf-choice-button').count(), 14);
            await press('Ramipril 5mg bid');
            await page.waitForFunction(() => document.querySelector('[data-item="ACE2"]').value === 'Ramipril 5mg bid');
            assert.deepEqual([await field('ACEtargetY2').isChecked(), await field('ACEtargetN2').isChecked()], [true, false]);
            await page.getByRole('button', {name: 'pick \u03b2blocker/dose/frequency, visit 1'}).press('Enter');
            await press('Carvedilol 6.25mg bid');
            await page.waitForFunction(() => document.querySelector('[data-item="bbtargetN1"]').checked);
            await page.getByRole('button', {name: 'Enter weight in pounds, visit 3'}).click();
            await dialog().locator('input').fill('150');
            await press('OK');
            await page.waitForFunction(() => document.querySelector('[data-item="weight3"]').value === '68');
            await field('creat1').fill('100');
            await field('creat1').blur();
            assert.equal(await field('eGFR1').inputValue(), '70');
            await field('K1').fill('45');
            await field('K1').blur();
            assert.equal(await field('K1').inputValue(), '45');
            await field('K1').hover();
            await page.getByText('Potassium is usually between 3.5-5.1! Please use just numbers in the format N or N.N').first().waitFor();
            await field('PND1').check();
            await page.waitForFunction(() => document.querySelector('[data-item="NYHAIV1"]').checked);
            await field('JVPno1').check();
            await field('JVPno1').uncheck();
            await page.waitForFunction(() => document.querySelector('[data-item="JVPyes1"]').checked);
            await page.getByRole('button', {name: 'Tips'}).click();
            await dialog().getByText('Evidence-based drugs and oral doses for').waitFor();
            if (process.env.FORM_BROWSER !== '1') await page.screenshot({path: process.env.FORM_BROWSER + '-tips.png'});
            await press('Close');
            if (process.env.FORM_BROWSER !== '1') {
                await page.screenshot({path: process.env.FORM_BROWSER + '-screen.png', fullPage: true});
                await page.emulateMedia({media: 'print'});
                await page.screenshot({path: process.env.FORM_BROWSER + '-paper.png', fullPage: true});
            }
            assert.deepEqual(faults, []);
        } finally {
            await close();
        }
    });
});
