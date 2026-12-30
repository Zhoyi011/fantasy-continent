import type { ClassId } from '../../game/types';

export type SpriteDirection = 'left' | 'right' | 'up' | 'down';

export type SpriteAction =
  | 'idle1'
  | 'idle2'
  | 'idle3'
  | 'walk'
  | 'attack'
  | 'hurt'
  | 'dash';

export interface SpriteActionConfig {
  /** Row index (0-based) inside this direction's sprite sheet. */
  row: number;
  /** Number of usable frames in this row starting from `startCol`. */
  frames: number;
  /** Optional starting column index (default 0). */
  startCol?: number;
  /** Whether the animation loops continuously or clamps to the final frame. */
  loop: boolean;
  /** Playback rate in frames per second (used for time-based animations). */
  fps: number;
  /** Optional explicit millisecond interval per frame (overrides `fps` when provided). */
  frameIntervalMs?: number;
  /**
   * Optional explicit Y band [y0, y1] in reference pixels for sheets with non-uniform row spacing
   * or tall FX (e.g. upward flame cast) extending slightly outside uniform `imgH / rows`.
   */
  rowYBand?: readonly [number, number];
  /** Optional foot baseline pixel Y in reference coordinates for precise vertical grounding. */
  rowFootY?: number;
  /** Optional horizontal anchor override inside the cell (0..1, default 0.5). */
  anchorXRatio?: number;
  /** Visual note for maintainers. */
  label?: string;
}

export interface SpriteSheetConfig {
  src: string;
  rows: number;
  cols: number;
  /** Natural dimensions that `rowYBand` / `rowFootY` / `referenceBodyHeightPx` were authored for. */
  referenceWidth: number;
  referenceHeight: number;
  /** Consistent character body height in reference pixels across all 4 directions. */
  referenceBodyHeightPx: number;
  /** Optional inset margin (in source px) trimmed on each side of a uniform cell to prevent edge bleed. */
  cellInsetPx?: number;
  actions: Partial<Record<SpriteAction, SpriteActionConfig>>;
}

export interface IdleVariantConfig {
  action: 'idle1' | 'idle2' | 'idle3';
  /** How long (in seconds) this idle variant stays active before advancing to the next variant. */
  durationSec: number;
}

export interface ActorSpriteConfig {
  classId: ClassId;
  name: string;
  /** Target rendered character body height inside the logical hero slot canvas (144x144). */
  targetBodyHeightPx: number;
  /** Default horizontal direction used when `up`/`down` lacks an idle row. */
  defaultHorizontalDir: 'left' | 'right';
  /**
   * Fallback policy when a requested action row is missing on the current direction's sheet:
   * - `'horizontal_idle'`: reuse `lastHorizontalDir` sheet's idle row if loaded, else fall back to Canvas2D.
   * - `'canvas2d'`: fall back directly to the existing Canvas2D procedural drawer.
   */
  missingActionFallback: 'horizontal_idle' | 'canvas2d';
  /** Ordered idle sequence cycling across idle variants. */
  idleCycle: readonly IdleVariantConfig[];
  /** Estimated total hurt flash duration (seconds) used to map `hurtFlash` countdown across hurt frames. */
  hurtDurationSec: number;
  /** Estimated total dash duration (seconds) used to map `dashTime` countdown across dash frames. */
  dashDurationSec: number;
  /** Reference walk phase radians per full 7-frame walk loop. */
  walkPhasePerCycle: number;
  sheets: Partial<Record<SpriteDirection, SpriteSheetConfig>>;
}

export interface ActorActionInputState {
  facingAng: number;
  moving: boolean;
  walkPhase: number;
  swing: number;
  swingTotal: number;
  dashTime: number;
  hurtFlash: number;
}

export interface ResolvedActionInfo {
  action: SpriteAction;
  /** Normalized 0..1 progress for one-shot countdown actions (`attack`, `hurt`, `dash`). */
  progress01: number | null;
  /** Continuous time/phase value (seconds) used for looping animations (`idle*`, `walk`). */
  cycleTimeSec: number;
}

export interface ResolvedSpriteFrame {
  classId: ClassId;
  requestedDir: SpriteDirection;
  resolvedDir: SpriteDirection;
  sheet: SpriteSheetConfig;
  action: SpriteAction;
  actionConfig: SpriteActionConfig;
  row: number;
  col: number;
  frameIndex: number;
  usedHorizontalFallback: boolean;
}

export interface SpriteSourceRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Foot baseline Y coordinate inside the source image (in actual image pixels). */
  footSrcY: number;
  /** Horizontal anchor X coordinate inside the source image (in actual image pixels). */
  anchorSrcX: number;
}

export interface FrameDrawRect {
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

const DEFAULT_IDLE_CYCLE: readonly IdleVariantConfig[] = [
  { action: 'idle1', durationSec: 2.8 },
  { action: 'idle2', durationSec: 2.4 },
  { action: 'idle3', durationSec: 2.8 },
];

/**
 * 雷霆大魔导 (`storm_archmage`) 四方向 Sprite Sheet 配置表
 *
 * 注意（按实测 PNG 像素记录，方便随时微调行号/帧率/是否循环）：
 * - `damodao_left.png` / `damodao_right.png` 为 1024x1024（7 行 × 7 列），
 *   行边界均匀（146.3px/行），实测各行视觉内容：
 *     - row 0：待机 1（当前图集画面为吃苹果休闲）
 *     - row 1：待机 2（当前图集画面为法杖微光）
 *     - row 2：待机 3（当前图集画面为悬浮冥想）
 *     - row 3：行走
 *     - row 4：攻击
 *     - row 5：受击
 *     - row 6：冲刺
 * - `damodao_up.png` / `damodao_down.png` 为 1024x1024（4 行 × 7 列），
 *   因各行角色垂直分布不均且背向攻击火焰向上超出均分格线，已通过实测 `rowYBand` 与 `rowFootY`
 *   精准裁切并对准脚底基准线，避免切到相邻格边缘或上下跳动。
 */
const DAMODAO_LR_ACTIONS: Partial<Record<SpriteAction, SpriteActionConfig>> = {
  idle1: { row: 0, frames: 7, loop: true, fps: 4, label: '待机1' },
  idle2: { row: 1, frames: 7, loop: true, fps: 4, label: '待机2' },
  idle3: { row: 2, frames: 7, loop: true, fps: 3.5, rowFootY: 430, label: '待机3' },
  walk: { row: 3, frames: 7, loop: true, fps: 9, label: '行走' },
  attack: { row: 4, frames: 7, loop: false, fps: 14, label: '攻击' },
  hurt: { row: 5, frames: 7, loop: false, fps: 12, label: '受击' },
  dash: { row: 6, frames: 7, loop: false, fps: 16, rowFootY: 1017, label: '冲刺' },
};

const DAMODAO_UP_ACTIONS: Partial<Record<SpriteAction, SpriteActionConfig>> = {
  walk: { row: 0, frames: 7, loop: true, fps: 9, rowYBand: [0, 160], rowFootY: 144, label: '向上行走' },
  attack: { row: 1, frames: 7, loop: false, fps: 14, rowYBand: [240, 450], rowFootY: 441, label: '向上攻击' },
  hurt: { row: 2, frames: 7, loop: false, fps: 12, rowYBand: [580, 740], rowFootY: 730, label: '向上受击' },
  dash: { row: 3, frames: 7, loop: false, fps: 16, rowYBand: [860, 1024], rowFootY: 1017, label: '向上冲刺' },
};

const DAMODAO_DOWN_ACTIONS: Partial<Record<SpriteAction, SpriteActionConfig>> = {
  walk: { row: 0, frames: 7, loop: true, fps: 9, rowYBand: [46, 205], rowFootY: 195, label: '向下行走' },
  attack: { row: 1, frames: 7, loop: false, fps: 14, rowYBand: [324, 480], rowFootY: 471, label: '向下攻击' },
  hurt: { row: 2, frames: 7, loop: false, fps: 12, rowYBand: [592, 754], rowFootY: 744, label: '向下受击' },
  dash: { row: 3, frames: 7, loop: false, fps: 16, rowYBand: [872, 1024], rowFootY: 1019, label: '向下冲刺' },
};

export const ACTOR_SPRITE_CONFIGS: Partial<Record<ClassId, ActorSpriteConfig>> = {
  storm_archmage: {
    classId: 'storm_archmage',
    name: '雷霆大魔导',
    targetBodyHeightPx: 62,
    defaultHorizontalDir: 'right',
    missingActionFallback: 'horizontal_idle',
    idleCycle: DEFAULT_IDLE_CYCLE,
    hurtDurationSec: 0.35,
    dashDurationSec: 0.18,
    walkPhasePerCycle: Math.PI * 2,
    sheets: {
      left: {
        src: '/jobs/damodao_left.png',
        rows: 7,
        cols: 7,
        referenceWidth: 1024,
        referenceHeight: 1024,
        referenceBodyHeightPx: 134,
        cellInsetPx: 0,
        actions: DAMODAO_LR_ACTIONS,
      },
      right: {
        src: '/jobs/damodao_right.png',
        rows: 7,
        cols: 7,
        referenceWidth: 1024,
        referenceHeight: 1024,
        referenceBodyHeightPx: 134,
        cellInsetPx: 0,
        actions: DAMODAO_LR_ACTIONS,
      },
      up: {
        src: '/jobs/damodao_up.png',
        rows: 4,
        cols: 7,
        referenceWidth: 1024,
        referenceHeight: 1024,
        referenceBodyHeightPx: 134,
        cellInsetPx: 0,
        actions: DAMODAO_UP_ACTIONS,
      },
      down: {
        src: '/jobs/damodao_down.png',
        rows: 4,
        cols: 7,
        referenceWidth: 1024,
        referenceHeight: 1024,
        referenceBodyHeightPx: 134,
        cellInsetPx: 0,
        actions: DAMODAO_DOWN_ACTIONS,
      },
    },
  },
};

export function getActorSpriteConfig(classId: ClassId): ActorSpriteConfig | null {
  return ACTOR_SPRITE_CONFIGS[classId] ?? null;
}

export function isIdleSpriteAction(action: SpriteAction): boolean {
  return action === 'idle1' || action === 'idle2' || action === 'idle3';
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Maps facing radians (`atan2(dy, dx)`) into 4 cardinal directions (`left` / `right` / `up` / `down`).
 */
export function resolveFacingDirection(facingAng: number): SpriteDirection {
  const ang = Math.atan2(Math.sin(facingAng), Math.cos(facingAng));
  const absAng = Math.abs(ang);
  if (absAng <= Math.PI * 0.25) return 'right';
  if (absAng >= Math.PI * 0.75) return 'left';
  return ang > 0 ? 'down' : 'up';
}

/**
 * Resolves the highest-priority animation action and frame timing value for an actor.
 * Priority: dash > hurt > attack > walk > idle cycle (idle1 -> idle2 -> idle3).
 */
export function resolveActorAction(
  state: ActorActionInputState,
  idleElapsedSec: number,
  config: ActorSpriteConfig
): ResolvedActionInfo {
  if (state.dashTime > 0) {
    const dur = Math.max(0.05, config.dashDurationSec);
    return {
      action: 'dash',
      progress01: clamp01(1 - state.dashTime / dur),
      cycleTimeSec: 0,
    };
  }
  if (state.hurtFlash > 0) {
    const dur = Math.max(0.05, config.hurtDurationSec);
    return {
      action: 'hurt',
      progress01: clamp01(1 - state.hurtFlash / dur),
      cycleTimeSec: 0,
    };
  }
  if (state.swing > 0) {
    const total = Math.max(0.05, state.swingTotal);
    return {
      action: 'attack',
      progress01: clamp01(1 - state.swing / total),
      cycleTimeSec: 0,
    };
  }
  if (state.moving) {
    const cycleFrac = Math.max(0, state.walkPhase) / Math.max(0.1, config.walkPhasePerCycle);
    return {
      action: 'walk',
      progress01: null,
      cycleTimeSec: cycleFrac,
    };
  }

  const cycle = config.idleCycle.length > 0 ? config.idleCycle : DEFAULT_IDLE_CYCLE;
  let totalDur = 0;
  for (let i = 0; i < cycle.length; i++) totalDur += Math.max(0.1, cycle[i].durationSec);
  const t = ((Math.max(0, idleElapsedSec) % totalDur) + totalDur) % totalDur;
  let acc = 0;
  for (let i = 0; i < cycle.length; i++) {
    const segDur = Math.max(0.1, cycle[i].durationSec);
    if (t < acc + segDur || i === cycle.length - 1) {
      return {
        action: cycle[i].action,
        progress01: null,
        cycleTimeSec: t - acc,
      };
    }
    acc += segDur;
  }
  return { action: 'idle1', progress01: null, cycleTimeSec: Math.max(0, idleElapsedSec) };
}

/**
 * Computes frame index within an action row respecting `frames`, `loop`, `fps`/`frameIntervalMs`, and one-shot progress.
 */
export function resolveActionFrameIndex(
  actionCfg: SpriteActionConfig,
  info: ResolvedActionInfo
): number {
  const frameCount = Math.max(1, actionCfg.frames);
  if (info.progress01 !== null && !actionCfg.loop) {
    return Math.min(frameCount - 1, Math.floor(clamp01(info.progress01) * frameCount));
  }
  if (info.action === 'walk') {
    const raw = Math.floor(info.cycleTimeSec * frameCount);
    return ((raw % frameCount) + frameCount) % frameCount;
  }
  const intervalSec =
    actionCfg.frameIntervalMs && actionCfg.frameIntervalMs > 0
      ? actionCfg.frameIntervalMs / 1000
      : 1 / Math.max(0.1, actionCfg.fps);
  const raw = Math.floor(Math.max(0, info.cycleTimeSec) / intervalSec);
  return actionCfg.loop
    ? ((raw % frameCount) + frameCount) % frameCount
    : Math.min(frameCount - 1, raw);
}

/**
 * Resolves the concrete sprite sheet, row, and frame for a given class/direction/action,
 * including graceful fallback from missing `up`/`down` idle rows to the last horizontal sheet's idle row.
 */
export function resolveSpriteSheetFrame(
  config: ActorSpriteConfig,
  requestedDir: SpriteDirection,
  info: ResolvedActionInfo,
  lastHorizontalDir: 'left' | 'right',
  isSheetReady?: (src: string) => boolean
): ResolvedSpriteFrame | null {
  const canUse = (sheet: SpriteSheetConfig | undefined): sheet is SpriteSheetConfig => {
    if (!sheet) return false;
    return isSheetReady ? isSheetReady(sheet.src) : true;
  };

  const primarySheet = config.sheets[requestedDir];
  const primaryActionCfg = primarySheet?.actions[info.action];
  if (primaryActionCfg && canUse(primarySheet)) {
    const frameIndex = resolveActionFrameIndex(primaryActionCfg, info);
    return {
      classId: config.classId,
      requestedDir,
      resolvedDir: requestedDir,
      sheet: primarySheet,
      action: info.action,
      actionConfig: primaryActionCfg,
      row: primaryActionCfg.row,
      col: (primaryActionCfg.startCol ?? 0) + frameIndex,
      frameIndex,
      usedHorizontalFallback: false,
    };
  }

  // Fallback for missing idle rows on up/down sheets -> reuse last horizontal direction's idle sheet
  if (
    config.missingActionFallback === 'horizontal_idle' &&
    isIdleSpriteAction(info.action) &&
    (requestedDir === 'up' || requestedDir === 'down')
  ) {
    const fbDir: 'left' | 'right' =
      lastHorizontalDir === 'left' || lastHorizontalDir === 'right'
        ? lastHorizontalDir
        : config.defaultHorizontalDir;
    const altDir: 'left' | 'right' = fbDir === 'left' ? 'right' : 'left';
    const candidates: Array<'left' | 'right'> = [fbDir, altDir];
    for (const cDir of candidates) {
      const fbSheet = config.sheets[cDir];
      const fbAction = fbSheet?.actions[info.action] ?? fbSheet?.actions.idle1;
      if (fbAction && canUse(fbSheet)) {
        const frameIndex = resolveActionFrameIndex(fbAction, info);
        return {
          classId: config.classId,
          requestedDir,
          resolvedDir: cDir,
          sheet: fbSheet,
          action: info.action,
          actionConfig: fbAction,
          row: fbAction.row,
          col: (fbAction.startCol ?? 0) + frameIndex,
          frameIndex,
          usedHorizontalFallback: true,
        };
      }
    }
  }

  return null;
}

/**
 * Computes exact source crop rectangle (`sx, sy, sw, sh`) and foot/center anchor coordinates in actual image pixels.
 * Supports uniform `rows × cols` slicing and explicit `rowYBand` / `rowFootY` overrides for non-uniform sheets.
 */
export function computeSpriteFrameRect(
  sheet: SpriteSheetConfig,
  imgW: number,
  imgH: number,
  actionCfg: SpriteActionConfig,
  col: number
): SpriteSourceRect {
  const safeW = Math.max(1, imgW);
  const safeH = Math.max(1, imgH);
  const scaleX = safeW / Math.max(1, sheet.referenceWidth);
  const scaleY = safeH / Math.max(1, sheet.referenceHeight);

  const cellW = safeW / Math.max(1, sheet.cols);
  const inset = Math.max(0, (sheet.cellInsetPx ?? 0) * Math.min(scaleX, scaleY));
  const clampedCol = Math.max(0, Math.min(sheet.cols - 1, col));
  const rawX0 = Math.round(clampedCol * cellW);
  const rawX1 = Math.round((clampedCol + 1) * cellW);
  const sx = Math.min(safeW - 1, Math.max(0, Math.round(rawX0 + inset)));
  const sw = Math.max(1, Math.min(safeW - sx, Math.round(rawX1 - inset) - sx));

  let sy: number;
  let sh: number;
  let footSrcY: number;

  if (actionCfg.rowYBand) {
    const y0 = Math.max(0, Math.floor(actionCfg.rowYBand[0] * scaleY));
    const y1 = Math.min(safeH, Math.ceil(actionCfg.rowYBand[1] * scaleY));
    sy = Math.min(safeH - 1, y0);
    sh = Math.max(1, y1 - sy);
    footSrcY = actionCfg.rowFootY !== undefined ? actionCfg.rowFootY * scaleY : sy + sh - 4 * scaleY;
  } else {
    const cellH = safeH / Math.max(1, sheet.rows);
    const clampedRow = Math.max(0, Math.min(sheet.rows - 1, actionCfg.row));
    const rawY0 = Math.round(clampedRow * cellH);
    const rawY1 = Math.round((clampedRow + 1) * cellH);
    sy = Math.min(safeH - 1, Math.max(0, Math.round(rawY0 + inset)));
    sh = Math.max(1, Math.min(safeH - sy, Math.round(rawY1 - inset) - sy));
    footSrcY = actionCfg.rowFootY !== undefined ? actionCfg.rowFootY * scaleY : sy + sh - 4 * scaleY;
  }

  const anchorXRatio = actionCfg.anchorXRatio ?? 0.5;
  const anchorSrcX = sx + sw * anchorXRatio;

  return {
    sx,
    sy,
    sw,
    sh,
    footSrcY: Math.max(sy, Math.min(sy + sh, footSrcY)),
    anchorSrcX,
  };
}

/**
 * Computes aspect-preserving destination draw rectangle aligned strictly to the slot's foot baseline.
 */
export function computeFootAlignedDrawRect(params: {
  source: SpriteSourceRect;
  sheet: SpriteSheetConfig;
  imgH: number;
  targetBodyHeightPx: number;
  slotAnchorX: number;
  slotFootY: number;
  texScale?: number;
}): FrameDrawRect {
  const { source, sheet, imgH, targetBodyHeightPx, slotAnchorX, slotFootY } = params;
  const ts = params.texScale && params.texScale > 0 ? params.texScale : 1;
  const imgScaleY = Math.max(1, imgH) / Math.max(1, sheet.referenceHeight);
  const refBodyH = Math.max(1, sheet.referenceBodyHeightPx * imgScaleY);
  const drawScale = (targetBodyHeightPx * ts) / refBodyH;

  const dw = source.sw * drawScale;
  const dh = source.sh * drawScale;
  const anchorOffsetX = (source.anchorSrcX - source.sx) * drawScale;
  const footOffsetY = (source.footSrcY - source.sy) * drawScale;

  return {
    dx: slotAnchorX * ts - anchorOffsetX,
    dy: slotFootY * ts - footOffsetY,
    dw,
    dh,
  };
}

/**
 * Builds the canonical frame cache key:
 * `classId + direction + actionRow + frameIndex + slotCanvasWidth x slotCanvasHeight`
 */
export function buildSpriteFrameCacheKey(
  classId: ClassId,
  direction: SpriteDirection,
  row: number,
  frameIndex: number,
  canvasW: number,
  canvasH: number
): string {
  return `${classId}|${direction}|r${row}|f${frameIndex}|${canvasW}x${canvasH}`;
}
