import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectWebInstallEnvironment,
  getInstallRecommendationPlan,
  INSTALL_PROMPT_DISMISSED_KEY,
  isStandaloneDisplayMode,
  readInstallPromptDismissed,
  writeInstallPromptDismissed,
} from './installRecommendation';

test('isStandaloneDisplayMode detects standalone, minimal-ui, iOS navigator.standalone, and Android TWA referrer', () => {
  assert.equal(
    isStandaloneDisplayMode({
      matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }),
      navigatorStandalone: false,
      referrer: '',
    }),
    true
  );

  assert.equal(
    isStandaloneDisplayMode({
      matchMedia: (q) => ({ matches: q === '(display-mode: minimal-ui)' }),
      navigatorStandalone: false,
      referrer: '',
    }),
    true
  );

  assert.equal(
    isStandaloneDisplayMode({
      matchMedia: () => ({ matches: false }),
      navigatorStandalone: true,
      referrer: '',
    }),
    true
  );

  assert.equal(
    isStandaloneDisplayMode({
      matchMedia: () => ({ matches: false }),
      navigatorStandalone: false,
      referrer: 'android-app://com.zhoyi.fantasycontinent',
    }),
    true
  );

  assert.equal(
    isStandaloneDisplayMode({
      matchMedia: () => ({ matches: false }),
      navigatorStandalone: false,
      referrer: 'https://example.com',
    }),
    false
  );
});

test('detectWebInstallEnvironment classifies iOS Safari, iPadOS Safari, Android Chrome, WeChat in-app, and Windows/Linux desktops', () => {
  const iosSafari = detectWebInstallEnvironment({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
    maxTouchPoints: 5,
    isStandalone: false,
    isNativeShell: false,
  });
  assert.equal(iosSafari.deviceType, 'mobile');
  assert.equal(iosSafari.os, 'ios');
  assert.equal(iosSafari.browser, 'safari');
  assert.equal(iosSafari.isIOS, true);

  // iPadOS requests desktop MacIntel UA with touch points > 1
  const ipadOS = detectWebInstallEnvironment({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 5,
    isStandalone: false,
    isNativeShell: false,
  });
  assert.equal(ipadOS.deviceType, 'mobile');
  assert.equal(ipadOS.os, 'ios');
  assert.equal(ipadOS.isIOS, true);

  const androidChrome = detectWebInstallEnvironment({
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36',
    platform: 'Linux armv8l',
    maxTouchPoints: 5,
    isStandalone: false,
    isNativeShell: false,
  });
  assert.equal(androidChrome.deviceType, 'mobile');
  assert.equal(androidChrome.os, 'android');
  assert.equal(androidChrome.browser, 'chrome');
  assert.equal(androidChrome.isInAppBrowser, false);

  const wechatAndroid = detectWebInstallEnvironment({
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; M2102J2SC) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/122.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.49',
    platform: 'Linux armv8l',
    maxTouchPoints: 5,
    isStandalone: false,
    isNativeShell: false,
  });
  assert.equal(wechatAndroid.deviceType, 'mobile');
  assert.equal(wechatAndroid.browser, 'inapp');
  assert.equal(wechatAndroid.isInAppBrowser, true);

  const windowsEdge = detectWebInstallEnvironment({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36 Edg/125.0.0.0',
    platform: 'Win32',
    maxTouchPoints: 0,
    isStandalone: false,
    isNativeShell: false,
  });
  assert.equal(windowsEdge.deviceType, 'desktop');
  assert.equal(windowsEdge.os, 'windows');
  assert.equal(windowsEdge.browser, 'edge');

  const linuxFirefox = detectWebInstallEnvironment({
    userAgent:
      'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:126.0) Gecko/20100101 Firefox/126.0',
    platform: 'Linux x86_64',
    maxTouchPoints: 0,
    isStandalone: false,
    isNativeShell: false,
  });
  assert.equal(linuxFirefox.deviceType, 'desktop');
  assert.equal(linuxFirefox.os, 'linux');
  assert.equal(linuxFirefox.browser, 'firefox');
});

test('getInstallRecommendationPlan adapts copy and preferred actions for mobile vs desktop and direct-prompt readiness', () => {
  const androidChrome = detectWebInstallEnvironment({
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36',
    isStandalone: false,
    isNativeShell: false,
  });

  const mobileDirect = getInstallRecommendationPlan(androidChrome, true);
  assert.equal(mobileDirect.priority, 'pwa-mobile');
  assert.equal(mobileDirect.primaryActionLabel, '一键添加到主屏幕');
  assert.equal(mobileDirect.secondaryActionLabel, 'Android APK / 其他版本');

  const mobileFallback = getInstallRecommendationPlan(androidChrome, false);
  assert.equal(mobileFallback.priority, 'pwa-mobile');
  assert.equal(mobileFallback.primaryActionLabel, '查看主屏幕安装步骤');
  assert.ok(mobileFallback.guideSteps.length >= 2);

  const windowsChrome = detectWebInstallEnvironment({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
    platform: 'Win32',
    isStandalone: false,
    isNativeShell: false,
  });

  const desktopDirect = getInstallRecommendationPlan(windowsChrome, true);
  assert.equal(desktopDirect.priority, 'pwa-desktop');
  assert.equal(desktopDirect.badge, 'Windows 桌面推荐');
  assert.equal(desktopDirect.primaryActionLabel, '一键安装桌面应用');
  assert.equal(desktopDirect.secondaryActionLabel, 'Windows 安装包 (.exe)');

  const desktopFallback = getInstallRecommendationPlan(windowsChrome, false);
  assert.equal(desktopFallback.primaryActionLabel, '查看桌面安装方式');
  assert.match(desktopFallback.guideTitle, /Chrome/);
});

test('dismissal persistence safely reads/writes localStorage and tolerates storage failures', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };

  assert.equal(readInstallPromptDismissed(mockStorage), false);
  writeInstallPromptDismissed(true, mockStorage);
  assert.equal(readInstallPromptDismissed(mockStorage), true);
  assert.ok(map.has(INSTALL_PROMPT_DISMISSED_KEY));

  writeInstallPromptDismissed(false, mockStorage);
  assert.equal(readInstallPromptDismissed(mockStorage), false);

  // Corrupted or throwing storage never throws
  const brokenStorage = {
    getItem: () => '{bad-json',
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => {
      throw new Error('SecurityError');
    },
  };
  assert.equal(readInstallPromptDismissed(brokenStorage), false);
  assert.doesNotThrow(() => writeInstallPromptDismissed(true, brokenStorage));
});
