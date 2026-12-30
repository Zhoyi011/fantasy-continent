import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  HelpCircle,
  Monitor,
  Package,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ManualInstallGuideModal } from './ManualInstallGuideModal';

interface InstallRecommendBannerProps {
  onOpenDownload: () => void;
  onGuideOpenChange?: (open: boolean) => void;
}

export function InstallRecommendBanner({
  onOpenDownload,
  onGuideOpenChange,
}: InstallRecommendBannerProps) {
  const {
    isInstallable,
    shouldShowRecommendation,
    environment,
    plan,
    installStatus,
    installFeedback,
    triggerInstall,
    dismissRecommendation,
  } = usePWAInstall();

  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    onGuideOpenChange?.(guideOpen);
  }, [guideOpen, onGuideOpenChange]);

  useEffect(() => {
    return () => {
      onGuideOpenChange?.(false);
    };
  }, [onGuideOpenChange]);

  if (!shouldShowRecommendation) {
    return null;
  }

  const isMobile = environment.deviceType === 'mobile';
  const DeviceIcon = isMobile ? Smartphone : Monitor;
  const isPrompting = installStatus === 'prompting';

  const handlePrimaryClick = async () => {
    if (isInstallable) {
      const outcome = await triggerInstall();
      if (outcome === 'unavailable' || outcome === 'error') {
        setGuideOpen(true);
      }
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <section
        aria-label="应用安装推荐"
        data-testid="install-recommend-banner"
        className="w-full max-w-[460px] landscape-recommend-card mt-2.5 sm:mt-3 rounded-xl border border-slate-600/55 bg-[#0a111d]/88 backdrop-blur-sm px-3 py-2.5 sm:px-4 sm:py-3 shadow-[0_14px_38px_rgba(0,0,0,0.62)]"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <DeviceIcon
                className={`w-3.5 h-3.5 shrink-0 ${
                  isInstallable ? 'text-emerald-300' : 'text-sky-300'
                }`}
              />
              <span
                className={`px-1.5 py-0.5 rounded border text-[10px] font-bold leading-none ${
                  isInstallable
                    ? 'border-emerald-400/45 bg-emerald-950/70 text-emerald-200'
                    : 'border-sky-400/40 bg-sky-950/70 text-sky-200'
                }`}
              >
                {plan.badge}
              </span>
              <h2 className="text-xs sm:text-[13px] font-bold text-slate-100 truncate">
                {plan.title}
              </h2>
            </div>

            <p className="mt-1 text-[11px] sm:text-xs text-slate-300/90 leading-snug">
              {plan.description}
            </p>
          </div>

          <button
            type="button"
            onClick={dismissRecommendation}
            aria-label="暂不提示安装推荐"
            data-testid="install-recommend-dismiss"
            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 min-h-[28px] rounded-md text-[11px] font-medium text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            <span className="hidden sm:inline">暂不提示</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {installFeedback && (
          <div
            role="status"
            aria-live="polite"
            className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] leading-snug flex items-start gap-1.5 ${
              installStatus === 'accepted'
                ? 'border-emerald-400/45 bg-emerald-950/45 text-emerald-200'
                : 'border-amber-400/40 bg-amber-950/40 text-amber-200'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{installFeedback}</span>
          </div>
        )}

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isPrompting}
            onClick={() => {
              void handlePrimaryClick();
            }}
            data-testid="install-recommend-primary"
            className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
              isInstallable
                ? 'border-emerald-300/65 bg-emerald-500/90 hover:bg-emerald-400 text-slate-950 font-extrabold shadow-[0_2px_10px_rgba(16,185,129,0.28)]'
                : 'border-sky-400/50 bg-sky-950/80 hover:bg-sky-900/90 text-sky-100 font-bold'
            }`}
          >
            {isInstallable ? (
              <Download className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <HelpCircle className="w-3.5 h-3.5 shrink-0 text-sky-300" />
            )}
            <span>{isPrompting ? '正在唤起安装...' : plan.primaryActionLabel}</span>
          </button>

          <button
            type="button"
            onClick={onOpenDownload}
            data-testid="install-recommend-secondary"
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-600/75 bg-slate-900/85 hover:bg-slate-800/95 text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Package className="w-3.5 h-3.5 text-slate-300 shrink-0" />
            <span>{plan.secondaryActionLabel}</span>
          </button>
        </div>
      </section>

      <ManualInstallGuideModal
        open={guideOpen}
        environment={environment}
        plan={plan}
        onClose={() => setGuideOpen(false)}
        onOpenDownload={onOpenDownload}
      />
    </>
  );
}
