#!/usr/bin/env bash
# Fails when a build needs a newer system than it should.
#   Mac:    runs-on-old.sh 11.0 <program>...                      both processors, and that macOS or older
#   Linux:  runs-on-old.sh 2.35 <program | folder | AppImage>...  that glibc or older, every library inside counted
set -euo pipefail
max=$1; shift
newer() { [ "$1" != "$max" ] && [ "$(printf '%s\n' "$1" "$max" | sort -V | tail -1)" = "$1" ]; }
bad=0
for f in "$@"; do
  [ -e "$f" ] || { echo "$f is not there"; exit 1; }
  if [ "$(uname)" = Darwin ]; then
    for a in arm64 x86_64; do
      lipo "$f" -verify_arch $a || { echo "$f has no $a"; bad=1; continue; }
      need=$(vtool -arch $a -show-build "$f" | awk '$1 == "minos" || $1 == "version" { print $2; exit }')
      echo "$f ($a): macOS ${need:?}"; if newer "$need"; then bad=1; fi
    done
  else
    case "$f" in *.AppImage) f=$(realpath "$f"); d=$(mktemp -d); (cd "$d" && chmod +x "$f" && "$f" --appimage-extract > /dev/null); f=$d ;; esac
    need=$(find "$f" -type f -print0 | xargs -0 -n 50 sh -c 'objdump -T "$@" 2> /dev/null || true' sh | grep -oE 'GLIBC_[0-9.]+' | sed 's/GLIBC_//' | sort -Vu | tail -1)
    echo "$f: glibc ${need:?no glibc in it at all}"; if newer "$need"; then bad=1; fi
  fi
done
[ $bad = 0 ] || { echo "too new: it should run on $max"; exit 1; }
