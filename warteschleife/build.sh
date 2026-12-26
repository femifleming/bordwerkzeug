#!/bin/sh
# ./build.sh            build/warteschleife.app
# ./build.sh install    and copy it to /Applications
set -e
cd "$(dirname "$0")"
APP=build/warteschleife.app
rm -rf "$APP"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos14.0" -o "$APP/Contents/MacOS/warteschleife" app/Sources/*.swift
cp app/Info.plist "$APP/Contents/"; cp app/AppIcon.icns "$APP/Contents/Resources/"; cp -R web "$APP/Contents/Resources/web"
codesign --force -s - "$APP" 2>/dev/null
echo "built $APP"
if [ "$1" = "install" ]; then rm -rf /Applications/warteschleife.app; cp -R "$APP" /Applications/; echo "installed /Applications/warteschleife.app"; fi
