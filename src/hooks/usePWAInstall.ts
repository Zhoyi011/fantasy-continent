import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  detectWebInstallEnvironment,
  getInstallRecommendationPlan,
  getStandaloneMediaQueries,
  isStandaloneDisplayMode,
  readInstallPromptDismissed,
  writeInstallPromptDismissed,
  type InstallRecommendationPlan,
  type WebInstallEnvironment,
} from '../services/installRecommendation';
import { isNativeClientShell } from '../services/platform';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type InstallTriggerOutcome =
  | 'idle'
  | 'prompting'
  | 'accepted'
  | 'dismissed'
  | 'unavailable'
  | 'error';

export function usePWAInstall() {
  const [isNativeShell] = useState(() => isNativeClientShell());
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(
    () => isNativeShell || isStandaloneDisplayMode()
  );
  const [isDismissed, setIsDismissed] = useState(() =>
    readInstallPromptDismissed()
  );
  const [environment, setEnvironment] = useState<WebInstallEnvironment>(() =>
    detectWebInstallEnvironment({ isNativeShell })
  );
  const [installStatus, setInstallStatus] =
    useState<InstallTriggerOutcome>('idle');
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);

  useEffect(() => {
    const syncEnvironment = () => {
      const nextStandalone = isNativeShell || isStandaloneDisplayMode();
      setIsInstalled(nextStandalone);
      setEnvironment(
        detectWebInstallEnvironment({
          isNativeShell,
          isStandalone: nextStandalone,
        })
      );
    };

    syncEnvironment();

    if (isNativeShell) {
      return;
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setInstallStatus((prev) => (prev === 'unavailable' ? 'idle' : prev));
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setInstallStatus('accepted');
      setInstallFeedback('《幻想大陆》已安装，下次可直接从桌面或主屏幕启动。');
      syncEnvironment();
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('resize', syncEnvironment);

    const mediaCleanups: Array<() => void> = [];
    if (typeof window.matchMedia === 'function') {
      for (const query of getStandaloneMediaQueries()) {
        try {
          const mql = window.matchMedia(query);
          const onChange = () => syncEnvironment();
          if (typeof mql.addEventListener === 'function') {
            mql.addEventListener('change', onChange);
            mediaCleanups.push(() => mql.removeEventListener('change', onChange));
          } else if (typeof mql.addListener === 'function') {
            mql.addListener(onChange);
            mediaCleanups.push(() => mql.removeListener(onChange));
          }
        } catch {
          // Ignore unsupported media query
        }
      }
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('resize', syncEnvironment);
      for (const cleanup of mediaCleanups) {
        cleanup();
      }
    };
  }, [isNativeShell]);

  const isInstallable = !isNativeShell && !isInstalled && Boolean(deferredPrompt);

  const plan: InstallRecommendationPlan = useMemo(
    () => getInstallRecommendationPlan(environment, isInstallable),
    [environment, isInstallable]
  );

  const triggerInstall = useCallback(async (): Promise<
    'accepted' | 'dismissed' | 'unavailable' | 'error'
  > => {
    if (isInstalled || isNativeShell) {
      return 'accepted';
    }

    if (!deferredPrompt) {
      setInstallStatus('unavailable');
      setInstallFeedback(
        '当前浏览器暂不支持直接唤起系统安装弹窗，请按下方简短步骤完成安装。'
      );
      return 'unavailable';
    }

    try {
      setInstallStatus('prompting');
      setInstallFeedback('正在唤起浏览器安装确认弹窗...');
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      // BeforeInstallPromptEvent can only be prompted once per dispatch
      setDeferredPrompt(null);

      if (outcome === 'accepted') {
        setIsInstalled(true);
        setInstallStatus('accepted');
        setInstallFeedback('已完成安装，下次可直接从桌面或主屏幕启动。');
        return 'accepted';
      }

      setInstallStatus('dismissed');
      setInstallFeedback(
        '已取消系统安装提示，可随时点击查看手动安装步骤或选择其他版本。'
      );
      return 'dismissed';
    } catch {
      setDeferredPrompt(null);
      setInstallStatus('error');
      setInstallFeedback('无法直接调起安装窗口，已为您切换至手动安装指引。');
      return 'error';
    }
  }, [deferredPrompt, isInstalled, isNativeShell]);

  const install = useCallback(async () => {
    const outcome = await triggerInstall();
    return outcome === 'accepted';
  }, [triggerInstall]);

  const dismissRecommendation = useCallback(() => {
    setIsDismissed(true);
    setInstallFeedback(null);
    writeInstallPromptDismissed(true);
  }, []);

  const clearFeedback = useCallback(() => {
    setInstallFeedback(null);
    setInstallStatus('idle');
  }, []);

  const shouldShowRecommendation =
    !isInstalled && !isNativeShell && !environment.isStandalone && !isDismissed;

  return {
    isInstallable,
    isInstalled,
    isIOS: !isNativeShell && environment.isIOS,
    isNativeShell,
    isDismissed,
    shouldShowRecommendation,
    environment,
    plan,
    installStatus,
    installFeedback,
    install,
    triggerInstall,
    dismissRecommendation,
    clearFeedback,
  };
}
