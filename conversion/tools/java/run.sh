#!/bin/bash
# run.sh <main class> [arguments]: compiles the dumpers against the old engine's classes and runs one of them.
# DUMPERS names a further directory with dumpers of another repository.
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
set -euo pipefail
unset JAVA_TOOL_OPTIONS
H=$(cd "$(dirname "$0")/../.." && pwd); O=$H/build/classes; mkdir -p $O
local() { python3 -c 'import json, sys; print(json.load(open(sys.argv[1])).get(sys.argv[2], ""))' "$H/local.json" "$1"; }
PATH=$(local jdk)/bin:$PATH
KNOWN=$(local classes)
CP=$O:${KNOWN:-$(local previousEngine)/target/classes}:$(cat "$(local classpath)")
if [ -n "$(find $H/tools/java ${DUMPERS:-} -name '*.java' -newer $O/.stamp 2>/dev/null)" ] || [ ! -e $O/.stamp ]; then
  javac -nowarn -proc:none --release 25 -d $O -cp "$CP" $(find $H/tools/java ${DUMPERS:-} -name '*.java') 2>&1 | grep -v '^Note' || true
  touch $O/.stamp
fi
exec java -Xmx1g -cp "$CP" "$@"
