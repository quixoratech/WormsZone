import React, { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    install,
  };
}

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return (
      <div className="w-full flex items-center justify-between bg-[#193673]/90 border border-[#5eff42]/45 rounded-xl px-3 py-2 text-xs font-extrabold text-[#9fffa0]">
        <span>📱 App Installed</span>
        <span className="text-[10px] font-black">Fullscreen Mode</span>
      </div>
    );
  }

  return (
    <>
      <div className="w-full bg-[#1b3c82]/90 border border-[#7fb3ff]/40 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-black text-white leading-tight">
            📱 Install / Android APK Ready
          </div>
          <div className="text-[10px] font-bold text-[#c6deff] leading-tight mt-0.5">
            {isInstallable
              ? 'Install directly to home screen (offline ready)'
              : isIOS
                ? 'Tap for Safari Add to Home Screen steps'
                : 'PWA & Capacitor APK configs included in project'}
          </div>
        </div>
        {isInstallable ? (
          <button
            type="button"
            onClick={() => void install()}
            className="wz-btn-green px-3 py-1.5 rounded-lg text-[11px] font-black shrink-0 cursor-pointer"
          >
            Install App
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className="wz-btn-blue px-3 py-1.5 rounded-lg text-[11px] font-black shrink-0 cursor-pointer"
          >
            {isIOS ? 'Install iOS' : 'APK Steps'}
          </button>
        )}
      </div>

      {showGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#10295c] border-2 border-[#7fb3ff] p-4 shadow-2xl text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-bold text-[#ffe838] wz-text-stroke">
              {isIOS ? 'Install on iPhone / iPad' : 'Install or Export Android APK'}
            </h3>
            {isIOS ? (
              <p className="mt-2 text-xs font-bold text-white/90 leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
                <br />
                3. Launch from your home screen in fullscreen.
              </p>
            ) : (
              <div className="mt-2 space-y-2 text-[11px] font-bold text-white/90 leading-relaxed">
                <p>
                  <strong className="text-[#72ff59]">Quick Install (Android Chrome):</strong> Open the
                  shared app URL in Chrome → tap ⋮ menu → <strong>Install app</strong>.
                </p>
                <p>
                  <strong className="text-[#45e6ff]">1-Click Online APK:</strong> Paste the shared
                  app URL into <strong>pwabuilder.com</strong> → Package for Android → download APK.
                </p>
                <p>
                  <strong className="text-[#ffe838]">Standalone Offline APK:</strong> Export the
                  project and run the included GitHub Actions workflow or{' '}
                  <code className="bg-black/35 px-1 rounded">android-export/build-apk.sh</code>.
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-3 w-full wz-btn-blue py-2 rounded-xl text-xs font-black cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
};
