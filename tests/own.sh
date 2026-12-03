#!/bin/zsh
# Use the app on a COPY of your own data folder, the way you would: every list, every application, a spread of notes,
# then typing, the mouse, the palette and review by hand. Your real notes are never opened by this.
#   tests/own.sh            look only (no keyboard or mouse taken)
#   KEYS=1 tests/own.sh     also by hand: takes the keyboard and the pointer for about a minute
set -u
cd "$(dirname "$0")/.."
SRC="${FLUGSCHREIBER_DIR:-$HOME/Library/Application Support/Flugschreiber}"
OUT="$PWD/tests/out/own"
mkdir -p "$OUT"
[ -d "$SRC" ] || { echo "no data folder at $SRC"; exit 1; }
rsync -a --delete "$SRC/" "$OUT/data/"
./build.sh >/dev/null || { echo "build failed"; exit 1; }
FLUGSCHREIBER_DIR="$OUT/data" build/Flugschreiber.app/Contents/MacOS/Flugschreiber --selftest "$OUT" --phase 5 ${KEYS:+--keys}
rc=$?
grep -h "^FAIL\|^note" "$OUT"/phase5.log
exit $rc
