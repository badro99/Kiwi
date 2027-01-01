#!/bin/sh
# Builds « Kiwi Imprimante.app » (Intel and Apple Silicon in one file), then
#   dist/kiwi-imprimante-mac          the bare program the app replaces itself with
#   dist/Kiwi-Imprimante-Mac.zip      what people download
# Ad-hoc signature only: without an Apple developer account macOS asks once to confirm.
set -eu
cd "$(dirname "$0")"
VERSION=$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)
T="${CARGO_TARGET_DIR:-target}"
for a in aarch64-apple-darwin x86_64-apple-darwin; do
  MACOSX_DEPLOYMENT_TARGET=11.0 cargo build --release --locked --target "$a"
done
APP="dist/Kiwi Imprimante.app"
rm -rf "$APP" dist/icon.iconset
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" dist/icon.iconset
lipo -create -output dist/kiwi-imprimante-mac "$T/aarch64-apple-darwin/release/kiwi-printer-bridge" "$T/x86_64-apple-darwin/release/kiwi-printer-bridge"
codesign --force --sign - --identifier com.kiwi.imprimante dist/kiwi-imprimante-mac
cp dist/kiwi-imprimante-mac "$APP/Contents/MacOS/kiwi-imprimante"
for s in 16 32 128 256 512; do
  sips -z $s $s icon/kiwi-1024.png --out dist/icon.iconset/icon_${s}x${s}.png >/dev/null
  sips -z $((s*2)) $((s*2)) icon/kiwi-1024.png --out dist/icon.iconset/icon_${s}x${s}@2x.png >/dev/null
done
iconutil -c icns dist/icon.iconset -o "$APP/Contents/Resources/kiwi.icns"
rm -rf dist/icon.iconset
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Kiwi Imprimante</string>
<key>CFBundleDisplayName</key><string>Kiwi Imprimante</string>
<key>CFBundleIdentifier</key><string>com.kiwi.imprimante</string>
<key>CFBundleExecutable</key><string>kiwi-imprimante</string>
<key>CFBundleIconFile</key><string>kiwi</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$VERSION</string>
<key>CFBundleVersion</key><string>$VERSION</string>
<key>LSMinimumSystemVersion</key><string>11.0</string>
<key>LSUIElement</key><true/>
<key>NSLocalNetworkUsageDescription</key><string>Kiwi Imprimante envoie vos tickets à l’imprimante de votre réseau.</string>
</dict></plist>
PLIST
codesign --force --sign - "$APP"
rm -f dist/Kiwi-Imprimante-Mac.zip
ditto -c -k --keepParent "$APP" dist/Kiwi-Imprimante-Mac.zip
ls -l dist
