#!/bin/bash
# Build Tongval.app (native shell + web course) and install it.
set -euo pipefail
cd "$(dirname "$0")"
OUT=build/Tongval.app
rm -rf build && mkdir -p "$OUT/Contents/MacOS" "$OUT/Contents/Resources"
swiftc -O -swift-version 5 mac/main.swift -o "$OUT/Contents/MacOS/Tongval" \
  -framework Cocoa -framework WebKit -framework AVFoundation -framework Speech
rsync -a --exclude SCHEMA.md web/ "$OUT/Contents/Resources/web/"
# icon (house style: one Septambres Neau glyph, one colour on one colour)
ICON=build/AppIcon.iconset; mkdir -p "$ICON"
python3 ~/obliqsound/app/mkicon.py "Tongval" build/icon.png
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
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.education</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSMicrophoneUsageDescription</key><string>Tongval luistert als je Nederlands spreekt, om je uitspraak te controleren.</string>
<key>NSSpeechRecognitionUsageDescription</key><string>Tongval herkent je Nederlandse zinnen om je uitspraak te beoordelen.</string>
</dict></plist>
PL
codesign --force --deep -s - "$OUT"
DEST=/Applications; [ -w "$DEST" ] || DEST=~/Applications
rm -rf "$DEST/Tongval.app" && cp -R "$OUT" "$DEST/"
echo "installed: $DEST/Tongval.app"
