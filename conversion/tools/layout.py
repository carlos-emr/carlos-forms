#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Builds form.json and layout.json of one screen layout from what the previous renderer really put on the screen."""
import collections
import itertools
import os
import re

from package import BUNDLE, LANGUAGES, TOKEN, message_key
from style import Sheet, shorten, tidy
from wording import SPACE, text_of

ATTRIBUTES = set('width height colspan rowspan cellpadding cellspacing border align valign nowrap start scope size rows cols title placeholder '
                 'tabindex span type color face bgcolor lang dir noshade clear aria-label aria-hidden role'.split())
TAGS = set('table thead tbody tfoot tr th td colgroup col caption div span p br hr b strong i em small big sup sub u ul ol li dl dt dd label legend '
           'fieldset pre center font h1 h2 h3 h4 h5 h6'.split())
BLOCKS = set('table thead tbody tfoot tr th td caption div p ul ol li dl dt dd legend fieldset pre center h1 h2 h3 h4 h5 h6 hr br'.split())
ROWS = {'table', 'thead', 'tbody', 'tfoot', 'tr', 'colgroup', 'ul', 'ol', 'dl'}
LINK = {'font-family': 'inherit', 'font-size': 'inherit', 'font-weight': 'inherit', 'font-style': 'inherit', 'line-height': 'inherit',
        'text-align': 'inherit', 'white-space': 'inherit', 'cursor': 'pointer', 'color': 'inherit'}
BUILT_IN = {'save': ('save', 'Save'), 'saveExit': ('saveExit', 'Save and exit'), 'exit': ('exit', 'Exit'), 'browserPrint': ('print', 'Print')}
COVERED = {'align': 'text-align', 'nowrap': 'white-space', 'valign': 'vertical-align', 'width': 'width', 'height': 'height', 'bgcolor': 'background-color', 'color': 'color', 'face': 'font-family'}
INHERITED = ('font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'color', 'text-align', 'white-space')
INITIAL = {'font-weight': '400', 'font-style': 'normal', 'line-height': 'normal', 'text-align': 'start', 'white-space': 'normal'}

class Screen:
    def __init__(self, layout, behaviour):
        behaviour.screen = self
        self.layout, self.behaviour, self.id = layout, behaviour, layout.id
        self.fields = layout.form['fields']
        self.questions = layout.questions
        self.dropped = collections.Counter()
        self.sheet = Sheet(self.dropped)
        self.controls, self.placed, self.messages, self.media, self.open = {}, {}, {}, {}, []
        self.page, self.flat = 0, False
        self.merged = self.single_columns()
        self.kept = [number for number in range(1, len(layout.questionnaire['item']) + 1) if number not in behaviour.asides]

    # ---- questions

    def single_columns(self):
        """Controls that were separate questions only because the old format knew neither a radio group on one column nor a repeated control."""
        groups, merged = collections.defaultdict(list), {}
        for key, control in (self.layout.rows or {}).get('controls', {}).items():
            groups[control['column']].append((key, control))
        for column, members in groups.items():
            if len(members) == 1:
                continue
            if all(control.get('code') is not None for _, control in members):
                merged.update({key: (column, str(control['code'])) for key, control in members})
            elif any(control['kind'] == 'RADIO' for _, control in members):
                self.open.append(f'{column}: radio buttons on one column without a code')
            else:
                members.sort(key=lambda member: (member[1]['page'], len(member[0])))
                merged.update({key: (members[0][0], None) for key, _ in members[1:]})
        merged.update({key: (owner, None) for key, owner in self.behaviour.repeated().items()})
        return merged

    def form_json(self):
        pages = []
        for number in self.kept:
            page = self.layout.questionnaire['item'][number - 1]
            items, seen = [], set()
            for item in page.get('item', []):
                key = item['linkId']
                if key in self.merged:
                    column, option = self.merged[key]
                    if option is None:
                        continue
                    if column in seen:
                        continue
                    seen.add(column)
                    members = [(code, name) for name, (owner, code) in self.merged.items() if owner == column]
                    items.append({'id': column, 'type': 'choice', 'text': self.group_text([name for _, name in members]),
                                  'options': [{'code': code, 'display': self.option_text(name)} for code, name in members]})
                    continue
                question = {'id': key, 'type': item['type']}
                if item.get('text'):
                    question['text'] = item['text']
                for name in ('required', 'readOnly', 'maxLength'):
                    if item.get(name):
                        question[name] = item[name]
                if item.get('answerOption'):
                    question['options'] = [{'code': option['valueCoding']['code'], 'display': option['valueCoding'].get('display') or option['valueCoding']['code']}
                                           for option in item['answerOption']]
                items.append(question)
            for extra in self.behaviour.extra_questions(number):
                items.append(extra)
            entry = {'text': page.get('text') or f'Page {number}'}
            if items:
                entry['items'] = items
            pages.append(entry)
        return pages

    def option_text(self, key):
        text = self.questions[key].get('text') or key
        return text.rsplit(': ', 1)[-1][:255]

    def group_text(self, keys):
        texts = [self.questions[key].get('text') or key for key in keys]
        prefix = os.path.commonprefix(texts)
        return (prefix.rsplit(': ', 1)[0] if ': ' in prefix else prefix.rstrip(' :-')) or texts[0].rsplit(':', 1)[0]

    # ---- wording

    def pieces(self, text):
        """Literal text and package messages of one text of the old screen, in order."""
        out, last = [], 0
        for match in TOKEN.finditer(text):
            if text[last:match.start()]:
                out.append(text[last:match.start()])
            last = match.end()
            pointer = match.group(1)
            parts = self.layout.labels.get('messages', {}).get(pointer)
            if parts is None:
                raise KeyError(f'{self.id}: no wording for {pointer}')
            for part in parts:
                if part in BUNDLE['en']:
                    out.append({'text': self.message(part)})
                else:
                    out.append(part)
        if text[last:]:
            out.append(text[last:])
        return out

    def message(self, resource):
        key = message_key([resource])
        self.messages[key] = {language: BUNDLE[language][resource] for language in LANGUAGES}
        return key

    def wording(self, text):
        """One message for a place that takes no node list, such as an accessible name."""
        parts = self.pieces(text)
        if all(isinstance(part, str) for part in parts):
            return SPACE.sub(' ', ''.join(parts)).strip()
        keys = [part['text'] for part in parts if not isinstance(part, str)]
        if len(keys) == 1 and all(not part.strip(' :;') for part in parts if isinstance(part, str)):
            return {'text': keys[0]}
        name = keys[0] + '.' + '-'.join(key.rsplit('.', 1)[-1] for key in keys[1:]) if len(keys) > 1 else keys[0] + '.name'
        words = {language: SPACE.sub(' ', ''.join(part if isinstance(part, str) else self.messages[part['text']][language] for part in parts)).strip() for language in LANGUAGES}
        name = next(entry for entry in itertools.chain([name], (f'{name}{number}' for number in itertools.count(2))) if self.messages.get(entry, words) == words)
        self.messages[name] = words
        return {'text': name}

    def locales(self):
        out = {}
        for key, words in sorted(self.messages.items()):
            for language, text in words.items():
                if language == 'en' or text != words['en']:
                    out.setdefault(language, {})[key] = text
        return out

    # ---- page tree

    def build(self):
        capture = self.layout.capture
        self.first = capture[0]
        geometry = (self.layout.geometry or {}).get('navigation', {})
        mode = geometry.get('mode')
        result = {'sheet': {'look': 'plain'}}
        sheets = [(self.root(page, 'screen'), self.root(page, 'print')) for page in capture]
        self.sheet_style(result, capture, sheets)
        pages, bars = [], []
        for number, (page, (screen, paper)) in enumerate(zip(capture, sheets), 1):
            if number in self.behaviour.asides:
                continue
            self.page = number
            self.styles = (page['screen']['styles'], page['print']['styles'])
            children = list(zip(screen.get('items', []), paper.get('items', [])))
            if len(sheets) == 1 and len(self.layout.questionnaire['item']) > 1:
                for index, pair in enumerate((pair for pair in children if pair[0]['tag'] == 'section'), 1):
                    self.page = index
                    pages.append(self.page_entry(index, [pair], None))
                break
            pages.append(self.page_entry(number, children, bars))
        result['navigation'] = self.behaviour.navigation(mode, geometry, len(pages))
        if bars and all(bar and bar['actions'] and bar['key'] == bars[0]['key'] for bar in bars) and len(bars) == len(pages):
            for bar in bars:
                self.share(*bar['shared'])
            result['actions'] = bars[0]['actions']
        else:
            for page, bar in zip(pages, bars):
                if bar:
                    page['items'] = bar['before'] + page['items'] + bar['after']
            # Said outright: without this the runtime adds its own row below the buttons of the form.
            result['actions'] = {'placement': 'none', 'items': []}
        if self.controls.get('studyID', {}).get('control') == 'hidden':
            next(page for page in pages if page['id'] == self.page_id(self.placed['studyID']))['items'].append({'kind': 'field', 'item': 'studyID'})
        result['styles'] = self.sheet.rules()
        result['controls'] = {key: self.controls[key] for key in self.controls if self.controls[key]}
        result['pages'] = pages
        return {name: result[name] for name in ('sheet', 'styles', 'navigation', 'actions', 'controls', 'pages') if result.get(name) not in (None, [], {})}

    def page_id(self, number):
        return f'page-{self.kept.index(number) + 1}'

    def aside(self, number):
        """Nodes of a page that is shown beside the form, with their style on each node: the rules of the sheet do not reach a dialog."""
        page, saved = self.layout.capture[number - 1], (self.styles, self.flat, self.page)
        self.styles, self.flat = (page['screen']['styles'], page['print']['styles']), True
        section = next(pair for pair in zip(self.root(page, 'screen')['items'], self.root(page, 'print')['items']) if pair[0]['tag'] == 'section')
        nodes = self.nodes(list(zip(section[0]['items'], section[1]['items'])), False)
        self.styles, self.flat, self.page = saved
        return nodes

    @staticmethod
    def root(page, medium):
        return next(tree for tree in page[medium]['trees'] if tree.get('id') == 'sheet')

    def sheet_style(self, result, capture, sheets):
        screen, paper = sheets[0]
        style = dict(capture[0]['screen']['styles'][screen['style']])
        for name in INHERITED:
            value = screen['computed'][name]
            if INITIAL.get(name) != value:
                style.setdefault(name, value)
            elif name in style:
                del style[name]
        body = capture[0]['screen']['body']
        if screen['computed']['background-color'] == 'rgba(0, 0, 0, 0)' and body['background-color'] != 'rgb(255, 255, 255)':
            style['background-color'] = body['background-color']
        tidied = tidy(style, self.dropped)
        for side in ('top', 'right', 'bottom', 'left'):
            outer = float(body.get('margin-' + side, '0px')[:-2]) + float(body.get('padding-' + side, '0px')[:-2])
            own = tidied.get('margin-' + side, '0')
            if outer and own != 'auto' and re.fullmatch(r'[\d.]+(px)?', own):
                tidied['margin-' + side] = f'{outer + float(own.replace("px", "")):g}px'
        # The old sheet scrolled inside itself and so kept the margins of its content. The new page scrolls as a whole.
        tidied.pop('overflow-x', None), tidied.pop('overflow-y', None)
        tidied.setdefault('display', 'flow-root')
        result['sheet']['style'] = shorten(tidied)

    def page_entry(self, number, children, bars):
        """The section of the page becomes the page itself; bars above and below it become the common action bar where every page has the same."""
        section = next((pair for pair in children if pair[0]['tag'] == 'section'), None)
        entry = {'id': self.page_id(number), 'label': self.layout.questionnaire['item'][number - 1].get('text') or f'Page {number}'}
        plain = section and all(pair[0]['tag'] in ('section', 'footer', 'nav', 'datalist') for pair in children)
        if not plain:
            entry['items'] = self.nodes(children, False)
            if bars is not None:
                bars.append(None)
            return entry
        self.decorate(entry, *section, 'section')
        entry['items'] = self.nodes(list(zip(section[0].get('items', []), section[1].get('items', []))), False)
        if bars is not None:
            index = children.index(section)
            before, after = ([pair for pair in part if pair[0]['tag'] != 'datalist' and not pair[0].get('hidden')] for part in (children[:index], children[index + 1:]))
            bars.append(self.bar(before, after))
        return entry

    def bar(self, before, after):
        count = len(self.sheet.entries)
        upper, lower = self.nodes(before, False), self.nodes(after, False)
        strip = lambda nodes: [{key: value for key, value in node.items() if key != 'tag'} if isinstance(node, dict) else node for node in nodes]
        result = {'before': upper, 'after': lower, 'key': None, 'actions': None, 'shared': None}
        if len(upper) <= 1 and len(lower) <= 1 and (upper or lower) and all(pair[0]['tag'] == 'footer' for pair in before + after) \
                and (not upper or not lower or self.same(upper[0], lower[0], count)):
            node = (upper or lower)[0]
            placement = 'both' if upper and lower else 'top' if upper else 'bottom'
            result['actions'] = {'placement': placement, 'items': node.get('items', [])}
            result['shared'] = (node, result['actions'], lower[0] if upper and lower else None)
            result['key'] = repr((placement, strip(node.get('items', []))))
        return result

    def share(self, node, actions, twin):
        """The style of a bar goes to the common bar, and its twin below the page is gone. A bar of one page keeps both."""
        gone = {id(found) for found in self.walk(twin)} if twin else set()
        self.sheet.entries = [(actions, 'actions', entry[2], []) if entry[0] is node else entry for entry in self.sheet.entries if id(entry[0]) not in gone]

    def walk(self, node):
        yield node
        for child in node.get('items', []) if isinstance(node, dict) else []:
            if isinstance(child, dict):
                yield from self.walk(child)

    def same(self, one, other, start):
        styles = {id(entry[0]): entry[2] for entry in self.sheet.entries[start:]}

        def equal(a, b):
            if isinstance(a, str) or isinstance(b, str):
                return a == b
            plain = lambda node: {key: value for key, value in node.items() if key != 'items'}
            return plain(a) == plain(b) and styles.get(id(a)) == styles.get(id(b)) and len(a.get('items', [])) == len(b.get('items', [])) \
                and all(equal(x, y) for x, y in zip(a.get('items', []), b.get('items', [])))
        return equal(one, other)

    def decorate(self, node, screen, paper, key):
        # What is out of sight at first has a condition or a region of its own. A style must not hide it.
        look, print_look = ({name: value for name, value in styles[index].items() if (name, value) != ('display', 'none')}
                            for styles, index in zip(self.styles, (screen['style'], paper['style'])))
        if self.styles[1][paper['style']].get('display') == 'none' != self.styles[0][screen['style']].get('display'):
            print_look['display'] = 'none'
        if self.flat:
            node['style'] = shorten(tidy(look, self.dropped))
            return
        states = {}
        index = screen.get('states')
        if index is not None:
            states = {name: style for name, style in self.styles[0][index].items() if isinstance(style, dict)}
        source = screen.get('source') or {}
        names = source.get('classes') or source.get('styles') or [name.removeprefix('native-') for name in screen.get('classes', []) if name not in ('btn',)]
        self.sheet.add(node, key, look, print_look, states, names if isinstance(names, list) else [names])

    def nodes(self, pairs, keep):
        out = []
        for screen, paper in pairs:
            made = self.node(screen, paper, keep)
            for node in made if isinstance(made, list) else [made]:
                if isinstance(node, str) and out and isinstance(out[-1], str):
                    out[-1] += node
                elif node not in ('', None):
                    out.append(node)
        return out

    def children(self, screen, paper, tag):
        style = self.styles[0][screen['style']]
        keep = str(style.get('white-space-collapse', style.get('white-space', ''))).startswith(('pre', 'break'))
        nodes = self.nodes(list(zip(screen.get('items', []), paper.get('items', []))), keep)
        if keep:
            return nodes
        if tag in ROWS:
            return [node for node in nodes if not isinstance(node, str) or node.strip(' ')]
        out = []
        block = lambda node: isinstance(node, dict) and node.get('kind') == 'element' and node['tag'] in BLOCKS
        for index, node in enumerate(nodes):
            if isinstance(node, str):
                before, after = nodes[index - 1] if index else None, nodes[index + 1] if index + 1 < len(nodes) else None
                if index == 0 and tag in BLOCKS or block(before):
                    node = node.lstrip(' ')
                if after is None and tag in BLOCKS or block(after):
                    node = node.rstrip(' ')
                if not node:
                    continue
            out.append(node)
        return out

    def node(self, screen, paper, keep):
        if 'text' in screen:
            if (screen.get('source') or {}).get('kind') in ('display', 'sync'):
                return self.command(screen['source']['kind'], screen, paper, screen['source'])  # a value of the record, not words of the form
            text = screen['text']
            pieces = self.pieces(text)
            out = []
            for piece in pieces:
                if isinstance(piece, str):
                    out.append(piece if keep else SPACE.sub(' ', piece))
                else:
                    out.append({'kind': 'text', 'text': piece})
            return out
        source, tag = screen.get('source') or {}, screen['tag']
        kind = source.get('kind')
        if tag == 'datalist':
            return []
        if (screen.get('hidden') or self.styles[0][screen['style']].get('display') == 'none') and not self.has_field(screen):
            return self.behaviour.hidden(self, screen, paper) or []
        if kind in ('field', 'mirror'):
            return self.field(screen, paper, source)
        handler = getattr(self, 'make_' + (kind or ''), None)
        if handler:
            return handler(screen, paper, source)
        if kind and kind not in ('element', 'cell', 'grid', 'row', 'block', 'bold', 'break', 'bullet', 'heading', 'italic', 'span', 'underline', 'caption'):
            return self.command(kind, screen, paper, source)
        if tag == 'button':
            return self.button(screen, paper)
        if tag == 'a':
            return self.link(screen, paper)
        if tag == 'img':
            return self.make_image(screen, paper, source)
        if tag in ('input', 'textarea', 'select'):
            return self.command('control', screen, paper, source)
        if 'study-id' in screen.get('classes', []):
            return self.study_id(screen, paper)
        return self.element(screen, paper, source)

    def has_field(self, screen):
        return (screen.get('source') or {}).get('kind') == 'field' or any(self.has_field(child) for child in screen.get('items', []) if 'tag' in child)

    def element(self, screen, paper, source):
        tag = screen['tag'] if screen['tag'] in TAGS else 'div'
        node = {'kind': 'element', 'tag': tag}
        attributes = self.attributes(screen)
        if attributes:
            node['attributes'] = attributes
        if '-' in screen['attributes'].get('for', ''):
            node['for'] = self.link_id(screen['attributes']['for'].split('-', 1)[1])
        if screen.get('data', {}).get('heightGroup'):
            node['alignRow'] = screen['data']['heightGroup']
        node['classes'] = []
        self.decorate(node, screen, paper, tag)
        self.settled(node, screen)
        extra = self.behaviour.element(node, screen, source)
        items = self.children(screen, paper, tag)
        if items:
            node['items'] = items
        if not node['classes']:
            del node['classes']
        return extra(node) if callable(extra) else node

    def settled(self, node, screen):
        """Drops an attribute that a style rule of the old page overruled: the browser would give it a meaning again."""
        style, attributes = self.styles[0][screen['style']], node.get('attributes', {})
        for name, by in COVERED.items():
            if name in attributes and by in style:
                del attributes[name]
        if 'align' in attributes and node['tag'] == 'table' and 'auto' in (style.get('margin-left'), style.get('margin-inline-start')):
            del attributes['align']
        if not attributes:
            node.pop('attributes', None)

    def attributes(self, screen, leave=()):
        out = {}
        for name, value in screen['attributes'].items():
            if name in ATTRIBUTES and name not in leave and not (name == 'role' and value in ('group', 'presentation')) and \
                    not (name == 'aria-label' and screen['tag'] in ('nav', 'footer', 'section')):
                out[name] = value if not TOKEN.search(value) else self.literal(value)
        return out

    def literal(self, value):
        text = self.wording(value)
        return text if isinstance(text, str) else self.messages[text['text']]['en']

    def link_id(self, key):
        return self.merged[key][0] if key in self.merged else key

    # ---- controls

    def field(self, screen, paper, source):
        key, attributes = source['key'], screen['attributes']
        made = self.behaviour.unasked(self, key, screen, paper)
        if made is not None:
            made.setdefault('classes', [])
            self.decorate(made, screen, paper, 'button')
            return self.finish(made)
        link = self.link_id(key)
        field, question = self.fields[key], self.questions.get(key)
        option = self.merged.get(key, (None, None))[1]
        first = source['kind'] == 'field' and (option is not None or key not in self.merged and key not in self.placed)
        node = {'kind': 'field' if first else 'mirror', 'item': link}
        if option is not None:
            node['option'] = option
        if not first and 'readonly' not in attributes and not screen.get('disabled'):
            node['editable'] = True
        control = self.control(key, field, question, screen, source)
        if first:
            self.placed[key] = self.page
            self.controls.setdefault(link, control)
        text = attributes.get('aria-label')
        if text and first:
            label = self.wording(text)
            if option is None and label != (question or {}).get('text'):
                control['label'] = label
        kept = self.attributes(screen, ('type', 'size', 'rows', 'cols', 'aria-label', 'placeholder'))
        if not first:
            kept.update({name: attributes[name] for name in ('size', 'rows', 'cols') if name in attributes and str(attributes[name]) != str(self.controls.get(link, {}).get(name))})
        if kept.get('title') and kept['title'] == ((question or {}).get('text') or control.get('label')):
            del kept['title']
        if kept:
            node['attributes'] = kept
        node['classes'] = []
        tag = screen['tag']
        selector = f'input[type={attributes.get("type", "text")}]' if tag == 'input' else tag
        self.decorate(node, screen, paper, selector)
        self.behaviour.field(node, key, field, source, screen, first)
        if not node['classes']:
            del node['classes']
        return node

    def control(self, key, field, question, screen, source):
        tag, attributes = screen['tag'], screen['attributes']
        kind = (question or {}).get('type')
        out = {}
        if tag == 'span':
            out['control'] = 'readout'
        elif tag == 'button':
            out['control'] = 'readout'
        elif attributes.get('type') in ('checkbox', 'radio'):
            out['control'] = attributes['type']
        elif tag == 'select':
            blank = [label for value, label in field.get('options', []) if value == '']
            if blank:
                out['blank'] = blank[0]
        elif tag == 'textarea':
            if kind != 'text':
                out['control'] = 'textarea'
            for name in ('rows', 'cols'):
                if name in attributes:
                    out[name] = int(attributes[name])
            if screen.get('data', {}).get('rowSizing') == 'line-count':
                out['autoGrow'] = True
            if field.get('enter') == 'shift-newline':
                out['newline'] = 'shift-enter'
        else:
            if attributes.get('type') == 'hidden':
                out['control'] = 'hidden'
            elif kind == 'text':
                out['control'] = 'text'
            if 'size' in attributes:
                out['size'] = int(attributes['size'])
        limit = attributes.get('maxlength')
        if limit and int(limit) != (question or {}).get('maxLength') and kind in ('string', 'text'):
            out['maxLength'] = int(limit)
        if attributes.get('placeholder'):
            out['placeholder'] = attributes['placeholder']
        if source.get('suggestions'):
            out['suggestions'] = [entry['value'] if entry['value'] == entry.get('label') else {'label': entry.get('label') or entry['value'], 'value': entry['value']}
                                  for entry in source['suggestions']]
        self.behaviour.control(key, field, question, out)
        return out

    # ---- things that are not questions

    def make_image(self, screen, paper, source):
        src = screen['src']
        if 'Checkmark' in src:
            node = {'kind': 'icon', 'icon': 'check', 'label': '', 'classes': []}
            del node['label']
            self.decorate(node, screen, paper, 'i')
            return self.finish(node)
        if not src.startswith('data:'):
            return self.command('image', screen, paper, source)
        name = (source.get('asset') or self.behaviour.banner()).rsplit('/', 1)[-1]
        self.media[name] = f'{self.layout.path}/assets/{name}'
        alt = source.get('alt') or screen['attributes'].get('title') or self.id
        node = {'kind': 'image', 'asset': 'assets/' + name, 'alt': alt, 'classes': []}
        attributes = self.attributes(screen)
        if attributes:
            node['attributes'] = attributes
        self.decorate(node, screen, paper, 'img')
        return self.finish(node)

    def finish(self, node):
        if not node.get('classes'):
            node.pop('classes', None)
        return node

    def button(self, screen, paper, command=None, appearance=None):
        data = screen.get('data', {})
        text = SPACE.sub(' ', text_of(screen)).strip()
        node = {'kind': 'button', 'command': command}
        if data.get('action') in BUILT_IN:
            node['command'], usual = BUILT_IN[data['action']]
            if data['action'] == 'browserPrint':
                node['command'] = self.behaviour.print_command(self)
                usual = usual if node['command'] == 'print' else None
            label = self.wording(text)
            if label != usual:
                node['label'] = label
        elif command is None:
            node['command'] = self.behaviour.button(self, screen, text)
            if node['command'] is None:
                return self.command('button', screen, paper, {})
        if 'label' not in node and data.get('action') not in BUILT_IN:
            items = self.children(screen, paper, 'button')
            if len(items) == 1 and isinstance(items[0], str):
                node['label'] = items[0].strip()
            elif len(items) == 1 and items[0].get('kind') == 'text':
                node['label'] = items[0]['text']
            else:
                node['items'] = items
                name = screen['attributes'].get('aria-label') or text
                icon = next((item for item in items if isinstance(item, dict) and item.get('kind') == 'icon'), None)
                if name and icon and not text:  # the picture alone says what the button does
                    icon['label'] = self.wording(name)
        attributes = self.attributes(screen, ('type', 'aria-label'))
        if attributes:
            node['attributes'] = attributes
        if appearance:
            node['appearance'] = appearance
        node['classes'] = []
        self.decorate(node, screen, paper, 'button')
        return self.finish(node)

    def link(self, screen, paper):
        """An anchor of the old page is a button without the look of one."""
        node = self.button(screen, paper, self.behaviour.page_link(self, screen), 'link')
        if isinstance(node, dict) and node.get('kind') == 'button':
            entry = self.sheet.entries[-1]
            entry[2][('all', '')] = {**LINK, **entry[2].get(('all', ''), {})}
        return node

    def study_id(self, screen, paper):
        node = {'kind': 'element', 'tag': 'span', 'classes': []}
        key = self.layout.labels.get('buttonMessages', {}).get('studyId')
        text = text_of(screen)
        label = {'kind': 'text', 'text': {'text': self.message(key)}} if key else text[:text.rindex(':') + 1]
        # The number stands in the bar of every page, which can hold no question. Its question is out of sight on the page where it appears first.
        if 'studyID' not in self.placed:
            self.placed['studyID'] = self.page
            self.behaviour.recorded_column(self, 'studyID', 'hidden')
            self.controls['studyID']['group'] = 'details'
        node['items'] = [label, ' ', {'kind': 'value', 'value': {'item': 'studyID'}}]
        self.decorate(node, screen, paper, 'span')
        return self.finish(node)

    def command(self, kind, screen, paper, source):
        made = self.behaviour.special(self, kind, screen, paper, source)
        if made is None:
            self.open.append(f'page {self.page}: {kind} {screen.get("tag", "text")} {".".join(screen.get("classes", []))} {source.get("target") or source.get("value") or text_of(screen)[:40]!r}')
            return []
        return made
