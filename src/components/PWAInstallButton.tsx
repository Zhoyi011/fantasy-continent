import { useState } from 'react';
import { Download, Monitor, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ManualInstallGuideModal } from './ManualInstallGuideModal';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export function PWAInstallButton({
  compact = false,
  className = '',
}: PWAInstallButtonProps) {
  const {
    isInstallable,
    isInstalled,
    isNativeShell,
    environment,
    plan,
    installFeedback,
    triggerInstall,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || isNativeShell || environment.isStandalone) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await triggerInstall();
      if (outcome === 'unavailable' || outcome === 'error') {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const Icon = isInstallable
    ? Download
    : environment.deviceType === 'mobile'
    ? Smartphone
    : Monitor;

  const buttonLabel = isInstallable
    ? environment.deviceType === 'mobile'
      ? '一键添加到主屏幕'
      : '一键安装桌面应用'
    : environment.isIOS
    ? '添加到主屏幕'
    : '查看 PWA 安装方式';

  return (
    <div className={`inline-flex flex-col items-stretch sm:items-end gap-1 ${className}`}>
      <button
        type="button"
        onClick={() => {
          void handleClick();
        }}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border font-bold transition-transform active:scale-[0.98] cursor-pointer ${
          isInstallable
            ? 'border-emerald-400/55 bg-emerald-950/85 hover:bg-emerald-900/90 text-emerald-200'
            : 'border-sky-400/45 bg-slate-900/90 hover:bg-slate-800/95 text-sky-200'
        } ${
          compact
            ? 'min-h-[38px] px-3 py-1.5 text-xs'
            : 'min-h-[42px] px-4 py-2 text-xs sm:text-sm'
        }`}
      >
        <Icon
          className={`w-4 h-4 shrink-0 ${
            isInstallable ? 'text-emerald-300' : 'text-sky-300'
          }`}
        />
        <span>{buttonLabel}</span>
      </button>

      {installFeedback && (
        <span
          role="status"
          aria-live="polite"
          className="text-[11px] text-amber-200/90 leading-tight"
        >
          {installFeedback}
        </span>
      )}

      <ManualInstallGuideModal
        open={showGuide}
        environment={environment}
        plan={plan}
        onClose={() => setShowGuide(false)}
      />
    </div>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-3 left-3 z-40 pointer-events-none inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-950/90 px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-amber-200 shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
      <span>当前处于离线模式 · 单机冒险与本地存档可正常游玩</span>
    </div>
  );
}
