/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/**
 * An original questionnaire and its converted form side by side. The same answers are entered in both: the original runs its own page script with formScripts.js and the
 * handlers of its boxes, the form runs with the evaluator, the model and the commands of CARLOS. Every answer in these tests is made up (FAKE).
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {LOCAL, directory, load, open, originalScript, read} = require('./visits-form.cjs');
const {ROOTS, original} = require('./study-form.cjs');

const attribute = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)?.slice(1).find(text => text !== undefined);

/** Controls of the source in the order of document.forms[0].elements, with the scripts of the page that belong to them. */
function elements(file, edition = 'oscar') {
    const source = fs.readFileSync(path.join(LOCAL.originalPages[ROOTS[edition]], file), 'utf8')
        .replace(/<%--[\s\S]*?--%>/g, '').replace(/<%[\s\S]*?%>/g, '').replace(/<carlos:[^>]*\/>/g, '').replace(/<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>/gi, '');
    return [...source.matchAll(/<(input|textarea|select|button)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)].map(([tag, kind]) => ({
        name: attribute(tag, 'name') ?? '', type: kind.toLowerCase() === 'input' ? (attribute(tag, 'type') ?? 'text').toLowerCase() : kind.toLowerCase(),
        length: Number(attribute(tag, 'maxlength')) || null, readOnly: /\sreadonly\b/i.test(tag), value: attribute(tag, 'value') ?? '',
        change: attribute(tag, 'onchange'), click: attribute(tag, 'onclick')}));
}

/** The original page. A tick runs its onclick and its onchange, a text only its onchange. */
function page(file, {edition = 'oscar', saved = {}, ...options} = {}) {
    const all = elements(file, edition);
    const parts = [...fs.readFileSync(path.join(LOCAL.originalPages[ROOTS[edition]], file), 'utf8').matchAll(/\bid\s*=\s*"(page\d+)"/g)].map(([, id]) => id);
    const made = original(file, edition, all, {shown: 'page1', parts, ...options});
    const source = fs.readFileSync(path.join(LOCAL.originalPages[ROOTS[edition]], file), 'utf8');
    if (!/src="[^"]*formScripts\.js"/.test(source)) made.call(originalScript(file, ['onSave', 'onSaveExit'], ROOTS[edition])); // this page has its own
    for (const box of made.boxes) { // a box holds a text, whatever a script writes into it
        let text = '';
        Object.defineProperty(box, 'value', {get: () => text, set(value) { text = String(value); }});
    }
    for (const [name, value] of Object.entries(saved)) if (value !== null) made.set(name, value === 'true' || value === 'false' ? value === 'true' : value);
    const run = code => code && made.call(code.replace(/^\s*javascript:/i, '').replace(/\breturn\b/g, ''));
    const CALLS = {'Save': /\bonSave\(/, 'Save and Exit': /\bonSaveExit\(/}; // the caption of original CARLOS is a message of its bundle
    const button = words => all.find(({type, click}) => /submit|button/.test(type) && CALLS[words].test(click));
    return {...made, all, source,
        type(name, value) {
            made.set(name, value ?? '');
            const {type, change, click} = all.find(box => box.name === name);
            try {
                if (type === 'checkbox') run(click);
                run(change);
            } catch (error) { // eval of a word that is no number: a browser stops this script and goes on
                if (!/ReferenceError|SyntaxError/.test(error.name)) throw error;
            }
        },
        /** What a link or a button of the page does: whether it goes on, and what was said. */
        next: number => { made.call(`goToPage${number}()`); return {isOpen: made.shown()[0] === 'page' + number, ...copy(made.said)}; },
        back: number => { made.call(`backToPage${number}()`); return {isOpen: made.shown()[0] === 'page' + number, ...copy(made.said)}; },
        press(words) { const goesOn = made.call(`(function () { ${button(words).click.replace(/^\s*javascript:/i, '')} })()`); return {goesOn, ...copy(made.said)}; },
        /** A score as it would be stored. "missing" stands for no score. */
        score: name => { const text = String(made.text(name)); return text === 'missing' || text === '' ? null : text; },
        shows: name => String(made.text(name))};
}
const copy = ({asked, alerted}) => ({asked: [...asked], alerted: [...alerted]});

/** The converted form as the server opens it: what is calculated without an answer is there from the start. */
async function opened(id, options = {}) {
    const {textOf} = await load('model');
    const empty = await open(id, options);
    if (options.saved) return empty;
    const initial = {...options.initial};
    for (const {item, value, mode} of read(id, 'behaviour').calculations ?? []) {
        const result = mode === 'automatic' ? empty.model.value(value) : null;
        if (result !== null) initial[item] = textOf(empty.model.question(item), result);
    }
    return Object.keys(initial).length ? open(id, {...options, initial}) : empty;
}

/** Types a text into a box, with what the box itself says about it, or ticks a box. */
async function enter(form, name, value) {
    const {typedAnswer} = await load('controls');
    const cell = form.model.cell(name);
    if (form.model.gate(cell).locked) throw new Error(`${name} is locked: nobody can type there`);
    if (typeof value === 'boolean') return form.type(name, value);
    form.model.edit([[cell, typedAnswer(cell, value ?? '')]]);
    return cell.answer.state === 'INVALID' ? cell.answer.problem : null;
}

/** Enters the same answers, one after the other, in both. A tick is true or false, an emptied box null. */
async function both(id, file, answers, {saved, edition} = {}) {
    const [old, form] = [page(file, {edition, saved: saved && Object.fromEntries(Object.entries(saved).filter(([, value]) => value !== null))}), await opened(id, {saved})];
    for (const [name, value] of answers) {
        old.type(name, value);
        await enter(form, name, value);
    }
    return {old, form, score: name => form.text(name) || null};
}

const ids = (findings, wanted) => findings.filter(({severity}) => severity === wanted).map(({id}) => id);

/** What the form says when another page is opened: [errors, questions]. */
function turn(form, from, to) {
    const here = 'page-' + from;
    form.model.setPage(here);
    const found = form.model.findings(to > from ? ['leavePage', 'nextPage'] : ['leavePage'], {counts: cell => form.data.questions[cell.id].page === here}).filter(({kind}) => kind !== 'invalid' && kind !== 'length');
    return [ids(found, 'error'), ids(found, 'confirm')];
}

/** What the form says before it is saved from a page: [errors, questions]. */
function save(form, from, submission) {
    form.model.setPage('page-' + from);
    const complete = (form.data.behaviour.lifecycle?.completeOn ?? ['saveExit']).includes(submission); // session.js isComplete
    const found = form.findings(complete ? ['save', 'complete'] : ['save'], submission);
    return [ids(found, 'error'), ids(found, 'confirm')];
}

/** A line of a table in the output of the test: what was entered, and the result on both sides. */
const line = (test, words, old, form) => test.diagnostic(`${words}: original ${old || 'empty'}, CARLOS ${form ?? 'no score'}`);

/** Every message of the package in one language. */
const messages = (id, language = 'en') => { const file = path.join(directory(id), `locale/${language}.json`); return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).messages : {}; };

/** Made-up numbers that are the same in every run. */
function random(seed) {
    let state = seed;
    return limit => { state = (state * 1103515245 + 12345) % 2147483648; return Math.floor(state / 2147483648 * limit); };
}

const INCOMPLETE = 'You have not filled in all the question(s). Are you sure you want to continue?';

/**
 * What all of these forms share, compared with both editions: the questions at Next, Previous, Save and Save and Exit.
 *
 * @param last number of the last page
 * @param values (name, type, pick, given, isRight) => what to enter in a box, or undefined to leave it empty; given has the names of the boxes before it that have an answer.
 *        With isRight only answers that the original accepts, so that every page can be filled
 * @param corrected changes the original page where a numbered correction makes it say something else; the form states the difference in a test of its own
 */
function shared(id, file, {last, values, rounds = 30, corrected}) {
    describe('pages and saving', () => {
        for (const edition of ['oscar', 'carlos'])
            it(`asks for missing answers and refuses numbers out of range at the same moments as ${edition}`, async test => {
                const pick = random(20260105);
                const count = {asked: 0, silent: 0, refused: 0};
                for (let round = 0; round < rounds; round++) {
                    const old = page(file, {edition}), form = await opened(id), density = pick(5), given = new Set();
                    for (const {name, type, readOnly} of old.all) {
                        if (!['text', 'textarea', 'checkbox'].includes(type) || readOnly || pick(4) >= density) continue;
                        const value = values(name, type, pick, given);
                        if (value === undefined) continue;
                        given.add(name);
                        old.type(name, value);
                        await enter(form, name, value);
                    }
                    corrected?.(old);
                    const show = number => { for (const part of Object.keys(old.places)) old.places[part].style.display = part === 'page' + number ? 'block' : 'none'; };
                    const same = (said, [errors, questions], what) => {
                        const inOriginal = [said.alerted.length > 0, said.asked.filter(text => text === INCOMPLETE).length > 0];
                        assert.deepEqual([errors.length > 0, errors.length ? inOriginal[1] : questions.length > 0], inOriginal, `round ${round}, ${what}: ${errors} ${questions}`);
                        count[inOriginal[0] ? 'refused' : inOriginal[1] ? 'asked' : 'silent']++;
                    };
                    for (let number = 1; number <= last; number++) {
                        show(number);
                        if (number < last) same(old.next(number + 1), turn(form, number, number + 1), `next page of ${number}`);
                        show(number);
                        if (number > 1) {
                            assert.deepEqual([old.back(number - 1), turn(form, number, number - 1)], [{isOpen: true, asked: [], alerted: []}, [[], []]], `previous page of ${number}`);
                            show(number);
                        }
                        same(old.press('Save'), save(form, number, 'save'), `save on ${number}`);
                        const leaving = old.press('Save and Exit');
                        // The original asked about missing answers first and looked at the numbers after that. CARLOS names the wrong numbers first.
                        const [errors, questions] = save(form, number, 'saveExit');
                        assert.deepEqual([errors.length > 0, questions.length > 0], [leaving.alerted.length > 0, leaving.asked.includes(INCOMPLETE)], `round ${round}, save and exit on ${number}: ${errors} ${questions}`);
                    }
                }
                test.diagnostic(`${rounds} records: ${count.asked} times asked, ${count.refused} times refused, ${count.silent} times nothing said, on both sides`);
                assert.ok(count.asked > 0 && count.silent > 0, 'the made-up records reach both sides of the limits');
            });
        for (const edition of ['oscar', 'carlos'])
            it(`goes on with the same answer as ${edition}, one after the other from an empty page to a full one`, async test => {
                const pick = random(1887), silent = [];
                for (let number = 1; number <= last; number++) {
                    const old = page(file, {edition}), form = await opened(id), given = new Set();
                    const boxes = old.all.filter(({name, type, readOnly}) => ['text', 'textarea', 'checkbox'].includes(type) && !readOnly && form.data.questions[name]?.page === 'page-' + number)
                        .map(box => [pick(1000), box]).sort(([a], [b]) => a - b).map(([, box]) => box);
                    const compare = what => {
                        for (const part of Object.keys(old.places)) old.places[part].style.display = part === 'page' + number ? 'block' : 'none';
                        const said = number < last ? old.next(number + 1) : old.press('Save and Exit');
                        const [errors, questions] = number < last ? turn(form, number, number + 1) : save(form, number, 'saveExit');
                        const isAsked = said.asked.includes(INCOMPLETE);
                        assert.deepEqual([errors.length > 0, errors.length ? isAsked : questions.length > 0], [said.alerted.length > 0, isAsked], `page ${number} with ${[...given].join(', ')}: ${what}`);
                        return isAsked || said.alerted.length > 0;
                    };
                    let isHeld = compare('empty');
                    assert.ok(isHeld, `an empty page ${number} is asked about`);
                    for (const {name, type} of [...boxes, ...boxes]) { // a second time for what the first answers left open
                        if (given.has(name)) continue;
                        const value = Array.from({length: 12}, () => values(name, type, pick, given, true)).find(value => value !== undefined);
                        if (value === undefined) continue;
                        given.add(name);
                        old.type(name, value);
                        await enter(form, name, value);
                        corrected?.(old);
                        const wasHeld = isHeld;
                        isHeld = compare(`after ${name}`);
                        if (wasHeld && !isHeld) silent.push(`page ${number} at answer ${given.size}`);
                    }
                    assert.ok(!old.press(number < last ? 'Save' : 'Save and Exit').asked.includes(INCOMPLETE) || number < last, `page ${number} is full`);
                }
                test.diagnostic(`goes on without a question: ${silent.join(', ')}`);
                assert.equal(new Set(silent.map(text => text.split(' at ')[0])).size, last, 'every page came to its limit');
            });
        asksBeforeSaving(id, file, last);
    });
}

/** The browser only reads what the server has compiled, and says nothing about types without a scope. The compiler of the server refuses the package when they do not fit. */
function typesFit(id) {
    it('has rules whose types fit, as the compiler of the engine demands', async () => {
        const {compile} = await load('expression');
        const {checks = [], calculations = [], derived = {}} = read(id, 'behaviour'), {controls = {}} = read(id, 'layout');
        const kinds = Object.fromEntries(read(id, 'form').pages.flatMap(({items}) => items).map(({id: key, type}) => [key, type === 'boolean' ? type : type === 'decimal' || controls[key]?.number ? 'decimal' : 'text']));
        const none = () => null;
        const scope = {item: key => kinds[key], stored: key => kinds[key], derived: name => derived[name]?.type, fact: none, column: none, parameter: none, result: none, variable: none, isGroup: () => false, inside: none};
        for (const [name, {type, value}] of Object.entries(derived)) compile(value, {scope, expected: type, pointer: `derived ${name}`});
        for (const {id: name, valid} of checks) compile(valid, {scope, expected: 'boolean', pointer: `check ${name}`});
        for (const {item, value} of calculations) compile(value, {scope, pointer: `calculation ${item}`});
    });
}

/** The two questions before a save, and the button that saves and closes. */
function asksBeforeSaving(id, file, last = 1) {
    typesFit(id);
    it('asks the original questions before a save', () => {
        const old = page(file), words = messages(id), {confirmSave} = read(id, 'behaviour').lifecycle;
        const said = Object.fromEntries(Object.entries(confirmSave).map(([submission, message]) => [submission, message.text ? words[message.text] : message]));
        assert.deepEqual([said.save, said.saveExit], [old.press('Save').asked.at(-1), old.press('Save and Exit').asked.at(-1)]);
    });
    it('has the button Save and Exit in every language', () => {
        const wanted = {en: 'Save and Exit', fr: 'Enregistrer et quitter', es: 'Guardar y salir', pl: 'Zapisz i wyjd\u017a', 'pt-BR': 'Salvar e sair'};
        const labels = [];
        const look = node => { if (node?.command === 'saveExit') labels.push(node.label.text); node?.items?.forEach?.(look); };
        read(id, 'layout').pages.forEach(look);
        read(id, 'layout').actions?.items.forEach(look);
        assert.equal(labels.length, last);
        for (const [language, words] of Object.entries(wanted)) for (const label of labels) assert.equal(messages(id, language)[label], words);
    });
}

/** Ticks exclude each other exactly where the original refuses to save two of them. Every tick is tried with the seven that follow it. */
function exclusive(id, file) {
    for (const edition of ['oscar', 'carlos'])
        it(`exclude each other only where ${edition} refuses two`, async test => {
            const names = elements(file, edition).filter(({type}) => type === 'checkbox').map(({name}) => name);
            const known = new Set(Object.keys((await opened(id)).data.questions));
            const [old, form] = [page(file, {edition}), await opened(id)];
            let pairs = 0;
            for (const [index, one] of names.entries()) for (const two of names.slice(index + 1, index + 8)) {
                if (!known.has(one) || !known.has(two)) continue; // a box of the original whose name is no column, see the test of the form
                for (const name of [one, two]) { old.set(name, true); await form.type(name, true); }
                const refused = old.press('Save').alerted.length > 0;
                assert.equal(!form.isYes(one), refused, `${one} and ${two}: original ${refused ? 'refuses' : 'keeps'} both`);
                pairs += refused;
                for (const name of [one, two]) { old.set(name, false); await form.type(name, false); }
            }
            test.diagnostic(`${names.length} ticks, ${pairs} pairs refused by the original and exclusive in CARLOS`);
        });
}

/** Least and greatest answer of every one of these questions, beside the original: [question, least, greatest, others that get the least]. One step further is refused on both sides. */
function limits(id, file, questions) {
    for (const edition of ['oscar', 'carlos'])
        it(`have the limits of ${edition}, every one of them`, async test => {
            const {questions: places} = (await opened(id)).data;
            for (const [name, least, greatest, others = []] of questions)
                for (const [value, isRefused] of [[least, false], [greatest, false], [greatest + 1, true], ...(least > 0 ? [[least - 1, true]] : [])]) {
                    const old = page(file, {edition}), form = await opened(id);
                    for (const other of others) { old.type(other, String(least)); await enter(form, other, String(least)); }
                    old.type(name, String(value));
                    const said = await enter(form, name, String(value));
                    const number = Number(places[name].page.slice(5));
                    assert.deepEqual([said !== null || save(form, number, 'save')[0].length > 0, old.press('Save').alerted.length > 0], [isRefused, isRefused], `${name} ${value}`);
                }
            test.diagnostic(`${questions.length} questions, their least and greatest answers and one step further: equal on both sides`);
        });
}

/** What stands on the page, as one text; a condition is decided for a new visit or for one from before this release. */
function shows(id, language, isNew = true) {
    const words = messages(id, language), english = messages(id), out = [];
    const look = node => {
        if (typeof node === 'string') out.push(node);
        else if (node && !(node.when && ('not' in node.when) !== isNew)) {
            if (node.kind === 'text') out.push(typeof node.text === 'string' ? node.text : words[node.text.text] ?? english[node.text.text]);
            node.items?.forEach?.(look);
        }
    };
    read(id, 'layout').pages.forEach(look);
    return out.join(' ').replace(/\s+/g, ' ').replace(/ :/g, ':');
}

/** Names of the questions; in another language what the page gives a screen reader. */
const names = (id, language) => {
    const {controls = {}} = language ? read(id, 'layout') : {}, texts = language ? messages(id, language) : {};
    return Object.fromEntries(read(id, 'form').pages.flatMap(({items}) => items).map(({id: key, text}) => [key, texts[controls[key]?.label?.text] ?? text]));
};

module.exports = {asksBeforeSaving, both, elements, enter, exclusive, limits, line, messages, names, opened, page, random, read, save, shared, shows, turn};
