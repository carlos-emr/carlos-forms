/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
// Runs inside the page that shows the previous renderer. It returns the rendered tree with, for every element,
// the declarations that really win the cascade there. Rules, variables and host class names are gone after this step.
/* exported collectSheet */
function collectSheet({roots, ignore, states}) {
    const MARK = '\u0000';
    // --- specificity ---
    const split = (text, separator) => {
        const parts = []; let depth = 0, quote = '', from = 0;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (quote) { if (c === quote) quote = ''; continue; }
            if (c === '"' || c === "'") quote = c;
            else if (c === '(' || c === '[') depth++;
            else if (c === ')' || c === ']') depth--;
            else if (c === separator && !depth) { parts.push(text.slice(from, i)); from = i + 1; }
        }
        parts.push(text.slice(from));
        return parts.map(part => part.trim()).filter(Boolean);
    };
    const add = (a, b) => a.map((n, i) => n + b[i]);
    const more = (a, b) => (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) > 0 ? a : b;
    const specificity = text => {
        let total = [0, 0, 0], i = 0;
        const ident = () => { const m = /^[\w-]+/.exec(text.slice(i)); i += m[0].length; return m[0]; };
        const argument = () => {
            let depth = 0; const start = i + 1;
            for (;; i++) { if (text[i] === '(') depth++; else if (text[i] === ')' && !--depth) break; }
            return text.slice(start, i++);
        };
        while (i < text.length) {
            const c = text[i];
            if (c === '#') { i++; ident(); total[0]++; }
            else if (c === '.') { i++; ident(); total[1]++; }
            else if (c === '[') { while (text[i] !== ']') i++; i++; total[1]++; }
            else if (c === ':') {
                if (text[i + 1] === ':') { i += 2; ident(); total[2]++; if (text[i] === '(') argument(); continue; }
                i++;
                const name = ident();
                const inner = text[i] === '(' ? argument() : null;
                if (name === 'where') continue;
                if (['is', 'not', 'has'].includes(name)) total = add(total, split(inner, ',').map(specificity).reduce(more, [0, 0, 0]));
                else total[1]++;
            } else if (/[\w]/.test(c)) { ident(); total[2]++; }
            else i++;
        }
        return total;
    };
    // --- rules ---
    const rules = [];
    let order = 0;
    const declarations = css => split(css.replace(/\/\*[\s\S]*?\*\//g, ''), ';').map(text => {
        const colon = text.indexOf(':');
        let value = text.slice(colon + 1).trim();
        const important = /!\s*important$/.test(value);
        if (important) value = value.replace(/\s*!\s*important$/, '');
        return {prop: text.slice(0, colon).trim().toLowerCase(), value, important};
    });
    const walk = (list, parent) => {
        for (const rule of list) {
            if (rule instanceof CSSMediaRule) { if (matchMedia(rule.conditionText).matches) walk(rule.cssRules, parent); continue; }
            if (rule instanceof CSSSupportsRule) { if (CSS.supports(rule.conditionText)) walk(rule.cssRules, parent); continue; }
            if (typeof CSSNestedDeclarations !== 'undefined' && rule instanceof CSSNestedDeclarations) {
                for (const selector of split(parent, ',')) push(selector, rule.style); order++; continue;
            }
            if (!(rule instanceof CSSStyleRule)) continue;
            const text = parent ? split(rule.selectorText, ',').map(part =>
                part.includes('&') ? part.replaceAll('&', ':is(' + parent + ')') : ':is(' + parent + ') ' + part).join(', ') : rule.selectorText;
            for (const selector of split(text, ',')) push(selector, rule.style);
            order++;
            if (rule.cssRules?.length) walk(rule.cssRules, text);
        }
    };
    const push = (selector, style) => {
        if (style.length) rules.push({selector, weight: specificity(selector), order, set: declarations(style.cssText)});
    };
    for (const sheet of document.styleSheets) walk(sheet.cssRules, '');
    rules.sort((a, b) => a.weight[0] - b.weight[0] || a.weight[1] - b.weight[1] || a.weight[2] - b.weight[2] || a.order - b.order);
    // --- cascade ---
    const scratch = document.createElement('i').style;
    const cache = new Map();
    const expand = (prop, value) => {
        const key = prop + MARK + value;
        if (!cache.has(key)) {
            scratch.cssText = prop + ':' + value;
            cache.set(key, prop === 'all' ? [['all', value]] : Array.from(scratch, name => [name, scratch.getPropertyValue(name)]));
        }
        return cache.get(key);
    };
    const resolve = (value, computed) => {
        for (let guard = 0; value.includes('var(') && guard < 20; guard++) {
            const start = value.lastIndexOf('var(');
            let depth = 0, end = start + 3;
            for (; end < value.length; end++) { if (value[end] === '(') depth++; else if (value[end] === ')' && !--depth) break; }
            const [name, ...fallback] = split(value.slice(start + 4, end), ',');
            const found = computed.getPropertyValue(name).trim();
            value = value.slice(0, start) + (found || fallback.join(',')) + value.slice(end + 1);
        }
        return value;
    };
    const gaps = new Map();
    const matched = new Map();
    const collectRules = (scope, variant) => {
        const result = new Map();
        for (const rule of rules) {
            const selector = variant ? variant(rule.selector) : rule.selector;
            if (selector.includes('::')) {
                if (!variant) {
                    const plain = selector.replace(/::[\w-]+(\([^)]*\))?/g, '');
                    let count = 0;
                    try { count = [...document.querySelectorAll(plain)].filter(el => scope.has(el)).length; } catch { /* not an element rule */ }
                    if (count && !/^(\*|:root)?$/.test(plain.trim())) gaps.set(rule.selector, count);
                }
                continue;
            }
            let found;
            try { found = document.querySelectorAll(selector); } catch { continue; }
            for (const el of found) if (scope.has(el)) { if (!result.has(el)) result.set(el, []); result.get(el).push(rule); }
        }
        return result;
    };
    const cascade = (el, list) => {
        const computed = getComputedStyle(el);
        const normal = {}, urgent = {};
        const apply = ({prop, value, important}) => {
            if (prop.startsWith('--')) return;
            const target = important ? urgent : normal;
            for (const [name, text] of expand(prop, resolve(value, computed))) {
                if (name === 'all') { for (const key of Object.keys(target)) delete target[key]; if (text === 'unset') target.all = 'unset'; }
                else if (text === 'revert') delete target[name];
                else if (text) target[name] = text;
            }
        };
        for (const rule of list ?? []) rule.set.forEach(apply);
        for (const {prop, value, important} of declarations(el.style.cssText)) apply({prop, value, important});
        return {...normal, ...urgent};
    };
    // --- a copy without author styles tells which declarations change nothing ---
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:absolute;left:-9999px;width:1280px;height:960px';
    document.body.append(frame);
    const bare = frame.contentDocument;
    bare.open(); bare.write('<!doctype html><body></body>'); bare.close();
    const INHERITED = new Set(('border-collapse border-spacing caption-side color cursor direction empty-cells font-family font-size font-style ' +
        'font-variant font-weight font-stretch font-feature-settings font-kerning line-height list-style-image list-style-position list-style-type quotes ' +
        'text-align text-indent text-transform visibility white-space white-space-collapse text-wrap-mode word-spacing letter-spacing word-break overflow-wrap ' +
        '-webkit-text-fill-color text-align-last text-wrap-style').split(' '));
    const kept = new Set(('width height colspan rowspan cellpadding cellspacing border align valign nowrap start scope size rows cols title placeholder ' +
        'tabindex span type color face bgcolor maxlength for role aria-label aria-hidden aria-current list readonly wrap').split(' '));

    // A browser gives some elements a value of their own (every table its cell spacing, every button its font): those do not take it from above.
    const heirs = new Map();
    const inherits = (el, prop, value) => {
        const key = [el.localName, el.getAttribute('type'), prop, value].join(MARK);
        if (!heirs.has(key)) {
            const above = bare.createElement('div'), below = bare.createElement(el.localName);
            if (el.hasAttribute('type')) below.setAttribute('type', el.getAttribute('type'));
            above.style.setProperty(prop, value);
            above.append(below);
            bare.body.append(above);
            heirs.set(key, frame.contentWindow.getComputedStyle(below).getPropertyValue(prop) === value);
            above.remove();
        }
        return heirs.get(key);
    };

    const styles = [], index = new Map();
    const intern = value => {
        const key = JSON.stringify(value);
        if (!index.has(key)) { index.set(key, styles.length); styles.push(value); }
        return index.get(key);
    };
    const out = [];
    for (const selector of roots) for (const root of document.querySelectorAll(selector)) {
        const scope = new Set([root, ...root.querySelectorAll('*')].filter(el => !ignore || !el.closest(ignore)));
        const base = collectRules(scope);
        const changed = states.map(({name, from, to}) => [name, collectRules(scope, text => text.replaceAll(from, to))]);
        const twin = root.cloneNode(true);
        const twins = new Map();
        const pair = (a, b) => {
            twins.set(a, b);
            b.removeAttribute('class'); b.removeAttribute('style'); b.removeAttribute('hidden'); b.removeAttribute('id');
            for (let i = 0; i < a.children.length; i++) pair(a.children[i], b.children[i]);
        };
        pair(root, twin);
        bare.body.replaceChildren(bare.adoptNode(twin));
        const plainView = frame.contentWindow;
        const slim = (el, set) => {
            const now = getComputedStyle(el), plain = plainView.getComputedStyle(twins.get(el));
            const above = el === root ? null : getComputedStyle(el.parentElement);
            const result = {};
            // Chromium lists the two sides of border-spacing under names of its own.
            const {'-webkit-border-horizontal-spacing': across, '-webkit-border-vertical-spacing': down, ...rest} = set;
            const spacing = across !== undefined || down !== undefined ? {'border-spacing': across === down ? across : `${across ?? '0'} ${down ?? '0'}`} : {};
            for (const [prop, value] of Object.entries({...rest, ...spacing})) {
                if (prop.startsWith('-webkit-') && prop !== '-webkit-text-fill-color') continue;
                if (/^(transition|animation|scroll|outline)/.test(prop) && el !== root) continue;
                const side = /^border-(top|right|bottom|left)-/.exec(prop);
                if (side && now.getPropertyValue(`border-${side[1]}-width`) === '0px') {
                    if (prop.endsWith('width') && plain.getPropertyValue(prop) !== '0px') result[prop] = '0';
                    continue;
                }
                if (prop === 'box-sizing') {
                    const edges = ['top', 'right', 'bottom', 'left'].some(edge => parseFloat(now.getPropertyValue(`padding-${edge}`)) ||
                        parseFloat(now.getPropertyValue(`border-${edge}-width`)));
                    const sized = Object.keys(set).some(name => /^(min-|max-)?(width|height|inline-size|block-size)$/.test(name)) ||
                        ['width', 'height', 'size', 'cols', 'rows'].some(name => el.hasAttribute(name)) || el === root ||
                        ['table-cell', 'flex', 'grid'].includes(now.display);
                    if (!edges || !sized || now.boxSizing === plain.boxSizing) continue;
                }
                if (INHERITED.has(prop)) {
                    if (above && now.getPropertyValue(prop) === above.getPropertyValue(prop) && inherits(el, prop, now.getPropertyValue(prop))) continue;
                } else if (!/^(width|height|min-|max-|inline-size|block-size|margin|padding|top|left|right|bottom|inset|flex|grid|gap|row-gap|column-gap)/.test(prop) &&
                        now.getPropertyValue(prop) === plain.getPropertyValue(prop)) continue;
                else if (/^(margin|padding)/.test(prop) && !/%|auto|calc/.test(value) && plain.getPropertyValue(prop) === now.getPropertyValue(prop)) continue;
                result[prop] = value;
            }
            return result;
        };
        const visit = node => {
            if (node.nodeType === Node.TEXT_NODE) {
                const item = {text: node.data};
                if (node.__source) item.source = node.__source;
                return item;
            }
            if (node.nodeType !== Node.ELEMENT_NODE || !scope.has(node)) return null;
            const set = cascade(node, base.get(node));
            const style = slim(node, set);
            const states = {};
            for (const [name, list] of changed) {
                const other = cascade(node, list.get(node));
                const delta = {};
                for (const [prop, value] of Object.entries(other)) if (set[prop] !== value) delta[prop] = value;
                if (Object.keys(delta).length) states[name] = delta;
            }
            const attributes = {};
            for (const {name, value} of node.attributes) if (kept.has(name)) attributes[name] = value;
            const item = {tag: node.localName, attributes, style: intern(style)};
            if (Object.keys(states).length) item.states = intern(states);
            if (node.id) item.id = node.id;
            if (node.classList.length) item.classes = [...node.classList];
            if (node.hidden) item.hidden = true;
            if (Object.keys(node.dataset).length) item.data = {...node.dataset};
            if (node.__source) item.source = node.__source;
            // The pages with a program of their own name the question in the id of its control.
            else if (['input', 'select', 'textarea'].includes(node.localName) && node.id.startsWith('item-')) item.source = {kind: 'field', key: node.id.slice(5)};
            if (node.localName === 'select') item.options = Array.from(node.options, option => [option.value, option.text]);
            else if (node.localName === 'datalist') item.options = Array.from(node.options, option => [option.value, option.text]);
            else if (node.localName === 'img') item.src = node.getAttribute('src').slice(0, 200);
            else item.items = Array.from(node.childNodes, visit).filter(Boolean);
            if (node.disabled) item.disabled = true;
            return item;
        };
        const cs = getComputedStyle(root);
        const tree = visit(root);
        tree.computed = Object.fromEntries(['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'color', 'text-align', 'background-color', 'margin-top',
            'margin-right', 'margin-bottom', 'margin-left', 'white-space', 'width', 'display'].map(name => [name, cs.getPropertyValue(name)]));
        out.push(tree);
    }
    const bodyStyle = getComputedStyle(document.body);
    frame.remove();
    return {trees: out, styles, gaps: [...gaps], body: Object.fromEntries(['margin-top', 'margin-left', 'margin-right', 'margin-bottom', 'padding-top', 'padding-left',
        'padding-right', 'background-color', 'font-family', 'font-size', 'line-height', 'color'].map(name => [name, bodyStyle.getPropertyValue(name)]))};
}
