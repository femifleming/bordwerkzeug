#!/bin/zsh
# builds putz.app (and with --install copies it to /Applications)
set -e
cd "${0:A:h}"
APP=build/putz.app
rm -rf $APP
mkdir -p $APP/Contents/MacOS $APP/Contents/Resources/fonts
MIN=12.0   # the oldest macOS it runs on; both kinds of processor in one program
for A in arm64 x86_64; do
  swiftc -O -swift-version 5 -target $A-apple-macos$MIN \
      -parse-as-library -module-name putz \
      -o build/putz-$A Sources/*.swift -lsqlite3
done
lipo -create build/putz-arm64 build/putz-x86_64 -output $APP/Contents/MacOS/putz
rm build/putz-arm64 build/putz-x86_64
cp Resources/fonts/*.ttf $APP/Contents/Resources/fonts/
cp Resources/themes.js $APP/Contents/Resources/
[ -f Resources/AppIcon.icns ] && cp Resources/AppIcon.icns $APP/Contents/Resources/
cat > $APP/Contents/Info.plist <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>putz</string>
  <key>CFBundleDisplayName</key><string>putz</string>
  <key>CFBundleIdentifier</key><string>com.faltung.putz</string>
  <key>CFBundleExecutable</key><string>putz</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.7.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>LSMinimumSystemVersion</key><string>$MIN</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>LSApplicationCategoryType</key><string>public.app-category.utilities</string>
  <key>NSAppleEventsUsageDescription</key><string>putz asks System Events for your login items and the Finder to remove apps installed by a package.</string>
</dict></plist>
EOF
codesign --force --deep -s - $APP
echo "built $APP"
if [[ "$1" == "--install" ]]; then
  rm -rf /Applications/putz.app
  cp -R $APP /Applications/putz.app
  echo "installed /Applications/putz.app"
fi
