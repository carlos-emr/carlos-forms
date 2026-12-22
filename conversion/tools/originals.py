#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""
What the original pages and the scripts that they load say about their controls. Writes build/originals.json from the page directories in local.json (CARLOS, OSCAR 19, OSCAR Pro):

    controls  kind of each control, by column in lower case. A stored 0 in a check box means that nothing was ticked, which storage.py declares with this evidence
    lengths   the greatest length of a typed text
    dates     controls whose date was checked before saving; times the same. Every other date or time could hold any text
    confirm   what the page asked before Save and before Save and Exit
    copied    controls that its Synchronize link (syncDemo) fills from the chart, and compared those of which a difference brings the link up
    page      what it writes to c_lastVisited, the column that says on which page a record opens
    unread    other questions and checks of its scripts, for a person: this reader looks for the usual functions only
"""
import json
import re
from pathlib import Path

from package import BUILD, LOCAL

CONTROL = re.compile(r'<(input|textarea|select)\b((?:<%.*?%>|<[a-z]+:[^>]*>|[^<>]|<(?!/?(?:input|td|tr|textarea|select)\b))*?)>', re.S | re.I)
ATTRIBUTE = re.compile(r'\b(type|name|maxlength)\s*=\s*["\']?([\w.-]+)', re.I)
HIDDEN = re.compile(r'(<script\b.*?</script>)|<!--.*?-->', re.S | re.I)
COMMENT = re.compile(r'<%--.*?--%>|/\*.*?\*/|^\s*//.*?$', re.S | re.M)
CHECKED = r'\b%s\(\s*(?:document\.forms\[0\]\.|document\.getElementById\(["\'])(\w+)'
VISITED = re.compile(r'name="c_lastVisited"\s+value=\s*(?:"(\w+)"|[^\n]*?getProperty\("c_lastVisited", "(\w+)"\))')
ASKED = re.compile(r'confirm\(\s*(?:["\']<(?:fmt:message|bean:message)[^>]*?key\s*=\s*["\']([\w.]+)["\'][^>]*>|"([^"]*)"|\'([^\']*)\')')


def read(root):
    """The controls of every page below a directory."""
    words = Path(re.sub(r'/src/main/.*', '/src/main/resources/oscarResources_en.properties', str(root)))
    messages = dict(re.findall(r'^([\w.]+)\s*=\s*(.*?)\s*$', words.read_text(encoding='latin-1'), re.M)) if words.exists() else {}
    folder = Path(re.sub(r'/webapp/.*', '/webapp/form', str(root)))  # scripts that several pages share, such as formScripts.js
    for path in sorted(Path(root).rglob('*.jsp')):
        text = path.read_text(encoding='utf-8', errors='replace')
        controls, lengths = {}, {}
        for match in CONTROL.finditer(text):
            attributes = {name.lower(): value for name, value in ATTRIBUTE.findall(match.group(2))}
            if 'name' not in attributes:
                continue
            name = attributes['name'].lower()
            controls.setdefault(name, attributes.get('type', 'text').lower() if match.group(1).lower() == 'input' else match.group(1).lower())
            if attributes.get('maxlength', '').isdigit() and attributes.get('type', '').lower() != 'hidden':
                lengths.setdefault(name, int(attributes['maxlength']))
        if not controls:
            continue
        shared = [folder / name for name in re.findall(r'<script[^>]*?src\s*=\s*["\'][^"\']*?(\w+\.js)["\']', text, re.I)]
        script = COMMENT.sub('', HIDDEN.sub(lambda match: match.group(1) or '', text)
                             + ''.join('\n<script>' + path.read_text(encoding='utf-8', errors='replace') + '</script>' for path in shared if path.exists()))
        page = {'controls': controls, 'lengths': lengths, 'dates': sorted({name.lower() for name in re.findall(CHECKED % 'valDate', script)}),
                'times': sorted({name.lower() for name in re.findall(CHECKED % 'valTime', script)}), 'confirm': {}, 'copied': [], 'compared': [], 'unread': []}
        body = re.search(r'function syncDemo\s*\(.*?(?=\bfunction\b|</script)', script, re.S)
        if body and re.search(r'syncDemo\(\)', script[:body.start()] + script[body.end():]):
            page['copied'] = sorted({name.lower() for name in re.findall(r'(\w+)\.value\s*=', body.group(0))})
            page['compared'] = sorted({name.lower() for name in re.findall(r'"(\w+)_cur"', script[:script.find('bSync = true')])})
        for submission, name in (('save', 'onSave'), ('saveExit', 'onSaveExit')):
            body = re.search(r'function ' + name + r'\s*\(.*?(?=\bfunction\b|</script)', script, re.S)
            asked = ASKED.search(body.group(0)) if body else None
            if asked:
                page['confirm'][submission] = messages.get(asked.group(1)) or asked.group(2) or asked.group(3)
        visited = VISITED.search(text)
        if visited:
            page['page'] = visited.group(1) or visited.group(2)
        page['unread'] = sorted({call for call in (' '.join(call.split())[:90] for call in re.findall(r'\b(?:confirm|valDate|valTime)\s*\([^;{}]*', script))
                                 if not re.match(r'val(?:Date|Time)\s*\(\s*\w*\s*\)*$', call) and not ASKED.match(call) and not re.match(CHECKED % 'val(?:Date|Time)', call)})
        yield path.name, page


SHARED = {'id', 'demographic_no', 'formcreated', 'formedited', 'provider_no', 'formid'}


def pages_of(pages, routes, columns):
    """
    The pages of one form: those of its addresses, else those of which most controls are columns of its table, because the same short names occur in several forms.

    @param routes page names of the form without .jsp
    @param columns column names of the table in lower case
    @return {"source:page name": page}, CARLOS first
    """
    stem = lambda name: re.sub(r'(?<=p)g?\d$', '', name.removesuffix('.jsp'))  # formbcarpg1, formbcarpg2, ...
    routes = {stem(route) for route in routes}
    own = {title: page for title, page in pages.items() if stem(title.partition(':')[2]) in routes}
    return own or alike(pages, columns - SHARED)


def alike(pages, columns):
    return {name: page for name, page in pages.items() if len(columns & page['controls'].keys()) >= max(4, 0.6 * len(page['controls']))}


def ticks(pages, columns):
    """Check boxes and radio buttons of one form, by column, with the page that shows them."""
    return {name: title for title, page in pages.items() for name, kind in page['controls'].items() if name in columns and kind in ('checkbox', 'radio')}


def longest(pages, name):
    """Greatest length that a page allowed for a control, 0 if it named none, or None if no page has the control."""
    source = '1:' if any(title.startswith('1:') for title in pages) else '0:'
    found = [page['lengths'].get(name, 0) for title, page in pages.items() if title.startswith(source) and name in page['controls']]
    return max(found, default=None)


def told(pages, part):
    """One part of every page as OSCAR 19 has it, or as CARLOS has it where OSCAR 19 has no such page."""
    source = '1:' if any(title.startswith('1:') for title in pages) else '0:'
    return [page[part] for title, page in pages.items() if title.startswith(source)]


if __name__ == '__main__':
    pages = {}
    for number, root in enumerate(LOCAL['originalPages']):
        pages.update({f'{number}:{page}': controls for page, controls in read(root)})
    with open(BUILD + '/originals.json', 'w', encoding='utf-8') as file:
        json.dump(pages, file)
    print(len(pages), 'pages')
