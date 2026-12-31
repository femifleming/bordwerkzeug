#!/bin/sh
# Builds build/Flugschreiber.app from app/ (Swift shell) and web/ (the interface). No Xcode project needed.
#   ./build.sh            build
#   ./build.sh install    build and copy to /Applications
set -e
cd "$(dirname "$0")"
APP=build/Flugschreiber.app
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos14.0" -o "$APP/Contents/MacOS/Flugschreiber" app/Sources/*.swift \
  -framework Cocoa -framework WebKit -framework NaturalLanguage -framework PDFKit -framework UserNotifications -framework EventKit
cp app/Info.plist "$APP/Contents/Info.plist"
cp -R web "$APP/Contents/Resources/web"
cp app/Resources/* "$APP/Contents/Resources/"
cp app/AppIcon.icns "$APP/Contents/Resources/AppIcon.icns" 2>/dev/null || true
find "$APP" -exec xattr -c {} \; 2>/dev/null || true   # Finder detritus from the web tree would make codesign --deep refuse the bundle
codesign --force --deep -s - "$APP"
echo "built $APP"
if [ "$1" = "install" ]; then
  rm -rf /Applications/Flugschreiber.app
  cp -R "$APP" /Applications/Flugschreiber.app
  echo "installed /Applications/Flugschreiber.app"
fi
