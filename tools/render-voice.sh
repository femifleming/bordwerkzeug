#!/bin/bash
# Pre-render the whole Tongval course with a local neural TTS engine into the app's voice cache:
#   ~/Library/Application Support/Tongval/voice/<engine>-<voice>/<sha1>.m4a (+ .json word times)
# Tongval.app plays these instantly; the Apple voice is only the fallback for text not in the cache.
#
#   tools/render-voice.sh                          # the winner: voxtral nl_female (see VOICES.md)
#   tools/render-voice.sh voxtral nl_male
#   tools/render-voice.sh piper nl_NL-pim-medium   # fast baseline (~4 min for the whole course)
#   tools/render-voice.sh chatterbox               # Chatterbox Multilingual, default built-in voice
#   tools/render-voice.sh xtts "Ana Florence"      # XTTS-v2 built-in speaker
#   tools/render-voice.sh --list                   # engines + voices
#   tools/render-voice.sh --lessons voxtral        # only lesson words/sentences/dialogs (units + lesson 0), stories later
#   tools/render-voice.sh --dialog voxtral nl_male  # only dialog lines (all speaker B ever says) — a few minutes
#   tools/render-voice.sh --text "Goedemorgen" voxtral nl_female     # render one string (test)
#   tools/render-voice.sh --verify voxtral nl_male  # also re-measure the clips that exist and redo the ones that ramble
#                                                    # or are cut short (see the length check in render_cache.py)
#   tools/render-voice.sh --asr-redo BAD.json voxtral nl_male   # redo the clips tools/check_clips.py heard saying more
#                                                    # than their text (new Voxtral takes are always checked by ear)
# Engines live in their own venvs under tools/ (see VOICES.md for how each was installed).
set -euo pipefail
cd "$(dirname "$0")/.."
CACHE="${TONGVAL_VOICE:-$HOME/Library/Application Support/Tongval/voice}"   # (Linux: TONGVAL_VOICE=~/.local/share/Tongval/voice)
if [ "${1:-}" = "--list" ]; then
  echo "voxtral:    nl_female nl_male        (venv-voxtral, mlx-community/Voxtral-4B-TTS-2603-mlx-4bit)"
  echo "chatterbox: <default> | path/to/reference.wav   (venv-chatterbox)"
  echo "xtts:       \"Ana Florence\" \"Claribel Dervla\" ...   (venv-xtts)"
  echo "piper:      $(ls tools/piper-voices/*.onnx 2>/dev/null | xargs -n1 basename | sed 's/\.onnx$//' | tr '\n' ' ')  (venv)"
  exit 0
fi
STR=$(mktemp); SUBSET=""; VERIFY=()
if [ "${1:-}" = "--asr-redo" ]; then VERIFY+=(--asr-redo "$2"); shift 2; fi
if [ "${1:-}" = "--verify" ]; then VERIFY+=(--verify); shift; fi
if [ "${1:-}" = "--lessons" ]; then SUBSET=lessons; shift; elif [ "${1:-}" = "--dialog" ]; then SUBSET=dialog; shift; fi
if [ "${1:-}" = "--text" ]; then printf '%s\n' "$2" > "$STR"; shift 2
else osascript -l JavaScript tools/extract-strings.js web/data $SUBSET > "$STR"; fi
ENGINE=${1:-voxtral}; VOICE=${2:-}
case "$ENGINE" in
  voxtral)    PY=tools/venv-voxtral/bin/python;    VOICE=${VOICE:-nl_female} ;;
  chatterbox) PY=tools/venv-chatterbox/bin/python; VOICE=${VOICE:-default} ;;
  xtts)       PY=tools/venv-xtts/bin/python;       VOICE=${VOICE:-Ana Florence} ;;
  piper)      PY=tools/venv/bin/python;            VOICE=${VOICE:-nl_NL-pim-medium} ;;
  *) echo "unknown engine $ENGINE (voxtral|chatterbox|xtts|piper)"; exit 1 ;;
esac
[ -x "$PY" ] || { echo "missing $PY — see VOICES.md for the install line"; exit 1; }
FOLDER="$ENGINE-$(echo "$VOICE" | tr ' /' '__')"
echo "$(wc -l < "$STR" | tr -d ' ') strings -> $CACHE/$FOLDER"
export HF_HOME="$PWD/tools/hf"
VARG=("--voice" "$VOICE"); [ "$VOICE" = default ] && VARG=()
"$PY" -I tools/render_cache.py --engine "$ENGINE" ${VARG[@]+"${VARG[@]}"} ${VERIFY[@]+"${VERIFY[@]}"} "$STR" "$CACHE/$FOLDER"
rm -f "$STR"
echo "cache: $(du -sh "$CACHE/$FOLDER" | cut -f1) — refocus Tongval to pick it up (Instellingen → Stem)."
