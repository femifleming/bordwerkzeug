#!/bin/zsh
# Everything: unit tests of the text logic, then the real app three times on one throw-away data folder.
#   tests/run.sh            build and run all
#   OUT=<folder> tests/run.sh   keep snapshots and logs there (default tests/out)
#   KEYS=1 tests/run.sh         also press real keys (takes the keyboard for about two minutes)
set -u
cd "$(dirname "$0")/.."
OUT="${OUT:-$PWD/tests/out}"
rm -rf "$OUT"; mkdir -p "$OUT"
node tests/unit.mjs || exit 1
./build.sh >/dev/null || { echo "build failed"; exit 1; }
PORT=18765
node tests/mock-llm.mjs $PORT & MOCK=$!
trap 'kill $MOCK 2>/dev/null' EXIT
sleep 0.4
BIN=build/Flugschreiber.app/Contents/MacOS/Flugschreiber
rc=0
node tests/fixture.mjs "$OUT"
# KEYS=1: the first launch comes to the front and gets real key presses (do not type meanwhile)
for phase in 1 2 3 4; do
  FLUG_TEST_ENDPOINT="http://127.0.0.1:$PORT/v1" FLUGSCHREIBER_DIR="$OUT/data" "$BIN" --selftest "$OUT" --phase $phase ${KEYS:+--keys} & APP=$!
  ( sleep 280; kill -9 $APP 2>/dev/null && echo "FAIL phase $phase did not finish in time" >> "$OUT/phase$phase.log" ) & DOG=$!
  wait $APP || rc=1
  kill $DOG 2>/dev/null
done
grep -h "^FAIL" "$OUT"/phase*.log
exit $rc
