import { useCallback, useEffect, useState } from 'react';
import {
  getBrowserMobileEnvironment,
  isPortraitViewport,
  isRunningAsInstalledPWA,
  requestFullscreenAndLockLandscape,
  type MobileEnvironment,
} from '../lib/pwaEnvironment';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => isRunningAsInstalledPWA());
  const [justInstalledInBrowser, setJustInstalledInBrowser] = useState(false);
  const [env] = useState<MobileEnvironment>(() => getBrowserMobileEnvironment());
  const [isPortrait, setIsPortrait] = useState<boolean>(() => isPortraitViewport());
  const [installPromptSettled, setInstallPromptSettled] = useState(false);

  useEffect(() => {
    const syncInstalled = () => {
      setIsInstalled(isRunningAsInstalledPWA());
    };
    const syncOrientation = () => {
      setIsPortrait(isPortraitViewport());
    };

    syncInstalled();
    syncOrientation();

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setInstallPromptSettled(true);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setJustInstalledInBrowser(true);
      setInstallPromptSettled(true);
      // On some Android devices appinstalled fires inside the browser tab while
      // the newly created WebAPK icon opens separately in fullscreen mode.
      setIsInstalled(isRunningAsInstalledPWA());
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('resize', syncOrientation);
    window.addEventListener('orientationchange', syncOrientation);

    const screenOrientation = window.screen?.orientation;
    if (screenOrientation && typeof screenOrientation.addEventListener === 'function') {
      screenOrientation.addEventListener('change', syncOrientation);
    }

    const displayQueries = ['(display-mode: fullscreen)', '(display-mode: standalone)', '(display-mode: minimal-ui)'].map(
      (query) => window.matchMedia(query),
    );
    displayQueries.forEach((mq) => {
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', syncInstalled);
      }
    });

    // Give Chromium a moment to fire beforeinstallprompt before displaying manual menu hint
    const settleTimer = window.setTimeout(() => {
      setInstallPromptSettled(true);
    }, 2200);

    return () => {
      window.clearTimeout(settleTimer);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('resize', syncOrientation);
      window.removeEventListener('orientationchange', syncOrientation);
      if (screenOrientation && typeof screenOrientation.removeEventListener === 'function') {
        screenOrientation.removeEventListener('change', syncOrientation);
      }
      displayQueries.forEach((mq) => {
        if (typeof mq.removeEventListener === 'function') {
          mq.removeEventListener('change', syncInstalled);
        }
      });
    };
  }, []);

  // Attempt fullscreen + landscape orientation lock when running as an installed Android/mobile PWA
  // (iOS Safari does not support Element.requestFullscreen or screen.orientation.lock)
  useEffect(() => {
    if (!env.isMobile || env.isIOS || !isInstalled) return;
    void requestFullscreenAndLockLandscape();

    const onFirstGesture = () => {
      void requestFullscreenAndLockLandscape();
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
    window.addEventListener('touchend', onFirstGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('touchend', onFirstGesture);
    };
  }, [env.isMobile, env.isIOS, isInstalled]);

  const install = useCallback(async (): Promise<InstallOutcome> => {
    if (!deferredPrompt) return 'unavailable';
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
        setJustInstalledInBrowser(true);
        setIsInstalled(isRunningAsInstalledPWA());
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  }, [deferredPrompt]);

  return {
    env,
    isMobile: env.isMobile,
    isIOS: env.isIOS,
    isAndroid: env.isAndroid,
    isInstalled,
    isInstallable: Boolean(deferredPrompt),
    installPromptSettled,
    justInstalledInBrowser,
    isPortrait,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}
