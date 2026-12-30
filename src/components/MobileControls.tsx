import { useRef, useState } from 'react';
import { Backpack } from 'lucide-react';
import { computeMobileControlLayout, type MobileControlLayoutSpec } from '../game/hudLayout';
import { CLASS_DEFS } from '../game/rules';
import type { HudSnapshot } from '../game/types';

interface MobileControlsProps {
  hud: HudSnapshot;
  layout?: MobileControlLayoutSpec;
  compact?: boolean;
  ultraCompact?: boolean;
  onAttackHold: (held: boolean) => void;
  onTriggerSkill: (slot: 'q' | 'e' | 'c' | 'v' | 'dash' | 'potion') => void;
  onToggleInventory: () => void;
}

export function MobileControls({
  hud,
  layout: layoutProp,
  compact = false,
  ultraCompact = false,
  onAttackHold,
  onTriggerSkill,
  onToggleInventory,
}: MobileControlsProps) {
  const cls = CLASS_DEFS[hud.classId];
  const [attackPressed, setAttackPressed] = useState(false);
  const attackTouchIdRef = useRef<number | null>(null);

  const layout =
    layoutProp ??
    computeMobileControlLayout({
      isPortrait: true,
      viewportW: ultraCompact ? 340 : compact ? 390 : 480,
      viewportH: 720,
    });

  const s0 = cls.skills[0];
  const s1 = cls.skills[1];
  const s2 = cls.skills[2];
  const s3 = cls.skills[3];

  const potEmpty = hud.potions <= 0;
  const { buttons } = layout;

  return (
    <div
      data-testid="mobile-action-cluster"
      data-layout-variant={layout.variant}
      className="pointer-events-auto relative select-none"
      style={{
        width: `${layout.containerW}px`,
        height: `${layout.containerH}px`,
        touchAction: 'none',
      }}
    >
      {/* Bag Button (Portrait only; in Landscape it sits cleanly under the Top-Right Map & Time strip) */}
      {layout.showBagInCluster && buttons.bag && (
        <TouchCircleButton
          size={buttons.bag.size}
          right={buttons.bag.right}
          bottom={buttons.bag.bottom}
          className="border-amber-400/65 bg-slate-950/78 text-amber-200"
          onTrigger={onToggleInventory}
          ariaLabel={`打开背包 (${hud.inventory.length})`}
          badge={hud.inventory.length > 0 ? String(hud.inventory.length) : undefined}
          badgeTone="amber"
        >
          <Backpack className={`${layout.bagIconClass} text-amber-300`} />
          <span className={`${layout.labelTextClass} font-bold leading-none mt-0.5`}>背包</span>
        </TouchCircleButton>
      )}

      {/* Dash Button */}
      <TouchCircleButton
        size={buttons.dash.size}
        right={buttons.dash.right}
        bottom={buttons.dash.bottom}
        cdRatio={hud.cdDash}
        className="border-cyan-300/65 bg-slate-950/78 text-cyan-100"
        onTrigger={() => onTriggerSkill('dash')}
        ariaLabel="冲刺闪避"
      >
        <span className={`${layout.utilityIconTextClass} leading-none`}>💨</span>
        <span className={`${layout.labelTextClass} font-bold leading-none mt-0.5`}>冲刺</span>
      </TouchCircleButton>

      {/* Skill 1 (Q) */}
      <TouchCircleButton
        size={buttons.q.size}
        right={buttons.q.right}
        bottom={buttons.q.bottom}
        cdRatio={hud.cdSkills[0] ?? hud.cdQ}
        dimmed={hud.mp < s0.mpCost}
        className="border-sky-400/80 bg-slate-900/84 text-slate-100"
        onTrigger={() => onTriggerSkill('q')}
        ariaLabel={`${s0.name} (技能Q)`}
        badge={`Lv${hud.skillLevels[0] ?? 1}`}
        badgeTone="slate"
      >
        <span className={`${layout.iconTextClass} leading-none`}>{s0.icon}</span>
        <span
          className={`${layout.labelTextClass} font-bold leading-none mt-0.5 ${layout.skillLabelMaxWidthClass} truncate`}
        >
          {s0.name}
        </span>
      </TouchCircleButton>

      {/* Skill 2 (E) */}
      <TouchCircleButton
        size={buttons.e.size}
        right={buttons.e.right}
        bottom={buttons.e.bottom}
        cdRatio={hud.cdSkills[1] ?? hud.cdE}
        dimmed={hud.mp < s1.mpCost}
        className="border-violet-400/80 bg-slate-900/84 text-slate-100"
        onTrigger={() => onTriggerSkill('e')}
        ariaLabel={`${s1.name} (技能E)`}
        badge={`Lv${hud.skillLevels[1] ?? 1}`}
        badgeTone="slate"
      >
        <span className={`${layout.iconTextClass} leading-none`}>{s1.icon}</span>
        <span
          className={`${layout.labelTextClass} font-bold leading-none mt-0.5 ${layout.skillLabelMaxWidthClass} truncate`}
        >
          {s1.name}
        </span>
      </TouchCircleButton>

      {/* Skill 3 (C) */}
      <TouchCircleButton
        size={buttons.c.size}
        right={buttons.c.right}
        bottom={buttons.c.bottom}
        cdRatio={hud.cdSkills[2] ?? hud.cdC}
        dimmed={hud.mp < s2.mpCost}
        className="border-emerald-400/80 bg-slate-900/84 text-slate-100"
        onTrigger={() => onTriggerSkill('c')}
        ariaLabel={`${s2.name} (技能C)`}
        badge={`Lv${hud.skillLevels[2] ?? 1}`}
        badgeTone="slate"
      >
        <span className={`${layout.iconTextClass} leading-none`}>{s2.icon}</span>
        <span
          className={`${layout.labelTextClass} font-bold leading-none mt-0.5 ${layout.skillLabelMaxWidthClass} truncate`}
        >
          {s2.name}
        </span>
      </TouchCircleButton>

      {/* Skill 4 Ultimate (V) */}
      <TouchCircleButton
        size={buttons.v.size}
        right={buttons.v.right}
        bottom={buttons.v.bottom}
        cdRatio={hud.cdSkills[3] ?? hud.cdV}
        dimmed={hud.mp < s3.mpCost}
        className="border-amber-400/85 bg-slate-900/88 text-amber-100 shadow-[0_6px_22px_rgba(245,158,11,0.22)]"
        onTrigger={() => onTriggerSkill('v')}
        ariaLabel={`${s3.name} (终极技V)`}
        badge={`Lv${hud.skillLevels[3] ?? 1}`}
        badgeTone="amber"
      >
        <span className={`${layout.iconTextClass} leading-none`}>{s3.icon}</span>
        <span
          className={`${layout.labelTextClass} font-bold leading-none mt-0.5 ${layout.skillLabelMaxWidthClass} truncate`}
        >
          {s3.name}
        </span>
      </TouchCircleButton>

      {/* Potion Button (R) */}
      <TouchCircleButton
        size={buttons.potion.size}
        right={buttons.potion.right}
        bottom={buttons.potion.bottom}
        cdRatio={hud.cdPot}
        dimmed={potEmpty}
        className="border-emerald-400/75 bg-slate-900/84 text-emerald-100"
        onTrigger={() => onTriggerSkill('potion')}
        ariaLabel={`喝药水 (${hud.potions})`}
        badge={String(hud.potions)}
        badgeTone={potEmpty ? 'slate' : 'emerald'}
      >
        <span className={`${layout.utilityIconTextClass} leading-none`}>🧪</span>
        <span className={`${layout.labelTextClass} font-bold leading-none mt-0.5`}>药水</span>
      </TouchCircleButton>

      {/* Primary Large Auto-Aim Attack Button */}
      <button
        type="button"
        tabIndex={-1}
        aria-label={`自动索敌普攻 (${cls.basicAttackName})`}
        style={{
          width: `${buttons.attack.size}px`,
          height: `${buttons.attack.size}px`,
          right: `${buttons.attack.right}px`,
          bottom: `${buttons.attack.bottom}px`,
          touchAction: 'none',
        }}
        onTouchStart={(e) => {
          e.stopPropagation();
          if (attackTouchIdRef.current !== null) return;
          const t = e.changedTouches[0];
          if (t) attackTouchIdRef.current = t.identifier;
          setAttackPressed(true);
          onAttackHold(true);
        }}
        onTouchEnd={(e) => {
          e.stopPropagation();
          if (attackTouchIdRef.current === null) {
            setAttackPressed(false);
            onAttackHold(false);
            return;
          }
          for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === attackTouchIdRef.current) {
              attackTouchIdRef.current = null;
              setAttackPressed(false);
              onAttackHold(false);
              break;
            }
          }
        }}
        onTouchCancel={(e) => {
          e.stopPropagation();
          attackTouchIdRef.current = null;
          setAttackPressed(false);
          onAttackHold(false);
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'touch') return;
          e.stopPropagation();
          setAttackPressed(true);
          onAttackHold(true);
        }}
        onPointerUp={(e) => {
          if (e.pointerType === 'touch') return;
          e.stopPropagation();
          setAttackPressed(false);
          onAttackHold(false);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'touch') return;
          if (attackPressed) {
            setAttackPressed(false);
            onAttackHold(false);
          }
        }}
        className={`absolute rounded-full border-[3px] flex flex-col items-center justify-center overflow-hidden shadow-[0_8px_28px_rgba(0,0,0,0.65)] transition-transform duration-75 cursor-pointer ${
          attackPressed
            ? 'scale-92 bg-amber-500/85 border-amber-200 text-slate-950'
            : 'bg-slate-900/82 hover:bg-slate-800/85 border-amber-400/85 text-amber-100'
        }`}
      >
        <span className={`${layout.attackIconTextClass} leading-none`}>
          {cls.basicAttackIcon}
        </span>
        <span
          className={`${layout.attackLabelTextClass} font-black tracking-wide leading-none mt-1`}
        >
          普攻
        </span>
        <div
          className="absolute inset-0 bg-slate-950/65 origin-bottom pointer-events-none"
          style={{ transform: `scaleY(${hud.cdBasic})` }}
        />
      </button>
    </div>
  );
}

interface TouchCircleButtonProps {
  size: number;
  right: number;
  bottom: number;
  cdRatio?: number;
  dimmed?: boolean;
  className?: string;
  ariaLabel: string;
  badge?: string;
  badgeTone?: 'amber' | 'emerald' | 'slate';
  onTrigger: () => void;
  children: React.ReactNode;
}

function TouchCircleButton({
  size,
  right,
  bottom,
  cdRatio = 0,
  dimmed = false,
  className = '',
  ariaLabel,
  badge,
  badgeTone = 'amber',
  onTrigger,
  children,
}: TouchCircleButtonProps) {
  const [pressed, setPressed] = useState(false);
  const lastTouchTsRef = useRef(0);

  const badgeClass =
    badgeTone === 'emerald'
      ? 'bg-emerald-400 text-slate-950'
      : badgeTone === 'slate'
      ? 'bg-slate-600 text-slate-200'
      : 'bg-amber-400 text-slate-950';

  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={ariaLabel}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        right: `${right}px`,
        bottom: `${bottom}px`,
        touchAction: 'none',
      }}
      onTouchStart={(e) => {
        e.stopPropagation();
        lastTouchTsRef.current = Date.now();
        setPressed(true);
        onTrigger();
      }}
      onTouchEnd={(e) => {
        e.stopPropagation();
        lastTouchTsRef.current = Date.now();
        setPressed(false);
      }}
      onTouchCancel={(e) => {
        e.stopPropagation();
        setPressed(false);
      }}
      onClick={(e) => {
        if (Date.now() - lastTouchTsRef.current < 450) return;
        e.stopPropagation();
        e.currentTarget.blur();
        onTrigger();
      }}
      className={`absolute rounded-full border-2 flex flex-col items-center justify-center shadow-[0_6px_18px_rgba(0,0,0,0.55)] transition-transform duration-75 cursor-pointer ${
        pressed ? 'scale-90 brightness-125' : ''
      } ${dimmed ? 'opacity-55' : 'opacity-100'} ${className}`}
    >
      <div className="relative w-full h-full rounded-full overflow-hidden flex flex-col items-center justify-center px-0.5">
        {children}
        {cdRatio > 0 && (
          <div
            className="absolute inset-0 bg-slate-950/75 origin-bottom pointer-events-none"
            style={{ transform: `scaleY(${cdRatio})` }}
          />
        )}
      </div>
      {badge !== undefined && (
        <span
          className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black flex items-center justify-center tabular-nums shadow ${badgeClass}`}
        >
          {badge}
        </span>
      )}
    </button>
  );
}
