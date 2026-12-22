/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/** What both growth charts share: double clicks of the boxes, the choice of the chart, colours, and the checks before saving and printing. */
process.env.TZ = 'America/Toronto'; // The pages count days with the clock of the browser, which changes twice a year.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {LOCAL, original, read, seen, use} = require('./pressed-form.cjs');

const EDITIONS = [['CARLOS', 0], ['OSCAR 19', 1]];
const BORN = '2017-02-03';
const slashes = date => date.replaceAll('-', '/');
const plus = (date, days) => new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);

/** @param form {id, file, rows, lengths: columns with feet and inches, chart: selections by button, coloured: number of coloured tables, checked: {column: severity}, papers: {chart: {file: name of its print file, size: rows of one selection, count: of selections, below: lines that the original paper did not have}}} */
function growth({id, file, rows, lengths, selections, coloured, checked, papers}) {
    const fresh = options => use(id, {...options, facts: {'patient.birthDate': BORN, ...options?.facts}});

    describe(id + ': the page', () => {
        it('starts with the name of the patient as both pages wrote it, and with nothing else', async () => {
            const form = await fresh({facts: {'patient.firstName': 'FAKE-FIRST', 'patient.lastName': 'FAKE-LAST'}});
            const filled = read(id, 'form').pages.flatMap(({items}) => items).filter(({id: key}) => form.text(key) !== null).map(({id: key}) => [key, form.text(key)]);
            assert.deepEqual(filled, [['patientName', 'FAKE-FIRST FAKE-LAST']]);
            assert.equal((await use(id, {saved: {patientName: 'FAKE OLD NAME'}})).text('patientName'), 'FAKE OLD NAME');
        });
        it('asks the two questions of both pages before saving', () => {
            const {confirmSave} = read(id, 'behaviour').lifecycle;
            const {messages} = read(id, 'locale/en');
            assert.deepEqual(Object.keys(confirmSave).sort(), ['save', 'saveExit']);
            for (const [, root] of EDITIONS) for (const [submission, call] of [['save', 'onSave'], ['saveExit', 'onSaveExit']]) {
                const page = original(file, [call], {submit: ''}, {root, globals: 'var temp = "", checkAllDates = () => true, reset = () => {};'});
                page.call(call);
                assert.deepEqual(page.said, [['confirm', messages[confirmSave[submission].text]]]);
            }
        });
        it('checks the numbers of every row, each in its own box', () => {
            const {checks} = read(id, 'behaviour');
            const expected = Object.entries(checked).flatMap(([column, severity]) => Array.from({length: rows}, (_, index) => [`${column}_${index + 1}`, severity]));
            assert.deepEqual(checks.map(({items, severity}) => [...items, severity]).sort(), expected.sort());
            for (const {items: [key], valid, on, scope} of checks) {
                assert.deepEqual(new Set([...JSON.stringify(valid).matchAll(/"item": ?"(\w+)"/g)].map(([, name]) => name)), new Set([key]));
                assert.deepEqual([on, scope], [['save', 'print'], 'edited']);
                // The rule of row 7, which the tests of the values use, holds in every row.
                const seventh = key.replace(/\d+$/, '7'), rule = checks.find(({items}) => items[0] === seventh).valid;
                assert.deepEqual(valid, JSON.parse(JSON.stringify(rule).replaceAll(`"${seventh}"`, `"${key}"`)));
            }
        });
    });

    describe(id + ': pounds, feet and inches', () => {
        it('changes pounds as both pages did, after the same question', async () => {
            const form = await fresh();
            for (const [, root] of EDITIONS) for (let tenths = 1; tenths <= 4500; tenths += tenths < 300 ? 1 : 37) {
                const pounds = String(tenths / 10);
                const page = original(file, ['wtEnglish2Metric', 'isNumber'], {weight_3: pounds}, {root});
                page.call('wtEnglish2Metric', 'weight_3');
                await form.type('weight_3', pounds);
                assert.deepEqual(await form.press('weight_3'), page.said);
                assert.equal(form.text('weight_3'), String(page.boxes.weight_3.value));
            }
        });

        it('changes feet and inches as both pages did, after the same question', async () => {
            const form = await fresh();
            const texts = ["4'", "4'2\"", "4'2", "5'11\"", "0'20\"", '20"', '7.5"', "4'2.5\"", "3'0\"", '1"', "1.5'"];
            for (let inches = 0; inches < 80; inches++) texts.push(`${Math.floor(inches / 12)}'${inches % 12}"`, inches + '"');
            for (const column of lengths) for (const [, root] of EDITIONS) for (const text of texts.filter(text => text.length <= 6)) {
                const box = column + '_2';
                const page = original(file, ['htEnglish2Metric'], {[box]: text}, {root});
                page.call('htEnglish2Metric', box);
                await form.type(box, text);
                assert.deepEqual(await form.press(box), page.said, text);
                assert.equal(form.text(box), String(page.boxes[box].value), text);
            }
        });

        it('writes the longest result that fits into the box, and names a longer one instead of writing it', async () => {
            const form = await fresh(), box = lengths[0] + '_1';
            for (const [, root] of EDITIONS) for (const [item, name, text, fits] of [['weight_1', 'wtEnglish2Metric', '22045', true], ['weight_1', 'wtEnglish2Metric', '22047', false], ['weight_1', 'wtEnglish2Metric', '999999', false],
                [box, 'htEnglish2Metric', "328'", true], [box, 'htEnglish2Metric', "329'", false], [box, 'htEnglish2Metric', '3938"', false], [box, 'htEnglish2Metric', '3937"', true]]) {
                const page = original(file, [name, 'isNumber'], {[item]: text}, {root});
                page.call(name, item);
                const result = String(page.boxes[item].value);
                assert.equal(result.length <= 6, fits, result);
                await form.type(item, text);
                assert.deepEqual(await form.press(item), fits ? page.said : [...page.said, ['alert', `The result ${result} does not fit into this box. Check the values of this row. Nothing was changed.`]]);
                assert.equal(form.text(item), fits ? result : text);
            }
        });

        it('changes nothing when the clinician says no', async () => {
            const form = await fresh();
            await form.fill({weight_1: '20', [lengths[0] + '_1']: '20"'});
            assert.equal((await form.press('weight_1', false))[0][0], 'confirm');
            assert.equal((await form.press(lengths[0] + '_1', false))[0][0], 'confirm');
            assert.deepEqual([form.text('weight_1'), form.text(lengths[0] + '_1')], ['20', '20"']);
        });

        it('leaves metric and unreadable values alone, where the page wrote NaN or 0', async () => {
            const box = lengths[0] + '_1';
            const form = await fresh();
            for (const text of ['50.5', '', 'abc', "'5", '"5']) {
                await form.type(box, text);
                const said = await form.press(box);
                if (!/['"]/.test(text)) assert.deepEqual(said, []);
                else assert.equal(said[0][0], 'alert');
                assert.equal(form.text(box) ?? '', text);
            }
            for (const text of ["a'2\"", "4'b\"", "4'2''", '2x"']) {
                const page = original(file, ['htEnglish2Metric'], {[box]: text});
                page.call('htEnglish2Metric', box);
                assert.equal(String(page.boxes[box].value), 'NaN');
                await form.type(box, text);
                assert.deepEqual(await form.press(box), [['alert', `Invalid ${text}. Type feet and inches as 4'2", 4' or 20". Nothing was changed.`]]);
                assert.equal(form.text(box), text);
            }
            // Both pages read past a sign and a blank, and changed -4'2" to -116.8 (G37).
            for (const text of ["-4'", "4 '", "x'", "4' 2\"", "-4'2\"", "4'+2\"", "5'-6\"", '20" ', "5'6\"1", "4'2.5.1"]) {
                await form.type(box, text);
                assert.deepEqual(await form.press(box), [['alert', `Invalid ${text}. Type feet and inches as 4'2", 4' or 20". Nothing was changed.`]]);
                assert.equal(form.text(box), text);
            }
            for (const text of ['-5', '+5', ' 20', '2 0', '1.2.3']) {
                await form.type('weight_1', text);
                assert.deepEqual(await form.press('weight_1'), [['alert', `Invalid ${text}. Nothing was changed.`]]);
                assert.equal(form.text('weight_1'), text);
            }
            await form.type('weight_1', '');
            const page = original(file, ['wtEnglish2Metric', 'isNumber'], {weight_1: ''});
            page.call('wtEnglish2Metric', 'weight_1');
            assert.equal(page.boxes.weight_1.value, 0);
            assert.deepEqual(await form.press('weight_1'), []);
            assert.equal(form.text('weight_1') ?? '', '');
            await form.type('weight_1', '12 kg');
            assert.deepEqual(await form.press('weight_1'), [['alert', 'Invalid 12 kg. Nothing was changed.']]);
            assert.equal(form.text('weight_1'), '12 kg');
        });
    });

    describe(id + ': double clicks', () => {
        it('are on every row, by mouse and with Alt+Enter, each with its own row', () => {
            const {events, commands} = read(id, 'behaviour');
            const at = kind => events.filter(({on}) => on === kind);
            const clicked = new Map(at('doubleClick').flatMap(({items, command}) => items.map(item => [item, command])));
            const columns = ['age', 'weight', ...lengths, ...id === 'growth-charts' ? ['bmi'] : []];
            assert.deepEqual([...clicked.keys()].sort(), columns.flatMap(column => Array.from({length: rows}, (_, index) => `${column}_${index + 1}`)).sort());
            for (const [item, {name, with: given}] of clicked) {
                assert.ok(commands[name]);
                assert.equal(given.box, item);
                for (const other of Object.values(given)) assert.equal(other.split('_')[1], item.split('_')[1]);
            }
            const pressed = events.filter(({on, keys, key}) => on !== 'doubleClick' && JSON.stringify([keys, key, on]).includes('Alt+Enter')).flatMap(({items, command}) => items.map(item => [item, command]));
            assert.deepEqual(new Map(pressed), clicked);
        });
    });

    describe(id + ': the chart of a patient without F or M (Q-28)', () => {
        it('takes the chart of the patient without a question', async () => {
            for (const sex of ['F', 'M']) {
                const form = await fresh({facts: {'patient.sex': sex}});
                for (const [command, selection] of Object.entries(selections)) assert.deepEqual(await form.push(command), [], command + ' ' + selection);
                assert.deepEqual(form.printed, Object.values(selections));
            }
        });
        it('asks for the chart before the print, and prints nothing without an answer', async () => {
            for (const sex of [null, 'T', 'O', 'U', 'f']) {
                const form = await fresh({facts: {'patient.sex': sex}});
                for (const [command, selection] of Object.entries(selections)) for (const [reply, printed] of [['Girls’ chart', [selection + 'Girls']], ['Boys’ chart', [selection + 'Boys']], [undefined, []]]) {
                    form.printed.length = 0;
                    assert.deepEqual(await form.push(command, reply), [['choose', 'The sex of the patient is not recorded as F or M. Which growth chart do you want to print?', ['Girls’ chart', 'Boys’ chart']]]);
                    assert.deepEqual(form.printed, printed);
                }
            }
        });
        it('has a sheet for every selection, with the choice on it', () => {
            const {print} = read(id, 'reports').reports;
            for (const selection of Object.values(selections)) for (const [name, one, other] of [['Girls', 'girl', 'M'], ['Boys', 'boy', 'F']]) {
                const {sheets, when} = print.selections[selection + name];
                assert.equal(sheets.length, 1);
                assert.ok(sheets[0].startsWith(one + '-'));
                assert.deepEqual(when, {not: [{in: [{fact: 'patient.sex'}, ['F', 'M']]}]});
                const sheet = print.sheets.find(({id: key}) => key === sheets[0]);
                assert.deepEqual(sheet.when, {not: [{eq: [{fact: 'patient.sex'}, other]}]});
                const {text, when: shown} = sheet.marks.find(({kind}) => kind === 'caption');
                assert.equal(text, `Sex not recorded as F or M: ${name.toLowerCase()}’ chart used for this print`);
                assert.deepEqual(shown, when);
            }
        });
        it('has the pink or the blue of its chart, and neither before one is chosen', async () => {
            const tables = [];
            const walk = nodes => { for (const node of nodes ?? []) if (typeof node === 'object') { if (node.styleWhen) tables.push(node); walk(node.items); } };
            const {pages, styles} = read(id, 'layout');
            pages.forEach(page => walk(page.items));
            assert.equal(tables.length, coloured);
            const colour = name => styles.find(({select}) => select === '.' + name).set['background-color'];
            for (const [sex, expected] of [['F', '#ffccff'], ['M', '#99ccff'], [null, '#dddddd'], ['T', '#dddddd']]) {
                const form = await fresh({facts: {'patient.sex': sex}});
                for (const {classes, styleWhen} of tables) {
                    const names = [...classes, ...styleWhen.filter(({when}) => form.model.holds(when, {})).flatMap(entry => entry.classes)].filter(name => styles.some(({select}) => select === '.' + name));
                    // The last of these rules wins.
                    assert.equal(names.map(name => [styles.findIndex(({select}) => select === '.' + name), colour(name)]).sort(([one], [two]) => one - two).at(-1)[1], expected);
                }
            }
        });
    });

    describe(id + ': the rows on the sheets', () => {
        /*
         * formGrowth0_36Print.jsp and formGrowthChartPrint.jsp change the chosen rows with the first lines, one for one. So the first lines have the chosen rows,
         * the lines of the chosen rows have the first ones, and every other line has the row of its own number.
         */
        const swapped = (line, size, number) => line <= size ? line + (number - 1) * size : line > (number - 1) * size && line <= number * size ? line - (number - 1) * size : line;
        const {print} = read(id, 'reports').reports;
        for (const [, root] of EDITIONS) it(`stand on the lines of the original print file ${root ? 'of OSCAR 19' : 'of CARLOS'}, the chosen ones first and complete`, () => {
            let sheets = 0;
            for (const sex of ['girl', 'boy']) for (const [chart, {file: name, size, count, below = []}] of Object.entries(papers)) {
                const text = fs.readFileSync(path.join(LOCAL.originalPages[root], root ? '../../resources' : '../../../../resources', 'oscar/form/prop', name(sex === 'girl' ? 'Girl' : 'Boy') + '.txt'), 'utf8');
                const places = [...text.matchAll(/^([A-Za-z]+)_(\d+)\s*:\s*(left|center)\s*,\s*(\d+)\s*,\s*(\d+)/gm)].map(([, column, line, , x, y]) => ({column, line: +line, x: +x, y: +y}));
                assert.ok(places.length >= size * 4, name);
                const heads = [...text.matchAll(/^(\w+)\s*:\s*(?:left|center)\s*,\s*(\d+)\s*,\s*(\d+)/gm)].map(([, item, x, y]) => [item, +x, +y]).filter(([item]) => !/_\d+$/.test(item) && !item.startsWith('__'));
                assert.ok(heads.length >= 2, name);
                for (let number = 1; number <= count; number++) {
                    const sheet = print.sheets.find(({id: own}) => own === `${sex}-${chart}-${number}`), at = sheet.id;
                    const marks = sheet.marks.filter(({value}) => /_\d+$/.test(value?.item));
                    for (const [item, x, y] of heads) {
                        const mark = sheet.marks.find(({value}) => item === 'dateOfBirth' ? JSON.stringify(value ?? null).includes('patient.birthDate') : value?.item === item);
                        assert.ok(mark && Math.abs(mark.x - x) <= 6 && Math.abs(mark.y - y) <= 9, `${at}: ${item} at ${mark?.x}, ${mark?.y} instead of ${x}, ${y}`);
                    }
                    // The mark of a place: its line, and the column whose left edge or middle is nearest to the one of the print file.
                    const found = new Map(marks.map(mark => [mark.value.item, mark]));
                    assert.equal(found.size, marks.length, at + ': no row twice');
                    const wanted = places.map(({column, line}) => `${column}_${swapped(line, size, number)}`), columns = [...new Set(places.map(({column}) => column))];
                    const added = below.flatMap(line => columns.map(column => `${column}_${swapped(line, size, number)}`));
                    assert.deepEqual([...found.keys()].sort(), [...wanted, ...added].sort(), at);
                    for (const [place, {column, line, x, y}] of places.entries()) {
                        const mark = found.get(wanted[place]), left = mark.align === 'center' ? mark.x - mark.width / 2 : mark.x;
                        assert.ok(Math.abs(mark.y - y) <= 9 && Math.abs(left - x) <= 5, `${at}: ${column} of line ${line} at ${left}, ${mark.y} instead of ${x}, ${y}`);
                    }
                    const lines = [...new Set([...places.map(({line}) => line), ...below])].sort((one, two) => one - two);
                    const order = lines.map(line => found.get(`date_${swapped(line, size, number)}`).y);
                    assert.deepEqual(order, order.toSorted((one, two) => one - two), at + ': from top to bottom');
                    for (let row = (number - 1) * size + 1; row <= number * size; row++) for (const column of columns) assert.ok(found.has(`${column}_${row}`), `${at}: ${column}_${row}`);
                    sheets++;
                }
            }
            assert.equal(sheets, print.sheets.length);
        });
    });

    describe(id + ': a date of birth in the chart that is no whole date (G46)', () => {
        const parts = (year, month, day) => ({'patient.birthDate': null, 'patient.birthYear': year, 'patient.birthMonth': month, 'patient.birthDay': day});
        it('is shown on the page as the chart has it, and nothing is counted from it', async () => {
            for (const [born, told] of [[parts('2020', '00', '15'), ' (year 2020, month 00, day 15)'], [parts('2020', '02', '31'), ' (year 2020, month 02, day 31)'], [parts('2020', null, null), ' (year 2020)'], [parts(null, null, null), '']]) {
                const form = await fresh({facts: born});
                await form.type('date_3', '2021/01/01');
                assert.deepEqual(await form.press('age_3'), [['alert', `The chart has no complete date of birth${told}. The age was not calculated. Correct the date of birth in the chart.`]]);
                assert.equal(form.text('age_3'), null);
            }
        });
        it('stands on every sheet and on the additional page with a question mark for a part that is missing', async () => {
            const {print} = read(id, 'reports').reports;
            const values = [...print.sheets.map(({id: sheet, marks}) => {
                const found = marks.filter(({value}) => JSON.stringify(value ?? null).includes('patient.birth'));
                assert.equal(found.length, 1, sheet);
                return found[0].value;
            }), print.continuation.header.find(({label}) => label === 'Date of birth').value];
            for (const [born, expected] of [[{'patient.birthDate': '2020-01-15'}, '2020/01/15'], [parts('2020', '00', '15'), '2020/00/15'], [parts('2020', null, '15'), '2020/?/15'], [parts(null, null, null), null]]) {
                const {model} = await fresh({facts: born});
                for (const value of values) assert.equal(model.value(value, {}), expected);
            }
        });
        it('leaves the additional page the name of the form, or the one of the chart when the form has none', async () => {
            const {value} = read(id, 'reports').reports.print.continuation.header.find(({label}) => label === 'Patient');
            const facts = {'patient.firstName': 'FAKE-FIRST', 'patient.lastName': 'FAKE-LAST'};
            assert.equal((await use(id, {facts, saved: {patientName: 'FAKE OLD NAME'}})).model.value(value, {}), 'FAKE OLD NAME');
            assert.equal((await use(id, {facts, saved: {recordNo: '1'}})).model.value(value, {}), 'FAKE-LAST, FAKE-FIRST');
        });
    });

    describe(id + ': in the browser', {skip: !process.env.FORM_BROWSER}, () => {
        const facts = {'patient.birthDate': BORN, 'patient.sex': null};
        it('answers double clicks and Alt+Enter, and changes nothing when the answer is no', () => seen(id, {facts}, async ({page, field, answer}) => {
            await field('weight_2').fill('10');
            await field('weight_2').dblclick();
            await answer(/change 10 pounds to/, 'Cancel');
            assert.equal(await field('weight_2').inputValue(), '10');
            await field('weight_2').press('Alt+Enter');
            await answer(/change 10 pounds to/, 'Continue');
            await page.waitForFunction(() => document.querySelector('[data-item="weight_2"]').value !== '10');
            assert.equal(await field('weight_2').inputValue(), '4.5');
            const [length] = lengths;
            await field(length + '_2').fill('2\'6"');
            await field(length + '_2').dblclick();
            await answer(/to /, 'Continue');
            await page.waitForFunction(name => /^76/.test(document.querySelector(`[data-item="${name}"]`).value), length + '_2');
        }));
        it('asks which chart to print when the chart has neither F nor M, and prints nothing before the answer', () => seen(id, {facts, saved: {patientName: 'FAKE'}}, async ({page, dialog, sent}) => {
            const [[command]] = Object.entries(selections);
            const find = node => node?.command === command || node?.command?.name === command ? node.label : Object.values(node && typeof node === 'object' ? node : {}).map(find).find(Boolean);
            const words = find(read(id, 'layout')), label = words.text ? read(id, 'locale/en').messages[words.text] : words;
            await page.locator('#native-form').getByRole('button', {name: label}).first().click();
            await dialog().getByText('The sex of the patient is not recorded as F or M.').waitFor();
            assert.equal(sent('print|report'), 0);
            assert.deepEqual((await dialog().getByRole('radio').count()) || (await dialog().getByRole('option').count()) || (await dialog().getByRole('button', {name: /chart/}).count()), 2);
        }));
    });
}

module.exports = {BORN, EDITIONS, growth, plus, slashes};
