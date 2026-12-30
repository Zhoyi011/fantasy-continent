export type WebDeviceType = 'mobile' | 'desktop';

export type WebOS = 'ios' | 'android' | 'windows' | 'linux' | 'macos' | 'other';

export type WebBrowser =
  | 'edge'
  | 'chrome'
  | 'safari'
  | 'firefox'
  | 'samsung'
  | 'inapp'
  | 'other';

export interface WebInstallEnvironment {
  isStandalone: boolean;
  isNativeShell: boolean;
  deviceType: WebDeviceType;
  os: WebOS;
  browser: WebBrowser;
  isIOS: boolean;
  isInAppBrowser: boolean;
}

export interface InstallEnvironmentProbeInput {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  coarsePointer?: boolean;
  viewportWidth?: number;
  isStandalone?: boolean;
  isNativeShell?: boolean;
  referrer?: string;
}

export interface InstallRecommendationPlan {
  priority: 'pwa-mobile' | 'pwa-desktop';
  badge: string;
  title: string;
  description: string;
  primaryActionLabel: string;
  secondaryActionLabel: string;
  guideTitle: string;
  guideSteps: string[];
  guideTip: string;
}

export const INSTALL_PROMPT_DISMISSED_KEY = 'fantasy_continent_install_dismissed_v1';

const STANDALONE_MEDIA_QUERIES = [
  '(display-mode: standalone)',
  '(display-mode: minimal-ui)',
  '(display-mode: fullscreen)',
  '(display-mode: window-controls-overlay)',
] as const;

export function getStandaloneMediaQueries(): readonly string[] {
  return STANDALONE_MEDIA_QUERIES;
}

export function isStandaloneDisplayMode(input?: {
  matchMedia?: (query: string) => { matches: boolean };
  navigatorStandalone?: boolean;
  referrer?: string;
}): boolean {
  const matchMediaFn =
    input?.matchMedia ??
    (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? (q: string) => window.matchMedia(q)
      : undefined);

  if (matchMediaFn) {
    for (const query of STANDALONE_MEDIA_QUERIES) {
      try {
        if (matchMediaFn(query).matches) {
          return true;
        }
      } catch {
        // Ignore unsupported media query
      }
    }
  }

  const navStandalone =
    input?.navigatorStandalone ??
    (typeof window !== 'undefined'
      ? (window.navigator as unknown as { standalone?: boolean }).standalone === true
      : false);
  if (navStandalone) {
    return true;
  }

  const referrer =
    input?.referrer ?? (typeof document !== 'undefined' ? document.referrer || '' : '');
  if (referrer.startsWith('android-app://')) {
    return true;
  }

  return false;
}

export function detectWebInstallEnvironment(
  input?: InstallEnvironmentProbeInput
): WebInstallEnvironment {
  const hasWindow = typeof window !== 'undefined';
  const uaRaw = input?.userAgent ?? (hasWindow ? window.navigator.userAgent || '' : '');
  const ua = uaRaw.toLowerCase();
  const platformRaw = input?.platform ?? (hasWindow ? window.navigator.platform || '' : '');
  const platform = platformRaw.toLowerCase();
  const maxTouchPoints =
    input?.maxTouchPoints ?? (hasWindow ? window.navigator.maxTouchPoints || 0 : 0);

  let coarsePointer = input?.coarsePointer;
  if (coarsePointer === undefined && hasWindow && typeof window.matchMedia === 'function') {
    try {
      coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    } catch {
      coarsePointer = false;
    }
  }

  const viewportWidth =
    input?.viewportWidth ?? (hasWindow ? window.innerWidth || 0 : 0);

  const isNativeShell = Boolean(input?.isNativeShell);
  const isStandalone =
    input?.isStandalone !== undefined
      ? input.isStandalone
      : isStandaloneDisplayMode({ referrer: input?.referrer });

  const isIOS =
    /iphone|ipad|ipod/.test(ua) ||
    (platform === 'macintel' && maxTouchPoints > 1);

  let os: WebOS = 'other';
  if (isIOS) {
    os = 'ios';
  } else if (/android/.test(ua)) {
    os = 'android';
  } else if (/windows|win32|win64/.test(ua) || /\bwin/.test(platform)) {
    os = 'windows';
  } else if (/macintosh|mac os x/.test(ua) || /mac/.test(platform)) {
    os = 'macos';
  } else if (/linux|x11/.test(ua) || /linux/.test(platform)) {
    os = 'linux';
  }

  const isInAppBrowser =
    /micromessenger|qq\/|mqqbrowser|weibo|bytedance|douyin|toutiao|lark|dingtalk/.test(
      ua
    );

  let browser: WebBrowser = 'other';
  if (isInAppBrowser) {
    browser = 'inapp';
  } else if (/edg(e|a|ios)?\//.test(ua)) {
    browser = 'edge';
  } else if (/samsungbrowser\//.test(ua)) {
    browser = 'samsung';
  } else if (/firefox|fxios/.test(ua)) {
    browser = 'firefox';
  } else if (
    /safari/.test(ua) &&
    !/chrome|crios|chromium|edg|opr|opera|samsungbrowser|firefox|fxios/.test(ua)
  ) {
    browser = 'safari';
  } else if (/chrome|crios|chromium/.test(ua)) {
    browser = 'chrome';
  }

  const isMobileUA = /mobile|android|iphone|ipad|ipod|harmonyos|tablet|playbook|silk/.test(
    ua
  );
  const deviceType: WebDeviceType =
    os === 'ios' ||
    os === 'android' ||
    isMobileUA ||
    (Boolean(coarsePointer) && viewportWidth > 0 && viewportWidth <= 1024)
      ? 'mobile'
      : 'desktop';

  return {
    isStandalone,
    isNativeShell,
    deviceType,
    os,
    browser,
    isIOS,
    isInAppBrowser,
  };
}

export function getInstallRecommendationPlan(
  env: WebInstallEnvironment,
  canPromptDirectly: boolean
): InstallRecommendationPlan {
  if (env.deviceType === 'mobile') {
    const badge =
      env.os === 'ios'
        ? 'iOS / iPadOS 推荐'
        : env.os === 'android'
        ? '移动端推荐'
        : '移动浏览器推荐';

    const description = canPromptDirectly
      ? '一键固定到手机主屏幕，独立全屏运行，单机冒险与存档支持断网畅玩。'
      : env.isInAppBrowser
      ? '当前处于应用内置浏览器，建议先用系统浏览器打开后再添加到主屏幕。'
      : env.os === 'ios'
      ? '通过 Safari「共享 → 添加到主屏幕」即可全屏启动，支持离线单机游玩。'
      : '支持添加为离线网页应用，也可按需选择 Android 独立安装包 (.apk)。';

    const primaryActionLabel = canPromptDirectly
      ? '一键添加到主屏幕'
      : env.os === 'ios'
      ? '添加到主屏幕'
      : '查看主屏幕安装步骤';

    const secondaryActionLabel =
      env.os === 'android' ? 'Android APK / 其他版本' : '其他版本说明';

    let guideTitle = '添加到手机主屏幕';
    let guideSteps = [
      '点击浏览器右上角或底部菜单，找到「添加到主屏幕」或「安装应用」。',
      '确认添加后，即可从手机桌面以独立全屏窗口直接进入游戏。',
    ];

    if (env.isInAppBrowser) {
      guideTitle = '切换系统浏览器后安装';
      guideSteps = [
        '点击页面右上角「···」更多菜单，选择「在默认浏览器 / Safari 中打开」。',
        '在系统浏览器中打开后，即可直接一键安装或添加到主屏幕。',
      ];
    } else if (env.os === 'ios') {
      guideTitle = '在 iPhone / iPad 添加到主屏幕';
      guideSteps = [
        '点击浏览器工具栏中的「共享」图标（方框带向上箭头，建议使用 Safari）。',
        '在分享菜单中向下滑动，点击「添加到主屏幕」并确认「添加」。',
      ];
    } else if (env.os === 'android') {
      guideTitle = '在 Android 浏览器添加到主屏幕';
      guideSteps = [
        '点击 Chrome / Edge 等浏览器右上角「⋮」菜单（或底部工具栏菜单）。',
        '选择「安装应用」或「添加到主屏幕」，确认后桌面即会生成独立图标。',
        '若更习惯原生安装包，也可点击下方按钮直接下载 Android 签名版 (.apk)。',
      ];
    }

    return {
      priority: 'pwa-mobile',
      badge,
      title: '添加到主屏幕 · 离线全屏畅玩',
      description,
      primaryActionLabel,
      secondaryActionLabel,
      guideTitle,
      guideSteps,
      guideTip: '添加后无需经过应用商店更新，核心单机玩法与本地存档支持断网运行。',
    };
  }

  const desktopBadge =
    env.os === 'windows'
      ? 'Windows 桌面推荐'
      : env.os === 'macos'
      ? 'macOS 桌面推荐'
      : env.os === 'linux'
      ? 'Linux 桌面推荐'
      : '桌面端推荐';

  const desktopDescription = canPromptDirectly
    ? '可一键安装为独立桌面应用窗口，免标签栏干扰且支持断网离线游玩。'
    : env.os === 'windows'
    ? '可固定为独立桌面应用窗口，也可在下方直接获取 Windows 客户端 (.exe)。'
    : env.os === 'linux'
    ? '支持通过浏览器安装为桌面应用，或下载 Linux AppImage / .deb 安装包。'
    : '可将《幻想大陆》固定到桌面或程序坞，以独立窗口沉浸式运行。';

  const desktopPrimaryLabel = canPromptDirectly
    ? '一键安装桌面应用'
    : '查看桌面安装方式';

  const desktopSecondaryLabel =
    env.os === 'windows'
      ? 'Windows 安装包 (.exe)'
      : env.os === 'linux'
      ? 'Linux 包 / 其他版本'
      : '其他版本 / 安装包';

  let guideTitle = '在桌面浏览器安装《幻想大陆》';
  let guideSteps = [
    '在 Chrome 或 Edge 中打开本页，点击地址栏右侧的「安装」图标。',
    '也可打开浏览器右上角菜单，选择「安装《幻想大陆》」或「作为应用安装」。',
  ];

  if (env.browser === 'chrome' || env.browser === 'edge') {
    guideTitle =
      env.browser === 'edge'
        ? '在 Microsoft Edge 安装桌面应用'
        : '在 Chrome 安装桌面应用';
    guideSteps = [
      '查看浏览器地址栏最右侧，点击带加号的应用图标「安装《幻想大陆》」。',
      '若地址栏暂未显示该图标，可点击右上角「⋮ / ⋯」菜单 →「应用 / 投射、保存和分享」→「安装此站点作为应用」。',
    ];
  } else if (env.browser === 'safari') {
    guideTitle = '在 macOS Safari 添加到程序坞';
    guideSteps = [
      '点击屏幕顶部菜单栏「文件」→「添加到程序坞…」（需 macOS Sonoma 及以上）。',
      '确认名称后即可从程序坞以独立应用窗口快速启动游戏。',
    ];
  } else if (env.browser === 'firefox') {
    guideTitle = '桌面版 Firefox 安装说明';
    guideSteps = [
      '当前桌面版 Firefox 暂不支持网页原生 PWA 安装弹窗。',
      '建议使用 Chrome / Edge 打开本页点击地址栏安装，或直接点击下方下载桌面独立客户端。',
    ];
  } else if (env.isInAppBrowser) {
    guideTitle = '在系统桌面浏览器中安装';
    guideSteps = [
      '当前处于内置浏览器视图，请复制网址并使用 Chrome、Edge 或 Safari 打开。',
      '打开后即可点击地址栏安装图标固定到桌面，或下载对应系统的安装包。',
    ];
  }

  return {
    priority: 'pwa-desktop',
    badge: desktopBadge,
    title: '安装桌面应用 · 独立窗口运行',
    description: desktopDescription,
    primaryActionLabel: desktopPrimaryLabel,
    secondaryActionLabel: desktopSecondaryLabel,
    guideTitle,
    guideSteps,
    guideTip: '安装后以独立窗口启动，内置离线资源缓存，单机冒险无需联网即可打开。',
  };
}

export function readInstallPromptDismissed(
  storage?: Pick<Storage, 'getItem'> | null
): boolean {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
      ? window.localStorage
      : null;
  if (!store) return false;

  try {
    const raw = store.getItem(INSTALL_PROMPT_DISMISSED_KEY);
    if (!raw) return false;
    if (raw === '1' || raw === 'true') return true;
    const parsed = JSON.parse(raw) as { dismissed?: boolean } | null;
    return Boolean(parsed && parsed.dismissed === true);
  } catch {
    return false;
  }
}

export function writeInstallPromptDismissed(
  dismissed: boolean,
  storage?: Pick<Storage, 'setItem' | 'removeItem'> | null
): void {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
      ? window.localStorage
      : null;
  if (!store) return;

  try {
    if (dismissed) {
      store.setItem(
        INSTALL_PROMPT_DISMISSED_KEY,
        JSON.stringify({ dismissed: true, dismissedAt: Date.now() })
      );
    } else {
      store.removeItem(INSTALL_PROMPT_DISMISSED_KEY);
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
