#!/bin/sh
# ./build.sh            build/warteschleife.app
# ./build.sh install    and copy it to /Applications
set -e
cd "$(dirname "$0")"
APP=build/warteschleife.app
rm -rf "$APP"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
# both kinds of processor in one program
for A in arm64 x86_64; do swiftc -O -swift-version 5 -target $A-apple-macos14.0 -o build/$A app/Sources/*.swift; done
lipo -create build/arm64 build/x86_64 -output "$APP/Contents/MacOS/warteschleife"; rm build/arm64 build/x86_64
cp app/Info.plist "$APP/Contents/"; cp app/AppIcon.icns "$APP/Contents/Resources/"; cp -R web "$APP/Contents/Resources/web"
codesign --force -s - "$APP" 2>/dev/null
echo "built $APP"
if [ "$1" = "install" ]; then rm -rf /Applications/warteschleife.app; cp -R "$APP" /Applications/; echo "installed /Applications/warteschleife.app"; fi
