/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Vascular Tracker against the script of formVTForm.jsp, VTForm.xml and the checks of OSCAR 19.
 *
 *   node --test tests/vascular-tracker.test.js          with FORM_BROWSER=1 also the page, in Chromium
 *
 * vascular-tracker-checks.json holds what isInRange, matchRegExp, isValidBloodPressure and isDate of EctValidation.java answer, run as they stand, for the rule of each type.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {LOCAL, begin, browse, load, open, originalScript, read} = require('./visits-form.cjs');
const checked = require('./vascular-tracker-checks.json');

const ID = 'vascular-tracker', PAGE = 'formVTForm.jsp', TODAY = '2026-03-01', EARLIER = '2026-01-15';
const [behaviour, layout, storage, form] = ['behaviour', 'layout', 'storage', 'form'].map(name => read(ID, name));
const questions = Object.fromEntries(form.pages.flatMap(({items}) => items).map(question => [question.id, question]));
const facts = {today: TODAY};
const fresh = (more = {}) => begin(ID, {facts, ...more});
const opened = async (saved, more = {}) => {
    const page = await open(ID, {saved, facts, ...more});
    page.commands.view.toggleRegions = () => {};
    return page;
};
const value = kind => questions[kind + 'Value'] ? kind + 'Value' : `value_${kind}Value_`;

/** The measurements of VTForm.xml. The instruction is compared with every one of its characters. */
const TYPES = (() => {
    const text = fs.readFileSync(path.join(LOCAL.originalPages[1], 'VTForm.xml'), 'utf8').replace(/<!--[^]*?-->/g, '');
    const plain = words => words?.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    return Object.fromEntries([...text.matchAll(/<measurement>([^]*?)<\/measurement>/g)].map(([, part]) => {
        const of = name => plain(new RegExp(`<${name}>([^]*?)</${name}>`).exec(part)?.[1]);
        const rule = /<validationRule>([^]*?)<\/validationRule>/.exec(part)[1], own = plain(/<name>([^]*?)<\/name>/.exec(rule)[1]);
        return [of('type'), {instruction: of('measuringInstrc'), rule: own, least: of('minValue'), most: of('maxValue'), words: of('regularExp'), isDate: of('isDate') === '1', isNumeric: of('isNumeric') === '1'}];
    }));
})();
const KINDS = Object.keys(TYPES).filter(kind => questions[value(kind)]);
const [FEET, EYES] = [['FTEx', 'FTNe', 'FTIs', 'FTUl', 'FTIn', 'FTOt', 'FTRe'], ['iDia', 'iHyp', 'iOth', 'iRef']];
const TICKS = KINDS.filter(kind => questions[value(kind)].type === 'boolean');
const CARRIED = ['WHRB', 'WC', 'HC', 'HR', 'HT', 'WT'];

/** The questions of the columns with the date and the comments of a type. The nine diseases have neither. */
const own = (kind, part) => Object.keys(storage.fields).find(item => storage.fields[item].column === kind + part);
/** A record in which every answer has a day, as each save of the original program left it. */
const dated = (saved, day = TODAY) => ({...Object.fromEntries(KINDS.filter(kind => saved[value(kind)] !== undefined && own(kind, 'Date')).map(kind => [own(kind, 'Date'), day])), ...saved});

/** What the save writes to the chart. */
function filed({model}, submission = 'saveExit') {
    const scope = {submission};
    return behaviour.effects.filter(({on, when}) => on.includes(submission) && model.value(when, scope) === true).map(({operation, input}) => {
        const {definitions, ...rest} = input, plain = json => typeof json === 'string' ? json : model.value(json, scope);
        const date = model.value({format: [rest.date, 'yyyy-MM-dd']}, scope);
        return {operation, ...Object.fromEntries(Object.entries(rest).map(([name, json]) => [name, name === 'date' ? date : plain(json)])), definitions};
    });
}
const short = readings => readings.map(({type, value: given, date}) => `${type} ${given} ${date}`);
const refused = (page, submission) => page.findings(['save'], submission).filter(({severity}) => severity === 'error').map(({id}) => id);

describe('checks', () => {
    // Accepted by the server of the original and refused here: a number in the notation of a Java program ("1e2", "5d"), a day with letters after it and a year before 1900.
    const stricter = (kind, text) => kind === 'SmkC' ? /^\d{4}-\d+-\d+abc$|^2\d-|^1899|^1026/.test(text) : /^\d+(e\d+|d)$/.test(text);
    // Refused there and accepted here: a blank after the blood pressure. It goes to the chart without the blank.
    const looser = (kind, text) => kind === 'BP' && text === '120/80 ';
    for (const kind of Object.keys(checked)) it(`${kind}: ${Object.keys(checked[kind]).length} answers against EctValidation`, async () => {
        const accepted = [];
        for (const [text, isValid] of Object.entries(checked[kind])) {
            const page = await opened({value_visitCod_: TODAY, value_DMValue_: 'true'});
            await page.type(value(kind), text === '' ? null : text);
            const isRefused = refused(page, 'saveExit').some(id => id.endsWith('-' + kind));
            if (isRefused === isValid) accepted.push([text, isValid]);
        }
        assert.deepEqual(accepted.filter(([text, isValid]) => !(isValid ? stricter : looser)(kind, text)), [], 'text, accepted by the original');
    });

    it('covers every type that had a rule about numbers, days or pressure', () => {
        assert.deepEqual(Object.keys(checked).sort(), KINDS.filter(kind => TYPES[kind].isNumeric || TYPES[kind].isDate || kind === 'BP').sort());
    });

    it('refuses every fault, not only the last one (COR-26)', async () => {
        const page = await opened({value_visitCod_: TODAY});
        await page.type('value_HTValue_', '301');
        await page.type('value_WTValue_', '-1');
        await page.type('value_visitCod_', '2026-02-30');
        for (const submission of ['save', 'saveExit']) assert.deepEqual(refused(page, submission).sort(), ['range-HT', 'range-WT', 'visitDate']);
    });

    it('"Update VT" keeps an old answer that nobody touched, "Save and Exit" wants it right', async () => {
        const page = await opened({value_visitCod_: TODAY, value_HTValue_: '999', HTDate: EARLIER});
        assert.deepEqual(refused(page, 'save'), []);
        assert.deepEqual(refused(page, 'saveExit'), ['range-HT']);
        await page.type('value_HTValue_', '998');
        assert.deepEqual(refused(page, 'save'), ['range-HT']);
    });

    it('wants a day for a reading, and none for an empty one', async () => {
        const page = await opened({value_visitCod_: TODAY});
        await page.type('value_LDLDate_', '2026/13/01');
        assert.deepEqual(refused(page, 'saveExit'), []);
        await page.type('value_LDLValue_', '2.5');
        assert.deepEqual(refused(page, 'saveExit'), ['date-LDL']);
    });

    it('the visit needs a date', async () => {
        const page = await opened({value_visitCod_: TODAY});
        await page.type('value_visitCod_', null);
        assert.deepEqual(refused(page, 'save'), ['visitDate']);
    });

    it('wants a day of the calendar for the visit, but keeps what an earlier version accepted (COR-131)', async () => {
        const page = await opened({value_visitCod_: '26-1-5'});
        for (const submission of ['save', 'saveExit']) assert.deepEqual(refused(page, submission), []);
        for (const text of ['26-1-6', '1026-01-15', '1899-12-31', '26-01-15ab', ' ']) {
            await page.type('value_visitCod_', text);
            for (const submission of ['save', 'saveExit']) assert.deepEqual(refused(page, submission), ['visitDate'], text);
        }
        await page.type('value_visitCod_', '1900-01-01');
        assert.deepEqual(refused(page, 'save'), []);
        assert.deepEqual(refused(await opened({}), 'save'), ['visitDate']);
    });
});

/** document.forms[0] of the page, with the elements at the places that initialize() finds: the second button of a pair, and the first one at the place before. */
function originalPage(root, state) {
    const names = {FTExId: 'FTEx', ftNeId: 'FTNe', ftIsId: 'FTIs', ftUlId: 'FTUl', ftInId: 'FTIn', ftOtId: 'FTOt', ftReId: 'FTRe'};
    const eyes = {eyeExId: 'iEx', eyeHypId: 'iHyp', eyeDiaId: 'iDia', eyeOthId: 'iOth', eyeRefId: 'iRef'};
    const elements = [], places = {}, regions = {};
    for (const [place, kind] of Object.entries({...names, ...eyes})) {
        elements.push({kind, checked: state[kind] === 'yes', disabled: false}, {kind, checked: state[kind] === 'no', disabled: false});
        places[place] = elements.length - 1;
    }
    for (const place of ['DMValue', 'PVDValue', 'HbA1Value', 'HbA1Date', 'HbA1Cmt', 'DMCValue', 'DMCDate', 'DMCCmt']) {
        elements.push({kind: place, checked: Boolean(state[place]), disabled: false});
        places[place] = elements.length - 1;
    }
    const document = {forms: [{elements}], getElementById: id => ({style: new Proxy({}, {get: () => regions[id] ?? 'none', set: (_, name, shown) => { regions[id] = shown; return true; }})})};
    const NAMES = ['DMCheck', 'disableFTExam', 'disableEyeExam', 'controlFTExam', 'showItem', 'hideItem', 'showHideItem', 'showHideDetail'];
    const run = new Function('document', ...Object.keys(places), `${originalScript(PAGE, NAMES, root)}\nreturn {${NAMES}};`)(document, ...Object.values(places));
    const of = kind => elements.filter(element => element.kind === kind);
    return {run, regions, of, answer: kind => of(kind)[0].checked ? 'yes' : of(kind)[1].checked ? 'no' : null};
}

describe('exams that depend on the diagnoses', () => {
    for (const [DM, PVD] of [[false, false], [true, false], [false, true], [true, true]]) it(`diabetes ${DM}, peripheral vascular disease ${PVD}`, async () => {
        const page = await opened({value_visitCod_: TODAY}), old = originalPage(0, {DMValue: DM, PVDValue: PVD});
        const shown = {};
        page.commands.view.toggleRegions = (regions, show) => { for (const region of regions) shown[region] = show; };
        old.run.DMCheck();
        await page.type('value_DMValue_', DM ? 'true' : false);
        await page.type('value_PVDValue_', PVD ? 'true' : false);
        const isOpen = item => page.model.gate(page.model.cell(item)).enabled;
        for (const kind of [...FEET, ...EYES]) assert.equal(isOpen(value(kind)), !old.of(kind)[1].disabled, kind);
        for (const [place, item] of Object.entries({HbA1Value: 'value_HbA1Value_', HbA1Date: 'value_HbA1Date_', HbA1Cmt: 'value_HbA1Comments_', DMCValue: 'value_DiaCValue_', DMCCmt: 'value_DiaCComments_'}))
            assert.equal(isOpen(item), !old.of(place)[0].disabled, place);
        assert.deepEqual(Object.fromEntries(['examinationFoot', 'examinationEye'].map(region => [region, old.regions[region] === 'block'])), {examinationFoot: DM || PVD, examinationEye: DM});
        await page.commands.execute('showExams', {});  // as at opening
        assert.deepEqual(shown, {examinationFoot: DM || PVD, examinationEye: DM});
    });

    it('a closed exam is neither stored nor filed', async () => {
        const page = await opened(dated({value_visitCod_: TODAY, value_DMValue_: 'true', FTNeValue: 'yes', iHypValue: 'no', value_HbA1Value_: '0.07', value_HbA1Date_: EARLIER}));
        assert.deepEqual(short(filed(page)).sort(), [`DM yes ${TODAY}`, `FTNe yes ${TODAY}`, `HbA1 0.07 ${EARLIER}`, `iHyp no ${TODAY}`]);
        await page.type('value_DMValue_', false);
        assert.deepEqual(filed(page), []);
        assert.deepEqual([page.text('FTNeValue'), page.text('iHypValue'), page.text('value_HbA1Value_'), page.text('value_HbA1Date_')], [null, null, null, EARLIER]);
    });
});

describe('G41: a diagnosis is unticked', () => {
    const closed = dated({value_visitCod_: EARLIER, FTNeValue: 'yes', FTIsValue: 'no', iHypValue: 'yes', value_HbA1Value_: '0.07', value_DiaCValue_: 'true', value_plan_: 'FAKE plan'}, EARLIER);
    it('results that are stored without a diagnosis stay through another edit, no day is filled in and nothing is filed (COR-139, convert-54, convert-55)', async () => {
        for (const submission of ['save', 'saveExit']) {
            const page = await opened(closed);
            await page.type('value_plan_', 'FAKE new plan');
            assert.deepEqual(page.changes(), {value_plan_: 'FAKE new plan'});
            assert.deepEqual(filed(page, submission), []);
            assert.deepEqual(refused(page, submission), []);
        }
    });
    it('a tick set again in the same window brings the answers back, typed ones too (COR-139)', async () => {
        const page = await opened(dated({value_visitCod_: TODAY, value_DMValue_: 'true', FTNeValue: 'yes', iHypValue: 'no', value_HbA1Value_: '0.07', value_HbA1Comments_: 'FAKE words'}, EARLIER));
        await page.type('FTIsValue', 'yes');
        const before = page.changes();
        await page.type('value_DMValue_', false);
        assert.deepEqual(['FTNeValue', 'FTIsValue', 'iHypValue', 'value_HbA1Value_', 'value_HbA1Comments_'].map(page.text), [null, null, null, null, null]);
        await page.type('value_DMValue_', 'true');
        assert.deepEqual(['FTNeValue', 'FTIsValue', 'iHypValue', 'value_HbA1Value_', 'value_HbA1Comments_'].map(page.text), ['yes', 'yes', 'no', '0.07', 'FAKE words']);
        assert.deepEqual(page.changes(), before);
    });
    it('ticked and unticked again: the record is as it was opened, with every day and comment (convert-2)', async () => {
        const saved = {value_visitCod_: EARLIER, FTDate: '2026-02-01', FTIsDate: '2026-02-03', FTNeComments: 'FAKE one', FTIsComments: 'FAKE two', iDate: '2026-02-04', iHypDate: '2026-02-05', iComments: 'FAKE three', iHypComments: 'FAKE four'};
        const page = await opened(saved);
        for (const kind of ['DM', 'PVD']) for (const answer of ['true', false]) await page.type(value(kind), answer);
        assert.deepEqual(page.changes(), {});
        await page.type('value_plan_', 'FAKE plan');
        assert.deepEqual(page.changes(), {value_plan_: 'FAKE plan'});
    });
    it('ticked and unticked again, with stored results: a wrong click takes nothing away', async () => {
        const page = await opened(closed);
        for (const kind of ['DM', 'PVD']) for (const answer of ['true', false]) await page.type(value(kind), answer);
        assert.deepEqual(page.changes(), {});
    });
    it('unticking fills no day and no comment', async () => {
        const page = await opened({value_visitCod_: TODAY, value_DMValue_: 'true', FTIsValue: 'yes', iHypValue: 'no'});
        await page.type('value_DMValue_', false);
        assert.deepEqual(page.changes(), {value_DMValue_: false, FTIsValue: null, iHypValue: null});
    });
});

describe('G40: one box for the date or the comments of several findings', () => {
    const GROUPS = {Smk: ['SmkS', 'SmkH', 'SmkC'], FT: FEET, i: EYES};
    const other = (shared, part) => GROUPS[shared].filter(kind => own(kind, part) !== shared + part);
    /** Every finding with a day and a comment of its own. */
    const apart = {value_visitCod_: EARLIER, value_DMValue_: 'true', [value('WHRB')]: 'yes', WHRBDate: EARLIER, value_plan_: 'FAKE plan'};
    Object.values(GROUPS).forEach((kinds, group) => kinds.forEach((kind, place) => Object.assign(apart,
        {[value(kind)]: kind === 'SmkC' ? '2010-04-05' : kind.startsWith('Smk') ? '20' : 'yes', [own(kind, 'Date')]: `2020-0${group + 1}-0${place + 1}`, [own(kind, 'Comments')]: `FAKE ${kind}`})));

    it('every column of a group has a question', () => {
        for (const kinds of Object.values(GROUPS)) for (const kind of kinds) for (const part of ['Date', 'Comments']) assert.ok(own(kind, part), kind + part);
        // A column that the server fills at every save would be written by another edit too.
        assert.equal(storage.columns, undefined);
        assert.deepEqual(storage.retained.map(({column}) => column).filter(column => /^WHR(Value|Date|Comments)$/.test(column)), ['WHRValue', 'WHRDate', 'WHRComments']);
    });
    it('another edit leaves every stored day and comment alone, and files the same readings (COR-140, convert-1)', async () => {
        const page = await opened(apart), before = filed(page);
        await page.type('value_plan_', 'FAKE new plan');
        assert.deepEqual(page.changes(), {value_plan_: 'FAKE new plan'});
        assert.deepEqual(filed(page), before);
        for (const kind of Object.values(GROUPS).flat()) {
            const {date, comments} = before.find(({type}) => type === kind);
            assert.deepEqual([date, comments], [apart[own(kind, 'Date')], apart[own(kind, 'Comments')]], kind);
        }
    });
    for (const shared of Object.keys(GROUPS)) {
        it(`${shared}: the changed box stands for the whole group, the day and the comments each for themselves (COR-140)`, async () => {
            for (const [part, words] of [['Date', '2026-02-20'], ['Comments', 'FAKE for all']]) {
                const page = await opened(apart);
                await page.type(shared + part, words);
                assert.deepEqual(page.changes(), Object.fromEntries([shared + part, ...other(shared, part).map(kind => own(kind, part))].map(item => [item, words])));
            }
        });
        it(`${shared}: a changed finding gets what stands in the boxes, the others keep theirs (COR-140)`, async () => {
            for (const kind of GROUPS[shared]) {
                const page = await opened(apart), next = kind === 'SmkC' ? '2011-06-07' : kind.startsWith('Smk') ? '15' : 'no';
                if (kind === 'FTEx') continue;  // "No" answers the other findings too, below
                await page.type(value(kind), next);
                const wanted = {[value(kind)]: next};
                for (const part of ['Date', 'Comments']) if (own(kind, part) !== shared + part) wanted[own(kind, part)] = apart[shared + part];
                assert.deepEqual(page.changes(), wanted, kind);
                await page.type(value(kind), apart[value(kind)]);
                assert.deepEqual(page.changes(), {}, 'taken back');
            }
        });
    }
    it('emptied comments are empty for the group', async () => {
        const page = await opened(apart);
        await page.type('FTComments', null);
        for (const kind of FEET) assert.ok([null, ''].includes(page.text(own(kind, 'Comments'))), kind);
        assert.ok(other('FT', 'Comments').every(kind => own(kind, 'Comments') in page.changes()));
    });
    it('"No" for the foot exam gives the findings that it answers the day and the comments of the boxes', async () => {
        const page = await opened({...apart, FTIsValue: 'no'});
        await page.type('FTExValue', 'no');
        for (const kind of FEET) {
            const [date, comments] = ['Date', 'Comments'].map(part => page.text(own(kind, part)));
            // FTIs was "No" already, and the referral was only taken away.
            const [day, words] = ['FTIs', 'FTRe'].includes(kind) ? ['Date', 'Comments'].map(part => apart[own(kind, part)]) : [apart.FTDate, apart.FTComments];
            assert.deepEqual([date, comments], [day, words], kind);
        }
    });
    it('a new tracker gives a day only to the findings that are answered', async () => {
        const page = await fresh();
        page.commands.view.toggleRegions = () => {};
        await page.type('value_DMValue_', 'true');
        await page.type('FTIsValue', 'yes');
        await page.type('iHypValue', 'no');
        for (const kind of Object.values(GROUPS).flat()) assert.equal(page.text(own(kind, 'Date')), ['FTIs', 'iHyp', 'FTNe', 'iDia', 'SmkS'].includes(kind) ? TODAY : null, kind);
        await page.type('FTDate', EARLIER);
        for (const kind of FEET) assert.equal(page.text(own(kind, 'Date')), EARLIER, kind);
    });
    it('the boxes can be filled in without a diagnosis; no result comes from it, and a tick changes nothing in them (convert-103, convert-105)', async () => {
        for (const saved of [{value_visitCod_: TODAY}, {value_visitCod_: TODAY, FTDate: '2026-02-01', iDate: '2026-02-01'}]) {
            const page = await opened(saved), typed = {FTDate: EARLIER, FTComments: 'FAKE feet', iDate: '2026-01-16', iComments: 'FAKE eyes'};
            for (const item of Object.keys(typed)) assert.equal(page.model.gate(page.model.cell(item)).enabled, true, item);
            for (const [item, words] of Object.entries(typed)) await page.type(item, words);
            for (const answer of ['true', false]) {
                assert.deepEqual(Object.keys(typed).map(page.text), Object.values(typed));
                assert.deepEqual([...FEET, ...EYES].map(kind => page.text(value(kind))).filter(Boolean), []);
                assert.deepEqual(filed(page).filter(({type}) => type !== 'DM'), []);
                assert.deepEqual(refused(page, 'save'), []);
                await page.type('value_DMValue_', answer);
            }
        }
    });
    it('an empty box gets today with the answer that it belongs to, and the other days stay', async () => {
        const page = await opened({value_visitCod_: EARLIER, value_DMValue_: 'true', FTIsValue: 'yes', FTIsDate: '2026-02-03'});
        await page.type('FTNeValue', 'yes');
        assert.deepEqual(page.changes(), {FTNeValue: 'yes', FTDate: TODAY});
        assert.equal(page.text('FTIsDate'), '2026-02-03');
    });
    it('the page names the findings with another date or comment, and is silent when they agree', async () => {
        const said = page => Object.fromEntries(Object.values(GROUPS).flat().map(kind => [kind, behaviour.derived['differing' + kind] ? page.model.value({derived: 'differing' + kind}) : null]).filter(([, words]) => words !== null));
        const saved = {value_visitCod_: EARLIER, value_DMValue_: 'true', FTDate: '2026-02-01', FTComments: 'FAKE one', FTNeValue: 'yes', FTNeComments: 'FAKE one', FTIsValue: 'yes', FTIsDate: '2026-02-03', FTIsComments: 'FAKE one', FTUlValue: 'no', iDate: '2026-02-01'};
        const page = await opened(saved);
        assert.deepEqual(said(page), {FTIs: '2026-02-03', FTUl: 'no date, no comment'});
        await page.type('FTDate', '2026-02-05');
        assert.deepEqual(said(page), {FTUl: 'no comment'});
        await page.type('FTComments', 'FAKE two');
        assert.deepEqual(said(page), {});
        assert.deepEqual(said(await opened(dated({...saved, FTIsDate: '2026-02-01', FTUlDate: '2026-02-01', FTUlComments: 'FAKE one'}))), {});
        assert.deepEqual(said(await fresh()), {});
    });
    it('an old day of one finding that is no day is refused with "Save and Exit" only', async () => {
        const page = await opened({...apart, FTIsDate: '26-1-5'});
        await page.type('value_plan_', 'FAKE new plan');
        assert.deepEqual([refused(page, 'save'), refused(page, 'saveExit')], [[], ['date-FTIs']]);
        await page.type('FTDate', TODAY);
        assert.deepEqual(refused(page, 'saveExit'), []);
    });
});

describe('foot exam without pathology', () => {
    const SIX = FEET.slice(1);
    const said = page => { const heard = []; page.commands.view.wording = words => { heard.push(words); return String(words); }; return heard; };
    for (const start of [{}, {FTNe: 'yes', FTRe: 'yes'}, {FTRe: 'no', FTUl: 'yes'}, {FTNe: 'yes', FTIs: 'yes', FTUl: 'yes', FTIn: 'yes', FTOt: 'yes', FTRe: 'yes'}, {FTOt: 'no', FTIn: 'yes', FTRe: 'no'}])
        it(`"No" after ${JSON.stringify(start)}`, async () => {
            const page = await opened({value_visitCod_: TODAY, value_DMValue_: 'true', ...Object.fromEntries(Object.entries(start).map(([kind, answer]) => [kind + 'Value', answer]))});
            await page.type('FTExValue', 'no');
            const old = originalPage(1, {...start, FTEx: 'no'});
            old.run.controlFTExam();
            for (const kind of SIX) {
                assert.equal(page.text(value(kind)), old.answer(kind), kind);
                assert.equal(old.of(kind)[0].disabled, true);
            }
        });
    it('a saved "No" closes nothing when the form is opened, as before', async () => {
        const page = await opened({value_visitCod_: TODAY, value_DMValue_: 'true', FTExValue: 'no', FTNeValue: 'no'});
        await page.type('FTNeValue', 'yes');
        assert.equal(page.text('FTNeValue'), 'yes');
    });
});

describe('dates', () => {
    it('a new tracker starts with today in every date', async () => {
        const page = await fresh();
        for (const item of ['value_visitCod_', 'SmkDate', 'FTDate', 'iDate', 'value_HbA1Date_', 'value_24UADate_', 'BPDate', ...CARRIED.map(kind => kind + 'Date')]) assert.equal(page.text(item), TODAY, item);
        assert.deepEqual(filed(page), []);
    });
    it('an emptied date is today again', async () => {
        const page = await opened({value_visitCod_: TODAY, value_LDLDate_: EARLIER});
        await page.type('value_LDLDate_', null);
        assert.equal(page.text('value_LDLDate_'), TODAY);
        await page.type('value_LDLDate_', EARLIER);
        assert.equal(page.text('value_LDLDate_'), EARLIER);
    });

    describe('COR-11: weight and height of 15 January, opened again on 1 March', () => {
        const january = {value_visitCod_: EARLIER, value_WTValue_: '80', WTDate: EARLIER, value_HTValue_: '170', HTDate: EARLIER};
        // measurement.append@1 knows the same reading again, also one that was removed, and says so (its own tests).
        it('nothing changed: the same two readings, so the chart gets no new one, and a removed one does not come back (COR-101)', async () => {
            const page = await opened(january);
            assert.deepEqual(short(filed(page)), [`HT 170 ${EARLIER}`, `WT 80 ${EARLIER}`]);
            assert.deepEqual(page.changes(), {});
        });
        it('another weight: one new reading with today, and the height keeps its day', async () => {
            const page = await opened(january);
            await page.type('value_WTValue_', '85');
            assert.deepEqual(short(filed(page)), [`HT 170 ${EARLIER}`, `WT 85 ${TODAY}`]);
            assert.deepEqual(Object.keys(page.changes()).sort(), ['WTDate', 'value_WTValue_']);
        });
        for (const kind of CARRIED) it(`${kind}: a changed value or comment is of today`, async () => {
            for (const item of [value(kind), `value_${kind}Comments_`]) {
                const page = await opened({value_visitCod_: EARLIER, [kind + 'Date']: EARLIER});
                await page.type(item, questions[item].type === 'choice' ? 'yes' : '90');
                assert.equal(page.text(kind + 'Date'), TODAY);
            }
        });
        it('other readings without a date box keep the day of the record, as the page did (Q-20)', async () => {
            const page = await opened({value_visitCod_: EARLIER, value_BPValue_: '120/80', BPDate: EARLIER});
            await page.type('value_BPValue_', '130/80');
            assert.deepEqual(short(filed(page)), [`BP 130/80 ${EARLIER}`]);
        });
    });
});

describe('readings for the chart', () => {
    /** An answer that every rule accepts. */
    const sample = kind => TICKS.includes(kind) ? 'true' : kind === 'BP' ? '120/80' : TYPES[kind].isDate ? '2020-05-06' : TYPES[kind].isNumeric ? String((Number(TYPES[kind].least) + Number(TYPES[kind].most)) / 2) : 'yes';
    const full = dated({value_visitCod_: TODAY, ...Object.fromEntries(KINDS.map(kind => [value(kind), sample(kind)]))});

    it('one for each of the 53 types, with the instruction and the limits of VTForm.xml', async () => {
        const page = await opened(full), readings = filed(page);
        assert.deepEqual(refused(page, 'saveExit'), []);
        assert.equal(KINDS.length, 53);
        assert.deepEqual(readings.map(({type}) => type).sort(), [...KINDS].sort());
        for (const {type, operation, instruction, value: given, definitions, date} of readings) {
            const {instruction: own, rule, least, most, words, isDate, isNumeric} = TYPES[type];
            assert.equal(operation, 'measurement.append@1');
            assert.equal(instruction, own, type);
            assert.equal(date, TODAY);
            assert.equal(given, TICKS.includes(type) ? 'yes' : sample(type), type);
            assert.equal(definitions.length, 1);
            // The rules of the seeds refuse 1.5 to 30 for BG and 10 to 12 for TCHL. Everywhere else the rule of the clinic stays.
            assert.equal(definitions[0].replaces, ['BG', 'TCHL'].includes(type) ? true : undefined, type);
            assert.deepEqual([definitions[0].type, definitions[0].instruction, definitions[0].rule], [type, own, rule], type);
            assert.deepEqual([definitions[0].least, definitions[0].most], isNumeric ? [Number(least), Number(most)] : [undefined, undefined], type);
            assert.deepEqual([definitions[0].date, definitions[0].pressure, definitions[0].words], isDate ? [true, undefined, undefined] : type === 'BP' ? [undefined, true, undefined] : isNumeric ? [undefined, undefined, undefined] : [undefined, undefined, words], type);
        }
    });
    it('none with "Update VT"', async () => assert.deepEqual(filed(await opened(full), 'save'), []));
    it('blanks alone are no reading (GenericValidator.isBlankOrNull), and a blood pressure goes there without the blank after it', async () => {
        const page = await opened(dated({value_visitCod_: TODAY, value_HTValue_: '  ', value_BPValue_: '120/80 '}));
        assert.deepEqual(refused(page, 'saveExit'), []);
        assert.deepEqual(filed(page).map(({type, value: given}) => [type, given]), [['BP', '120/80']]);
    });
    it('a reading that is stored without a day is no reading of today after another edit, but one that is entered is', async () => {
        const saved = {value_visitCod_: EARLIER, value_DMValue_: 'false', value_LDLValue_: '2.5', value_BPValue_: '120/80', SmkHComments: 'FAKE words'}, page = await opened(saved);
        await page.type('value_plan_', 'FAKE new plan');
        assert.deepEqual([filed(page), page.changes()], [[], {value_plan_: 'FAKE new plan'}]);
        await page.type('value_LDLValue_', '2.6');
        await page.type('value_BPValue_', '130/80');
        assert.deepEqual(short(filed(page)).sort(), [`BP 130/80 ${TODAY}`, `LDL 2.6 ${TODAY}`]);
        assert.deepEqual([page.text('value_LDLDate_'), page.text('BPDate')], [TODAY, TODAY]);
    });
    it('a diagnosis that the chart has is not filed again on another day; one that it does not have is, and a new tick always', async () => {
        const saved = {value_visitCod_: EARLIER, value_DMValue_: 'true', value_HTNValue_: 'true', value_MIValue_: 'true'};
        const chart = {lastData: {state: 'ok', message: null, rows: [{type: 'DM', value: 'yes', entered: EARLIER}, {type: 'HTN', value: 'no', entered: EARLIER}, {type: 'CVD', value: 'yes', entered: EARLIER}]}};
        const page = await opened(saved, {types: {results: {lastData: {date: 'date', entered: 'date'}}}, results: chart});
        assert.deepEqual(short(filed(page)).sort(), [`HTN yes ${TODAY}`, `MI yes ${TODAY}`]);
        await page.type('value_CVDValue_', 'true');
        assert.deepEqual(short(filed(page)).sort(), [`CVD yes ${TODAY}`, `HTN yes ${TODAY}`, `MI yes ${TODAY}`]);
    });
    it('apostrophes stay as they were typed, in the record and in the chart, also after a second save (COR-42)', async () => {
        const words = "FAKE patient's 'own' words", typed = ['value_WTComments_', 'diagnosisVT', 'subjective', 'objective', 'assessment', 'plan'].map(name => questions[name] ? name : `value_${name}_`).filter(name => questions[name]);
        const page = await opened({value_visitCod_: TODAY, value_WTValue_: '80', WTDate: TODAY});
        for (const item of typed) await page.type(item, words);
        assert.deepEqual(typed.map(item => page.changes()[item]), typed.map(() => words));
        const again = await opened({value_visitCod_: TODAY, value_WTValue_: '80', WTDate: TODAY, ...Object.fromEntries(typed.map(item => [item, words]))});
        assert.deepEqual(typed.map(again.text), typed.map(() => words));
        assert.deepEqual(again.changes(), {});
        assert.equal(filed(again).find(({type}) => type === 'WT').comments, words);
        assert.ok(typed.length >= 5, String(typed));
    });
    it('no answer, no reading', async () => assert.deepEqual(filed(await opened({value_visitCod_: TODAY, value_WTComments_: 'FAKE words', value_DMValue_: 'false'})), []));
    it('one date and one comment for smoking, feet and eyes, as storeSMKSupportData, storeFTExamSupportData and storeEyeExamSupportData copied them (COR-144)', async () => {
        for (const [shared, kinds, functions] of [['Smk', ['SmkS', 'SmkH', 'SmkC'], 'storeSMKSupportData'], ['FT', FEET, 'storeFTExamSupportData'], ['i', EYES, 'storeEyeExamSupportData']]) {
            // The names that initialize() gives to the places of the hidden boxes.
            const page = fs.readFileSync(path.join(LOCAL.originalPages[1], PAGE), 'utf8'), place = Object.fromEntries([...page.matchAll(/case 'value\((\w+)\)':\s*(\w+) = i/g)].map(([, column, name]) => [name, column]));
            const elements = new Proxy({}, {get: (all, name) => all[name] ??= {}}), box = part => ({value: 'FAKE ' + part});
            const boxes = {[shared + 'Date']: box('Date'), [shared + 'Comments']: box('Comments')};
            new Function('document', ...Object.keys(place), `${originalScript(PAGE, [functions])}\n${functions}();`)({forms: [{elements, ...boxes}], getElementById: id => boxes[id]}, ...Object.values(place));
            const saved = await opened(full);
            await saved.type(shared + 'Date', EARLIER);
            await saved.type(shared + 'Comments', 'FAKE words');
            for (const kind of kinds) {
                assert.deepEqual([elements[kind + 'Date'].value, elements[kind + 'Comments'].value], ['FAKE Date', 'FAKE Comments'], kind);
                const reading = filed(saved).find(({type}) => type === kind);
                assert.deepEqual([reading.date, reading.comments], [EARLIER, 'FAKE words'], kind);
                for (const [part, words] of [['Date', EARLIER], ['Comments', 'FAKE words']]) assert.equal(saved.text(own(kind, part)), words, kind + part);
            }
        }
    });
    it('gives comments to all types but the nine diseases', async () => {
        const without = filed(await opened(full)).filter(reading => !('comments' in reading)).map(({type}) => type).sort();
        assert.deepEqual(without, ['DM', 'HTN', 'Hchl', 'MI', 'Ang', 'ACS', 'RVTN', 'CVD', 'PVD'].sort());
    });
});

describe('parts of the page', () => {
    const regions = {};
    (function walk(node) {
        if (node.region) regions[node.region] = node;
        for (const child of node.items ?? []) if (typeof child === 'object') walk(child);
    })({items: layout.pages[0].items});

    it('"Show Details" turns over the same parts as showHideDetail of original CARLOS', () => {
        const turned = [], old = originalPage(0, {});
        const run = new Function('showHideItem', `${originalScript(PAGE, ['showHideDetail'], 0)}\nshowHideDetail();`);
        run(id => turned.push(id));
        assert.ok(old && turned.length > 35);
        assert.deepEqual([...behaviour.commands.details.steps[0].regions].sort(), [...new Set(turned)].filter(id => id !== 'detailCounselling').sort());
        assert.deepEqual(turned.filter(id => id !== 'detailCounselling' && !regions[id]), []);
        assert.equal(behaviour.commands.details.steps[0].show, undefined);
    });
    it('starts with the same parts out of sight', () => {
        const page = fs.readFileSync(path.join(LOCAL.originalPages[1], PAGE), 'utf8').replace(/<!--[^]*?-->/g, '');
        for (const [region, node] of Object.entries(regions)) {
            if (region.startsWith('examination')) continue;  // DMCheck decides, when the page is opened too
            const tag = [...page.matchAll(/<\w+\b[^>]*>/g)].map(([text]) => text).find(text => new RegExp(`\\b(?:id|styleId)="${region}"`, 'i').test(text));
            assert.ok(tag, region);
            assert.equal(Boolean(node.collapsed), /display:\s*none/.test(tag), region);
        }
    });
    it('every other heading turns over the part that its link named', () => {
        const page = fs.readFileSync(path.join(LOCAL.originalPages[1], PAGE), 'utf8');
        const links = [...page.matchAll(/<a[^>]*showHideItem\('(\w+)'\)[^>]*>/g)].map(([text]) => [...text.matchAll(/showHideItem\('(\w+)'\)/g)].map(([, id]) => id).join());
        const made = Object.entries(behaviour.commands).filter(([name, {steps}]) => name.startsWith('show') && name !== 'showExams' && steps[0].do === 'toggle').map(([, {steps}]) => steps[0].regions.join());
        assert.deepEqual([...new Set(links)].sort(), made.sort());
    });
});

describe('chart information', () => {
    const rows = (operation, given, state = 'ok') => ({[operation]: {state, rows: given, message: null}});
    const types = {results: {lastData: {date: 'date', entered: 'date'}, medications: {startDate: 'date'}, fluShots: {date: 'date'}, allergies: {entered: 'date'}, concerns: {date: 'date'}}};
    it('the last reading of a type, whatever the case of its name', async () => {
        const page = await opened({value_visitCod_: TODAY}, {types, results: rows('lastData', [{type: 'WT', value: '81.5', entered: '2026-02-03'}, {type: 'HBA1', value: '0.071', entered: '2025-12-31'}])});
        const say = name => page.model.value({derived: name});
        assert.deepEqual([say('lastWT'), say('lastDayWT'), say('lastHbA1'), say('lastDayHbA1'), say('lastHT')], ['81.5', '2026-02-03', '0.071', '2025-12-31', null]);
    });
    it('asks for the 53 types with their instructions', () => {
        const {types: kinds, instructions, by} = behaviour.operations.lastData.input;
        assert.deepEqual(kinds, KINDS);
        assert.deepEqual(instructions, KINDS.map(kind => TYPES[kind].instruction));
        assert.equal(by, 'entered');
    });
    it('says that nothing could be read, and never "No Drug" or "None" instead', () => {
        for (const [name, {unavailable}] of Object.entries(behaviour.operations)) assert.match(unavailable, /could not be read/, name);
        const none = [];
        (function walk(node) {
            if (node.kind === 'each' && node.empty) none.push(node.empty[0]);
            if (node.kind === 'text' && node.text.text === 'vt.noDrugs') none.push(node.when);
            for (const child of node.items ?? []) if (typeof child === 'object') walk(child);
        })({items: layout.pages[0].items});
        assert.equal(none.length, 3);
    });
    // Both billing tables, deleted claims and the day of an item are the business of billing.services@1 (its own tests).
    it('asks for the last claim of both codes of a flu shot, and writes its day (COR-86)', () => {
        const {operation, input} = behaviour.operations.fluShots;
        assert.deepEqual([operation, input], ['billing.services@1', {codes: ['G590A', 'G591A'], limit: 1}]);
        const line = JSON.stringify(read(ID, 'layout')).split('"from":{"result":"fluShots"}');
        assert.equal(line.length, 2);
        assert.match(line[1].slice(0, 400), /yyyy-MM-dd.*Flu Shot/);
    });
    it('"No Drug" needs both answers: a list that failed is not an empty one', async () => {
        const words = {and: [{eq: [{countRows: {result: 'fluShots'}}, 0]}, {eq: [{countRows: {result: 'medications'}}, 0]}]};
        for (const [flu, drugs, expected] of [['ok', 'ok', true], ['ok', 'failed', false], ['denied', 'ok', false], ['denied', 'failed', false]]) {
            const page = await opened({value_visitCod_: TODAY}, {types, results: {...rows('fluShots', [], flu), ...rows('medications', [], drugs)}});
            assert.equal(page.model.holds(words, {}), expected, `${flu} ${drugs}`);
        }
    });
});

describe('saving', () => {
    it('asks only before the window is closed, saves without a change, and has its line for the encounter', () => {
        assert.deepEqual(Object.keys(behaviour.lifecycle.confirmSave), ['saveExit']);
        assert.equal(read(ID, 'locale/en').messages[behaviour.lifecycle.confirmSave.saveExit.text], 'Are you sure you wish to save and close this window?');
        assert.deepEqual([behaviour.lifecycle.saveWhen, behaviour.lifecycle.enterSaves, behaviour.lifecycle.encounterText, behaviour.lifecycle.completeOn], ['always', true, 'See Vascular Tracker Template', undefined]);
    });
});

describe('in the browser', {skip: !process.env.FORM_BROWSER}, () => {
    const types = {results: {lastData: {date: 'date', entered: 'date'}, medications: {startDate: 'date'}, fluShots: {date: 'date'}, allergies: {entered: 'date'}, concerns: {date: 'date'}}};
    const given = (rows, state = 'ok', message = null) => ({state, rows, message});
    const chart = {lastData: given([{type: 'WT', value: '81.5', entered: '2026-02-03'}]), fluShots: given([{date: '2025-11-02'}]), concerns: given([]),
        medications: given([{startText: '2026-01-02', summary: 'FAKE-Statin 10 mg OD'}, {startDate: '2025-05-06', name: 'FAKE-Pril'}]), allergies: given([])};
    async function shown(results, work) {
        const page = await browse(ID, {facts: {...facts, 'patient.lastName': 'FAKE-Moss', 'patient.firstName': 'FAKE-Robin'}, saved: {value_visitCod_: TODAY}, types, results: {...chart, ...results}});
        try {
            await work({...page, sheet: page.page.locator('#native-form'), press: name => page.page.locator('#native-form').getByRole('button', {name}).first().click()});
            assert.deepEqual(page.faults, []);
        } finally {
            await page.close();
        }
    }
    it('opens the parts, the exams and the lists', () => shown({}, async ({page, sheet, press, field}) => {
        await press(/Show Details/);
        await sheet.getByText('FAKE-Statin 10 mg OD').waitFor();
        for (const words of ['2025-11-02 Flu Shot', '2025-05-06 FAKE-Pril', '81.5', 'No Allergies in the current drug profile']) assert.ok(await sheet.getByText(words).first().isVisible(), words);
        assert.equal(await sheet.getByText('No Drug in the current drug profile').isVisible(), false);
        assert.equal(await field('FTExValue').isVisible(), false);
        await field('value_DMValue_').check();
        await field('FTExValue').waitFor();
        assert.ok(await field('iDiaValue').isVisible());
        if (process.env.FORM_BROWSER !== '1') await page.screenshot({path: process.env.FORM_BROWSER + '-screen.png', fullPage: true});
    }));
    it('a list that could not be read is not an empty one', () => shown({medications: given([], 'failed'), fluShots: given([]), allergies: given([], 'denied')}, async ({sheet, press}) => {
        await press(/Show Details/);
        await sheet.getByText('Counselling').first().waitFor();
        for (const words of ['No Drug in the current drug profile', 'No Allergies in the current drug profile']) assert.equal(await sheet.getByText(words).isVisible(), false, words);
        assert.ok(await sheet.getByText(/could not be read|not available/i).count() >= 2, (await sheet.innerText()).slice(-1500));
    }));
});
