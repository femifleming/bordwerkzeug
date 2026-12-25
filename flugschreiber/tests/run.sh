#!/bin/zsh
# Everything: unit tests of the text logic, then the real app on throw-away data folders.
#   tests/run.sh            build and run all
#   OUT=<folder> tests/run.sh   keep snapshots and logs there (default tests/out)
#   KEYS=1 tests/run.sh         also press real keys (takes the keyboard for about two minutes)
set -u
cd "$(dirname "$0")/.."
OUT="${OUT:-$PWD/tests/out}"
rm -rf "$OUT"; mkdir -p "$OUT"
for t in unit plan.test sky.test organise.test gcal.test shows.test mind.test; do node tests/$t.mjs || exit 1; done
./build.sh >/dev/null || { echo "build failed"; exit 1; }
PORT=18765
node tests/mock-llm.mjs $PORT & MOCK=$!
trap 'kill $MOCK 2>/dev/null' EXIT
sleep 0.4
BIN=build/Flugschreiber.app/Contents/MacOS/Flugschreiber
rc=0
node tests/fixture.mjs "$OUT"
# the sixth launch has a data folder of its own and reads invented open calls from a small server; it runs beside the others
node tests/call-server.mjs 18766 & CALLS=$!
trap 'kill $MOCK $CALLS 2>/dev/null' EXIT
sleep 0.4
FLUG_TEST_ENDPOINT="http://127.0.0.1:$PORT/v1" FLUGSCHREIBER_DIR="$OUT/data6" "$BIN" --selftest "$OUT" --phase 6 & SIX=$!
( sleep 280; kill -9 $SIX 2>/dev/null && echo "FAIL phase 6 did not finish in time" >> "$OUT/phase6.log" ) & DOG6=$!
# KEYS=1: the first launch comes to the front and gets real key presses (do not type meanwhile)
for phase in 1 2 3 4; do
  FLUG_TEST_ENDPOINT="http://127.0.0.1:$PORT/v1" FLUGSCHREIBER_DIR="$OUT/data" "$BIN" --selftest "$OUT" --phase $phase ${KEYS:+--keys} & APP=$!
  ( sleep 280; kill -9 $APP 2>/dev/null && echo "FAIL phase $phase did not finish in time" >> "$OUT/phase$phase.log" ) & DOG=$!
  wait $APP || rc=1
  kill $DOG 2>/dev/null
done
wait $SIX || rc=1
kill $DOG6 2>/dev/null
grep -h "^FAIL" "$OUT"/phase*.log
exit $rc
