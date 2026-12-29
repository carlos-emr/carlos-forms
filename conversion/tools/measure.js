/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
// Computed size, font and colour of every control and cell. It runs inside a page and knows no form, so the same function
// measures the previous renderer, the new runtime and an original page. A picture that nobody looks at proves nothing;
// a field of 16 instead of 300 pixels is a line in this list.
const STYLES = ['font-family', 'font-size', 'font-weight', 'font-style', 'text-align', 'color', 'background-color'];

function measure(root, styles) {
    const isShown = node => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden';
    const entry = node => {
        const style = getComputedStyle(node), box = node.getBoundingClientRect();
        return {width: box.width, height: box.height, ...Object.fromEntries(styles.map(name => [name, style.getPropertyValue(name)]))};
    };
    const controls = [...root.querySelectorAll('input,select,textarea')].filter(isShown)
        .map(node => ({name: node.dataset.item || node.dataset.binding || node.name || node.id || '', kind: node.localName + (node.type ? ':' + node.type : ''), ...entry(node)}));
    const cells = [...root.querySelectorAll('td,th')].filter(isShown).map(node => ({name: node.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), ...entry(node)}));
    return {controls, cells};
}

/** Differences in words. Controls are matched by question and place among the controls of that question, cells by their order. */
function compareMeasures(before, after, link = name => name) {
    const problems = [], count = {controls: 0, cells: 0};
    const keyed = (list, named) => {
        const seen = new Map();
        return new Map(list.map(entry => { const name = named(entry.name), n = (seen.get(name) ?? 0) + 1; seen.set(name, n); return [`${name}#${n}`, entry]; }));
    };
    const differs = (a, b) => [...['width', 'height'].filter(name => Math.abs(a[name] - b[name]) > 0.3).map(name => `${name} ${Math.round(a[name] * 10) / 10} -> ${Math.round(b[name] * 10) / 10}`),
        ...STYLES.filter(name => a[name] !== b[name]).map(name => `${name} ${a[name]} -> ${b[name]}`)];
    const [one, two] = [keyed(before.controls.filter(entry => entry.name), link), keyed(after.controls.filter(entry => entry.name), name => name)];
    for (const [key, a] of one) {
        const b = two.get(key);
        const found = b ? differs(a, b) : ['is missing'];
        if (found.length) { count.controls++; problems.push(`${key} (${a.kind}): ${found.join('; ')}`); }
    }
    const extra = [...two.keys()].filter(key => !one.has(key));
    if (extra.length) { count.controls += extra.length; problems.push(`only now: ${extra.slice(0, 6).join(', ')}`); }
    if (before.cells.length !== after.cells.length) { count.cells++; problems.push(`${before.cells.length} cells are now ${after.cells.length}`); }
    else before.cells.forEach((a, index) => {
        const found = differs(a, after.cells[index]);
        if (found.length) { count.cells++; problems.push(`cell ${index} "${a.name}": ${found.join('; ')}`); }
    });
    return {of: [one.size, before.cells.length], ...count, problems};
}
module.exports = {STYLES, measure, compareMeasures};
