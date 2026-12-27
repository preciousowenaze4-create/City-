export type MobilePlatform = 'android' | 'ios' | 'other_mobile' | 'desktop';

export interface MobileEnvironment {
  platform: MobilePlatform;
  isMobile: boolean;
  isAndroid: boolean;
  isIOS: boolean;
  isIPad: boolean;
  isInAppBrowser: boolean;
  inAppName: string | null;
  isIOSNonSafariBrowser: boolean;
  iosBrowserName: string | null;
  isAndroidNonChromium: boolean;
}

export interface DetectEnvironmentInput {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  userAgentDataMobile?: boolean;
}

const IN_APP_PATTERNS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /whatsapp/i, name: 'WhatsApp' },
  { pattern: /tiktok|bytedance|musical_ly|bytelocale/i, name: 'TikTok' },
  { pattern: /instagram/i, name: 'Instagram' },
  { pattern: /fban|fbav|fb_iab|messenger/i, name: 'Facebook' },
  { pattern: /snapchat/i, name: 'Snapchat' },
  { pattern: /telegram/i, name: 'Telegram' },
  { pattern: /twitter|twitterandroid/i, name: 'X (Twitter)' },
  { pattern: /\bline\//i, name: 'LINE' },
  { pattern: /micromessenger/i, name: 'WeChat' },
  { pattern: /pinterest/i, name: 'Pinterest' },
  { pattern: /linkedinapp/i, name: 'LinkedIn' },
];

export function detectMobileEnvironment(input: DetectEnvironmentInput): MobileEnvironment {
  const ua = input.userAgent || '';
  const platform = input.platform || '';
  const maxTouchPoints = input.maxTouchPoints ?? 0;

  const isIPhone = /iphone|ipod/i.test(ua);
  const isIPad =
    /ipad/i.test(ua) || (/macintel/i.test(platform) && maxTouchPoints > 1);
  const isIOS = isIPhone || isIPad;
  const isAndroid = /android/i.test(ua);
  const isOtherMobile =
    !isIOS &&
    !isAndroid &&
    (input.userAgentDataMobile === true || /windows phone|opera mini|blackberry/i.test(ua));

  const isMobile = isIOS || isAndroid || isOtherMobile;

  let inAppName: string | null = null;
  for (const entry of IN_APP_PATTERNS) {
    if (entry.pattern.test(ua)) {
      inAppName = entry.name;
      break;
    }
  }
  const isGenericAndroidWebView = isAndroid && /;\s*wv\)|version\/\d+\.\d+.*chrome\/\d+.*mobile safari/i.test(ua) && !inAppName;
  const isInAppBrowser = isMobile && (inAppName !== null || isGenericAndroidWebView);

  let iosBrowserName: string | null = null;
  if (isIOS && !isInAppBrowser) {
    if (/crios/i.test(ua)) iosBrowserName = 'Chrome';
    else if (/fxios/i.test(ua)) iosBrowserName = 'Firefox';
    else if (/edgios/i.test(ua)) iosBrowserName = 'Edge';
    else if (/opios|opt\//i.test(ua)) iosBrowserName = 'Opera';
    else if (/brave/i.test(ua)) iosBrowserName = 'Brave';
    else if (/duckduckgo/i.test(ua)) iosBrowserName = 'DuckDuckGo';
  }
  const isIOSNonSafariBrowser = isIOS && iosBrowserName !== null;

  const isAndroidNonChromium =
    isAndroid &&
    !isInAppBrowser &&
    (/firefox/i.test(ua) || /opr\//i.test(ua) || /opera mini/i.test(ua) || /duckduckgo/i.test(ua));

  const mobilePlatform: MobilePlatform = isAndroid
    ? 'android'
    : isIOS
      ? 'ios'
      : isOtherMobile
        ? 'other_mobile'
        : 'desktop';

  return {
    platform: mobilePlatform,
    isMobile,
    isAndroid,
    isIOS,
    isIPad,
    isInAppBrowser,
    inAppName,
    isIOSNonSafariBrowser,
    iosBrowserName,
    isAndroidNonChromium,
  };
}

export function getBrowserMobileEnvironment(): MobileEnvironment {
  if (typeof navigator === 'undefined') {
    return detectMobileEnvironment({ userAgent: '' });
  }
  const nav = navigator as Navigator & {
    userAgentData?: { mobile?: boolean };
  };
  return detectMobileEnvironment({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
    userAgentDataMobile: nav.userAgentData?.mobile,
  });
}

export function isRunningAsInstalledPWA(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia === 'function') {
    if (window.matchMedia('(display-mode: fullscreen)').matches) return true;
    if (window.matchMedia('(display-mode: standalone)').matches) return true;
    if (window.matchMedia('(display-mode: minimal-ui)').matches) return true;
  }
  if (typeof document !== 'undefined' && document.referrer.startsWith('android-app://')) {
    return true;
  }
  return false;
}

export function isPortraitViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const orientationType = window.screen?.orientation?.type;
  if (typeof orientationType === 'string' && orientationType.length > 0) {
    if (orientationType.startsWith('portrait')) return true;
    if (orientationType.startsWith('landscape')) return false;
  }
  return window.innerHeight > window.innerWidth;
}

export function buildAndroidChromeIntentUrl(currentUrl: string): string | null {
  try {
    const parsed = new URL(currentUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const scheme = parsed.protocol.replace(':', '');
    return `intent://${parsed.host}${parsed.pathname}${parsed.search}#Intent;scheme=${scheme};package=com.android.chrome;end`;
  } catch {
    return null;
  }
}

export type AppGateState = 'ready' | 'install_gate';

export function resolveAppGateState(input: {
  isMobile: boolean;
  isInstalled: boolean;
  isPortrait?: boolean;
  isTvDevice?: boolean;
  hasTvPairCode?: boolean;
}): AppGateState {
  if (input.isTvDevice || input.hasTvPairCode) return 'ready';
  if (!input.isMobile) return 'ready';
  if (!input.isInstalled) return 'install_gate';
  return 'ready';
}

export async function requestFullscreenAndLockLandscape(): Promise<{
  fullscreen: boolean;
  locked: boolean;
}> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return { fullscreen: false, locked: false };
  }

  let fullscreen = Boolean(
    document.fullscreenElement ||
      (document as Document & { webkitFullscreenElement?: Element }).webkitFullscreenElement,
  );

  if (!fullscreen) {
    const rootEl = document.documentElement as HTMLElement & {
      requestFullscreen?: (options?: FullscreenOptions) => Promise<void>;
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      if (typeof rootEl.requestFullscreen === 'function') {
        await rootEl.requestFullscreen({ navigationUI: 'hide' });
        fullscreen = true;
      } else if (typeof rootEl.webkitRequestFullscreen === 'function') {
        await rootEl.webkitRequestFullscreen();
        fullscreen = true;
      }
    } catch {
      // Browsers may reject fullscreen without a direct user gesture or on iOS
    }
  }

  let locked = false;
  const orientation = window.screen?.orientation as
    | (ScreenOrientation & { lock?: (orientation: string) => Promise<void> })
    | undefined;
  if (orientation && typeof orientation.lock === 'function') {
    try {
      await orientation.lock('landscape');
      locked = true;
    } catch {
      // Fallback RotateLandscapeGate handles devices that refuse programmatic lock
    }
  }

  return { fullscreen, locked };
}
