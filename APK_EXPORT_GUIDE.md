# Android APK Export Guide — কিরে ফকিন্নি, ডিম ? 🥹

Everything required to export the exact game into an Android `.apk` is already configured without changing any gameplay, skins, or UI.

---

## Included Export Files
- `public/manifest.webmanifest` — Complete PWA manifest (`fullscreen`, `landscape`, separate `any` + `maskable` icons).
- `public/sw.js` — Offline Service Worker (caches app shell & fonts without interfering with multiplayer WebSockets).
- `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/pwa-maskable-512x512.png`, `public/apple-touch-icon.png`, `public/icon.svg` — Ready-made app icons.
- `capacitor.config.json` — Native Android Capacitor wrapper configuration (`com.kirefokinni.wormszone`).
- `android-export/build-apk.sh` — One-command automated APK build script (also enables hardware acceleration, landscape fullscreen, and generates Android `mipmap-*` launcher icons).
- `.github/workflows/build-android-apk.yml` — Free automatic cloud APK builder via GitHub Actions.

---

## Option 1: Fastest Online APK (No PC or Android Studio) — PWABuilder
1. Open **https://www.pwabuilder.com** in your browser.
2. Paste your deployed **Shared App URL**.
3. Click **Start** → **Package For Stores** → **Android**.
4. Click **Generate Package** and download the `.zip` containing your ready-to-install `.apk` (and Play Store `.aab`).

---

## Option 2: Free Cloud Standalone Offline APK — GitHub Actions
1. Download / export this project and push it to a GitHub repository.
2. Open the **Actions** tab on GitHub.
3. Click **Build Android APK** → **Run workflow** (it also runs automatically on every push to `main`).
4. When the green checkmark finishes (~3–4 minutes), download **`kire-fokinni-dim-debug-apk`** from **Artifacts**, unzip it, and install `app-debug.apk` on your Android phone.

> **Note:** Enable **Install from unknown sources** on Android when installing `app-debug.apk` directly.

---

## Option 3: Build Locally on PC / Mac (Android Studio / Gradle)
**Requirements:** Node.js 20+, Java 21 (JDK), and Android SDK (`ANDROID_HOME` set).

```bash
chmod +x android-export/build-apk.sh
./android-export/build-apk.sh
```

Output APKs:
- **Installable Debug APK:** `android/app/build/outputs/apk/debug/app-debug.apk`
- **Unsigned Release APK:** `android/app/build/outputs/apk/release/app-release-unsigned.apk`

To open in Android Studio to sign a Play Store release APK:
```bash
npx cap open android
```

---

## Direct Install Without APK (Android Chrome)
Open the game in Android Chrome and tap **Settings → Options → Install App** (or Chrome's ⋮ menu → **Install app**) to add it to your home screen in fullscreen offline mode.
