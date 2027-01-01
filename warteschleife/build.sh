#!/bin/sh
# ./build.sh            build/warteschleife.app
# ./build.sh install    and copy it to /Applications
set -e
cd "$(dirname "$0")"
APP=${OUT:-build}/warteschleife.app
rm -rf "$APP"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
[ "$1" = "dev" ] && KIND=debug || KIND=release
# both kinds of processor in one program (dev: this Mac's only); macOS 14, as app/Info.plist says
export MACOSX_DEPLOYMENT_TARGET=14.0
[ $KIND = release ] && ARCHS="arm64 x86_64" || ARCHS=$(uname -m)
T=$(mktemp -d)
for A in $ARCHS; do
  R=$([ $A = arm64 ] && echo aarch64 || echo x86_64)-apple-darwin
  (cd werk && cargo build --quiet --target $R $([ $KIND = release ] && echo --release))
  cp werk/target/$R/$KIND/werk $T/werk-$A
  swiftc -O -swift-version 5 -target $A-apple-macos14.0 -o $T/app-$A app/Sources/*.swift
done
lipo -create $T/app-* -output "$APP/Contents/MacOS/warteschleife"
lipo -create $T/werk-* -output "$APP/Contents/MacOS/werk"
rm -r $T
cp app/Info.plist "$APP/Contents/"; cp app/AppIcon.icns "$APP/Contents/Resources/"; cp -R web "$APP/Contents/Resources/web"
find "$APP" -exec xattr -c {} \; 2>/dev/null || true   # stray .Icon files in web/ carry Finder xattrs that make codesign refuse the bundle
codesign --force -s - "$APP/Contents/MacOS/werk"; codesign --force -s - "$APP"
echo "built $APP"
if [ "$1" = "install" ]; then rm -rf /Applications/warteschleife.app; cp -R "$APP" /Applications/; echo "installed /Applications/warteschleife.app"; fi
