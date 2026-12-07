#!/usr/bin/env bash
# Automated Android APK Builder (Capacitor + Gradle)
# Packages the exact built game (dist/) into a standalone offline-ready Android APK
# without modifying any game source code.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> 1/5 Installing project dependencies..."
npm ci || npm install

echo "==> 2/5 Building production web game (dist/)..."
npm run build

echo "==> 3/5 Installing Capacitor Android CLI (no game files touched)..."
npm install --no-save @capacitor/core @capacitor/cli @capacitor/android

if [ ! -d "android" ]; then
  echo "==> 4/5 Generating native Android project..."
  npx cap add android
else
  echo "==> 4/5 Syncing existing native Android project..."
fi

# Configure landscape fullscreen & hardware acceleration inside AndroidManifest.xml
MANIFEST="android/app/src/main/AndroidManifest.xml"
if [ -f "$MANIFEST" ]; then
  node -e '
    const fs = require("fs");
    let xml = fs.readFileSync(process.argv[1], "utf8");
    if (!xml.includes("android:hardwareAccelerated")) {
      xml = xml.replace("<application", "<application android:hardwareAccelerated=\"true\"");
    }
    if (!xml.includes("android:screenOrientation")) {
      xml = xml.replace("<activity", "<activity android:screenOrientation=\"sensorLandscape\"");
    }
    fs.writeFileSync(process.argv[1], xml, "utf8");
  ' "$MANIFEST"
fi

# Copy crisp launcher icons into Android mipmap folders if ImageMagick convert is available
if [ -f "public/pwa-512x512.png" ] && command -v convert >/dev/null 2>&1; then
  RES_DIR="android/app/src/main/res"
  declare -A SIZES=( ["mdpi"]=48 ["hdpi"]=72 ["xhdpi"]=96 ["xxhdpi"]=144 ["xxxhdpi"]=192 )
  for dpi in "${!SIZES[@]}"; do
    sz="${SIZES[$dpi]}"
    dir="$RES_DIR/mipmap-$dpi"
    mkdir -p "$dir"
    convert public/pwa-512x512.png -resize "${sz}x${sz}!" "$dir/ic_launcher.png"
    convert public/pwa-maskable-512x512.png -resize "${sz}x${sz}!" "$dir/ic_launcher_round.png"
    convert public/pwa-maskable-512x512.png -resize "${sz}x${sz}!" "$dir/ic_launcher_foreground.png"
  done
fi

npx cap sync android

echo "==> 5/5 Compiling Android APKs with Gradle..."
cd android
chmod +x ./gradlew
./gradlew assembleDebug assembleRelease

echo ""
echo "=========================================="
echo " APK BUILD COMPLETE!"
echo "=========================================="
echo "Installable Debug APK:"
echo "  android/app/build/outputs/apk/debug/app-debug.apk"
echo "Release Unsigned APK (sign before Play Store):"
echo "  android/app/build/outputs/apk/release/app-release-unsigned.apk"
