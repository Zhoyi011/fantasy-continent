import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { GameSettings } from '../game/types';
import type { TouchControlMode } from '../hooks/useMobileControls';
import { SettingsContent } from './SettingsContent';

interface SettingsModalProps {
  settings: GameSettings;
  touchMode: TouchControlMode;
  onTouchModeChange: (mode: TouchControlMode) => void;
  onChange: (next: GameSettings) => void;
  onOpenDownload?: () => void;
  onOpenChangelog?: () => void;
  onCheckUpdate?: () => void;
  checkingUpdate?: boolean;
  updateCheckFeedback?: string | null;
  onClose: () => void;
}

export function SettingsModal({
  settings,
  touchMode,
  onTouchModeChange,
  onChange,
  onOpenDownload,
  onOpenChangelog,
  onCheckUpdate,
  checkingUpdate = false,
  updateCheckFeedback = null,
  onClose,
}: SettingsModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop bg-slate-950/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="modal-shell modal-panel-animate max-w-xl max-h-[92dvh] rounded-xl border-2 border-slate-500/45 bg-[#0c1422]/96 shadow-[0_24px_80px_rgba(0,0,0,0.92)]">
        <div className="flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-800 shrink-0">
          <h2 id="settings-modal-title" className="text-lg font-bold text-slate-100">
            游戏设置与按键绑定
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="w-10 h-10 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto game-scroll px-4 pb-5 sm:px-6">
          <SettingsContent
            settings={settings}
            touchMode={touchMode}
            onTouchModeChange={onTouchModeChange}
            onChange={onChange}
            onOpenDownload={onOpenDownload}
            onOpenChangelog={onOpenChangelog}
            onCheckUpdate={onCheckUpdate}
            checkingUpdate={checkingUpdate}
            updateCheckFeedback={updateCheckFeedback}
          />
        </div>
      </div>
    </div>
  );
}
