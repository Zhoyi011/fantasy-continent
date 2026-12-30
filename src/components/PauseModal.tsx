import { useState } from 'react';
import {
  ArrowLeft,
  Cloud,
  Crosshair,
  Home,
  LogOut,
  Music,
  Play,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TARGET_PRIORITY_OPTIONS } from '../game/rules';
import type { GameSettings, PlayMode, SyncStatus, TargetPriority } from '../game/types';
import type { TouchControlMode } from '../hooks/useMobileControls';
import { usePwaUpdate } from '../hooks/usePwaUpdate';
import { getAppVersion, isNativeClientShell } from '../services/platform';
import { MCButton } from './MCButton';
import { SettingsContent } from './SettingsContent';

interface PauseModalProps {
  syncStatus: SyncStatus;
  playMode?: PlayMode;
  roomCode?: string | null;
  settings: GameSettings;
  touchMode: TouchControlMode;
  onTouchModeChange: (mode: TouchControlMode) => void;
  onSettingsChange: (next: GameSettings) => void;
  onOpenDownload?: () => void;
  onOpenChangelog?: () => void;
  onCheckUpdate?: () => void;
  checkingUpdate?: boolean;
  updateCheckFeedback?: string | null;
  onResume: () => void;
  onSaveAndSync: () => Promise<void>;
  onOpenTalents: () => void;
  onOpenBestiary: () => void;
  onReturnToMenu: () => void;
}

export function PauseModal({
  syncStatus,
  playMode = 'singleplayer',
  roomCode = null,
  settings,
  touchMode,
  onTouchModeChange,
  onSettingsChange,
  onOpenDownload,
  onOpenChangelog,
  onCheckUpdate,
  checkingUpdate = false,
  updateCheckFeedback = null,
  onResume,
  onSaveAndSync,
  onOpenTalents,
  onOpenBestiary,
  onReturnToMenu,
}: PauseModalProps) {
  const [activeTab, setActiveTab] = useState<'menu' | 'settings'>('menu');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const isRoomMode = playMode === 'online';
  const isNative = isNativeClientShell();
  const appVersion = getAppVersion();
  const pwa = usePwaUpdate();

  const handleSaveSync = async () => {
    setSyncing(true);
    setFeedback(null);
    await onSaveAndSync();
    setSyncing(false);
    setFeedback(isRoomMode ? '联机唯一角色档案已加密保存！' : '已立即保存并完成存档同步！');
  };

  const currentPriorityIndex = TARGET_PRIORITY_OPTIONS.findIndex(
    (opt) => opt.id === (settings.targetPriority ?? 'nearest')
  );
  const currentPriorityOption =
    TARGET_PRIORITY_OPTIONS[currentPriorityIndex >= 0 ? currentPriorityIndex : 0];

  const cycleTargetPriority = () => {
    const nextIdx = (currentPriorityIndex + 1) % TARGET_PRIORITY_OPTIONS.length;
    const nextPriority: TargetPriority = TARGET_PRIORITY_OPTIONS[nextIdx].id;
    onSettingsChange({
      ...settings,
      autoAimEnabled: true,
      targetPriority: nextPriority,
    });
  };

  return (
    <div
      className="modal-backdrop bg-slate-950/70"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-modal-title"
    >
      <div
        className={`modal-shell max-h-[92dvh] rounded-xl border-2 border-slate-500/50 bg-[#0d1522]/96 shadow-[0_24px_80px_rgba(0,0,0,0.92)] transition-[max-width] duration-150 ${
          activeTab === 'settings' ? 'max-w-xl' : 'max-w-md'
        }`}
      >
        {/* Header + Segmented View Switch */}
        <div className="px-4 pt-4 pb-3 sm:px-6 border-b border-slate-800/80 shrink-0 space-y-3">
          <div className="text-center">
            <h2
              id="pause-modal-title"
              className="text-lg sm:text-xl font-black tracking-[0.22em] text-amber-300"
            >
              {activeTab === 'settings'
                ? '游戏设置'
                : isRoomMode
                ? '联机菜单'
                : '游戏已暂停'}
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
              {isRoomMode
                ? `房间联机模式 · 房号 ${roomCode ?? '---'} · 世界实时运行中（不会暂停）`
                : `每 30 秒自动静默存档 · 当前状态：${
                    syncStatus === 'synced' ? '云端已同步' : '本地保护中'
                  }`}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="暂停菜单视图切换"
            className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-950/80 border border-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'menu'}
              data-testid="pause-tab-menu"
              onClick={() => setActiveTab('menu')}
              className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                activeTab === 'menu'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              冒险菜单
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'settings'}
              data-testid="pause-tab-settings"
              onClick={() => setActiveTab('settings')}
              className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                activeTab === 'settings'
                  ? 'bg-sky-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              画质、按键与声音设置
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto game-scroll px-4 py-4 sm:px-6">
          {activeTab === 'settings' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('menu')}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                  返回冒险菜单
                </button>
                <button
                  type="button"
                  onClick={onResume}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  <Play className="w-3.5 h-3.5 shrink-0" />
                  继续冒险
                </button>
              </div>

              <SettingsContent
                settings={settings}
                touchMode={touchMode}
                onTouchModeChange={onTouchModeChange}
                onChange={onSettingsChange}
                onOpenDownload={onOpenDownload}
                onOpenChangelog={onOpenChangelog}
                onCheckUpdate={onCheckUpdate}
                checkingUpdate={checkingUpdate}
                updateCheckFeedback={updateCheckFeedback}
              />
            </div>
          ) : (
            <div>
              {feedback && (
                <div className="mb-2.5 rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-1.5 text-xs text-sky-200 text-center">
                  {feedback}
                </div>
              )}

              <div className="space-y-2 pb-2">
                <MCButton
                  variant="emerald"
                  onClick={onResume}
                  icon={<Play className="w-4 h-4" />}
                  sublabel="ESC"
                  className="!py-2.5"
                >
                  继续冒险
                </MCButton>

                <MCButton
                  variant="indigo"
                  disabled={syncing}
                  onClick={handleSaveSync}
                  icon={isRoomMode ? <Save className="w-4 h-4" /> : <Cloud className="w-4 h-4" />}
                  className="!py-2.5"
                >
                  {syncing
                    ? '正在保存...'
                    : isRoomMode
                    ? '保存联机角色档案'
                    : '立即保存并同步云端'}
                </MCButton>

                <div className="grid grid-cols-2 gap-2">
                  <MCButton
                    variant="stone"
                    onClick={onOpenTalents}
                    icon={<Sparkles className="w-4 h-4 text-sky-300" />}
                    className="!px-3 !py-2"
                  >
                    远古遗迹
                  </MCButton>
                  <MCButton
                    variant="stone"
                    onClick={onOpenBestiary}
                    icon={<Trophy className="w-4 h-4 text-amber-300" />}
                    className="!px-3 !py-2"
                  >
                    图鉴成就
                  </MCButton>
                </div>

                {/* Quick In-Pause Controls: Sound, Target Priority & Full Settings */}
                <div className="rounded-lg bg-slate-900/75 border border-slate-800 px-3 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-300">快捷设置 · 声音与索敌</span>
                    <button
                      type="button"
                      data-testid="pause-open-full-settings"
                      onClick={() => setActiveTab('settings')}
                      className="text-[11px] font-bold text-sky-300 hover:text-sky-200 underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded"
                    >
                      调整画质、按键与音量 →
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      data-testid="pause-quick-mute"
                      onClick={() => onSettingsChange({ ...settings, muted: !settings.muted })}
                      className={`min-h-[38px] px-2 py-1.5 rounded-md border text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                        settings.muted
                          ? 'bg-rose-950/60 border-rose-500/50 text-rose-200'
                          : 'bg-slate-950/75 border-slate-700 text-sky-200 hover:bg-slate-800'
                      }`}
                    >
                      {settings.muted ? (
                        <VolumeX className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">{settings.muted ? '已静音' : '音效开'}</span>
                    </button>

                    <button
                      type="button"
                      data-testid="pause-quick-bgm"
                      onClick={() =>
                        onSettingsChange({ ...settings, bgmEnabled: !settings.bgmEnabled })
                      }
                      className={`min-h-[38px] px-2 py-1.5 rounded-md border text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                        settings.bgmEnabled
                          ? 'bg-slate-950/75 border-slate-700 text-amber-200 hover:bg-slate-800'
                          : 'bg-slate-950/75 border-slate-800 text-slate-400 hover:bg-slate-800'
                      }`}
                    >
                      <Music className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{settings.bgmEnabled ? '音乐开' : '音乐关'}</span>
                    </button>

                    <button
                      type="button"
                      data-testid="pause-quick-priority"
                      onClick={cycleTargetPriority}
                      title="点击切换自动索敌优先目标"
                      className="min-h-[38px] px-2 py-1.5 rounded-md border border-amber-400/45 bg-amber-950/30 hover:bg-amber-950/55 text-amber-200 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                    >
                      <Crosshair className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{currentPriorityOption.label}</span>
                    </button>
                  </div>
                </div>

                <div className="pt-1">
                  <MCButton
                    variant="danger"
                    onClick={onReturnToMenu}
                    icon={isRoomMode ? <LogOut className="w-4 h-4" /> : <Home className="w-4 h-4" />}
                    className="!py-2.5"
                  >
                    {isRoomMode ? '保存并离开房间' : '保存并返回主菜单'}
                  </MCButton>
                </div>
              </div>

              {!isNative && pwa.supported && (
                <div className="mt-1 pt-2.5 border-t border-slate-800/80 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400 tabular-nums">Web / PWA · v{appVersion}</span>
                    <div className="flex items-center gap-1.5">
                      {pwa.needReload ? (
                        <button
                          type="button"
                          onClick={pwa.applyUpdateNow}
                          className="min-h-[30px] px-2.5 py-1 rounded-md bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black cursor-pointer"
                        >
                          立即重启更新
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={pwa.checking || pwa.updating}
                          onClick={() => void pwa.pullLatestUpdate()}
                          className="min-h-[30px] px-2.5 py-1 rounded-md border border-emerald-400/45 bg-emerald-950/35 hover:bg-emerald-950/60 disabled:opacity-50 text-emerald-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3 h-3 shrink-0 ${
                              pwa.checking || pwa.updating ? 'animate-spin' : ''
                            }`}
                          />
                          {pwa.checking || pwa.updating ? '拉取中...' : '拉取 PWA 更新'}
                        </button>
                      )}
                    </div>
                  </div>
                  {pwa.statusMessage && (
                    <p className="text-[11px] text-sky-200/90 leading-snug text-center">
                      {pwa.statusMessage}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
