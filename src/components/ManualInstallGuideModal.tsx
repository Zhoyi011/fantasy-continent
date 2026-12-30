import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Download, Monitor, Smartphone, X } from 'lucide-react';
import type {
  InstallRecommendationPlan,
  WebInstallEnvironment,
} from '../services/installRecommendation';

interface ManualInstallGuideModalProps {
  open: boolean;
  environment: WebInstallEnvironment;
  plan: InstallRecommendationPlan;
  onClose: () => void;
  onOpenDownload?: () => void;
}

export function ManualInstallGuideModal({
  open,
  environment,
  plan,
  onClose,
  onOpenDownload,
}: ManualInstallGuideModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const isMobile = environment.deviceType === 'mobile';
  const HeaderIcon = isMobile ? Smartphone : Monitor;

  return createPortal(
    <div
      className="modal-backdrop bg-slate-950/78 z-[72]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-install-guide-title"
      onClick={onClose}
    >
      <div
        className="modal-shell modal-panel-animate max-w-md rounded-xl border-2 border-sky-400/45 bg-[#0c1422]/98 shadow-[0_24px_80px_rgba(0,0,0,0.92)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <HeaderIcon className="w-5 h-5 text-sky-300 shrink-0" />
            <h3
              id="manual-install-guide-title"
              className="text-sm sm:text-base font-bold text-sky-200 truncate"
            >
              {plan.guideTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭安装指引"
            className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto game-scroll p-4 space-y-3 text-xs sm:text-sm text-slate-200 leading-relaxed">
          <div className="flex items-center gap-2 text-[11px] text-slate-300">
            <span className="px-2 py-0.5 rounded bg-sky-950/80 border border-sky-400/40 text-sky-200 font-bold">
              {plan.badge}
            </span>
            <span className="text-slate-400">手动安装引导</span>
          </div>

          <div className="rounded-lg bg-slate-900/90 border border-slate-700/80 p-3 space-y-2">
            {plan.guideSteps.map((step, idx) => (
              <p key={idx} className="flex items-start gap-2">
                <strong className="text-amber-300 shrink-0 tabular-nums">
                  {idx + 1}.
                </strong>
                <span>{step}</span>
              </p>
            ))}
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">{plan.guideTip}</p>
        </div>

        <div className="px-4 py-3 border-t border-slate-800 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 shrink-0">
          {onOpenDownload && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDownload();
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-600 bg-slate-900 hover:bg-slate-800 text-xs font-bold text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span>{plan.secondaryActionLabel}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs sm:text-sm font-extrabold cursor-pointer"
          >
            我知道了
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
