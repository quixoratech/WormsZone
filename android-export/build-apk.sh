#!/usr/bin/env bash
# Automated Android APK Builder (Capacitor + Gradle)
# Packages the exact built game (dist/) into a standalone offline-ready Android APK
# with true edge-to-edge immersive fullscreen (notch/cutout support) and native Downloads saver.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> 1/5 Installing project dependencies..."
if [ -f "package-lock.json" ]; then
  npm ci || npm install --legacy-peer-deps
else
  npm install || npm install --legacy-peer-deps
fi

echo "==> 2/5 Building production web game (dist/)..."
npm run build

echo "==> 3/5 Installing Capacitor Android CLI (no game files touched)..."
npm install --no-save --legacy-peer-deps @capacitor/core@7 @capacitor/cli@7 @capacitor/android@7

if [ ! -d "android" ]; then
  echo "==> 4/5 Generating native Android project..."
  npx cap add android
else
  echo "==> 4/5 Syncing existing native Android project..."
fi

# Configure true landscape fullscreen, hardware acceleration, largeHeap (prevents replay OOM) & storage perms
MANIFEST="android/app/src/main/AndroidManifest.xml"
if [ -f "$MANIFEST" ]; then
  node -e '
    const fs = require("fs");
    let xml = fs.readFileSync(process.argv[1], "utf8");
    if (!xml.includes("android:hardwareAccelerated")) {
      xml = xml.replace("<application", "<application android:hardwareAccelerated=\"true\"");
    }
    if (!xml.includes("android:largeHeap")) {
      xml = xml.replace("<application", "<application android:largeHeap=\"true\"");
    }
    if (!xml.includes("android:screenOrientation")) {
      xml = xml.replace("<activity", "<activity android:screenOrientation=\"sensorLandscape\"");
    } else {
      xml = xml.replace(/android:screenOrientation="[^"]*"/, "android:screenOrientation=\"sensorLandscape\"");
    }
    if (!xml.includes("android:resizeableActivity")) {
      xml = xml.replace("<activity", "<activity android:resizeableActivity=\"false\"");
    }
    if (!xml.includes("WRITE_EXTERNAL_STORAGE")) {
      xml = xml.replace(
        "<application",
        "<uses-permission android:name=\"android.permission.WRITE_EXTERNAL_STORAGE\" android:maxSdkVersion=\"28\" />\n    <application"
      );
    }
    fs.writeFileSync(process.argv[1], xml, "utf8");
  ' "$MANIFEST"
fi

# Configure edge-to-edge fullscreen styles including notch / punch-hole display cutout shortEdges
VALUES_DIR="android/app/src/main/res/values"
VALUES_V28_DIR="android/app/src/main/res/values-v28"
mkdir -p "$VALUES_DIR" "$VALUES_V28_DIR"

cat > "$VALUES_DIR/styles.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="Theme.AppCompat.Light.DarkActionBar">
        <item name="colorPrimary">#121c54</item>
        <item name="colorPrimaryDark">#0d1542</item>
        <item name="colorAccent">#ffe838</item>
        <item name="android:windowBackground">#121c54</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:windowFullscreen">true</item>
        <item name="android:windowContentOverlay">@null</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
        <item name="android:windowBackground">#121c54</item>
        <item name="android:background">#121c54</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:windowFullscreen">true</item>
        <item name="android:windowBackground">#121c54</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
    </style>
</resources>
EOF

cat > "$VALUES_V28_DIR/styles.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:windowFullscreen">true</item>
        <item name="android:windowContentOverlay">@null</item>
        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
        <item name="android:windowBackground">#121c54</item>
        <item name="android:background">#121c54</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:windowFullscreen">true</item>
        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>
        <item name="android:windowBackground">#121c54</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
    </style>
</resources>
EOF

# Patch MainActivity.java for sticky immersive edge-to-edge fullscreen + native Downloads file saver
MAIN_ACTIVITY=$(find android/app/src/main/java -name "MainActivity.java" | head -n 1 || true)
if [ -n "$MAIN_ACTIVITY" ] && [ -f "$MAIN_ACTIVITY" ]; then
  PKG_LINE=$(grep -m1 '^package ' "$MAIN_ACTIVITY" || echo "package com.kirefokinni.wormszone;")
  cat > "$MAIN_ACTIVITY" <<EOF
$PKG_LINE

import android.content.ContentResolver;
import android.content.ContentValues;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        enableImmersiveFullscreen();
        setupWebViewBridge();
    }

    @Override
    public void onResume() {
        super.onResume();
        enableImmersiveFullscreen();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableImmersiveFullscreen();
        }
    }

    private void enableImmersiveFullscreen() {
        Window window = getWindow();
        if (window == null) return;

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        WindowCompat.setDecorFitsSystemWindows(window, false);
        View decor = window.getDecorView();
        if (decor != null) {
            WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(window, decor);
            if (controller != null) {
                controller.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
                controller.hide(WindowInsetsCompat.Type.systemBars());
            }

            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
                decor.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                );
            }
        }
    }

    private void setupWebViewBridge() {
        if (this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;

        WebSettings settings = webView.getSettings();
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(false);
        settings.setTextZoom(100);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        webView.setInitialScale(0);
        webView.setBackgroundColor(Color.parseColor("#121c54"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.addJavascriptInterface(new AndroidFileSaverBridge(), "AndroidFileSaver");
    }

    private static class ActiveFileStream {
        final OutputStream out;
        final Uri mediaUri;
        final File legacyFile;
        final String safeName;
        final String safeMime;

        ActiveFileStream(OutputStream out, Uri mediaUri, File legacyFile, String safeName, String safeMime) {
            this.out = out;
            this.mediaUri = mediaUri;
            this.legacyFile = legacyFile;
            this.safeName = safeName;
            this.safeMime = safeMime;
        }
    }

    private final java.util.concurrent.ConcurrentHashMap<String, ActiveFileStream> activeStreams =
        new java.util.concurrent.ConcurrentHashMap<>();

    private class AndroidFileSaverBridge {
        @JavascriptInterface
        public String openStream(String fileName, String mimeType) {
            try {
                String safeName = (fileName == null || fileName.isEmpty())
                    ? ("wormszone-" + System.currentTimeMillis() + ".bin")
                    : fileName.replaceAll("[^a-zA-Z0-9._-]", "_");
                String safeMime = (mimeType == null || mimeType.isEmpty())
                    ? "application/octet-stream"
                    : mimeType;
                String id = java.util.UUID.randomUUID().toString();

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/WormsZone");
                    values.put(MediaStore.Downloads.IS_PENDING, 1);

                    ContentResolver resolver = getContentResolver();
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return "ERR:mediastore_insert";
                    OutputStream raw = resolver.openOutputStream(uri);
                    if (raw == null) {
                        resolver.delete(uri, null, null);
                        return "ERR:stream";
                    }
                    OutputStream buffered = new java.io.BufferedOutputStream(raw, 65536);
                    activeStreams.put(id, new ActiveFileStream(buffered, uri, null, safeName, safeMime));
                    return "OK:" + id;
                } else {
                    File dir = new File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                        "WormsZone"
                    );
                    if (!dir.exists()) dir.mkdirs();
                    File outFile = new File(dir, safeName);
                    OutputStream buffered = new java.io.BufferedOutputStream(new FileOutputStream(outFile), 65536);
                    activeStreams.put(id, new ActiveFileStream(buffered, null, outFile, safeName, safeMime));
                    return "OK:" + id;
                }
            } catch (Throwable t) {
                return "ERR:" + t.getClass().getSimpleName();
            }
        }

        @JavascriptInterface
        public String writeStreamChunk(String streamId, String base64Chunk) {
            try {
                if (streamId == null || base64Chunk == null) return "ERR:args";
                ActiveFileStream entry = activeStreams.get(streamId);
                if (entry == null) return "ERR:missing";
                if (base64Chunk.isEmpty()) return "OK";
                byte[] bytes = Base64.decode(base64Chunk, Base64.DEFAULT);
                synchronized (entry) {
                    entry.out.write(bytes);
                }
                return "OK";
            } catch (Throwable t) {
                return "ERR:" + t.getClass().getSimpleName();
            }
        }

        @JavascriptInterface
        public String closeStream(String streamId) {
            if (streamId == null) return "ERR:args";
            ActiveFileStream entry = activeStreams.remove(streamId);
            if (entry == null) return "ERR:missing";
            try {
                synchronized (entry) {
                    entry.out.flush();
                    entry.out.close();
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && entry.mediaUri != null) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    getContentResolver().update(entry.mediaUri, values, null, null);
                } else if (entry.legacyFile != null) {
                    MediaScannerConnection.scanFile(
                        getApplicationContext(),
                        new String[]{entry.legacyFile.getAbsolutePath()},
                        new String[]{entry.safeMime},
                        null
                    );
                }
                return "OK:Downloads/WormsZone/" + entry.safeName;
            } catch (Throwable t) {
                return "ERR:" + t.getClass().getSimpleName();
            }
        }

        @JavascriptInterface
        public void abortStream(String streamId) {
            if (streamId == null) return;
            ActiveFileStream entry = activeStreams.remove(streamId);
            if (entry == null) return;
            try {
                synchronized (entry) {
                    entry.out.close();
                }
            } catch (Throwable ignored) {
            }
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && entry.mediaUri != null) {
                    getContentResolver().delete(entry.mediaUri, null, null);
                } else if (entry.legacyFile != null && entry.legacyFile.exists()) {
                    entry.legacyFile.delete();
                }
            } catch (Throwable ignored) {
            }
        }

        @JavascriptInterface
        public String saveBase64File(String base64Data, String fileName, String mimeType) {
            try {
                if (base64Data == null || base64Data.isEmpty()) {
                    return "ERR:empty";
                }
                int comma = base64Data.indexOf(',');
                String cleanB64 = comma >= 0 ? base64Data.substring(comma + 1) : base64Data;
                byte[] bytes = Base64.decode(cleanB64, Base64.DEFAULT);
                String safeName = (fileName == null || fileName.isEmpty())
                    ? ("wormszone-" + System.currentTimeMillis() + ".bin")
                    : fileName.replaceAll("[^a-zA-Z0-9._-]", "_");
                String safeMime = (mimeType == null || mimeType.isEmpty())
                    ? "application/octet-stream"
                    : mimeType;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/WormsZone");
                    values.put(MediaStore.Downloads.IS_PENDING, 1);

                    ContentResolver resolver = getContentResolver();
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return "ERR:mediastore_insert";

                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) return "ERR:stream";
                        out.write(bytes);
                        out.flush();
                    }
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    return "OK:Downloads/WormsZone/" + safeName;
                } else {
                    File dir = new File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                        "WormsZone"
                    );
                    if (!dir.exists()) dir.mkdirs();
                    File outFile = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    MediaScannerConnection.scanFile(
                        getApplicationContext(),
                        new String[]{outFile.getAbsolutePath()},
                        new String[]{safeMime},
                        null
                    );
                    return "OK:Downloads/WormsZone/" + safeName;
                }
            } catch (Throwable t) {
                return "ERR:" + t.getClass().getSimpleName();
            }
        }
    }
}
EOF
  echo "==> Patched $MAIN_ACTIVITY with immersive fullscreen & native file saver."
fi

# Copy crisp launcher icons into Android mipmap folders if ImageMagick is available
IM_CMD=""
if command -v magick >/dev/null 2>&1; then
  IM_CMD="magick"
elif command -v convert >/dev/null 2>&1; then
  IM_CMD="convert"
fi

if [ -f "public/pwa-512x512.png" ] && [ -n "$IM_CMD" ]; then
  RES_DIR="android/app/src/main/res"
  declare -A SIZES=( ["mdpi"]=48 ["hdpi"]=72 ["xhdpi"]=96 ["xxhdpi"]=144 ["xxxhdpi"]=192 )
  for dpi in "${!SIZES[@]}"; do
    sz="${SIZES[$dpi]}"
    dir="$RES_DIR/mipmap-$dpi"
    mkdir -p "$dir"
    "$IM_CMD" public/pwa-512x512.png -resize "${sz}x${sz}!" "$dir/ic_launcher.png" || true
    "$IM_CMD" public/pwa-maskable-512x512.png -resize "${sz}x${sz}!" "$dir/ic_launcher_round.png" || true
    "$IM_CMD" public/pwa-maskable-512x512.png -resize "${sz}x${sz}!" "$dir/ic_launcher_foreground.png" || true
  done
fi

npx cap sync android

echo "==> 5/5 Compiling Android APKs with Gradle..."
cd android
chmod +x ./gradlew
./gradlew assembleDebug assembleRelease --no-daemon

echo ""
echo "=========================================="
echo " APK BUILD COMPLETE!"
echo "=========================================="
echo "Installable Debug APK:"
echo "  android/app/build/outputs/apk/debug/app-debug.apk"
echo "Release Unsigned APK (sign before Play Store):"
echo "  android/app/build/outputs/apk/release/app-release-unsigned.apk"
