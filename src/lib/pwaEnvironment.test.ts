import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAndroidChromeIntentUrl,
  detectMobileEnvironment,
  resolveAppGateState,
} from './pwaEnvironment';

test('desktop browsers skip mobile gates completely', () => {
  const winChrome = detectMobileEnvironment({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    platform: 'Win32',
    maxTouchPoints: 0,
  });
  assert.equal(winChrome.isMobile, false);
  assert.equal(winChrome.platform, 'desktop');
  assert.equal(
    resolveAppGateState({
      isMobile: winChrome.isMobile,
      isInstalled: false,
      isPortrait: true,
    }),
    'ready',
  );

  const macSafari = detectMobileEnvironment({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 0,
  });
  assert.equal(macSafari.isMobile, false);
});

test('Android Chrome and in-app browsers are detected accurately', () => {
  const androidChrome = detectMobileEnvironment({
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  });
  assert.equal(androidChrome.isMobile, true);
  assert.equal(androidChrome.isAndroid, true);
  assert.equal(androidChrome.isInAppBrowser, false);
  assert.equal(androidChrome.isAndroidNonChromium, false);

  const whatsapp = detectMobileEnvironment({
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 WhatsApp/2.24.24.78',
  });
  assert.equal(whatsapp.isAndroid, true);
  assert.equal(whatsapp.isInAppBrowser, true);
  assert.equal(whatsapp.inAppName, 'WhatsApp');

  const tiktok = detectMobileEnvironment({
    userAgent:
      'Mozilla/5.0 (Linux; Android 13; Redmi Note 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 BytedanceWebview/d8a21c6 TikTok/36.5.2',
  });
  assert.equal(tiktok.isInAppBrowser, true);
  assert.equal(tiktok.inAppName, 'TikTok');

  const instagram = detectMobileEnvironment({
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 Instagram 352.0.0.0',
  });
  assert.equal(instagram.isInAppBrowser, true);
  assert.equal(instagram.inAppName, 'Instagram');

  const firefoxAndroid = detectMobileEnvironment({
    userAgent:
      'Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0',
  });
  assert.equal(firefoxAndroid.isAndroid, true);
  assert.equal(firefoxAndroid.isAndroidNonChromium, true);
});

test('iPhone Safari, Chrome on iOS, in-app browsers, and iPadOS are detected accurately', () => {
  const iosSafari = detectMobileEnvironment({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
    maxTouchPoints: 5,
  });
  assert.equal(iosSafari.isIOS, true);
  assert.equal(iosSafari.isInAppBrowser, false);
  assert.equal(iosSafari.isIOSNonSafariBrowser, false);

  const iosChrome = detectMobileEnvironment({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
    maxTouchPoints: 5,
  });
  assert.equal(iosChrome.isIOS, true);
  assert.equal(iosChrome.isIOSNonSafariBrowser, true);
  assert.equal(iosChrome.iosBrowserName, 'Chrome');

  const iosInstagram = detectMobileEnvironment({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 352.0.0.0',
    platform: 'iPhone',
    maxTouchPoints: 5,
  });
  assert.equal(iosInstagram.isIOS, true);
  assert.equal(iosInstagram.isInAppBrowser, true);
  assert.equal(iosInstagram.inAppName, 'Instagram');

  const ipadOS = detectMobileEnvironment({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 5,
  });
  assert.equal(ipadOS.isIOS, true);
  assert.equal(ipadOS.isIPad, true);
  assert.equal(ipadOS.isMobile, true);
});

test('resolveAppGateState enforces install gate then portrait rotate gate on mobile only', () => {
  assert.equal(
    resolveAppGateState({ isMobile: false, isInstalled: false, isPortrait: true }),
    'ready',
  );
  assert.equal(
    resolveAppGateState({ isMobile: true, isInstalled: false, isPortrait: true }),
    'install_gate',
  );
  assert.equal(
    resolveAppGateState({ isMobile: true, isInstalled: false, isPortrait: false }),
    'install_gate',
  );
  assert.equal(
    resolveAppGateState({ isMobile: true, isInstalled: true, isPortrait: true }),
    'rotate_gate',
  );
  assert.equal(
    resolveAppGateState({ isMobile: true, isInstalled: true, isPortrait: false }),
    'ready',
  );
});

test('buildAndroidChromeIntentUrl only accepts http/https URLs', () => {
  assert.equal(
    buildAndroidChromeIntentUrl('https://my-game.vercel.app/?ref=whatsapp'),
    'intent://my-game.vercel.app/?ref=whatsapp#Intent;scheme=https;package=com.android.chrome;end',
  );
  assert.equal(buildAndroidChromeIntentUrl('javascript:alert(1)'), null);
  assert.equal(buildAndroidChromeIntentUrl('not-a-url'), null);
});
