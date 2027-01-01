#!/bin/bash
# tests/app/run.sh <script.js> <copy of the app's data> <folder for pictures>   runs a script inside the real app, muted
set -e; cd "$(dirname "$0")/../.."; f=$(mktemp).js; cat tests/app/head.js "$1" > "$f"; echo 'return JSON.stringify({out,errs},null,1);' >> "$f"; mkdir -p "$3"
APP=${APP:-build/warteschleife.app}
if [ "$APP" = build/warteschleife.app ] && [ -n "$(find web app/Sources werk/*/src werk/src -type f ! -name .DS_Store -newer "$APP/Contents/MacOS/werk" | head -1)" ]; then echo "the build is older than the source: run ./build.sh first"; exit 1; fi
WARTE_MUTE=1 "$APP/Contents/MacOS/warteschleife" --test "$f" --data "$2" --pictures "$3"; rm "$f"
