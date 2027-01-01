#!/bin/bash
# Tongval test suite. Everything runs against a throw-away profile: your own progress is never touched.
#   tests/run.sh            data + voice-cache checks (node), then the end-to-end scenarios inside the real app
#   tests/run.sh data       only the node checks
#   tests/run.sh course     only the big walk-through (Lesson 0, every lesson, review, lab, stories, settings…)
#   tests/run.sh second | voices | scope | window | themes
#   tests/run.sh profile    open a COPY of your real profile with this build and report what you would see
#   tests/run.sh speech     Apple's Dutch recogniser on the app's own clips — needs the Speech Recognition
#                           permission you give Tongval the first time you use the microphone
# The app is built first (./build.sh --no-install) unless TONGVAL_TEST_NOBUILD=1. Screenshots and logs: tests/out/.
set -uo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD; OUT=$ROOT/tests/out; BIN=$ROOT/build/Tongval.app/Contents/MacOS/Tongval
REAL_VOICE="$HOME/Library/Application Support/Tongval/voice"
WHAT=${1:-all}; FAIL=0
STAMP=$(date +%Y%m%d-%H%M%S); TMP=$(mktemp -d "${TMPDIR:-/tmp}/tongval-test.XXXXXX")
mkdir -p "$OUT"
say() { printf '\n== %s\n' "$*"; }

if [ "$WHAT" = all ] || [ "$WHAT" = data ]; then
  say "data + voice cache"
  node tests/data.test.js || FAIL=1
  [ "$WHAT" = data ] && exit $FAIL
fi
if [ "${TONGVAL_TEST_NOBUILD:-}" != 1 ]; then say "build"; ./build.sh --no-install 2>&1 | grep -E "error|built" ; fi
[ -x "$BIN" ] || { echo "no app at $BIN"; exit 1; }

# run <scenario> [env…]: start the app invisible and muted on the profile in $HOME_DIR with tests/lib.js + the scenario
N=0
run() {
  local name=$1; shift
  N=$((N+1)); local o="$OUT/$STAMP-$N-$name"; mkdir -p "$o"
  cat tests/lib.js "tests/e2e-$name.js" > "$TMP/$name.js"
  say "$name ${*#TONGVAL_}  →  $o"
  if [ "${VIA_OPEN:-}" = 1 ]; then
    # through LaunchServices, so macOS treats it as Tongval itself (its own microphone / speech permission), not as a child of this shell
    local e=(--env "TONGVAL_HOME=$HOME_DIR" --env "TONGVAL_OUT=$o" --env "TONGVAL_TEST=$TMP/$name.js" --env "TONGVAL_PLAYS=${PLAYS:-$TMP/none.json}"); local a; for a in "$@"; do e+=(--env "$a"); done
    open -n -g -W -a "$ROOT/build/Tongval.app" "${e[@]}" &
  else
    env TONGVAL_HOME="$HOME_DIR" TONGVAL_OUT="$o" TONGVAL_TEST="$TMP/$name.js" TONGVAL_PLAYS="${PLAYS:-$TMP/none.json}" "$@" "$BIN" >"$o/stdout.log" 2>"$o/stderr.log" &
  fi
  local pid=$! t=0
  while kill -0 $pid 2>/dev/null; do sleep 1; t=$((t+1)); if [ $t -ge "${LIMIT:-900}" ]; then echo "!! $name: no result after ${LIMIT:-900} s — stopping it"; kill $pid; pkill -f "$BIN"; break; fi; done
  grep -v '^exit ' "$o/test.log" 2>/dev/null
  grep -q '^exit 0$' "$o/test.log" 2>/dev/null || { echo "!! $name failed (see $o/)"; FAIL=1; }
}
want() { [ "$WHAT" = all ] || [ "$WHAT" = "$1" ]; }

HOME_DIR=$TMP/profile; mkdir -p "$HOME_DIR"
if want course; then run course; fi

if want second; then
  # needs the profile the course run leaves behind; when run alone, do a course run first
  [ -f "$HOME_DIR/progress.json" ] || { LIMIT=900 run course; }
  cp "$HOME_DIR/progress.json" "$TMP/after-course.json"
  node -e '
    const fs=require("fs"), u={}; const d={};
    for (const [nl,en,n] of [["hallo","hello",400],["hoi","hi",61],["doei","bye",7]]) d[`w:${nl}|${en}`]={first:1,n,day:1};
    fs.writeFileSync(process.argv[1], JSON.stringify({version:1,plays:d}));' "$TMP/plays.json"
  PLAYS=$TMP/plays.json run second TONGVAL_CASE=1
  node tests/persist.check.js 1 "$TMP/after-course.json" "$HOME_DIR" || FAIL=1
  cp "$HOME_DIR/progress.json" "$TMP/after-second.json"
  PLAYS=$TMP/plays.json run second TONGVAL_CASE=2
  node tests/persist.check.js 2 "$TMP/after-second.json" "$HOME_DIR" || FAIL=1
fi

if want voices; then
  # the fallback chain, on real files: Voxtral clip → Piper clip → system voice
  V=$TMP/voice-chain; mkdir -p "$V/voxtral-nl_female"
  K=$(printf 'hallo' | shasum | cut -d' ' -f1)
  ln -s "$REAL_VOICE/voxtral-nl_female/$K.m4a" "$V/voxtral-nl_female/$K.m4a"; ln -s "$REAL_VOICE/voxtral-nl_female/$K.json" "$V/voxtral-nl_female/$K.json"
  ln -s "$REAL_VOICE/piper-nl_NL-pim-medium" "$V/piper-nl_NL-pim-medium"
  HOME_DIR=$TMP/p-chain; mkdir -p "$HOME_DIR"; run voices TONGVAL_VOICE="$V" TONGVAL_CASE=chain
  mkdir -p "$TMP/voice-none"; HOME_DIR=$TMP/p-none; mkdir -p "$HOME_DIR"; run voices TONGVAL_VOICE="$TMP/voice-none" TONGVAL_CASE=none
  mkdir -p "$TMP/voice-broken/voxtral-nl_female"; printf 'not audio' > "$TMP/voice-broken/voxtral-nl_female/$K.m4a"
  ln -s "$REAL_VOICE/piper-nl_NL-pim-medium" "$TMP/voice-broken/piper-nl_NL-pim-medium"
  HOME_DIR=$TMP/p-broken; mkdir -p "$HOME_DIR"; run voices TONGVAL_VOICE="$TMP/voice-broken" TONGVAL_CASE=broken
  # a profile saved by app 1.0 with Apple voices picked
  OLD='{"v":1,"xp":5,"days":{},"units":{},"cards":{},"settings":{"ui":"en","voiceA":"com.apple.voice.compact.nl-NL.Xander","voiceB":"com.apple.voice.compact.nl-BE.Ellen"}}'
  HOME_DIR=$TMP/p-migrate; mkdir -p "$HOME_DIR"; printf '%s' "$OLD" > "$HOME_DIR/progress.json"; run voices TONGVAL_CASE=migrate
  HOME_DIR=$TMP/p-migrate2; mkdir -p "$HOME_DIR"; printf '%s' "$OLD" > "$HOME_DIR/progress.json"; run voices TONGVAL_VOICE="$TMP/voice-none" TONGVAL_CASE=migrate-nocache
fi

if want scope; then HOME_DIR=$TMP/p-scope; mkdir -p "$HOME_DIR"; LIMIT=60 run scope; fi
if want window; then HOME_DIR=$TMP/p-window; mkdir -p "$HOME_DIR"; LIMIT=60 run window; fi
if want themes; then HOME_DIR=$TMP/p-themes; mkdir -p "$HOME_DIR"; LIMIT=60 run themes; fi
if [ "$WHAT" = profile ]; then
  REAL="$HOME/Library/Application Support/Tongval"; HOME_DIR=$TMP/p-mine; mkdir -p "$HOME_DIR"
  cp "$REAL/progress.json" "$HOME_DIR/" 2>/dev/null || echo "(no profile yet: this runs on an empty one)"
  PLAYS="$HOME/Library/Application Support/Spreekbuis/plays.json" LIMIT=120 run profile
fi
if [ "$WHAT" = speech ]; then HOME_DIR=$TMP/p-speech; mkdir -p "$HOME_DIR"; LIMIT=180 VIA_OPEN=1 run speech; fi

say "$([ $FAIL = 0 ] && echo 'ALL PASSED' || echo 'FAILURES — see above')   (screenshots and logs: $OUT/$STAMP-*)"
exit $FAIL
