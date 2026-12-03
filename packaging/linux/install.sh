#!/bin/sh
# umleitung: put the app in ~/.local/bin with a launcher entry and its icon
set -e
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p ~/.local/bin ~/.local/share/applications ~/.local/share/icons/hicolor/256x256/apps
cp "$here/umleitung" ~/.local/bin/umleitung
cp "$here/umleitung.desktop" ~/.local/share/applications/umleitung.desktop
cp "$here/umleitung.png" ~/.local/share/icons/hicolor/256x256/apps/umleitung.png
echo "umleitung is in ~/.local/bin (and in your launcher)"
