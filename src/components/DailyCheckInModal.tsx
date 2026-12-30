import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Clock, Gift, Sparkles, X, Zap } from 'lucide-react';
import {
  expNeeded,
  formatCheckInCooldown,
  getDailyCheckInCyclePlans,
  getDailyCheckInPlanForDay,
  getDailyCheckInStatus,
  isCheckInSupportedWorld,
  SINGLEPLAYER_CHECKIN_WORLDS,
  WORLD_META,
} from '../game/rules';
import type { DailyCheckInMap, PlayMode, WorldId } from '../game/types';

interface DailyCheckInModalProps {
  playMode: PlayMode;
  worldId: WorldId;
  dailyCheckIns: DailyCheckInMap;
  potions: number;
  potionCap: number;
  playerLevel?: number;
  expForNextLevel?: number;
  onClaim: () => void;
  onClose: () => void;
}

export function DailyCheckInModal({
  playMode,
  worldId,
  dailyCheckIns,
  potions,
  potionCap,
  playerLevel = 1,
  expForNextLevel,
  onClaim,
  onClose,
}: DailyCheckInModalProps) {
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const activeStatus = getDailyCheckInStatus({ dailyCheckIns }, playMode, worldId, now);
  const currentMeta = WORLD_META[worldId];
  const displayWorld = isCheckInSupportedWorld(worldId) ? worldId : 'world1';
  const cyclePlans = getDailyCheckInCyclePlans(displayWorld);
  const nextPlan = getDailyCheckInPlanForDay(displayWorld, activeStatus.streakCount);
  const currentDayInCycle = activeStatus.streakCount % 7;
  const fixedLevelExp = expForNextLevel ?? expNeeded(playerLevel);
  const potionsFull = potions >= potionCap;

  return createPortal(
    <div
      className="modal-backdrop bg-black/75 z-50"
      role="dialog"
      aria-modal="true"
      aria-label="每日签到补给"
      onClick={onClose}
    >
      <div
        data-testid="daily-checkin-modal"
        onClick={(e) => e.stopPropagation()}
        className="modal-shell max-w-2xl bg-[#101824] border-2 border-amber-400/55 rounded-2xl shadow-2xl text-slate-100"
      >
        {/* Header */}
        <div className="px-4 py-3 sm:px-5 sm:py-3.5 bg-gradient-to-r from-amber-950/70 via-[#151e2c] to-emerald-950/50 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/45 flex items-center justify-center text-amber-300 shrink-0">
              <Gift className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold tracking-wide text-amber-200 truncate">
                每日签到补给
              </h2>
              <p className="text-[11px] text-slate-300/90 truncate">
                仅限单机模式 · 每日不重样物品 + 固定 1 级经验值 · 各世界独立计算
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭每日签到"
            className="w-8 h-8 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-white/15 flex items-center justify-center text-slate-300 cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 p-4 sm:p-5 space-y-4 overflow-y-auto game-scroll">
          {/* Current World Claim Card */}
          <div className="rounded-xl bg-gradient-to-br from-[#162132] to-[#0f1722] border border-amber-400/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-amber-300/90 font-bold">
                  当前所在世界
                </div>
                <div className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span>{currentMeta.name}</span>
                  {isCheckInSupportedWorld(worldId) && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/30 text-amber-200 tabular-nums">
                      第 {nextPlan.day} 天 · 累计 {activeStatus.streakCount} 次
                    </span>
                  )}
                </div>
              </div>

              {activeStatus.supported ? (
                activeStatus.canClaim ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-xs font-bold">
                    <Sparkles className="w-3.5 h-3.5" />
                    可立即领取
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/90 border border-slate-600/60 text-amber-200 text-xs font-bold tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-amber-300" />
                    冷却中 {formatCheckInCooldown(activeStatus.remainingMs)}
                  </span>
                )
              ) : (
                <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs font-bold">
                  当前区域不可签到
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-black/30 border border-amber-400/30 px-3 py-2 flex items-center gap-2.5">
                <span className="text-xl leading-none shrink-0">{nextPlan.icon}</span>
                <div className="min-w-0">
                  <div className="font-bold text-amber-200 truncate">
                    今日物品：{nextPlan.label}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {nextPlan.kind === 'potion' && potionsFull
                      ? `药水已满 (${potions}/${potionCap})，本次将折算金币`
                      : `7 日轮换不重复 · 当前第 ${nextPlan.day} 日`}
                  </div>
                </div>
              </div>
              <div className="rounded-lg bg-black/30 border border-violet-400/35 px-3 py-2 flex items-center gap-2.5">
                <Zap className="w-4 h-4 text-violet-300 shrink-0" />
                <div className="min-w-0">
                  <div className="font-bold text-violet-200 truncate">
                    固定升级经验：+{fixedLevelExp} EXP
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    固定获取当前 Lv.{playerLevel} 升 1 级所需经验值
                  </div>
                </div>
              </div>
            </div>

            {activeStatus.supported ? (
              <button
                type="button"
                data-testid="daily-checkin-claim-btn"
                disabled={!activeStatus.canClaim}
                onClick={onClaim}
                className={`w-full py-2.5 px-4 rounded-xl font-extrabold text-sm transition-all flex items-center justify-center gap-2 ${
                  activeStatus.canClaim
                    ? 'bg-gradient-to-r from-amber-500 to-emerald-500 hover:from-amber-400 hover:to-emerald-400 text-slate-950 shadow-[0_6px_20px_rgba(245,158,11,0.3)] cursor-pointer'
                    : 'bg-slate-800/80 border border-white/10 text-slate-400 cursor-not-allowed tabular-nums'
                }`}
              >
                {activeStatus.canClaim ? (
                  <>
                    <Gift className="w-4 h-4" />
                    立即签到领取第 {nextPlan.day} 天奖励（{nextPlan.label} + 升1级经验）
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    今日已领取 · {formatCheckInCooldown(activeStatus.remainingMs)} 后可再次领取
                  </>
                )}
              </button>
            ) : (
              <div className="rounded-xl bg-rose-950/40 border border-rose-400/35 px-3 py-2.5 text-xs text-rose-200 font-medium">
                {activeStatus.reason}
              </div>
            )}
          </div>

          {/* 7-Day Cycle Distinct Rewards Grid */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-300 flex items-center justify-between">
              <span>七日轮换每日专属物品一览</span>
              <span className="text-[11px] font-normal text-violet-300">每日均附带 +1 级经验值</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {cyclePlans.map((plan, idx) => {
                const isToday = idx === currentDayInCycle;
                const isCompletedInCycle = idx < currentDayInCycle;
                return (
                  <div
                    key={plan.day}
                    className={`rounded-xl border px-2.5 py-2 text-xs flex flex-col justify-between gap-1 ${
                      isToday
                        ? 'bg-amber-950/40 border-amber-400/80 shadow-[0_0_16px_rgba(251,191,36,0.16)]'
                        : isCompletedInCycle
                        ? 'bg-emerald-950/25 border-emerald-500/35 text-slate-300'
                        : 'bg-[#0b111a]/90 border-white/10 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-slate-400">第 {plan.day} 天</span>
                      {isToday ? (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-black">
                          {activeStatus.canClaim ? '今日待领' : '下一轮'}
                        </span>
                      ) : isCompletedInCycle ? (
                        <span className="text-[10px] text-emerald-400 font-bold">✓</span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-lg leading-none">{plan.icon}</span>
                      <span className="font-bold text-slate-100 truncate">{plan.title}</span>
                    </div>
                    <div className="text-[10px] text-amber-300/90 truncate">{plan.label}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Independent Singleplayer Worlds Overview */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-300 flex items-center justify-between">
              <span>单机各世界独立签到状态</span>
              <span className="text-[11px] font-normal text-slate-400">切换世界可分别领取</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {SINGLEPLAYER_CHECKIN_WORLDS.map((wid) => {
                const st = getDailyCheckInStatus({ dailyCheckIns }, playMode, wid, now);
                const meta = WORLD_META[wid];
                const isHere = worldId === wid;
                const lastRewardText =
                  st.lastRewardLabel ||
                  (st.lastRewardKind === 'potion'
                    ? `生命药水 ×${st.lastRewardAmount ?? 1}`
                    : st.lastRewardKind === 'gold'
                    ? `${st.lastRewardAmount ?? 0} 金币`
                    : '暂无记录');

                return (
                  <div
                    key={wid}
                    className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                      isHere
                        ? 'bg-amber-950/25 border-amber-400/55'
                        : 'bg-[#0b111a]/90 border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-white truncate">{meta.name}</span>
                      {isHere && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 font-bold shrink-0">
                          当前
                        </span>
                      )}
                    </div>
                    <div
                      className={`font-bold tabular-nums ${
                        st.canClaim ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {st.canClaim ? '✨ 可签到领取' : `⏳ ${formatCheckInCooldown(st.remainingMs)}`}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      累计：{st.streakCount} 次
                    </div>
                    <div className="text-[11px] text-slate-300/90 truncate">
                      上次：{lastRewardText}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
