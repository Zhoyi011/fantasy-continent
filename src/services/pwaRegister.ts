import { compareSemver } from './appUpdate';
import { getAppVersion, isNativeClientShell } from './platform';

export type PwaStatusTone = 'info' | 'success' | 'warn' | 'error';

export interface PwaUpdateState {
  supported: boolean;
  registered: boolean;
  checking: boolean;
  updating: boolean;
  updateAvailable: boolean;
  needReload: boolean;
  bannerDismissed: boolean;
  remoteVersion: string | null;
  lastCheckedAt: number | null;
  statusMessage: string | null;
  statusTone: PwaStatusTone;
}

export interface PwaUpdateCheckResult {
  checked: boolean;
  updated: boolean;
  offline: boolean;
  remoteVersion: string | null;
  message: string;
}

const AUTO_CHECK_INTERVAL_MS = 10 * 60 * 1000;
const AUTO_CHECK_THROTTLE_MS = 20 * 1000;

let swInitialized = false;
let activeRegistration: ServiceWorkerRegistration | null = null;
let registeredSwUrl = '/sw.js';
let hadInitialController = false;
let reloadTriggered = false;
let manualPullActive = false;
let startupCheckTimer: number | null = null;
let periodicCheckTimer: number | null = null;
let lastAutoCheckAt: number | null = null;
let inFlightCheckPromise: Promise<PwaUpdateCheckResult> | null = null;

let beforeReloadHook: (() => void) | null = null;
let canAutoReloadHook: (() => boolean) | null = null;

const listeners = new Set<(state: PwaUpdateState) => void>();

let currentState: PwaUpdateState = {
  supported: false,
  registered: false,
  checking: false,
  updating: false,
  updateAvailable: false,
  needReload: false,
  bannerDismissed: false,
  remoteVersion: null,
  lastCheckedAt: null,
  statusMessage: null,
  statusTone: 'info',
};

export function isPwaSupportedEnv(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    !isNativeClientShell() &&
    'serviceWorker' in navigator
  );
}

export function hasNewerRemoteVersion(
  remoteVersion: string | null | undefined,
  currentVersion: string
): boolean {
  if (!remoteVersion) return false;
  const cleanRemote = String(remoteVersion).replace(/^v/i, '').trim();
  const cleanCurrent = String(currentVersion).replace(/^v/i, '').trim();
  if (!cleanRemote || !cleanCurrent) return false;
  return compareSemver(cleanRemote, cleanCurrent) > 0;
}

export function shouldThrottlePwaCheck(
  lastCheckedAt: number | null,
  now: number,
  minIntervalMs = AUTO_CHECK_THROTTLE_MS
): boolean {
  if (lastCheckedAt === null) return false;
  return now - lastCheckedAt < minIntervalMs;
}

export function shouldAutoReloadForUpdate(opts: {
  manual: boolean;
  canAutoReloadNow: boolean;
}): boolean {
  return opts.manual || opts.canAutoReloadNow;
}

function setState(partial: Partial<PwaUpdateState>) {
  currentState = { ...currentState, ...partial };
  for (const listener of listeners) {
    listener(currentState);
  }
}

export function getPwaUpdateState(): PwaUpdateState {
  return currentState;
}

export function subscribePwaUpdateState(
  listener: (state: PwaUpdateState) => void
): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

export function configurePwaUpdateHandlers(handlers: {
  onBeforeReload?: () => void;
  canAutoReload?: () => boolean;
}): () => void {
  beforeReloadHook = handlers.onBeforeReload ?? null;
  canAutoReloadHook = handlers.canAutoReload ?? null;
  return () => {
    if (beforeReloadHook === handlers.onBeforeReload) {
      beforeReloadHook = null;
    }
    if (canAutoReloadHook === handlers.canAutoReload) {
      canAutoReloadHook = null;
    }
  };
}

function invokeBeforeReloadSafely() {
  try {
    beforeReloadHook?.();
  } catch {
    // Never block reload if save hook fails
  }
}

function performSafeReload() {
  if (typeof window === 'undefined' || reloadTriggered) return;
  reloadTriggered = true;
  invokeBeforeReloadSafely();
  window.setTimeout(() => {
    window.location.reload();
  }, 120);
}

export async function clearPwaRuntimeCaches(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  let cleared = 0;
  try {
    const keys = await window.caches.keys();
    await Promise.all(
      keys.map(async (key) => {
        const deleted = await window.caches.delete(key);
        if (deleted) cleared += 1;
      })
    );
  } catch {
    // Ignore restricted cache storage access
  }
  return cleared;
}

async function fetchRemoteVersionTag(timeoutMs = 4500): Promise<string | null> {
  if (typeof fetch !== 'function') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { version?: unknown } | null;
    if (!data?.version) return null;
    return String(data.version).replace(/^v/i, '').trim() || null;
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function revalidateServiceWorkerScript(swUrl: string, timeoutMs = 4000): Promise<void> {
  if (typeof fetch !== 'function') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    await fetch(swUrl, {
      method: 'GET',
      cache: 'reload',
      signal: controller.signal,
      headers: {
        'Cache-Control': 'no-cache',
      },
    });
  } catch {
    // Ignore network probe error and allow registration.update() to proceed or report
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function activateWaitingWorker(registration: ServiceWorkerRegistration | null | undefined): boolean {
  const waiting = registration?.waiting;
  if (!waiting) return false;
  try {
    waiting.postMessage({ type: 'SKIP_WAITING' });
    return true;
  } catch {
    return false;
  }
}

function handleUpdateActivated() {
  if (reloadTriggered) return;

  const allowAutoReload = shouldAutoReloadForUpdate({
    manual: manualPullActive,
    canAutoReloadNow: canAutoReloadHook ? canAutoReloadHook() : true,
  });

  if (allowAutoReload) {
    setState({
      checking: false,
      updating: true,
      updateAvailable: true,
      needReload: true,
      bannerDismissed: false,
      statusTone: 'success',
      statusMessage: '已拉取最新 PWA 资源，正在刷新进入最新版本...',
    });
    performSafeReload();
    return;
  }

  // Player is actively in combat/gameplay: protect local save first and prompt non-intrusively
  invokeBeforeReloadSafely();
  setState({
    checking: false,
    updating: false,
    updateAvailable: true,
    needReload: true,
    bannerDismissed: false,
    statusTone: 'success',
    statusMessage: '发现新版本并已后台就绪（当前冒险进度已自动保存），点击即可重启切换新版。',
  });
}

function attachRegistrationListeners(registration: ServiceWorkerRegistration) {
  if (registration.waiting && navigator.serviceWorker?.controller) {
    setState({ updateAvailable: true });
    activateWaitingWorker(registration);
  }

  registration.addEventListener('updatefound', () => {
    const installing = registration.installing;
    if (!installing) return;
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed' && navigator.serviceWorker?.controller) {
        setState({ updateAvailable: true, updating: true });
        activateWaitingWorker(registration);
      }
    });
  });
}

async function waitForInstallingOrControllerChange(
  registration: ServiceWorkerRegistration,
  timeoutMs = 3500
): Promise<boolean> {
  if (reloadTriggered) return true;

  if (registration.waiting && navigator.serviceWorker?.controller) {
    activateWaitingWorker(registration);
  }

  const worker = registration.installing;
  if (!worker && !registration.waiting) {
    return currentState.needReload || reloadTriggered;
  }

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (detected: boolean) => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timer);
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange);
      resolve(detected);
    };

    const onControllerChange = () => {
      finish(true);
    };
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange);

    if (worker) {
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker?.controller) {
          activateWaitingWorker(registration);
        } else if (worker.state === 'activated') {
          finish(true);
        }
      });
    }

    const timer = globalThis.setTimeout(() => {
      finish(Boolean(registration.waiting) || currentState.needReload || reloadTriggered);
    }, timeoutMs);
  });
}

export function registerWebPWA(): void {
  if (swInitialized || typeof window === 'undefined') return;
  if (!isPwaSupportedEnv()) {
    setState({ supported: false });
    return;
  }

  swInitialized = true;
  hadInitialController = Boolean(navigator.serviceWorker.controller);
  setState({ supported: true });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadInitialController) {
      hadInitialController = true;
      return;
    }
    handleUpdateActivated();
  });

  void import('virtual:pwa-register')
    .then(({ registerSW }) => {
      registerSW({
        immediate: true,
        onRegisteredSW(swUrl, registration) {
          if (swUrl) registeredSwUrl = swUrl;
          if (registration) {
            activeRegistration = registration;
            attachRegistrationListeners(registration);
          }
          setState({ supported: true, registered: Boolean(registration) });

          if (startupCheckTimer !== null) {
            window.clearTimeout(startupCheckTimer);
          }
          startupCheckTimer = window.setTimeout(() => {
            void checkForPwaUpdate({ silent: true, reason: 'startup' });
          }, 2500);

          if (periodicCheckTimer === null) {
            periodicCheckTimer = window.setInterval(() => {
              if (document.visibilityState === 'visible') {
                void checkForPwaUpdate({ silent: true, reason: 'interval' });
              }
            }, AUTO_CHECK_INTERVAL_MS);
          }
        },
        onNeedReload() {
          handleUpdateActivated();
        },
        onOfflineReady() {
          setState({
            registered: true,
            statusTone: 'info',
            statusMessage: currentState.statusMessage ?? '离线资源包已就绪，断网也可继续畅玩单机模式。',
          });
        },
        onRegisterError() {
          // Offline or restricted preview environment: fail silently without blocking gameplay
          setState({ registered: false });
        },
      });
    })
    .catch(() => {
      // Ignore if virtual module is unavailable in non-PWA contexts
    });

  const onVisibleOrFocus = () => {
    if (document.visibilityState === 'visible') {
      void checkForPwaUpdate({ silent: true, reason: 'resume' });
    }
  };
  const onOnline = () => {
    void checkForPwaUpdate({ silent: true, reason: 'online' });
  };

  document.addEventListener('visibilitychange', onVisibleOrFocus);
  window.addEventListener('focus', onVisibleOrFocus);
  window.addEventListener('online', onOnline);
}

export async function checkForPwaUpdate(options?: {
  silent?: boolean;
  force?: boolean;
  reason?: string;
}): Promise<PwaUpdateCheckResult> {
  const silent = options?.silent ?? false;
  const force = options?.force ?? false;
  const currentVersion = getAppVersion();

  if (!isPwaSupportedEnv()) {
    return {
      checked: false,
      updated: false,
      offline: false,
      remoteVersion: null,
      message: '当前运行环境不支持 PWA Service Worker 更新。',
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const msg = '当前处于离线状态，无法拉取云端更新；单机与本地存档可继续游玩。';
    if (!silent) {
      setState({
        checking: false,
        lastCheckedAt: Date.now(),
        statusTone: 'warn',
        statusMessage: msg,
      });
    }
    return {
      checked: false,
      updated: false,
      offline: true,
      remoteVersion: null,
      message: msg,
    };
  }

  const now = Date.now();
  if (silent && !force && shouldThrottlePwaCheck(lastAutoCheckAt, now)) {
    return {
      checked: false,
      updated: false,
      offline: false,
      remoteVersion: currentState.remoteVersion,
      message: '跳过短时间内重复自动检查。',
    };
  }

  if (inFlightCheckPromise) {
    return inFlightCheckPromise;
  }

  lastAutoCheckAt = now;

  inFlightCheckPromise = (async (): Promise<PwaUpdateCheckResult> => {
    if (!silent) {
      manualPullActive = true;
      setState({
        checking: true,
        statusTone: 'info',
        statusMessage: '正在向服务器检查并拉取最新 PWA 资源...',
      });
    }

    try {
      const [remoteVersion] = await Promise.all([
        fetchRemoteVersionTag(4500),
        revalidateServiceWorkerScript(registeredSwUrl, 4000),
      ]);

      const versionAhead = hasNewerRemoteVersion(remoteVersion, currentVersion);
      if (remoteVersion) {
        setState({ remoteVersion });
      }

      let reg = activeRegistration;
      if (!reg && 'serviceWorker' in navigator) {
        reg = (await navigator.serviceWorker.getRegistration()) ?? null;
        if (reg) {
          activeRegistration = reg;
          attachRegistrationListeners(reg);
        }
      }

      let swUpdated = false;
      if (reg) {
        await reg.update();
        swUpdated = await waitForInstallingOrControllerChange(reg, silent ? 2500 : 4000);
      }

      const checkedAt = Date.now();

      if (reloadTriggered || currentState.needReload || swUpdated || versionAhead) {
        if (versionAhead && !swUpdated && !reloadTriggered) {
          // Remote version.json bumped but browser/CDN SW didn't rotate cleanly: purge static caches and reload
          await clearPwaRuntimeCaches();
          setState({
            checking: false,
            updateAvailable: true,
            needReload: true,
            lastCheckedAt: checkedAt,
          });
          handleUpdateActivated();
        } else if (!reloadTriggered && !currentState.needReload) {
          setState({
            checking: false,
            updateAvailable: true,
            needReload: true,
            lastCheckedAt: checkedAt,
          });
          handleUpdateActivated();
        } else {
          setState({ checking: false, lastCheckedAt: checkedAt });
        }

        const msg = versionAhead
          ? `已发现新版本 v${remoteVersion}，正在同步并切换至最新版本...`
          : '已拉取到最新构建资源，正在切换至最新版本...';
        return {
          checked: true,
          updated: true,
          offline: false,
          remoteVersion,
          message: msg,
        };
      }

      const upToDateMsg = `当前已是最新版本（v${currentVersion}），已完成云端校验。`;
      if (!silent) {
        setState({
          checking: false,
          updating: false,
          lastCheckedAt: checkedAt,
          statusTone: 'success',
          statusMessage: upToDateMsg,
        });
      } else {
        setState({ lastCheckedAt: checkedAt });
      }

      return {
        checked: true,
        updated: false,
        offline: false,
        remoteVersion,
        message: upToDateMsg,
      };
    } catch {
      const errMsg = '检查 PWA 更新失败，请稍后重试或点击「清理缓存重载」。';
      if (!silent) {
        setState({
          checking: false,
          updating: false,
          lastCheckedAt: Date.now(),
          statusTone: 'error',
          statusMessage: errMsg,
        });
      }
      return {
        checked: false,
        updated: false,
        offline: false,
        remoteVersion: currentState.remoteVersion,
        message: errMsg,
      };
    } finally {
      if (!silent) {
        manualPullActive = false;
      }
      inFlightCheckPromise = null;
    }
  })();

  return inFlightCheckPromise;
}

export async function pullLatestPwaUpdate(): Promise<PwaUpdateCheckResult> {
  return checkForPwaUpdate({ silent: false, force: true, reason: 'manual-pull' });
}

export async function forceRefreshPwaCache(): Promise<PwaUpdateCheckResult> {
  if (!isPwaSupportedEnv()) {
    return {
      checked: false,
      updated: false,
      offline: false,
      remoteVersion: null,
      message: '当前运行环境不支持 PWA 缓存清理。',
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const msg = '当前处于离线状态，清理缓存后将无法重新拉取页面，请联网后再试。';
    setState({
      statusTone: 'warn',
      statusMessage: msg,
    });
    return {
      checked: false,
      updated: false,
      offline: true,
      remoteVersion: null,
      message: msg,
    };
  }

  setState({
    checking: true,
    updating: true,
    statusTone: 'info',
    statusMessage: '正在清理旧版 PWA 静态缓存并重新拉取最新资源（本地存档安全保留）...',
  });

  try {
    invokeBeforeReloadSafely();
    await clearPwaRuntimeCaches();

    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        regs.map(async (r) => {
          try {
            await r.unregister();
          } catch {
            // ignore
          }
        })
      );
    }

    setState({
      checking: false,
      updating: true,
      needReload: true,
      statusTone: 'success',
      statusMessage: '旧版缓存已清理，正在重载进入最新版本...',
    });

    if (typeof window !== 'undefined') {
      reloadTriggered = true;
      window.setTimeout(() => {
        window.location.reload();
      }, 160);
    }

    return {
      checked: true,
      updated: true,
      offline: false,
      remoteVersion: currentState.remoteVersion,
      message: '旧版缓存已清理，正在重载进入最新版本...',
    };
  } catch {
    const msg = '清理缓存失败，请尝试手动刷新页面。';
    setState({
      checking: false,
      updating: false,
      statusTone: 'error',
      statusMessage: msg,
    });
    return {
      checked: false,
      updated: false,
      offline: false,
      remoteVersion: currentState.remoteVersion,
      message: msg,
    };
  }
}

export function applyPwaUpdateNow(): void {
  if (typeof window === 'undefined') return;
  if (activeRegistration?.waiting) {
    activateWaitingWorker(activeRegistration);
  }
  setState({
    updating: true,
    statusTone: 'success',
    statusMessage: '正在保存进度并重启应用以加载最新版本...',
  });
  performSafeReload();
}

export function dismissPwaUpdateBanner(): void {
  setState({ bannerDismissed: true });
}
