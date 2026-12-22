#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Turns the declarations that really applied to an element into the few readable properties of the v1 layout format."""
import collections
import re

SIDES = ('top', 'right', 'bottom', 'left')
INHERITED = {'color', 'font-family', 'font-size', 'font-style', 'font-weight', 'line-height', 'text-align', 'letter-spacing', 'cursor', 'white-space',
             'text-transform', 'text-indent', 'word-spacing', 'visibility', 'list-style-type'}
UNSET = {**{name: 'inherit' for name in INHERITED}, 'appearance': 'none', 'background-color': 'transparent', 'display': 'inline',
         **{f'padding-{side}': '0' for side in SIDES}, **{f'border-{side}-width': '0' for side in SIDES}, **{f'border-{side}-style': 'none' for side in SIDES}}
# Values that say nothing: the browser's own rules give the same result.
SILENT = {('font-kerning', 'auto'), ('font-feature-settings', 'normal'), ('font-stretch', 'normal'), ('list-style-image', 'initial'),
          ('list-style-position', 'initial'), ('text-decoration-color', 'initial'), ('appearance', 'button'), ('caption-side', 'bottom'), ('pointer-events', 'none')}
LOGICAL = {'inline-start': 'left', 'inline-end': 'right', 'block-start': 'top', 'block-end': 'bottom'}
VALUE = re.compile(r'''^[A-Za-z0-9 #%.,()'"/+*_-]*$''')
FORBIDDEN = re.compile(r'(?i)(url|expression|image|var|env|attr) *\(|javascript|/\*')
RGB = re.compile(r'rgb\((\d+), (\d+), (\d+)\)')
BLACK = {'rgb(0, 0, 0)': 'black', 'rgb(255, 255, 255)': 'white'}


def colour(value):
    value = BLACK.get(value, value)
    return RGB.sub(lambda m: '#' + ''.join(f'{int(part):02x}' for part in m.groups()), value)


def tidy(raw, dropped=None):
    """Physical longhands with plain values; what the format cannot say is counted in dropped."""
    out = {}
    for name, value in raw.items():
        value = str(value).strip()
        for logical, side in LOGICAL.items():
            if name.startswith(('margin-', 'padding-', 'border-')) and logical in name:
                name = name.replace(logical, side)
                if name in out and value == 'unset':
                    name = ''
        if not name or (name, value) in SILENT or name.startswith('-') or name in ('text-size-adjust', 'inline-size', 'block-size', 'user-select'):
            continue
        if value == 'unset':
            if name in UNSET:
                out.setdefault(name, UNSET[name])
            continue
        if value == '-webkit-match-parent':
            continue
        if value == 'initial':
            continue
        value = colour(value)
        if value == '0px':
            value = '0'
        if not VALUE.match(value) or FORBIDDEN.search(value) or len(value) > 200:
            if dropped is not None:
                dropped[name] += 1
            continue
        out[name] = value
    if out.get('appearance') == 'none' and 'background-color' not in out:
        del out['appearance']
    if out.get('text-wrap-mode') == 'nowrap':
        out.pop('text-wrap-mode'), out.pop('white-space-collapse', None)
        out['white-space'] = 'nowrap'
    elif 'white-space-collapse' in out:
        collapse = out.pop('white-space-collapse')
        out['white-space'] = {'preserve': 'pre-wrap', 'collapse': 'normal'}.get(collapse, collapse)
    return out


def shorten(style):
    """Four equal or complete sides become one shorthand, in a stable order that is easy to read."""
    out = dict(style)
    sides = lambda pattern: [pattern.format(side) for side in SIDES]
    for box in ('margin', 'padding'):
        names = sides(box + '-{}')
        if all(name in out for name in names):
            out[box] = box_value([out.pop(name) for name in names])
    every = {part: [out.get(name) for name in sides('border-{}-' + part)] for part in ('width', 'style', 'color')}
    whole = [name for part in ('width', 'style', 'color') for name in sides('border-{}-' + part)]
    if all(value is not None for part in every.values() for value in part) and all(len(set(part)) == 1 for part in every.values()):
        for name in whole:
            del out[name]
        out['border'] = ' '.join(every[part][0] for part in ('width', 'style', 'color'))
    else:
        for side in SIDES:
            names = [f'border-{side}-{part}' for part in ('width', 'style', 'color')]
            if all(name in out for name in names):
                out[f'border-{side}'] = ' '.join(out.pop(name) for name in names)
        for part in ('width', 'style', 'color'):
            names = sides('border-{}-' + part)
            if all(name in out for name in names):
                out['border-' + part] = box_value([out.pop(name) for name in names])
    for side in SIDES:
        if out.get(f'border-{side}-width') == '0' and out.get(f'border-{side}-style', 'none') == 'none' and f'border-{side}-color' not in out:
            out.pop(f'border-{side}-style', None)
            out[f'border-{side}'] = '0'
            del out[f'border-{side}-width']
    if out.get('border-width') == '0':
        out['border'] = '0'
        for part in ('width', 'style', 'color'):
            out.pop('border-' + part, None)
    corners = ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius']
    if all(name in out for name in corners):
        out['border-radius'] = box_value([out.pop(name) for name in corners])
    if 'overflow-x' in out and out.get('overflow-x') == out.get('overflow-y'):
        out['overflow'] = out.pop('overflow-x')
        del out['overflow-y']
    if 'row-gap' in out and out.get('row-gap') == out.get('column-gap'):
        out['gap'] = out.pop('row-gap')
        del out['column-gap']
    if 'text-decoration-line' in out:
        out['text-decoration'] = ' '.join(filter(None, (out.pop('text-decoration-line'), out.pop('text-decoration-color', None))))
    if {'flex-grow', 'flex-shrink', 'flex-basis'} <= out.keys():
        out['flex'] = ' '.join(out.pop('flex-' + part) for part in ('grow', 'shrink', 'basis'))
    for axis in ('column', 'row'):
        if f'grid-{axis}-start' in out:
            start, end = out.pop(f'grid-{axis}-start'), out.pop(f'grid-{axis}-end', 'auto')
            out[f'grid-{axis}'] = start if end == 'auto' else f'{start} / {end}'
    # A shorthand resets its longhands, so it has to come first.
    return dict(sorted(out.items(), key=lambda entry: (entry[0].count('-'), entry[0])))


def box_value(values):
    top, right, bottom, left = values
    if left == right:
        values = values[:3]
        if top == bottom:
            values = values[:2]
            if top == right:
                values = values[:1]
    return ' '.join(values)


class Sheet:
    """Collects the style of every node and writes it as a small set of rules, class names and single inline styles."""

    def __init__(self, dropped):
        self.dropped, self.entries = dropped, []

    def add(self, node, key, screen, paper, states=None, names=()):
        """key is the selector of the element that the engine makes of this node."""
        screen, paper = tidy(screen, self.dropped), tidy(paper)
        both = {name: value for name, value in screen.items() if paper.get(name) == value}
        only = lambda one: {name: value for name, value in one.items() if name not in both}
        parts = {('all', ''): both, ('screen', ''): only(screen), ('print', ''): only(paper)}
        for state, style in (states or {}).items():
            parts[('all', ':' + state)] = tidy(style)
        self.entries.append((node, key, {part: style for part, style in parts.items() if style}, list(names)))

    def rules(self):
        rules = []
        by_key = collections.defaultdict(list)
        for entry in self.entries:
            by_key[entry[1]].append(entry)
        rest = []
        for key in sorted(by_key):
            entries = by_key[key]
            base = {}
            if len(entries) > 1 and key not in ('button', 'actions', 'icon'):
                for part in {part for entry in entries for part in entry[2]}:
                    if part[0] != 'all':
                        continue
                    for name in entries[0][2].get(part, {}):
                        values = collections.Counter(entry[2].get(part, {}).get(name) for entry in entries)
                        value, count = values.most_common(1)[0]
                        if None not in values and (count > 1 or len(values) == 1):
                            base.setdefault(part, {})[name] = value
            for part in sorted(base):
                rules.append(rule(key + part[1], part[0], base[part]))
            for node, _, parts, names in entries:
                left = {part: {name: value for name, value in style.items() if base.get(part, {}).get(name) != value} for part, style in parts.items()}
                rest.append((node, key, {part: style for part, style in left.items() if style}, names))
        groups = collections.OrderedDict()
        for node, key, parts, names in rest:
            if parts:
                signature = (key, tuple((part, tuple(sorted(style.items()))) for part, style in sorted(parts.items())))
                groups.setdefault(signature, []).append((node, parts, names))
        used = set()
        later = []
        for (key, _), members in groups.items():
            node, parts, names = members[0]
            if len(members) == 1 and set(parts) == {('all', '')}:
                node['style'] = shorten(parts[('all', '')])
                continue
            name = self.name(key, parts, [entry[2] for entry in members], used)
            # The rule for every text box counts for more than one class name. A class for some of them has to name the text box too.
            select = key + '.' + name if '[' in key else '.' + name
            for member, _, _ in members:
                member.setdefault('classes', []).append(name)
            for part in sorted(parts):
                (rules if part[0] == 'all' else later).append(rule(select + part[1], part[0], parts[part]))
        return rules + later

    @staticmethod
    def name(key, parts, names, used):
        """A name from the original class names that all members share, else from the most telling property."""
        shared = [name for name in names[0] if all(name in other for other in names)]
        base = '-'.join(shared[:2]) or hint(key, parts)
        base = re.sub(r'[^a-z0-9-]', '', base.lower().replace('_', '-')).strip('-')[:48] or 'part'
        if not base[0].isalpha():
            base = 'c' + base
        name, number = base, 2
        while name in used:
            name, number = f'{base}-{number}', number + 1
        used.add(name)
        return name


def hint(key, parts):
    style = parts.get(('all', '')) or next(iter(parts.values()))
    tag = re.match(r'[a-z0-9]+', key).group(0)
    tag = {'td': 'cell', 'th': 'head', 'tr': 'row', 'input': 'entry', 'select': 'choice', 'textarea': 'note', 'span': 'text', 'p': 'line'}.get(tag, tag)
    for name, word in (('display', None), ('font-weight', 'bold'), ('text-align', None), ('background-color', 'shaded'), ('font-size', 'sized'),
                       ('width', 'wide'), ('vertical-align', None), ('border-bottom-width', 'ruled'), ('padding-left', 'inset')):
        if name in style:
            word = word or style[name]
            return tag + '-' + re.sub(r'[^a-z]+', '-', word.lower()).strip('-')
    return tag


def rule(select, media, style):
    out = {'select': select, 'set': shorten(style)}
    if media != 'all':
        out['media'] = media
    return out
