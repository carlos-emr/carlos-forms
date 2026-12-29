#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""Text of a captured node."""
import re

SPACE = re.compile(r'[ \t\r\n\f]+')


def text_of(node):
    return node['text'] if 'text' in node else ''.join(text_of(child) for child in node.get('items', []))
