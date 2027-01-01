#!/bin/bash
# Build Tongval.app (native shell + web course) and install it.
#   ./build.sh               build, install to /Applications (quits a running Tongval first and reopens it)
#   ./build.sh --no-install  build only (build/Tongval.app) — what tests/run.sh uses
# Signing: with the Apple Development identity named in .sign-identity (a SHA-1 from `security find-identity -v
# -p codesigning`), so macOS keeps the microphone and speech-recognition permission across rebuilds — an ad-hoc
# signature changes with every build and macOS asks again each time. Without that file (or TONGVAL_SIGN=<identity>)
# the build is signed ad-hoc. The identity is pinned on purpose: this keychain holds two with the same name and only
# one of them may be used by codesign without a keychain prompt.
set -euo pipefail
cd "$(dirname "$0")"
INSTALL=1; [ "${1:-}" = "--no-install" ] && INSTALL=0
OUT=build/Tongval.app
rm -rf build && mkdir -p "$OUT/Contents/MacOS" "$OUT/Contents/Resources"
MIN=11.0   # the oldest macOS it runs on; both kinds of processor in one program
for A in arm64 x86_64; do
  swiftc -O -swift-version 5 -target $A-apple-macos$MIN mac/main.swift -o build/tongval-$A \
    -framework Cocoa -framework WebKit -framework AVFoundation -framework Speech
done
lipo -create build/tongval-arm64 build/tongval-x86_64 -output "$OUT/Contents/MacOS/Tongval"
rsync -a --exclude SCHEMA.md web/ "$OUT/Contents/Resources/web/"
# icon (house style: one Septambres Neau glyph, one colour on one colour)
ICON=build/AppIcon.iconset; mkdir -p "$ICON"
if [ -f ~/obliqsound/app/mkicon.py ]; then python3 ~/obliqsound/app/mkicon.py "Tongval" build/icon.png
else cp mac/icon.png build/icon.png; fi   # (the same icon, rendered once: for builds without the icon script, e.g. CI)
for s in 16 32 128 256 512; do
  sips -z $s $s build/icon.png --out "$ICON/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) build/icon.png --out "$ICON/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICON" -o "$OUT/Contents/Resources/AppIcon.icns"
cat > "$OUT/Contents/Info.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Tongval</string>
<key>CFBundleDisplayName</key><string>Tongval</string>
<key>CFBundleIdentifier</key><string>local.tongval</string>
<key>CFBundleExecutable</key><string>Tongval</string>
<key>CFBundleIconFile</key><string>AppIcon.icns</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.2</string>
<key>CFBundleVersion</key><string>3</string>
<key>LSMinimumSystemVersion</key><string>$MIN</string>
<key>LSApplicationCategoryType</key><string>public.app-category.education</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSMicrophoneUsageDescription</key><string>Tongval luistert als je Nederlands spreekt, om je uitspraak te controleren.</string>
<key>NSSpeechRecognitionUsageDescription</key><string>Tongval herkent je Nederlandse zinnen om je uitspraak te beoordelen.</string>
</dict></plist>
PL
SIGN=${TONGVAL_SIGN:-$(cat .sign-identity 2>/dev/null || true)}; SIGN=${SIGN:--}
# codesign must never wait for a keychain dialog: give it two minutes, then fall back to ad-hoc
sign() { codesign --force --deep -s "$1" "$OUT" 2>/dev/null & local p=$! t=0
  while kill -0 $p 2>/dev/null; do sleep 0.2; t=$((t+1)); [ $t -gt 600 ] && { kill $p 2>/dev/null; wait $p 2>/dev/null; return 1; }; done; wait $p; }
if ! sign "$SIGN"; then echo "signing with $SIGN failed — falling back to an ad-hoc signature (macOS will ask for the microphone again)"; SIGN=-; rm -f "$OUT/Contents/MacOS/"*.cstemp; codesign --force --deep -s - "$OUT"; fi
echo "built: $OUT (signed: $SIGN)"
[ "$INSTALL" = 1 ] || exit 0
DEST=/Applications; [ -w "$DEST" ] || DEST=~/Applications
# a running Tongval is asked to quit (it saves its progress on the way out) and is reopened afterwards
WAS=0
if pgrep -f "$DEST/Tongval.app/Contents/MacOS/Tongval" >/dev/null; then
  WAS=1; osascript -e 'tell application id "local.tongval" to quit' >/dev/null 2>&1 || true
  for _ in $(seq 1 50); do pgrep -f "$DEST/Tongval.app/Contents/MacOS/Tongval" >/dev/null || break; sleep 0.2; done
fi
rm -rf "$DEST/Tongval.app" && cp -R "$OUT" "$DEST/"
echo "installed: $DEST/Tongval.app"
[ "$WAS" = 1 ] && open "$DEST/Tongval.app" && echo "reopened Tongval"
exit 0
