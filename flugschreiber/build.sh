#!/bin/sh
# Builds build/Flugschreiber.app from app/ (Swift shell) and web/ (the interface). No Xcode project needed.
#   ./build.sh            build
#   ./build.sh install    build and copy to /Applications
set -e
cd "$(dirname "$0")"
APP=build/Flugschreiber.app
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$APP/Contents/Frameworks"
# macOS 11 (app/Info.plist says the same), both kinds of processor in one program
for A in arm64 x86_64; do
  swiftc -O -swift-version 5 -target $A-apple-macos11.0 -o build/flug-$A app/Sources/*.swift -Xlinker -rpath -Xlinker @executable_path/../Frameworks \
    -framework Cocoa -framework WebKit -framework NaturalLanguage -framework PDFKit -framework UserNotifications -framework EventKit
done
lipo -create build/flug-arm64 build/flug-x86_64 -output "$APP/Contents/MacOS/Flugschreiber"
rm build/flug-arm64 build/flug-x86_64
# macOS 11 has no Swift concurrency of its own: Apple's library for it goes along (newer systems use theirs)
cp "$(dirname "$(xcrun -f swiftc)")/../lib/swift-5.5/macosx/libswift_Concurrency.dylib" "$APP/Contents/Frameworks/"
cp app/Info.plist "$APP/Contents/Info.plist"
cp -R web "$APP/Contents/Resources/web"
cp app/Resources/* "$APP/Contents/Resources/"
[ -f app/AppIcon.icns ] && cp app/AppIcon.icns "$APP/Contents/Resources/AppIcon.icns"
find "$APP" -exec xattr -c {} \; 2>/dev/null || true   # Finder detritus from the web tree would make codesign --deep refuse the bundle
codesign --force --deep -s - "$APP"
echo "built $APP"
if [ "$1" = "install" ]; then
  rm -rf /Applications/Flugschreiber.app
  cp -R "$APP" /Applications/Flugschreiber.app
  echo "installed /Applications/Flugschreiber.app"
fi
