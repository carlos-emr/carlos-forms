/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Antenatal psychosocial health assessment against formalpha.jsp and FrmAlphaRecord.java.
 *
 *   node --test tests/alpha.test.js   with FORM_BROWSER=1 also in Chromium
 */
const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {begin, browse, messages, open, originalPage, read, untranslated, shown} = require('./visits-form.cjs');

const layout = read('alpha', 'layout');
const questions = read('alpha', 'form').pages[0].items;
const words = messages('alpha', 'en');
const PARTNER = 'How would you describe your relationship with your partner?', PARENTS = "What was your parents' relationship like?";
const REFUSAL = 'Prenatal education (refusal or quit) (CA)', SERVICES = 'Prenatal education services';

/** The texts that one record shows, with the conditions worked out by the evaluator of CARLOS. */
function texts(form, language = words) {
    const out = [];
    const visit = node => {
        if (typeof node === 'string') return out.push(node);
        if (node.when && form.model.value(node.when, {}) !== true) return;
        if (node.kind === 'text') out.push(typeof node.text === 'string' ? node.text : language[node.text.text]);
        else (node.items ?? []).forEach(visit);
    };
    layout.pages[0].items.forEach(visit);
    return out;
}
const count = (list, text) => list.filter(entry => entry === text).length;

describe('COR-66', () => {
    const captions = list => [PARTNER, PARENTS, REFUSAL, SERVICES].map(text => count(list, text));
    const SAVED = {coupleRelationship: 'FAKE answer about the partner', abuse: 'FAKE answer', prenatalEdu: 'true'};

    it('a new visit asks once about the partner and once about the parents, and offers the service', async () => {
        const list = texts(await begin('alpha'));
        assert.deepEqual(captions(list), [1, 1, 1, 1]);
        assert.equal(list.indexOf(PARENTS) + 1, list.indexOf('Did your father ever scare or hurt your mother?'), 'it opens the section on abuse');
        assert.ok(list.indexOf(PARTNER) < list.indexOf(PARENTS));
        assert.equal(list.indexOf(SERVICES) > list.indexOf('FOLLOW-UP PLAN'), true);
    });

    for (const [name, record, edits] of [
        ['a visit of the earlier program', {firstRelease: null}, []], ['a visit of an earlier release', {firstRelease: '2.9.9'}, []], ['an earlier visit that is edited now', {firstRelease: null}, ['abuse']]
    ]) it(name + ' keeps both captions that it was answered under', async () => {
        const form = await open('alpha', {saved: SAVED, record});
        for (const key of edits) await form.type(key, 'FAKE more');
        assert.deepEqual(captions(texts(form)), [2, 0, 2, 0]);
        assert.deepEqual(Object.keys(SAVED).map(key => form.text(key)), Object.entries(SAVED).map(([key, text]) => edits.includes(key) ? 'FAKE more' : text), 'with its answers');
    });

    it('a visit that began with this release keeps the new ones', async () => {
        const {release} = JSON.parse(JSON.stringify(layout).match(/\{"record":"savedBefore"[^}]*\}/)[0]);
        assert.deepEqual(captions(texts(await open('alpha', {saved: SAVED, record: {firstRelease: release}}))), [1, 1, 1, 1]);
        assert.equal(release, read('alpha', 'form').release ?? release);
    });

    it('the other languages ask about the parents and name the service, Portuguese in English because nobody translated the corrected words', async () => {
        const form = await begin('alpha');
        for (const [language, parents, services] of [['fr', 'Comment était la relation entre vos parents?', 'Services d’éducation prénatale'], ['es', '¿Como es la relacion entre sus padres?', 'Servicios de educacion prenatal'],
            ['pt-BR', PARENTS, SERVICES]]) {
            const list = texts(form, messages('alpha', language));
            assert.ok(count(list, parents) && count(list, services), language);
        }
    });
});

describe('COR-96', () => {
    // [language, about the partner, about the parents, risk, service]; the first and the third are words of the print page of original CARLOS.
    const SPOKEN = [
        ['fr', 'Comment d\u00e9cririez-vous votre relation avec votre partenaire ?', 'Comment \u00e9tait la relation entre vos parents?', '\u00c9ducation pr\u00e9natale (refus ou abandon)', 'Services d\u2019\u00e9ducation pr\u00e9natale'],
        ['es', '\u00bfC\u00f3mo describir\u00eda su relaci\u00f3n con su pareja?', '\u00bfComo es la relacion entre sus padres?', 'Educaci\u00f3n prenatal (rechazo o abandono)', 'Servicios de educacion prenatal'],
        ['pl', 'Jak opisa\u0142aby Pani relacj\u0119 z partnerem?', 'Jaki by\u0142 stosunek twoich rodzic\u00f3w jak?', 'Edukacja prenatalna (odmowa lub rezygnacja)', 'przedporodowy us\u0142ug edukacyjnych']];
    const kept = (form, language, [partner, parents, risk, service]) => texts(form, messages('alpha', language)).filter(text => [partner, parents, risk, service].includes(text));

    for (const [language, partner, parents, risk, service] of SPOKEN) it(`${language}: a new visit asks about the partner first and names the risk, an earlier visit keeps its captions`, async () => {
        const all = [partner, parents, risk, service];
        assert.deepEqual(kept(await begin('alpha'), language, all), [partner, risk, parents, service]);
        for (const firstRelease of [null, '2.9.9']) {
            const form = await open('alpha', {saved: {coupleRelationship: 'FAKE answer', prenatalEdu: 'true'}, record: {firstRelease}});
            assert.deepEqual(kept(form, language, all), [parents, service, parents, service]);
            assert.deepEqual([form.text('coupleRelationship'), form.text('prenatalEdu')], ['FAKE answer', 'true']);
        }
    });

    it('changes nothing in English and Portuguese', async () => {
        for (const language of ['en', 'pt-BR']) {
            const said = messages('alpha', language), old = [said['formAlpha.msgRelationship'], said['formAlpha.formPrenatalEducation']];
            for (const form of [await begin('alpha'), await open('alpha', {saved: {}, record: {firstRelease: null}})]) {
                assert.deepEqual(texts(form, said).filter(text => old.includes(text)).slice(0, 2), old, language);
            }
        }
    });
});

describe('page', () => {
    it('has the words and the boxes of both editions in their order', () => {
        const made = shown(layout.pages[0].items, Object.fromEntries(Object.entries(words).map(([key, text]) => [key, /\.(corrected|printed)$/.test(key) ? '' : text])));
        for (const edition of ['oscar', 'carlos']) {
            const original = originalPage('formalpha.jsp', edition);
            assert.deepEqual(made.names, original.names);
            assert.equal(made.words, original.words, edition);
        }
    });

    it('is there in five languages', () => assert.deepEqual(untranslated('alpha', 0, 'formalpha.jsp', 'oscar'), {en: [], fr: [], es: [], pl: [], 'pt-BR': []}));

    it('gives each box a name of its own', () => {
        const names = questions.map(({text}) => text);
        assert.equal(new Set(names).size, 42, names.join(', '));
        assert.equal(questions.find(({id}) => id === 'prenatalEdu').text, 'Follow-up plan: prenatal education', 'a name that is right for both captions');
    });

    it('asks the two questions of the original before saving', () => {
        const {save, saveExit} = read('alpha', 'behaviour').lifecycle.confirmSave;
        assert.deepEqual([words[save.text], words[saveExit.text]], ['Are you sure you want to save this form?', 'Are you sure you wish to save and close this window?']);
    });
});

it('a new visit starts empty, and nothing clears another answer', async () => {
    const form = await begin('alpha');
    assert.deepEqual(questions.filter(({id}) => form.text(id) !== null), []);
    const boxes = questions.filter(({type}) => type === 'boolean').map(({id}) => id);
    for (const box of boxes) await form.type(box, 'true');
    assert.deepEqual(boxes.filter(box => !form.isYes(box)), []);
    assert.deepEqual(form.findings(['save'], 'save'), []);
});

describe('in the browser', {skip: !process.env.FORM_BROWSER}, () => {
    for (const [name, options, languages, wanted] of [
        ['new visit', {}, 'en-CA', [PARENTS, SERVICES]], ['earlier visit', {saved: {abuse: 'FAKE'}, record: {firstRelease: null}}, 'en-CA', [PARTNER, REFUSAL]]
    ]) it(name, async () => {
        const {page, faults, close} = await browse('alpha', options);
        try {
            for (const item of ['abuse', 'prenatalEdu']) {
                const row = page.locator(`#native-form tr:has([data-item="${item}"])`).last();
                assert.ok((await row.innerText()).includes(wanted[item === 'abuse' ? 0 : 1]), item);
            }
            if (process.env.FORM_BROWSER !== '1') await page.screenshot({path: `${process.env.FORM_BROWSER}-alpha-${options.saved ? 'old' : 'new'}.png`, fullPage: true});
            assert.deepEqual(faults, []);
        } finally {
            await close();
        }
    });
});
