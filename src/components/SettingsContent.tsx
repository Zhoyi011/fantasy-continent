import { useEffect, useState } from 'react';
import {
  Activity,
  Crosshair,
  Download,
  Eye,
  Gamepad2,
  History,
  Keyboard,
  Music,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  applyGraphicsDetailChange,
  applyGraphicsPresetToSettings,
  EFFECT_QUALITY_OPTIONS,
  GRAPHICS_PRESET_META,
  LIGHTING_QUALITY_OPTIONS,
  resolvePortalWindowEnabled,
  SHADOW_QUALITY_OPTIONS,
} from '../game/graphics';
import {
  DEFAULT_KEYBINDINGS,
  formatKeybindingLabel,
  KEYBINDING_ACTIONS_META,
  rebindKeybinding,
  TARGET_PRIORITY_OPTIONS,
} from '../game/rules';
import {
  classifyRayTracingSupport,
  type RayTracingMode,
  type RayTracingSupportInfo,
} from '../engine/hd2d/rayTracing';
import type { GameSettings, KeybindingAction, PortalWindowMode } from '../game/types';
import type { TouchControlMode } from '../hooks/useMobileControls';
import { usePwaUpdate } from '../hooks/usePwaUpdate';
import {
  detectRuntimePlatform,
  getAppVersion,
  getPlatformLabel,
  isNativeClientShell,
} from '../services/platform';
import { PWAInstallButton } from './PWAInstallButton';

export interface SettingsContentProps {
  settings: GameSettings;
  touchMode: TouchControlMode;
  onTouchModeChange: (mode: TouchControlMode) => void;
  onChange: (next: GameSettings) => void;
  onOpenDownload?: () => void;
  onOpenChangelog?: () => void;
  onCheckUpdate?: () => void;
  checkingUpdate?: boolean;
  updateCheckFeedback?: string | null;
  compactHeaderNote?: boolean;
}

export function SettingsContent({
  settings,
  touchMode,
  onTouchModeChange,
  onChange,
  onOpenDownload,
  onOpenChangelog,
  onCheckUpdate,
  checkingUpdate = false,
  updateCheckFeedback = null,
}: SettingsContentProps) {
  const platform = detectRuntimePlatform();
  const isNative = isNativeClientShell();
  const currentVersion = getAppVersion();
  const pwa = usePwaUpdate();

  const [recordingAction, setRecordingAction] = useState<KeybindingAction | null>(null);
  const [keybindNotice, setKeybindNotice] = useState<{
    tone: 'info' | 'ok' | 'warn';
    text: string;
  } | null>(null);

  const kb = settings.keybindings ?? DEFAULT_KEYBINDINGS;

  useEffect(() => {
    if (!recordingAction) return;

    const handleCaptureKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      if (e.key === 'Escape') {
        setRecordingAction(null);
        setKeybindNotice({ tone: 'info', text: '已取消按键修改' });
        return;
      }

      const res = rebindKeybinding(kb, recordingAction, e.key, e.code);
      if (!res.ok) {
        setKeybindNotice({ tone: 'warn', text: res.reason });
        return;
      }

      onChange({
        ...settings,
        keybindings: res.next,
      });

      const currentLabel =
        KEYBINDING_ACTIONS_META.find((m) => m.action === recordingAction)?.label ?? recordingAction;
      if (res.swappedWith) {
        const swappedLabel =
          KEYBINDING_ACTIONS_META.find((m) => m.action === res.swappedWith)?.label ?? res.swappedWith;
        setKeybindNotice({
          tone: 'ok',
          text: `已将「${currentLabel}」设为 ${res.key}，并与「${swappedLabel}」自动互换按键`,
        });
      } else {
        setKeybindNotice({
          tone: 'ok',
          text: `已将「${currentLabel}」按键更新为 ${res.key}`,
        });
      }
      setRecordingAction(null);
    };

    window.addEventListener('keydown', handleCaptureKey, true);
    return () => window.removeEventListener('keydown', handleCaptureKey, true);
  }, [recordingAction, kb, onChange, settings]);

  const formattedPwaCheckTime = pwa.lastCheckedAt
    ? new Date(pwa.lastCheckedAt).toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  const pwaFeedbackColor =
    pwa.statusTone === 'success'
      ? 'text-emerald-300'
      : pwa.statusTone === 'warn'
      ? 'text-amber-300'
      : pwa.statusTone === 'error'
      ? 'text-rose-300'
      : 'text-sky-200';

  const selectedPriorityMeta =
    TARGET_PRIORITY_OPTIONS.find((opt) => opt.id === (settings.targetPriority ?? 'nearest')) ??
    TARGET_PRIORITY_OPTIONS[0];

  const combatKeybinds = KEYBINDING_ACTIONS_META.filter((m) => m.group === 'combat');
  const panelKeybinds = KEYBINDING_ACTIONS_META.filter((m) => m.group === 'panel');

  const selectedPresetMeta = GRAPHICS_PRESET_META.find((m) => m.id === settings.graphicsPreset);

  // Read live WebGL2 capability probe from the running ThreeStage without creating extra WebGL contexts
  const [rtDiag, setRtDiag] = useState<{
    support: RayTracingSupportInfo | null;
    mode: RayTracingMode | null;
  }>({ support: null, mode: null });

  useEffect(() => {
    const readDiag = () => {
      if (typeof window === 'undefined') return;
      const diagFn = (window as unknown as {
        __FANTASY_DIAG__?: () => {
          three?: {
            rayTracingSupport?: RayTracingSupportInfo;
            rayTracingMode?: RayTracingMode;
          } | null;
        };
      }).__FANTASY_DIAG__;
      const three = diagFn?.()?.three;
      setRtDiag({
        support: three?.rayTracingSupport ?? null,
        mode: three?.rayTracingMode ?? null,
      });
    };
    readDiag();
    const timer = window.setTimeout(readDiag, 120);
    return () => window.clearTimeout(timer);
  }, [settings.rayTracingEnabled, settings.graphicsPreset]);

  const rtSupport: RayTracingSupportInfo =
    rtDiag.support ??
    classifyRayTracingSupport({
      rendererLabel: '',
      webgl2Supported: typeof WebGL2RenderingContext !== 'undefined',
    });
  const rtEnabled = Boolean(settings.rayTracingEnabled);
  const rtActiveMode: RayTracingMode = !rtEnabled
    ? 'off'
    : rtDiag.mode && rtDiag.mode !== 'off'
    ? rtDiag.mode
    : rtSupport.recommendedModeWhenEnabled;
  const rtModeLabel =
    rtActiveMode === 'native'
      ? '原生光追运行中'
      : rtActiveMode === 'enhanced'
      ? '兼容增强运行中'
      : rtActiveMode === 'software_fallback'
      ? '软渲染降级运行中'
      : '未开启';

  return (
    <div className="space-y-5 pt-4">
      {/* Section 0: Graphics Presets, Solar Lighting & FPS Toggle */}
      <section aria-label="画质与光影设置" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
            <Sun className="w-4 h-4 shrink-0" />
            <span>画质预设与太阳光影</span>
          </div>
          <span
            data-testid="graphics-active-preset-label"
            className="text-[11px] font-bold px-2 py-0.5 rounded border border-amber-400/40 bg-amber-950/35 text-amber-200"
          >
            {settings.graphicsPreset === 'custom'
              ? '自定义'
              : `预设 · ${selectedPresetMeta?.label ?? '标准'}`}
          </span>
        </div>

        <div className="rounded-lg bg-slate-900/75 border border-slate-800 px-3.5 py-3 space-y-2.5">
          <div className="grid grid-cols-4 gap-1.5">
            {GRAPHICS_PRESET_META.map((meta) => {
              const active = settings.graphicsPreset === meta.id;
              return (
                <button
                  key={meta.id}
                  type="button"
                  data-testid={`graphics-preset-${meta.id}`}
                  onClick={() => onChange(applyGraphicsPresetToSettings(settings, meta.id))}
                  className={`min-h-[38px] px-1.5 py-1.5 rounded-md text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    active
                      ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-sm'
                      : 'bg-slate-950/75 text-slate-200 border-slate-700/80 hover:bg-slate-800'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-400 leading-snug">
            {settings.graphicsPreset === 'custom'
              ? '当前已手动调整细节子项（点击上方任意预设档位可一键重置为该档配置）。'
              : selectedPresetMeta?.tagline}
          </p>

          {/* 4 Individual Sub-settings */}
          <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span className="font-semibold">粒子特效</span>
                <span className="text-slate-400">战斗溅射、落樱与光尘数量</span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {EFFECT_QUALITY_OPTIONS.map((opt) => {
                  const active = settings.particleQuality === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`graphics-particle-${opt.id}`}
                      onClick={() => onChange(applyGraphicsDetailChange(settings, { particleQuality: opt.id }))}
                      className={`min-h-[34px] px-1.5 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-400 text-slate-950 border-sky-300'
                          : 'bg-slate-950/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span className="font-semibold">天气特效</span>
                <span className="text-slate-400">雨雪雾风密度与昼夜过渡层次</span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {EFFECT_QUALITY_OPTIONS.map((opt) => {
                  const active = settings.weatherQuality === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`graphics-weather-${opt.id}`}
                      onClick={() => onChange(applyGraphicsDetailChange(settings, { weatherQuality: opt.id }))}
                      className={`min-h-[34px] px-1.5 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-400 text-slate-950 border-sky-300'
                          : 'bg-slate-950/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span className="font-semibold">影子</span>
                <span className="text-slate-400">随太阳方位拉长的斜向投影</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                {SHADOW_QUALITY_OPTIONS.map((opt) => {
                  const active = settings.shadowQuality === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`graphics-shadow-${opt.id}`}
                      onClick={() => onChange(applyGraphicsDetailChange(settings, { shadowQuality: opt.id }))}
                      className={`min-h-[34px] px-2 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-400 text-slate-950 border-sky-300'
                          : 'bg-slate-950/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span className="font-semibold">光影与后处理</span>
                <span className="text-slate-400">WebGL2 体积光束、水面泛光 Bloom、景深暗角与电影色调</span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">
                {LIGHTING_QUALITY_OPTIONS.map((opt) => {
                  const active = settings.lightingQuality === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`graphics-lighting-${opt.id}`}
                      onClick={() => onChange(applyGraphicsDetailChange(settings, { lightingQuality: opt.id }))}
                      className={`min-h-[34px] px-1.5 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-400 text-slate-950 border-amber-300'
                          : 'bg-slate-950/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-lg bg-slate-900/75 border border-slate-800 px-3.5 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold text-slate-100">
                <Sparkles className="w-4 h-4 text-cyan-300 shrink-0" />
                <span>光线追踪</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                    rtSupport.nativeSupported
                      ? 'border-emerald-400/50 bg-emerald-950/40 text-emerald-200'
                      : rtSupport.enhancedSupported
                      ? 'border-cyan-400/45 bg-cyan-950/40 text-cyan-200'
                      : 'border-amber-400/45 bg-amber-950/40 text-amber-200'
                  }`}
                >
                  {rtSupport.badgeText}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                独立于画质档位控制；支持光追的显卡优先走增强光照与反射，切换预设不会被覆盖
              </div>
            </div>
            <button
              type="button"
              data-testid="settings-rt-toggle"
              aria-label="切换光线追踪"
              aria-pressed={rtEnabled}
              onClick={() => onChange({ ...settings, rayTracingEnabled: !rtEnabled })}
              className={`min-h-[40px] shrink-0 px-3.5 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                rtEnabled
                  ? 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                  : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
              }`}
            >
              {rtEnabled ? '已开启' : '已关闭'}
            </button>
          </div>
          <p
            data-testid="settings-rt-status"
            className={`text-[11px] leading-snug rounded border px-2.5 py-1.5 ${
              rtEnabled
                ? rtActiveMode === 'software_fallback'
                  ? 'border-amber-500/35 bg-amber-950/25 text-amber-200'
                  : 'border-cyan-500/35 bg-cyan-950/25 text-cyan-200'
                : 'border-slate-800 bg-slate-950/50 text-slate-400'
            }`}
          >
            {rtEnabled ? `状态：${rtModeLabel} · ${rtSupport.statusText}` : `状态：已关闭（已释放光追后处理与反弹补光资源） · ${rtSupport.statusText}`}
          </p>
        </div>

        {(() => {
          const portalMode: PortalWindowMode =
            settings.portalWindowMode === 'on' || settings.portalWindowMode === 'off'
              ? settings.portalWindowMode
              : 'auto';
          const portalActive = resolvePortalWindowEnabled(
            portalMode,
            settings.graphicsPreset,
            settings.lightingQuality
          );
          const portalOptions: { id: PortalWindowMode; label: string; desc: string }[] = [
            { id: 'auto', label: '随画质', desc: '仅超高/极限' },
            { id: 'on', label: '开启', desc: '始终显示' },
            { id: 'off', label: '关闭', desc: '轻量光环' },
          ];
          return (
            <div className="rounded-lg bg-slate-900/75 border border-slate-800 px-3.5 py-2.5 space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold text-slate-100">
                    <Eye className="w-4 h-4 text-sky-300 shrink-0" />
                    <span>传送门异界视窗</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                        portalActive
                          ? 'border-sky-400/50 bg-sky-950/45 text-sky-200'
                          : 'border-slate-700 bg-slate-950/60 text-slate-400'
                      }`}
                    >
                      {portalActive ? '实景区块投影' : '轻量符文环'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    开启后将预加载目标世界周边区块，在拱门内实时投影另一世界的独立天气与阳光亮度，穿越时可直接复用已烘培区块加速加载（需额外渲染通道，推荐超高 / 极限开启）
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1 shrink-0 sm:w-[216px]">
                  {portalOptions.map((opt) => {
                    const active = portalMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`settings-portal-window-${opt.id}`}
                        aria-label={`传送门视窗：${opt.label}`}
                        aria-pressed={active}
                        onClick={() => onChange({ ...settings, portalWindowMode: opt.id })}
                        className={`min-h-[40px] px-2 py-1 rounded-md text-center border cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                          active
                            ? 'bg-sky-400 text-slate-950 border-sky-300'
                            : 'bg-slate-950/75 text-slate-300 border-slate-800 hover:bg-slate-800'
                        }`}
                      >
                        <div className="text-xs font-bold leading-tight">{opt.label}</div>
                        <div
                          className={`text-[9px] leading-tight mt-0.5 ${
                            active ? 'text-slate-900 font-semibold' : 'text-slate-400'
                          }`}
                        >
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
              <p
                data-testid="settings-portal-window-status"
                className={`text-[11px] leading-snug rounded border px-2.5 py-1.5 ${
                  portalActive
                    ? 'border-sky-500/35 bg-sky-950/25 text-sky-200'
                    : 'border-slate-800 bg-slate-950/50 text-slate-400'
                }`}
              >
                {portalActive
                  ? portalMode === 'auto'
                    ? '状态：已随超高/极限画质自动开启 · 实时预加载目标世界区块并投影其天气与日照'
                    : '状态：已独立强制开启 · 实时预加载目标世界区块并投影其天气与日照'
                  : portalMode === 'auto'
                  ? '状态：当前画质默认关闭（仅推荐超高/极限开启，已释放预加载区块与视窗通道）'
                  : '状态：已独立关闭 · 已释放异界区块缓存与渲染通道'}
              </p>
            </div>
          );
        })()}

        <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/75 border border-slate-800 px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-100">
              <Activity className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>显示实时 FPS</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              开启后在右上角时间天气旁显示真实帧率与帧耗时；关闭时完全停止采样统计
            </div>
          </div>
          <button
            type="button"
            data-testid="settings-fps-toggle"
            onClick={() => onChange({ ...settings, showFps: !settings.showFps })}
            className={`min-h-[40px] shrink-0 px-3.5 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              settings.showFps
                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
            }`}
          >
            {settings.showFps ? '已开启' : '已关闭'}
          </button>
        </div>
      </section>

      {/* Section 1: Audio Controls */}
      <section aria-label="音频设置" className="pt-4 border-t border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-sky-300">声音与音频</h3>
          <span className="text-[11px] text-slate-400 tabular-nums">
            音效 {Math.round(settings.sfxVolume * 100)}% · 音乐 {Math.round(settings.bgmVolume * 100)}%
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="flex items-center justify-between rounded-lg bg-slate-900/75 border border-slate-800 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-200">
              {settings.muted ? (
                <VolumeX className="w-4 h-4 text-rose-400 shrink-0" />
              ) : (
                <Volume2 className="w-4 h-4 text-sky-300 shrink-0" />
              )}
              <span>全局静音</span>
            </div>
            <button
              type="button"
              data-testid="settings-mute-toggle"
              onClick={() => onChange({ ...settings, muted: !settings.muted })}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                settings.muted
                  ? 'bg-rose-600 text-white hover:bg-rose-500'
                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
            >
              {settings.muted ? '已静音' : '开启中'}
            </button>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-slate-900/75 border border-slate-800 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-200">
              <Music className="w-4 h-4 text-amber-300 shrink-0" />
              <span>背景音乐 (BGM)</span>
            </div>
            <button
              type="button"
              data-testid="settings-bgm-toggle"
              onClick={() => onChange({ ...settings, bgmEnabled: !settings.bgmEnabled })}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                settings.bgmEnabled
                  ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                  : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
              }`}
            >
              {settings.bgmEnabled ? '开启中' : '已关闭'}
            </button>
          </div>
        </div>

        <div className="rounded-lg bg-slate-900/75 border border-slate-800 px-4 py-3 space-y-3">
          <div>
            <div className="flex justify-between text-xs text-slate-300 mb-1 tabular-nums">
              <span>战斗音效音量</span>
              <span>{Math.round(settings.sfxVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.sfxVolume * 100)}
              onChange={(e) =>
                onChange({ ...settings, sfxVolume: Number(e.target.value) / 100 })
              }
              aria-label="战斗音效音量"
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-300 mb-1 tabular-nums">
              <span>背景音乐音量</span>
              <span>{Math.round(settings.bgmVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.bgmVolume * 100)}
              onChange={(e) =>
                onChange({ ...settings, bgmVolume: Number(e.target.value) / 100 })
              }
              aria-label="背景音乐音量"
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>
        </div>
      </section>

      {/* Section 2: Combat & Target Priority */}
      <section aria-label="战斗与自动索敌设置" className="pt-4 border-t border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
            <Crosshair className="w-4 h-4 shrink-0" />
            <span>战斗索敌与画面反馈</span>
          </div>
          <span className="text-[11px] text-slate-400">
            {settings.autoAimEnabled !== false ? `自动索敌 · ${selectedPriorityMeta.label}` : '纯手动瞄准'}
          </span>
        </div>

        <div className="rounded-lg bg-slate-900/75 border border-slate-800 px-3.5 py-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs sm:text-sm font-semibold text-slate-100">自动攻击索敌辅助</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                开启后自动朝优先目标释放普攻与技能；关闭则严格按鼠标或摇杆方向出手
              </div>
            </div>
            <button
              type="button"
              data-testid="settings-autoaim-toggle"
              onClick={() =>
                onChange({ ...settings, autoAimEnabled: !(settings.autoAimEnabled !== false) })
              }
              className={`min-h-[40px] shrink-0 px-3.5 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                settings.autoAimEnabled !== false
                  ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                  : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
              }`}
            >
              {settings.autoAimEnabled !== false ? '已开启' : '手动瞄准'}
            </button>
          </div>

          <div className="space-y-1.5 pt-1">
            <div className="text-xs font-semibold text-slate-200">自动攻击优先目标</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {TARGET_PRIORITY_OPTIONS.map((opt) => {
                const active = (settings.targetPriority ?? 'nearest') === opt.id;
                const disabled = settings.autoAimEnabled === false;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    data-testid={`target-priority-${opt.id}`}
                    onClick={() => onChange({ ...settings, targetPriority: opt.id })}
                    className={`min-h-[40px] px-2.5 py-1.5 rounded-md text-xs font-bold border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      active
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-slate-950/70 text-slate-200 border-slate-700/80 hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              {selectedPriorityMeta.desc}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="flex items-center justify-between rounded-lg bg-slate-900/75 border border-slate-800 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
              <span>打击镜头震动</span>
            </div>
            <button
              type="button"
              data-testid="settings-shake-toggle"
              onClick={() => onChange({ ...settings, screenShake: !(settings.screenShake !== false) })}
              className={`min-h-[40px] px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                settings.screenShake !== false
                  ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                  : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
              }`}
            >
              {settings.screenShake !== false ? '开启' : '关闭'}
            </button>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-slate-900/75 border border-slate-800 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Eye className="w-4 h-4 text-sky-300 shrink-0" />
              <span>战斗伤害跳字</span>
            </div>
            <button
              type="button"
              data-testid="settings-dmgnums-toggle"
              onClick={() =>
                onChange({ ...settings, showDamageNumbers: !(settings.showDamageNumbers !== false) })
              }
              className={`min-h-[40px] px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                settings.showDamageNumbers !== false
                  ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                  : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
              }`}
            >
              {settings.showDamageNumbers !== false ? '显示' : '隐藏'}
            </button>
          </div>
        </div>

        <div className="rounded-lg bg-slate-900/75 border border-slate-800 px-3.5 py-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-200">
              <Gamepad2 className="w-4 h-4 text-sky-300 shrink-0" />
              <span>虚拟摇杆与触控按键</span>
            </div>
            <span className="text-[11px] text-emerald-300 font-semibold">
              竖屏 / 横屏自适应
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 bg-slate-950/70 p-1 rounded-lg border border-slate-800">
            {(
              [
                { id: 'auto', label: '自动检测' },
                { id: 'always', label: '始终开启' },
                { id: 'off', label: '仅键鼠' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onTouchModeChange(opt.id)}
                className={`min-h-[40px] py-1.5 px-2 rounded-md text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  touchMode === opt.id
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Section 3: Custom Keybindings */}
      <section aria-label="按键绑定设置" className="pt-4 border-t border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
            <Keyboard className="w-4 h-4 shrink-0" />
            <span>自定义键位绑定</span>
          </div>
          <button
            type="button"
            data-testid="reset-keybindings-btn"
            onClick={() => {
              setRecordingAction(null);
              onChange({
                ...settings,
                keybindings: { ...DEFAULT_KEYBINDINGS },
              });
              setKeybindNotice({ tone: 'ok', text: '已恢复全部默认按键绑定' });
            }}
            className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-600/80 bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            恢复默认按键
          </button>
        </div>

        <p className="text-[11px] text-slate-400 leading-snug">
          点击任意键位按钮后按下目标键盘按键即可改键（重复按键会自动互换；W/A/S/D 与方向键固定为移动，按 ESC 取消录入）。
        </p>

        {keybindNotice && (
          <div
            data-testid="keybind-feedback"
            className={`rounded-lg border px-3 py-1.5 text-xs ${
              keybindNotice.tone === 'warn'
                ? 'border-rose-400/50 bg-rose-950/35 text-rose-200'
                : keybindNotice.tone === 'ok'
                ? 'border-emerald-400/50 bg-emerald-950/35 text-emerald-200'
                : 'border-sky-400/40 bg-sky-950/30 text-sky-200'
            }`}
          >
            {keybindNotice.text}
          </div>
        )}

        <div className="space-y-2.5">
          <div className="text-[11px] font-semibold text-slate-400">战斗与技能动作</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {combatKeybinds.map((item) => {
              const isRecording = recordingAction === item.action;
              const currentKey = formatKeybindingLabel(kb[item.action] ?? DEFAULT_KEYBINDINGS[item.action]);
              return (
                <div
                  key={item.action}
                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/75 border border-slate-800 px-3 py-2"
                >
                  <span className="text-xs font-medium text-slate-200 truncate">{item.label}</span>
                  <button
                    type="button"
                    data-testid={`keybind-btn-${item.action}`}
                    onClick={() => {
                      if (isRecording) {
                        setRecordingAction(null);
                        setKeybindNotice({ tone: 'info', text: '已取消按键修改' });
                      } else {
                        setRecordingAction(item.action);
                        setKeybindNotice({
                          tone: 'info',
                          text: `正在修改「${item.label}」：请直接按下新的键盘按键（按 ESC 取消）`,
                        });
                      }
                    }}
                    className={`min-h-[36px] min-w-[78px] px-3 py-1 rounded-md border text-xs font-bold font-mono tabular-nums cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      isRecording
                        ? 'border-amber-300 bg-amber-400 text-slate-950'
                        : 'border-slate-600 bg-slate-950 hover:bg-slate-800 text-sky-200'
                    }`}
                  >
                    {isRecording ? '请按按键…' : currentKey}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="text-[11px] font-semibold text-slate-400 pt-1">功能面板与快捷操作</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {panelKeybinds.map((item) => {
              const isRecording = recordingAction === item.action;
              const currentKey = formatKeybindingLabel(kb[item.action] ?? DEFAULT_KEYBINDINGS[item.action]);
              return (
                <div
                  key={item.action}
                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/75 border border-slate-800 px-3 py-2"
                >
                  <span className="text-xs font-medium text-slate-200 truncate">{item.label}</span>
                  <button
                    type="button"
                    data-testid={`keybind-btn-${item.action}`}
                    onClick={() => {
                      if (isRecording) {
                        setRecordingAction(null);
                        setKeybindNotice({ tone: 'info', text: '已取消按键修改' });
                      } else {
                        setRecordingAction(item.action);
                        setKeybindNotice({
                          tone: 'info',
                          text: `正在修改「${item.label}」：请直接按下新的键盘按键（按 ESC 取消）`,
                        });
                      }
                    }}
                    className={`min-h-[36px] min-w-[78px] px-3 py-1 rounded-md border text-xs font-bold font-mono tabular-nums cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      isRecording
                        ? 'border-amber-300 bg-amber-400 text-slate-950'
                        : 'border-slate-600 bg-slate-950 hover:bg-slate-800 text-sky-200'
                    }`}
                  >
                    {isRecording ? '请按按键…' : currentKey}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="text-[11px] text-slate-400 pt-0.5">
            固定按键：WASD / 方向键移动 · 鼠标左键普攻 · ESC 暂停与关闭弹窗
          </div>
        </div>
      </section>

      {/* Section 4: Client, Version & Offline PWA */}
      <section aria-label="客户端与版本信息" className="pt-4 border-t border-slate-800 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-sky-300">客户端与版本信息</h3>
          <span className="text-[11px] text-slate-400 tabular-nums">
            {getPlatformLabel(platform)} · v{currentVersion}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenChangelog && (
            <button
              type="button"
              onClick={onOpenChangelog}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-amber-400/40 bg-amber-950/25 hover:bg-amber-950/45 text-xs font-bold text-amber-300 inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <History className="w-3.5 h-3.5 shrink-0" />
              版本更新历史
            </button>
          )}

          {onOpenDownload && (
            <button
              type="button"
              onClick={onOpenDownload}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-sky-400/40 bg-sky-950/25 hover:bg-sky-950/45 text-xs font-bold text-sky-300 inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              全端客户端下载
            </button>
          )}

          {isNative && onCheckUpdate && (
            <button
              type="button"
              onClick={onCheckUpdate}
              disabled={checkingUpdate}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-emerald-400/45 bg-emerald-950/25 hover:bg-emerald-950/45 disabled:opacity-50 text-xs font-bold text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${checkingUpdate ? 'animate-spin' : ''}`} />
              {checkingUpdate ? '正在检查...' : '检查客户端更新'}
            </button>
          )}

          <PWAInstallButton compact />
        </div>

        {!isNative && (
          <div className="rounded-lg bg-slate-900/75 border border-slate-800 px-3.5 py-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-emerald-300">
                PWA 更新拉取与离线缓存
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {pwa.needReload
                  ? '新版本已就绪'
                  : pwa.registered
                  ? '自动检测更新已启用'
                  : pwa.supported
                  ? '离线核心就绪中'
                  : '浏览器普通模式'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="pwa-pull-update-btn"
                disabled={pwa.checking || pwa.updating || !pwa.supported}
                onClick={() => void pwa.pullLatestUpdate()}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-emerald-400/45 bg-emerald-950/35 hover:bg-emerald-950/60 disabled:opacity-50 text-xs font-bold text-emerald-200 inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 ${
                    pwa.checking || pwa.updating ? 'animate-spin' : ''
                  }`}
                />
                {pwa.checking || pwa.updating ? '正在拉取更新...' : '检查并拉取 PWA 更新'}
              </button>

              <button
                type="button"
                data-testid="pwa-force-refresh-btn"
                disabled={pwa.checking || pwa.updating || !pwa.supported}
                onClick={() => void pwa.forceRefreshCache()}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-600/80 bg-slate-950/70 hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                清理缓存重载
              </button>

              {pwa.needReload && (
                <button
                  type="button"
                  data-testid="pwa-apply-reload-btn"
                  onClick={pwa.applyUpdateNow}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-black cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  立即重启切换新版
                </button>
              )}
            </div>

            {pwa.statusMessage && (
              <p className={`text-xs leading-snug ${pwaFeedbackColor}`}>
                {pwa.statusMessage}
              </p>
            )}

            <p className="text-[11px] text-slate-400 leading-snug">
              切回应用、重新联网或每 10 分钟将自动检测更新；执行更新或清理缓存均不会删除本地与云端存档
              {formattedPwaCheckTime ? `（上次校验 ${formattedPwaCheckTime}）` : ''}。
            </p>
          </div>
        )}

        {updateCheckFeedback && (
          <p className="text-xs text-emerald-300">{updateCheckFeedback}</p>
        )}
      </section>
    </div>
  );
}
