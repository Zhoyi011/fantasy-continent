import type { ClassId } from '../../game/types';

export type SpriteDirection = 'left' | 'right' | 'up' | 'down';

export type IdleSpriteAction = 'idle1' | 'idle2' | 'idle3' | 'idle4';

export type SpriteAction =
  | IdleSpriteAction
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
  /** Whether the animation loops continuously or plays once / clamps to the final frame. */
  loop: boolean;
  /** Playback rate in frames per second (used for time-based animations when `frameDurations` is omitted). */
  fps: number;
  /** Optional explicit uniform millisecond interval per frame (overrides `fps` when provided). */
  frameIntervalMs?: number;
  /**
   * Optional per-frame duration array in milliseconds (highest priority over `frameIntervalMs` and `fps`).
   * Useful for lingering on expressive poses (e.g. pulling out apple, chewing, holding apple core).
   */
  frameDurations?: readonly number[];
  /**
   * Optional explicit Y band [y0, y1] in reference pixels for sheets with non-uniform row spacing
   * or tall FX (e.g. upward flame cast) extending slightly outside uniform `imgH / rows`.
   */
  rowYBand?: readonly [number, number];
  /** Optional foot baseline pixel Y in reference coordinates for precise vertical grounding. */
  rowFootY?: number;
  /**
   * Optional explicit per-column horizontal crop spans `[x0, x1]` in reference pixels.
   * Prevents adjacent sword/dust/cape clipping on sheets packed narrower than uniform `imgW / cols`.
   */
  colXBands?: readonly (readonly [number, number])[];
  /**
   * Optional explicit per-column horizontal anchor X coordinates in reference pixels
   * (e.g. boot midpoint for standing idles or torso center for walk/attack/hurt/dash),
   * eliminating progressive horizontal drift and loop snap-back.
   */
  colXCenters?: readonly number[];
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
  action: IdleSpriteAction;
  /** How long (in seconds) this idle variant stays active before advancing to the next variant. */
  durationSec: number;
}

export interface IdleFlavorConfig {
  /** Default calm idle action looped continuously while standing still. */
  defaultAction: IdleSpriteAction;
  /** Leisure one-shot actions randomly picked after cooldown finishes. */
  variantActions: readonly IdleSpriteAction[];
  /** Random cooldown range (seconds) in default idle before picking a leisure variant. */
  cooldownMinSec: number;
  cooldownMaxSec: number;
  /** Optional relative selection weights corresponding to `variantActions`. */
  variantWeights?: readonly number[];
}

export interface ActorIdleState {
  activeAction: IdleSpriteAction;
  /** Elapsed time inside the currently active idle action (seconds). */
  actionElapsedSec: number;
  /** Countdown remaining before triggering a random leisure variant (seconds). */
  cooldownRemainingSec: number;
  /** Last processed `gameTime` timestamp for clamped deltaTime accumulation. */
  lastGameTime: number | null;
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
  /** Ordered idle sequence (fallback when `idleFlavor` is not configured). */
  idleCycle: readonly IdleVariantConfig[];
  /** Randomized cooldown & single-shot leisure idle scheduler (takes priority over `idleCycle`). */
  idleFlavor?: IdleFlavorConfig;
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
  { action: 'idle1', durationSec: 6.0 },
  { action: 'idle2', durationSec: 2.2 },
  { action: 'idle3', durationSec: 1.9 },
];

/**
 * 雷霆大魔导待机随机冷却与单次休闲动作调度配置（方便直接微调）
 * - 默认一直停留在 `idle1`（常规站立持杖待机，循环）
 * - 静止满随机 5~10 秒后，从 `idle2`（吃苹果）/ `idle3`（法杖微光）/ `idle4`（悬浮冥想）中随机挑一个播放完整一轮（单次，不循环）
 * - 播完立刻回到 `idle1` 并重新进入 5~10 秒随机冷却；移动/攻击/受击/冲刺会立刻打断并重置冷却
 */
export const DAMODAO_IDLE_FLAVOR: IdleFlavorConfig = {
  defaultAction: 'idle1',
  variantActions: ['idle2', 'idle3', 'idle4'],
  cooldownMinSec: 5.0,
  cooldownMaxSec: 10.0,
  variantWeights: [1, 1, 1],
};

/**
 * 雷霆大魔导 (`storm_archmage`) 四方向 Sprite Sheet 配置表
 *
 * 注意（按实测 PNG 像素记录，方便随时微调行号/帧率/单帧停留时长/是否循环）：
 * - `damodao_left.png` / `damodao_right.png` 为 1024x1024（7 行 × 7 列），
 *   行边界均匀（146.3px/行），实测各行视觉内容：
 *     - row 0：col 0 为常规站立持杖，col 1~6 为掏苹果 → 举苹果 → 咬苹果 → 鼓腮咀嚼 → 举果核 → 回站立
 *       → 因此 `idle1`（常规主力待机）锁定 row 0 col 0 静止站立，避免不停循环啃苹果；
 *       → `idle2`（吃苹果休闲）使用 row 0 全 7 帧并配置 `frameDurations` 单次播放
 *     - row 1：法杖微光休闲（站立 → 旋杖星光 → 凝聚魔球 → 举杖闪耀 → 收势），映射为 `idle3` 单次播放
 *     - row 2：悬浮冥想待机（盘坐 ZZZ → 悬浮微光 → 睁眼收势），映射为 `idle4` 单次播放
 *     - row 3：行走（保持原节奏 9 fps）
 *     - row 4：攻击（保持原节奏 14 fps）
 *     - row 5：受击（保持原节奏 12 fps）
 *     - row 6：冲刺（保持原节奏 16 fps）
 * - `damodao_up.png` / `damodao_down.png` 为 1024x1024（4 行 × 7 列），
 *   因各行角色垂直分布不均且背向攻击火焰向上超出均分格线，已通过实测 `rowYBand` 与 `rowFootY`
 *   精准裁切并对准脚底基准线，避免切到相邻格边缘或上下跳动。
 */
const DAMODAO_LR_ACTIONS: Partial<Record<SpriteAction, SpriteActionConfig>> = {
  idle1: {
    row: 0,
    startCol: 0,
    frames: 1,
    loop: true,
    fps: 3.3,
    frameDurations: [300],
    label: '常规待机（站立持杖）',
  },
  idle2: {
    row: 0,
    startCol: 0,
    frames: 7,
    loop: false,
    fps: 3.2,
    // [站立起手, 掏苹果停留, 举苹果, 咬一口, 鼓腮咀嚼停留, 举果核得意停留, 收势]
    frameDurations: [280, 340, 280, 260, 400, 380, 260],
    label: '休闲待机：吃苹果（单次）',
  },
  idle3: {
    row: 1,
    startCol: 0,
    frames: 7,
    loop: false,
    fps: 3.8,
    // [站立, 起微光, 星光亮起, 凝聚魔球停留, 魔球闪耀停留, 开心举杖, 收势]
    frameDurations: [240, 240, 280, 320, 320, 280, 220],
    label: '休闲待机：法杖微光（单次）',
  },
  idle4: {
    row: 2,
    startCol: 0,
    frames: 7,
    loop: false,
    fps: 3.5,
    rowFootY: 430,
    // [盘坐闭眼ZZZ, 悬浮起, 悬浮冥想, 悬浮冥想, 悬浮冥想, 法杖微光停留, 睁眼结束]
    frameDurations: [320, 280, 280, 300, 300, 320, 260],
    label: '休闲待机：悬浮冥想（单次）',
  },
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

export const JIANXI_IDLE_FLAVOR: IdleFlavorConfig = {
  defaultAction: 'idle1',
  variantActions: ['idle2', 'idle3'],
  cooldownMinSec: 5.0,
  cooldownMaxSec: 10.0,
  variantWeights: [1, 1],
};

/**
 * 见习旅者 (`novice`) 四方向 Sprite Sheet 配置表
 *
 * 重要说明：四张 `jianxi_*.png` 的 7 列水平间距比均分格窄（`1024px` 图实测步距 ~`140.7px` 而非 `146.3px`，
 * `1344px` 图实测步距 ~`185.5px` 而非 `192.0px`），整体居中于整张图内。若按均分 `imgW / 7` 切分，
 * 第 0→6 帧会累计向左偏移约 34~38px 并在循环回第 0 帧时瞬间跳回。
 * 因此已为全部 4 张图集的每一行单独配置实测 `colXBands`（防邻帧剑气/尘土裁切）与 `colXCenters`
 * （站立待机对齐双脚中点、移动与战斗动作对齐躯干中心），同时左右图集偏移方向不同已拆分为独立配置。
 *
 * - `jianxi_left.png` / `jianxi_right.png`：1024x1024（7 行 × 7 列），实测角色体高 ~113px
 *     - row 0：常规待机（站立呼吸 + 第 5 格眨眼）
 *     - row 1：擦剑微光休闲（单次播放）
 *     - row 2：吃面包休闲（单次播放，重点延长掏面包/咀嚼/擦嘴帧）
 *     - row 3~6：行走 / 攻击 / 受击 / 冲刺
 * - `jianxi_up.png`：1024x1024（4 行 × 7 列），行距非均匀，按实测 `rowYBand` / `rowFootY` 裁切
 * - `jianxi_down.png`：1344x756（4 行 × 7 列，16:9），实测角色体高 ~144px
 */
const JIANXI_LEFT_ACTIONS: Partial<Record<SpriteAction, SpriteActionConfig>> = {
  idle1: {
    row: 0,
    startCol: 0,
    frames: 7,
    loop: true,
    fps: 3.1,
    frameDurations: [340, 320, 340, 320, 380, 320, 340],
    rowYBand: [28, 168],
    rowFootY: 156,
    colXBands: [[30, 137], [171, 278], [312, 419], [453, 560], [594, 701], [734, 841], [875, 982]],
    colXCenters: [94, 235, 376, 517, 658, 798, 939],
    label: '常规待机（呼吸眨眼）',
  },
  idle2: {
    row: 1,
    startCol: 0,
    frames: 7,
    loop: false,
    fps: 3.6,
    frameDurations: [260, 280, 280, 380, 340, 280, 240],
    rowYBand: [170, 308],
    rowFootY: 296,
    colXBands: [[30, 137], [171, 278], [311, 419], [471, 560], [609, 701], [762, 841], [875, 982]],
    colXCenters: [94, 235, 376, 517, 658, 798, 939],
    label: '休闲待机：擦剑微光（单次）',
  },
  idle3: {
    row: 2,
    startCol: 0,
    frames: 7,
    loop: false,
    fps: 3.2,
    frameDurations: [280, 340, 280, 380, 400, 360, 260],
    rowYBand: [312, 450],
    rowFootY: 437,
    colXBands: [[44, 137], [192, 278], [341, 419], [470, 560], [622, 701], [762, 841], [881, 982]],
    colXCenters: [94, 235, 376, 517, 658, 798, 939],
    label: '休闲待机：吃面包（单次）',
  },
  walk: {
    row: 3,
    frames: 7,
    loop: true,
    fps: 9,
    rowYBand: [452, 590],
    rowFootY: 578,
    colXBands: [[26, 142], [166, 281], [306, 421], [447, 560], [588, 702], [728, 841], [870, 983]],
    colXCenters: [88, 229, 369, 510, 651, 790, 932],
    label: '行走',
  },
  attack: {
    row: 4,
    frames: 7,
    loop: false,
    fps: 14,
    rowYBand: [594, 730],
    rowFootY: 718,
    colXBands: [[47, 145], [164, 287], [308, 432], [445, 578], [593, 724], [735, 845], [875, 982]],
    colXCenters: [93, 230, 375, 513, 659, 792, 930],
    label: '攻击',
  },
  hurt: {
    row: 5,
    frames: 7,
    loop: false,
    fps: 12,
    rowYBand: [734, 872],
    rowFootY: 859,
    colXBands: [[29, 150], [186, 288], [305, 430], [446, 572], [604, 710], [754, 834], [875, 982]],
    colXCenters: [93, 237, 374, 516, 648, 791, 930],
    label: '受击',
  },
  dash: {
    row: 6,
    frames: 7,
    loop: false,
    fps: 16,
    rowYBand: [876, 1014],
    rowFootY: 1000,
    colXBands: [[39, 146], [167, 295], [302, 441], [460, 582], [609, 711], [721, 858], [875, 982]],
    colXCenters: [90, 223, 368, 513, 657, 792, 930],
    label: '冲刺',
  },
};

const JIANXI_RIGHT_ACTIONS: Partial<Record<SpriteAction, SpriteActionConfig>> = {
  idle1: {
    row: 0,
    startCol: 0,
    frames: 7,
    loop: true,
    fps: 3.1,
    frameDurations: [340, 320, 340, 320, 380, 320, 340],
    rowYBand: [28, 168],
    rowFootY: 156,
    colXBands: [[43, 149], [183, 290], [323, 430], [465, 571], [606, 712], [747, 853], [887, 993]],
    colXCenters: [86, 226, 366, 507, 648, 789, 929],
    label: '常规待机（呼吸眨眼）',
  },
  idle2: {
    row: 1,
    startCol: 0,
    frames: 7,
    loop: false,
    fps: 3.6,
    frameDurations: [260, 280, 280, 380, 340, 280, 240],
    rowYBand: [170, 308],
    rowFootY: 296,
    colXBands: [[43, 150], [186, 297], [325, 415], [465, 554], [605, 713], [746, 825], [887, 994]],
    colXCenters: [86, 226, 366, 507, 648, 789, 929],
    label: '休闲待机：擦剑微光（单次）',
  },
  idle3: {
    row: 2,
    startCol: 0,
    frames: 7,
    loop: false,
    fps: 3.2,
    frameDurations: [280, 340, 280, 380, 400, 360, 260],
    rowYBand: [312, 450],
    rowFootY: 437,
    colXBands: [[38, 132], [185, 264], [323, 402], [464, 553], [605, 684], [744, 823], [887, 973]],
    colXCenters: [86, 226, 366, 507, 648, 789, 929],
    label: '休闲待机：吃面包（单次）',
  },
  walk: {
    row: 3,
    frames: 7,
    loop: true,
    fps: 9,
    rowYBand: [452, 590],
    rowFootY: 578,
    colXBands: [[39, 155], [183, 296], [323, 437], [464, 578], [605, 719], [744, 858], [885, 999]],
    colXCenters: [91, 233, 373, 514, 655, 795, 936],
    label: '行走',
  },
  attack: {
    row: 4,
    frames: 7,
    loop: false,
    fps: 14,
    rowYBand: [594, 730],
    rowFootY: 718,
    colXBands: [[38, 133], [174, 297], [310, 435], [446, 579], [587, 718], [746, 855], [888, 993]],
    colXCenters: [87, 230, 367, 511, 651, 798, 938],
    label: '攻击',
  },
  hurt: {
    row: 5,
    frames: 7,
    loop: false,
    fps: 12,
    rowYBand: [734, 872],
    rowFootY: 859,
    colXBands: [[37, 154], [174, 277], [312, 438], [458, 582], [594, 699], [756, 837], [888, 993]],
    colXCenters: [91, 224, 367, 508, 655, 798, 939],
    label: '受击',
  },
  dash: {
    row: 6,
    frames: 7,
    loop: false,
    fps: 16,
    rowYBand: [876, 1014],
    rowFootY: 1000,
    colXBands: [[36, 142], [163, 291], [300, 440], [446, 568], [597, 698], [726, 863], [888, 993]],
    colXCenters: [91, 234, 374, 513, 650, 800, 938],
    label: '冲刺',
  },
};

const JIANXI_UP_ACTIONS: Partial<Record<SpriteAction, SpriteActionConfig>> = {
  walk: {
    row: 0,
    frames: 7,
    loop: true,
    fps: 9,
    rowYBand: [20, 180],
    rowFootY: 157,
    colXBands: [[54, 121], [194, 263], [334, 402], [476, 543], [616, 685], [757, 825], [897, 966]],
    colXCenters: [88, 229, 368, 510, 651, 792, 932],
    label: '向上行走',
  },
  attack: {
    row: 1,
    frames: 7,
    loop: false,
    fps: 14,
    rowYBand: [295, 460],
    rowFootY: 437,
    colXBands: [[38, 144], [181, 282], [318, 441], [460, 575], [607, 715], [754, 825], [896, 966]],
    colXCenters: [88, 228, 374, 516, 655, 791, 932],
    label: '向上攻击',
  },
  hurt: {
    row: 2,
    frames: 7,
    loop: false,
    fps: 12,
    rowYBand: [575, 745],
    rowFootY: 718,
    colXBands: [[28, 136], [179, 281], [314, 416], [451, 557], [600, 721], [752, 857], [896, 993]],
    colXCenters: [83, 223, 375, 509, 649, 801, 940],
    label: '向上受击',
  },
  dash: {
    row: 3,
    frames: 7,
    loop: false,
    fps: 16,
    rowYBand: [835, 1020],
    rowFootY: 984,
    colXBands: [[49, 123], [162, 271], [299, 435], [454, 565], [598, 711], [722, 864], [897, 966]],
    colXCenters: [88, 227, 369, 510, 650, 797, 932],
    label: '向上冲刺',
  },
};

const JIANXI_DOWN_ACTIONS: Partial<Record<SpriteAction, SpriteActionConfig>> = {
  walk: {
    row: 0,
    frames: 7,
    loop: true,
    fps: 9,
    rowYBand: [20, 198],
    rowFootY: 184,
    colXBands: [[38, 174], [220, 359], [407, 550], [597, 734], [782, 922], [969, 1105], [1153, 1289]],
    colXCenters: [117, 301, 491, 676, 862, 1047, 1231],
    label: '向下行走',
  },
  attack: {
    row: 1,
    frames: 7,
    loop: false,
    fps: 14,
    rowYBand: [200, 380],
    rowFootY: 365,
    colXBands: [[41, 182], [240, 369], [420, 569], [608, 754], [801, 928], [969, 1104], [1149, 1289]],
    colXCenters: [113, 302, 493, 677, 860, 1039, 1221],
    label: '向下攻击',
  },
  hurt: {
    row: 2,
    frames: 7,
    loop: false,
    fps: 12,
    rowYBand: [385, 562],
    rowFootY: 545,
    colXBands: [[39, 196], [245, 377], [397, 556], [599, 731], [769, 933], [990, 1093], [1149, 1288]],
    colXCenters: [122, 311, 493, 667, 858, 1039, 1221],
    label: '向下受击',
  },
  dash: {
    row: 3,
    frames: 7,
    loop: false,
    fps: 16,
    rowYBand: [565, 742],
    rowFootY: 725,
    colXBands: [[52, 190], [220, 386], [398, 578], [604, 763], [801, 933], [947, 1126], [1149, 1289]],
    colXCenters: [118, 293, 483, 674, 862, 1039, 1221],
    label: '向下冲刺',
  },
};

export const ACTOR_SPRITE_CONFIGS: Partial<Record<ClassId, ActorSpriteConfig>> = {
  novice: {
    classId: 'novice',
    name: '见习旅者',
    targetBodyHeightPx: 62,
    defaultHorizontalDir: 'right',
    missingActionFallback: 'horizontal_idle',
    idleCycle: DEFAULT_IDLE_CYCLE,
    idleFlavor: JIANXI_IDLE_FLAVOR,
    hurtDurationSec: 0.35,
    dashDurationSec: 0.18,
    walkPhasePerCycle: Math.PI * 2,
    sheets: {
      left: {
        src: '/jobs/jianxi_left.png',
        rows: 7,
        cols: 7,
        referenceWidth: 1024,
        referenceHeight: 1024,
        referenceBodyHeightPx: 113,
        cellInsetPx: 0,
        actions: JIANXI_LEFT_ACTIONS,
      },
      right: {
        src: '/jobs/jianxi_right.png',
        rows: 7,
        cols: 7,
        referenceWidth: 1024,
        referenceHeight: 1024,
        referenceBodyHeightPx: 113,
        cellInsetPx: 0,
        actions: JIANXI_RIGHT_ACTIONS,
      },
      up: {
        src: '/jobs/jianxi_up.png',
        rows: 4,
        cols: 7,
        referenceWidth: 1024,
        referenceHeight: 1024,
        referenceBodyHeightPx: 113,
        cellInsetPx: 0,
        actions: JIANXI_UP_ACTIONS,
      },
      down: {
        src: '/jobs/jianxi_down.png',
        rows: 4,
        cols: 7,
        referenceWidth: 1344,
        referenceHeight: 756,
        referenceBodyHeightPx: 144,
        cellInsetPx: 0,
        actions: JIANXI_DOWN_ACTIONS,
      },
    },
  },
  storm_archmage: {
    classId: 'storm_archmage',
    name: '雷霆大魔导',
    targetBodyHeightPx: 62,
    defaultHorizontalDir: 'right',
    missingActionFallback: 'horizontal_idle',
    idleCycle: DEFAULT_IDLE_CYCLE,
    idleFlavor: DAMODAO_IDLE_FLAVOR,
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

export function isIdleSpriteAction(action: SpriteAction): action is IdleSpriteAction {
  return action === 'idle1' || action === 'idle2' || action === 'idle3' || action === 'idle4';
}

function sampleIdleCooldown(flavor: IdleFlavorConfig, rng: () => number): number {
  const min = Math.max(0.2, Math.min(flavor.cooldownMinSec, flavor.cooldownMaxSec));
  const max = Math.max(min, flavor.cooldownMaxSec);
  const r = clamp01(rng());
  return min + (max - min) * r;
}

function pickIdleVariant(flavor: IdleFlavorConfig, rng: () => number): IdleSpriteAction {
  const list = flavor.variantActions;
  if (list.length === 0) return flavor.defaultAction;
  const weights = flavor.variantWeights;
  if (weights && weights.length === list.length) {
    let total = 0;
    for (let i = 0; i < weights.length; i++) total += Math.max(0, weights[i]);
    if (total > 0) {
      let target = clamp01(rng()) * total;
      for (let i = 0; i < list.length; i++) {
        target -= Math.max(0, weights[i]);
        if (target <= 0) return list[i];
      }
      return list[list.length - 1];
    }
  }
  const idx = Math.min(list.length - 1, Math.floor(clamp01(rng()) * list.length));
  return list[idx];
}

export function createActorIdleState(
  flavor: IdleFlavorConfig | undefined = DAMODAO_IDLE_FLAVOR,
  rng: () => number = Math.random
): ActorIdleState {
  return {
    activeAction: flavor.defaultAction,
    actionElapsedSec: 0,
    cooldownRemainingSec: sampleIdleCooldown(flavor, rng),
    lastGameTime: null,
  };
}

export function resetActorIdleState(
  idleState: ActorIdleState,
  flavor: IdleFlavorConfig,
  gameTime: number | null = null,
  rng: () => number = Math.random
): void {
  idleState.activeAction = flavor.defaultAction;
  idleState.actionElapsedSec = 0;
  idleState.cooldownRemainingSec = sampleIdleCooldown(flavor, rng);
  idleState.lastGameTime = gameTime;
}

/**
 * Computes per-frame duration in seconds for an action config, honoring:
 * `frameDurations` (ms array) > `frameIntervalMs` (uniform ms) > `1 / fps`.
 */
export function getActionFrameDurationSec(actionCfg: SpriteActionConfig, frameIdx: number): number {
  const customMs = actionCfg.frameDurations;
  if (customMs && customMs.length > 0) {
    const raw = customMs[Math.min(frameIdx, customMs.length - 1)];
    if (Number.isFinite(raw) && raw > 0) return raw / 1000;
  }
  if (actionCfg.frameIntervalMs && actionCfg.frameIntervalMs > 0) {
    return actionCfg.frameIntervalMs / 1000;
  }
  return 1 / Math.max(0.1, actionCfg.fps);
}

export function getActionTotalDurationSec(actionCfg: SpriteActionConfig): number {
  const frameCount = Math.max(1, actionCfg.frames);
  let total = 0;
  for (let i = 0; i < frameCount; i++) {
    total += getActionFrameDurationSec(actionCfg, i);
  }
  return Math.max(0.05, total);
}

function findIdleActionConfig(
  config: ActorSpriteConfig,
  action: IdleSpriteAction,
  preferredSheet?: SpriteSheetConfig | null
): SpriteActionConfig | null {
  if (preferredSheet?.actions[action]) return preferredSheet.actions[action]!;
  const defSheet = config.sheets[config.defaultHorizontalDir];
  if (defSheet?.actions[action]) return defSheet.actions[action]!;
  const altDir: 'left' | 'right' = config.defaultHorizontalDir === 'left' ? 'right' : 'left';
  return config.sheets[altDir]?.actions[action] ?? null;
}

/**
 * Advances the randomized idle flavor scheduler by deltaTime.
 * - Stationary actors stay in `defaultAction` (`idle1`) until cooldown expires.
 * - Once cooldown expires, picks one leisure variant and plays it **once** (non-looping).
 * - When that variant completes, returns immediately to `defaultAction` and rolls a new cooldown.
 * - Any busy state (`moving` / `swing` / `dash` / `hurt`) interrupts immediately and resets cooldown.
 */
export function stepActorIdleState(params: {
  idleState: ActorIdleState;
  gameTime: number;
  isBusy: boolean;
  config: ActorSpriteConfig;
  preferredSheet?: SpriteSheetConfig | null;
  rng?: () => number;
}): { action: IdleSpriteAction; elapsedSec: number } | null {
  const flavor = params.config.idleFlavor;
  if (!flavor) return null;
  const rng = params.rng ?? Math.random;
  const st = params.idleState;

  if (params.isBusy) {
    resetActorIdleState(st, flavor, params.gameTime, rng);
    return { action: flavor.defaultAction, elapsedSec: 0 };
  }

  const dt =
    st.lastGameTime === null ? 0 : Math.max(0, Math.min(0.25, params.gameTime - st.lastGameTime));
  st.lastGameTime = params.gameTime;

  if (st.activeAction === flavor.defaultAction) {
    st.actionElapsedSec += dt;
    st.cooldownRemainingSec -= dt;
    if (st.cooldownRemainingSec <= 0 && flavor.variantActions.length > 0) {
      const picked = pickIdleVariant(flavor, rng);
      if (findIdleActionConfig(params.config, picked, params.preferredSheet)) {
        st.activeAction = picked;
        st.actionElapsedSec = 0;
      } else {
        st.cooldownRemainingSec = sampleIdleCooldown(flavor, rng);
      }
    }
  } else {
    st.actionElapsedSec += dt;
    const actionCfg = findIdleActionConfig(params.config, st.activeAction, params.preferredSheet);
    if (!actionCfg || st.actionElapsedSec >= getActionTotalDurationSec(actionCfg)) {
      st.activeAction = flavor.defaultAction;
      st.actionElapsedSec = 0;
      st.cooldownRemainingSec = sampleIdleCooldown(flavor, rng);
    }
  }

  return { action: st.activeAction, elapsedSec: st.actionElapsedSec };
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
  config: ActorSpriteConfig,
  idleOverride?: { action: IdleSpriteAction; elapsedSec: number } | null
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

  if (idleOverride) {
    return {
      action: idleOverride.action,
      progress01: null,
      cycleTimeSec: Math.max(0, idleOverride.elapsedSec),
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
 * Computes frame index within an action row respecting `frames`, `loop`, `frameDurations` (ms[]),
 * `frameIntervalMs`, `fps`, and one-shot progress.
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

  if (actionCfg.frameDurations && actionCfg.frameDurations.length > 0) {
    const totalSec = getActionTotalDurationSec(actionCfg);
    const rawT = Math.max(0, info.cycleTimeSec);
    const t = actionCfg.loop ? rawT % totalSec : Math.min(rawT, totalSec);
    let acc = 0;
    for (let i = 0; i < frameCount; i++) {
      acc += getActionFrameDurationSec(actionCfg, i);
      if (t < acc) return i;
    }
    return frameCount - 1;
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

  let sx: number;
  let sw: number;
  const customXBand = actionCfg.colXBands?.[clampedCol];
  if (customXBand) {
    const x0 = Math.max(0, Math.floor(customXBand[0] * scaleX));
    const x1 = Math.min(safeW, Math.ceil(customXBand[1] * scaleX));
    sx = Math.min(safeW - 1, x0);
    sw = Math.max(1, Math.min(safeW - sx, x1 - sx));
  } else {
    const rawX0 = Math.round(clampedCol * cellW);
    const rawX1 = Math.round((clampedCol + 1) * cellW);
    sx = Math.min(safeW - 1, Math.max(0, Math.round(rawX0 + inset)));
    sw = Math.max(1, Math.min(safeW - sx, Math.round(rawX1 - inset) - sx));
  }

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

  const customAnchorX = actionCfg.colXCenters?.[clampedCol];
  const anchorXRatio = actionCfg.anchorXRatio ?? 0.5;
  const anchorSrcX =
    customAnchorX !== undefined
      ? Math.max(sx, Math.min(sx + sw, customAnchorX * scaleX))
      : sx + sw * anchorXRatio;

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
