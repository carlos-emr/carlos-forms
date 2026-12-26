#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
Gives a form the languages that its original pages had. A captured page is English; its source names the message of every translated text.

    translate(self, out, 'oscar', ('female', 'form2.jsp'), ('male', 'form2male.jsp'))      in after_layout of a form
"""
import collections
import functools
import html
import os
import re

from package import LANGUAGES, LOCAL
from questionnaires import nodes
from wording import SPACE

ORIGINALS = {'carlos': 0, 'oscar': 1}  # places in originalPages of local.json
KEY = re.compile(r'<(?:fmt|bean):message\s+key\s*=\s*["\']([\w.\-]+)')
ESCAPE = re.compile(r'\\(u[0-9a-fA-F]{4}|.)')
APART = re.compile(r'<%--.*?--%>|<!--.*?-->|<(title|script)\b.*?</\1>', re.S)  # not on the page
MESSAGE = re.compile(KEY.pattern + r'["\'][^>]*>')
CODE = re.compile(r'<%.*?%>', re.S)
TAG = re.compile(r'<[^>]*>')
EDGE = ' \u00a0:;,.*()"/\t\n'


@functools.cache
def resources(original, language):
    """One file of messages, as java.util.Properties reads it. Some texts of it are HTML."""
    root = LOCAL['originalPages'][ORIGINALS[original]].split('/src/main/')[0]
    with open(f'{root}/src/main/resources/oscarResources_{language.replace("-", "_")}.properties', encoding='latin-1') as file:
        lines = re.sub(r'\\\r?\n[ \t]*', '', file.read())
    plain = lambda match: chr(int(match[1][1:], 16)) if len(match[1]) == 5 else {'n': '\n', 't': '\t'}.get(match[1], match[1])
    return {key: ESCAPE.sub(plain, value) for key, value in re.findall(r'^[ \t]*([\w.\-]+)[ \t]*[=:][ \t]*(.*?)[ \t\r]*$', lines, re.M)}


def parts(text):
    """The words of a message between its tags, in which a page has one text each."""
    return [part for part in (SPACE.sub(' ', html.unescape(part)).strip() for part in TAG.split(text)) if part]


@functools.cache
def source(original, file):
    with open(f'{LOCAL["originalPages"][ORIGINALS[original]]}/{file}', encoding='latin-1') as page:
        return APART.sub('', page.read())


def spoken(original, key):
    """{language: parts} of one message, None if no language has other words than English."""
    english = resources(original, 'en').get(key)
    words = english and {language: parts(resources(original, language).get(key, english)) for language in LANGUAGES}
    return words if words and any(words[language] != words['en'] for language in LANGUAGES) else None


def messages(original, file):
    """[(key, {language: parts})] of the texts that a page takes from the messages and that are different in another language."""
    return [(key, words) for key in KEY.findall(source(original, file)) if (words := spoken(original, key))]


def shown(original, file):
    """[(English text, key, index, words)] in the order of the page. A text that stands in the page itself, or is the same in every language, has no key."""
    found = []
    for at, piece in enumerate(MESSAGE.split(CODE.sub(lambda code: '<>' + '<>'.join(tag[0] for tag in MESSAGE.finditer(code[0])) + '<>', source(original, file)))):
        if at % 2 == 0:
            found += [(text, None, 0, None) for text in parts(piece)]
        elif words := spoken(original, piece):
            found += [(text, piece, index, words) for index, text in enumerate(words['en'])]
        else:
            found += [(text, None, 0, None) for text in parts(resources(original, 'en').get(piece, ''))]
    return found


def corrected(words, entries):
    """A message after the corrections. A translation that says the right thing stays; one with the same mistake gives way to the corrected English."""
    for entry in entries:
        if any(entry['old'] in text for text in words['en']):
            english = [text.replace(entry['old'], entry['new']) for text in words['en']]
            words = {language: words[language] if language in entry['right'] else english for language in words}
    return words


def translate(form, out, original, *pages, corrections=()):
    """
    @param pages (id of a page of the layout, file of the original)
    @param corrections entries with "right" of corrections/<form>.json, when the texts of the layout are corrected already
    @return the translated messages of the files that no text of the page has
    """
    unused, buttons = [], out.get('actions', {}).get('items', [])
    for identifier, file in pages:
        # The same English words can be two messages with two translations: then the order on the page decides. A text that the page has in English only stays English when its capitals
        # are others than those of the message, for it is another text. With the same capitals the page translated one of several equal answers and forgot the rest.
        waiting, seen = collections.defaultdict(list), {key for key, _ in messages(original, file)}
        for text, key, index, words in shown(original, file):
            if key and (words := corrected(words, corrections))['en'][index] != text:
                text = words['en'][index]
            waiting[text.casefold()].append((text, key, index, words))
        translated = {text for queue in waiting.values() for text, key, *_ in queue if key}
        waiting = {words: [entry for entry in queue if entry[1] or entry[0] not in translated] for words, queue in waiting.items() if any(key for _, key, *_ in queue)}
        used, page = set(), next(page for page in out['pages'] if page['id'] == identifier)
        again = [(holder, holder[index]) for holder, index in nodes([page, *buttons])]
        for holder, node in again:
            text = node if isinstance(node, str) else node.get('text') if node.get('kind') == 'text' else node.get('label') if node.get('kind') == 'button' else None
            if not isinstance(text, str):
                continue
            begin, words, end = split(text, waiting)
            if words is None:
                joined = isinstance(node, str) and cover(SPACE.sub(' ', text), waiting)
                if joined:
                    # Two messages side by side in one line of the page. Each comes up again as a text of its own.
                    at = next(place for place, other in enumerate(holder) if other is node)
                    holder[at:at + 1] = joined
                    again.extend((holder, piece) for piece in joined)
                continue
            queue, exact = waiting[words], SPACE.sub(' ', text)[len(begin):len(begin) + len(words)]
            found = next((entry for entry in queue if entry[0] == exact), queue[0])
            if len(queue) > 1:
                queue.remove(found)
            _, key, index, languages = found
            if key is None:
                continue
            used.add(key)
            name = register(form, key, index, languages)
            if isinstance(node, dict) and node['kind'] == 'button':
                node['label'] = {'text': name}
                continue
            at = next(place for place, other in enumerate(holder) if other is node)
            when = {'when': node['when']} if isinstance(node, dict) and 'when' in node else {}
            holder[at:at + 1] = [{'kind': 'text', 'text': piece, **when} for piece in (begin, {'text': name}, end) if piece]
        unused += [(file, key) for key in seen - used]
    return unused


def whole_form(form, out, corrections=()):
    """Every page of a form in the languages of its original pages, for all that the form itself did not translate (G27). Called last."""
    lost = []
    for original, place in ORIGINALS.items():
        known = {name.lower(): name for name in os.listdir(LOCAL['originalPages'][place])}
        pages = [(page['id'], known[file.lower() + '.jsp']) for page in out['pages'] for file in form.originals(page['id'], len(out['pages'])) if file.lower() + '.jsp' in known]
        lost += [(original, *key) for key in translate(form, out, original, *pages, corrections=corrections)]
        # The name of a question for a screen reader, where it is one message and has one translation.
        spoken = collections.defaultdict(dict)
        for file in {file for _, file in pages}:
            for key, words in messages(original, file):
                words = corrected(words, corrections)
                if len(words['en']) == 1:
                    spoken[words['en'][0].casefold()][tuple(' '.join(words[language]) for language in LANGUAGES)] = (key, words)
        for control in out.get('controls', {}).values():
            found = spoken.get(control['label'].casefold(), {}) if isinstance(control.get('label'), str) else {}
            if len(found) == 1:
                key, words = next(iter(found.values()))
                control['label'] = {'text': register(form, key, 0, words)}
    return lost


def split(text, waiting):
    """(what stands before, the English words of a message, what stands after), the words None if the text is no message."""
    whole = SPACE.sub(' ', text)
    for begin in range(len(whole)):
        if begin and whole[begin - 1] not in EDGE:
            break
        for end in range(len(whole), begin, -1):
            if whole[begin:end].casefold() in waiting:
                return whole[:begin], whole[begin:end].casefold(), whole[end:]
            if whole[end - 1] not in EDGE:
                break
    return '', None, ''


def cover(text, waiting):
    """The pieces of a text that consists of two or more messages and nothing else but punctuation, each with what follows it, or None."""
    begin = next((place for place, letter in enumerate(text) if letter not in EDGE), None)
    if begin is None:
        return None
    for end in range(len(text), begin, -1):
        if text[begin:end].casefold() in waiting and (end == len(text) or text[end] in EDGE):
            rest = next((place for place in range(end, len(text)) if text[place] not in EDGE), None)
            if rest is None:
                return [text]
            more = cover(text[rest:], waiting)
            if more:
                return [text[:rest], *more]
    return None


def register(form, key, index, languages):
    """The name of a package message. A translation with fewer lines than the English text has all its words in the first one."""
    name = re.sub(r'^(?=[^A-Za-z])', 'form-', re.sub(r'^\w*[eE]ncounter\.|^form\.', '', key)) + (f'.{index + 1}' if index else '')
    count = len(languages['en'])
    texts = {language: words[index] if len(words) == count else ' '.join(words) if not index else ' ' for language, words in languages.items()}
    if form.screen.messages.setdefault(name, texts)['en'] != texts['en']:
        raise ValueError(f'{form.id}: {name} is already the name of other words')
    return name


def reword(form, page, old, new, name='oscar19'):
    """
    Other English words for a text of a page that was translated already. The other languages keep theirs; only a number before the text is taken over.

    @param name what the new words are, for the name of the message
    @return how many texts were changed
    """
    said = lambda node, language: node if isinstance(node, str) else '' if node.get('kind') != 'text' else node['text'] if isinstance(node['text'], str) else form.screen.messages[node['text']['text']][language]
    number, found = re.match(r'\d+', new), 0
    for holder in {id(holder): holder for holder, _ in nodes([page])}.values():
        for begin in range(len(holder)):
            for end in range(begin + 1, min(begin + 3, len(holder)) + 1):
                run = holder[begin:end]
                if ''.join(said(node, 'en') for node in run) != old:
                    continue
                names = [node['text']['text'] for node in run if isinstance(node, dict) and isinstance(node.get('text'), dict)]
                if names:
                    words = {language: ''.join(said(node, language) for node in run) for language in LANGUAGES}
                    form.screen.messages[f'{names[0]}.{name}'] = {**{language: re.sub(r'^\d+', number[0], text) if number else text for language, text in words.items()}, 'en': new}
                    holder[begin:end] = [{'kind': 'text', 'text': {'text': f'{names[0]}.{name}'}}]
                else:
                    holder[begin:end] = [new]
                found += 1
                break
    return found
