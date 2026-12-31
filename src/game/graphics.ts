import type {
  BuiltInGraphicsPresetId,
  EffectQualityLevel,
  EffectiveWeatherVisuals,
  GameSettings,
  GraphicsDetailsConfig,
  GraphicsPresetId,
  LightingQualityLevel,
  PortalWindowMode,
  RenderQualityBudget,
  ShadowQualityLevel,
  SunLightingState,
  SunStageLabel,
  WeatherKind,
  WeatherSystemState,
  WorldId,
} from './types';

export function clampFrameDt(rawDt: number, maxDt = 0.05): number {
  if (!Number.isFinite(rawDt) || rawDt <= 0) return 0;
  return Math.min(rawDt, maxDt);
}

/**
 * Frame-rate-independent exponential smoothing factor in [0, 1].
 * Use as: current = lerp(current, target, expDampFactor(rate, dt))
 * or decay = 1 - expDampFactor(rate, dt).
 */
export function expDampFactor(rate: number, dt: number): number {
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(dt) || dt <= 0) return 0;
  return 1 - Math.exp(-rate * dt);
}

export interface FpsSampleResult {
  fps: number;
  frameMs: number;
}

/**
 * Measures real rendered frame cadence over a sliding time window (ms).
 * Never fabricates or hardcodes FPS values.
 */
export class FpsWindowTracker {
  private readonly windowMs: number;
  private timestamps: number[] = [];
  private frameDurationsMs: number[] = [];
  private lastTimestampMs: number | null = null;

  constructor(windowMs = 600) {
    this.windowMs = Math.max(200, windowMs);
  }

  reset(): void {
    this.timestamps.length = 0;
    this.frameDurationsMs.length = 0;
    this.lastTimestampMs = null;
  }

  recordFrame(nowMs: number): FpsSampleResult | null {
    if (!Number.isFinite(nowMs) || nowMs < 0) return null;

    if (this.lastTimestampMs !== null) {
      const deltaMs = nowMs - this.lastTimestampMs;
      // Ignore massive background-tab pauses (> 250ms) from distorting real cadence
      if (deltaMs > 0.2 && deltaMs <= 250) {
        this.timestamps.push(nowMs);
        this.frameDurationsMs.push(deltaMs);
      } else if (deltaMs > 250) {
        // Tab resumed or frame spiked dramatically: start fresh sample window
        this.timestamps.length = 0;
        this.frameDurationsMs.length = 0;
      }
    }
    this.lastTimestampMs = nowMs;

    const cutoff = nowMs - this.windowMs;
    while (this.timestamps.length > 0 && this.timestamps[0] < cutoff) {
      this.timestamps.shift();
      this.frameDurationsMs.shift();
    }

    const count = this.frameDurationsMs.length;
    if (count < 2) return null;

    let sumMs = 0;
    for (let i = 0; i < count; i++) {
      sumMs += this.frameDurationsMs[i];
    }
    const avgMs = sumMs / count;
    if (!Number.isFinite(avgMs) || avgMs <= 0) return null;

    const fps = Math.max(1, Math.round(1000 / avgMs));
    const frameMs = Math.round(avgMs * 10) / 10;
    return { fps, frameMs };
  }
}

export interface GraphicsPresetMeta {
  id: BuiltInGraphicsPresetId;
  label: string;
  tagline: string;
  badgeColor: string;
}

export const GRAPHICS_PRESET_META: GraphicsPresetMeta[] = [
  {
    id: 'low',
    label: '流畅',
    tagline: '大幅压低 DPR、阴影、粒子与草丛密度，保障老显卡与集显极速流畅',
    badgeColor: '#94a3b8',
  },
  {
    id: 'medium',
    label: '标准',
    tagline: '轻量化基础光影、接地影与少量 3D 野草点缀，兼顾清晰度与帧率（默认）',
    badgeColor: '#38bdf8',
  },
  {
    id: 'high',
    label: '超高',
    tagline: '原“极限”档优化重塑：柔和长投影、水面泛光、景深暗角与丰盈花草',
    badgeColor: '#fbbf24',
  },
  {
    id: 'extreme',
    label: '极限',
    tagline: '全新旗舰画质：最高像素比、2K 细腻软影、多层通透光照与满覆盖 3D 花海',
    badgeColor: '#f59e0b',
  },
];

// Each preset maps to a unique 4-tuple so manual sub-option edits cleanly switch to/from 'custom'
export const GRAPHICS_PRESET_CONFIGS: Record<BuiltInGraphicsPresetId, GraphicsDetailsConfig> = {
  low: {
    particleQuality: 'low',
    weatherQuality: 'low',
    shadowQuality: 'off',
    lightingQuality: 'off',
  },
  medium: {
    particleQuality: 'medium',
    weatherQuality: 'medium',
    shadowQuality: 'blob',
    lightingQuality: 'basic',
  },
  high: {
    particleQuality: 'high',
    weatherQuality: 'high',
    shadowQuality: 'soft_long',
    lightingQuality: 'high',
  },
  extreme: {
    particleQuality: 'ultra',
    weatherQuality: 'ultra',
    shadowQuality: 'soft_long',
    lightingQuality: 'cinematic',
  },
};

export const DEFAULT_GRAPHICS_PRESET: BuiltInGraphicsPresetId = 'medium';

export const DEFAULT_GRAPHICS_DETAILS: GraphicsDetailsConfig = {
  ...GRAPHICS_PRESET_CONFIGS[DEFAULT_GRAPHICS_PRESET],
};

export const EFFECT_QUALITY_OPTIONS: { id: EffectQualityLevel; label: string }[] = [
  { id: 'off', label: '关闭' },
  { id: 'low', label: '低' },
  { id: 'medium', label: '中' },
  { id: 'high', label: '高' },
  { id: 'ultra', label: '极限' },
];

export const SHADOW_QUALITY_OPTIONS: { id: ShadowQualityLevel; label: string }[] = [
  { id: 'off', label: '关闭' },
  { id: 'blob', label: '基础接地影' },
  { id: 'directional', label: '太阳方向影' },
  { id: 'soft_long', label: '柔和长投影' },
];

export const LIGHTING_QUALITY_OPTIONS: { id: LightingQualityLevel; label: string }[] = [
  { id: 'off', label: '关闭' },
  { id: 'basic', label: '基础昼夜' },
  { id: 'enhanced', label: '动态光晕' },
  { id: 'high', label: '高阶光影' },
  { id: 'cinematic', label: '电影级体积光' },
];

export function resolveGraphicsPresetFromDetails(details: GraphicsDetailsConfig): GraphicsPresetId {
  for (const meta of GRAPHICS_PRESET_META) {
    const cfg = GRAPHICS_PRESET_CONFIGS[meta.id];
    if (
      cfg.particleQuality === details.particleQuality &&
      cfg.weatherQuality === details.weatherQuality &&
      cfg.shadowQuality === details.shadowQuality &&
      cfg.lightingQuality === details.lightingQuality
    ) {
      return meta.id;
    }
  }
  return 'custom';
}

/**
 * Normalizes legacy preset IDs from older saves:
 * - `high_mid` -> `medium`
 * - `ultra` -> `high` (or matched via 4-tuple when details are provided)
 */
export function migrateLegacyGraphicsPresetId(raw: unknown): BuiltInGraphicsPresetId | 'custom' | null {
  if (typeof raw !== 'string') return null;
  if (raw === 'low' || raw === 'medium' || raw === 'high' || raw === 'extreme' || raw === 'custom') {
    return raw;
  }
  if (raw === 'high_mid') return 'medium';
  if (raw === 'ultra') return 'high';
  return null;
}

export function applyGraphicsPresetToSettings(
  settings: GameSettings,
  presetId: BuiltInGraphicsPresetId
): GameSettings {
  const cfg = GRAPHICS_PRESET_CONFIGS[presetId] ?? GRAPHICS_PRESET_CONFIGS[DEFAULT_GRAPHICS_PRESET];
  return {
    ...settings,
    graphicsPreset: presetId,
    particleQuality: cfg.particleQuality,
    weatherQuality: cfg.weatherQuality,
    shadowQuality: cfg.shadowQuality,
    lightingQuality: cfg.lightingQuality,
    // Keep rayTracingEnabled and portalWindowMode strictly independent of preset changes
    rayTracingEnabled: Boolean(settings.rayTracingEnabled),
    portalWindowMode:
      settings.portalWindowMode === 'on' || settings.portalWindowMode === 'off'
        ? settings.portalWindowMode
        : 'auto',
  };
}

export function applyGraphicsDetailChange(
  settings: GameSettings,
  patch: Partial<GraphicsDetailsConfig>
): GameSettings {
  const nextDetails: GraphicsDetailsConfig = {
    particleQuality: patch.particleQuality ?? settings.particleQuality,
    weatherQuality: patch.weatherQuality ?? settings.weatherQuality,
    shadowQuality: patch.shadowQuality ?? settings.shadowQuality,
    lightingQuality: patch.lightingQuality ?? settings.lightingQuality,
  };
  return {
    ...settings,
    ...nextDetails,
    graphicsPreset: resolveGraphicsPresetFromDetails(nextDetails),
    rayTracingEnabled: Boolean(settings.rayTracingEnabled),
    portalWindowMode:
      settings.portalWindowMode === 'on' || settings.portalWindowMode === 'off'
        ? settings.portalWindowMode
        : 'auto',
  };
}

/**
 * Determines whether the grand portal displays the real parallax other-world preview window.
 *  - 'on': always enabled regardless of graphics preset
 *  - 'off': always disabled (uses lightweight energy vortex)
 *  - 'auto': enabled only on `high` (超高) and `extreme` (极限) presets (or custom with high/cinematic lighting)
 */
export function resolvePortalWindowEnabled(
  mode: PortalWindowMode | undefined,
  preset: GraphicsPresetId,
  lightingQuality: LightingQualityLevel
): boolean {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  if (preset === 'high' || preset === 'extreme') return true;
  if (preset === 'custom') return lightingQuality === 'high' || lightingQuality === 'cinematic';
  return false;
}

export interface FoliageDensityBudget {
  maxGrassTufts: number;
  maxFlowerClusters: number;
  foliageRadiusX: number;
  foliageRadiusZ: number;
}

export const FOLIAGE_DENSITY_BY_PRESET: Record<BuiltInGraphicsPresetId, FoliageDensityBudget> = {
  low: { maxGrassTufts: 160, maxFlowerClusters: 36, foliageRadiusX: 11, foliageRadiusZ: 10 },
  medium: { maxGrassTufts: 320, maxFlowerClusters: 80, foliageRadiusX: 13, foliageRadiusZ: 12 },
  high: { maxGrassTufts: 680, maxFlowerClusters: 190, foliageRadiusX: 16, foliageRadiusZ: 14 },
  extreme: { maxGrassTufts: 1120, maxFlowerClusters: 320, foliageRadiusX: 19, foliageRadiusZ: 17 },
};

function resolveCustomFoliageBudget(settings: GraphicsDetailsConfig): FoliageDensityBudget {
  const score =
    (settings.lightingQuality === 'cinematic'
      ? 3
      : settings.lightingQuality === 'high'
      ? 2
      : settings.lightingQuality === 'enhanced'
      ? 1.5
      : settings.lightingQuality === 'basic'
      ? 1
      : 0) +
    (settings.particleQuality === 'ultra'
      ? 3
      : settings.particleQuality === 'high'
      ? 2
      : settings.particleQuality === 'medium'
      ? 1
      : 0);
  if (score >= 5) return FOLIAGE_DENSITY_BY_PRESET.extreme;
  if (score >= 3.2) return FOLIAGE_DENSITY_BY_PRESET.high;
  if (score >= 1.5) return FOLIAGE_DENSITY_BY_PRESET.medium;
  return FOLIAGE_DENSITY_BY_PRESET.low;
}

export function getRenderQualityBudget(
  settings: Pick<
    GameSettings,
    'graphicsPreset' | 'particleQuality' | 'weatherQuality' | 'shadowQuality' | 'lightingQuality'
  > & { rayTracingEnabled?: boolean; portalWindowMode?: PortalWindowMode }
): RenderQualityBudget {
  const particleScaleMap: Record<EffectQualityLevel, number> = {
    off: 0,
    low: 0.24,
    medium: 0.48,
    high: 0.95,
    ultra: 1.5,
  };
  const ambientCapMap: Record<EffectQualityLevel, number> = {
    off: 0,
    low: 8,
    medium: 20,
    high: 56,
    ultra: 105,
  };
  const weatherScaleMap: Record<EffectQualityLevel, number> = {
    off: 0,
    low: 0.25,
    medium: 0.5,
    high: 0.95,
    ultra: 1.48,
  };

  const lighting = settings.lightingQuality;
  const shadow = settings.shadowQuality;

  const volumetricMap: Record<LightingQualityLevel, number> = {
    off: 0,
    basic: 0,
    enhanced: 0.22,
    high: 0.56,
    cinematic: 1.0,
  };
  const bloomMap: Record<LightingQualityLevel, number> = {
    off: 0,
    basic: 0,
    enhanced: 0.08,
    high: 0.15,
    cinematic: 0.22,
  };
  const gradingMap: Record<LightingQualityLevel, number> = {
    off: 0,
    basic: 0.22,
    enhanced: 0.54,
    high: 0.82,
    cinematic: 1.0,
  };
  const dofMap: Record<LightingQualityLevel, number> = {
    off: 0,
    basic: 0,
    enhanced: 0,
    high: 0.12,
    cinematic: 0.24,
  };
  const vignetteMap: Record<LightingQualityLevel, number> = {
    off: 0,
    basic: 0.08,
    enhanced: 0.16,
    high: 0.25,
    cinematic: 0.30,
  };
  const sunShaftMap: Record<LightingQualityLevel, number> = {
    off: 0,
    basic: 0,
    enhanced: 0.08,
    high: 0.16,
    cinematic: 0.28,
  };
  const rimLightMap: Record<LightingQualityLevel, number> = {
    off: 0,
    basic: 0.14,
    enhanced: 0.32,
    high: 0.52,
    cinematic: 0.72,
  };

  const foliage =
    settings.graphicsPreset !== 'custom' && settings.graphicsPreset in FOLIAGE_DENSITY_BY_PRESET
      ? FOLIAGE_DENSITY_BY_PRESET[settings.graphicsPreset as BuiltInGraphicsPresetId]
      : resolveCustomFoliageBudget(settings);

  return {
    preset: settings.graphicsPreset,
    particleQuality: settings.particleQuality,
    weatherQuality: settings.weatherQuality,
    shadowQuality: shadow,
    lightingQuality: lighting,
    particleScale: particleScaleMap[settings.particleQuality],
    ambientParticleCap: ambientCapMap[settings.particleQuality],
    weatherParticleScale: weatherScaleMap[settings.weatherQuality],
    dynamicShadows: shadow === 'directional' || shadow === 'soft_long',
    softShadows: shadow === 'soft_long',
    shadowLengthScale: shadow === 'off' ? 0 : shadow === 'blob' ? 0.52 : shadow === 'directional' ? 0.96 : 1.26,
    waterSpecular: lighting === 'enhanced' || lighting === 'high' || lighting === 'cinematic',
    volumetricSunbeams: volumetricMap[lighting],
    bloomStrength: bloomMap[lighting],
    colorGradingStrength: gradingMap[lighting],
    dofStrength: dofMap[lighting],
    vignetteStrength: vignetteMap[lighting],
    sunShaftStrength: sunShaftMap[lighting],
    rimLightStrength: rimLightMap[lighting],
    useWebGlPost: lighting === 'enhanced' || lighting === 'high' || lighting === 'cinematic',
    maxGrassTufts: foliage.maxGrassTufts,
    maxFlowerClusters: foliage.maxFlowerClusters,
    foliageRadiusX: foliage.foliageRadiusX,
    foliageRadiusZ: foliage.foliageRadiusZ,
    rayTracingEnabled: Boolean(settings.rayTracingEnabled),
    portalWindowMode:
      settings.portalWindowMode === 'on' || settings.portalWindowMode === 'off'
        ? settings.portalWindowMode
        : 'auto',
    portalWindowEnabled: resolvePortalWindowEnabled(
      settings.portalWindowMode,
      settings.graphicsPreset,
      lighting
    ),
  };
}

// ---- Continuous Solar & Day/Night Model ----

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function lerpRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = clamp01(t);
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function getSunStageLabel(cycleProgress: number): SunStageLabel {
  const p = ((cycleProgress % 1) + 1) % 1;
  if (p < 0.14) return '清晨';
  if (p < 0.30) return '上午';
  if (p < 0.45) return '正午';
  if (p < 0.57) return '下午';
  if (p < 0.72) return '傍晚';
  return '夜晚';
}

export function computeSunLightingState(
  cycleProgress: number,
  worldId: WorldId = 'world1'
): SunLightingState {
  const p = ((cycleProgress % 1) + 1) % 1;
  const stageLabel = getSunStageLabel(p);

  const isDungeon = worldId === 'dungeon';
  const dayStart = 0.015;
  const dayEnd = 0.72;
  const daySpan = dayEnd - dayStart; // 0.705
  const nightSpan = 1 - daySpan; // 0.295
  const inDaySpan = p >= dayStart && p <= dayEnd;

  // Continuous day arc [0..1] during sunlit hours and night arc [0..1] across [0.72..1.015]
  const dayArc = inDaySpan ? (p - dayStart) / daySpan : 0;
  const nightProgress = inDaySpan ? 0 : (p > dayEnd ? p - dayEnd : p + (1 - dayEnd)) / nightSpan;
  const elevation = inDaySpan ? Math.sin(dayArc * Math.PI) : 0;

  // Azimuth & screen origin sweep smoothly east -> south -> west during day, and east -> west for moon at night
  const azimuthAngle = lerpNum(-0.55, Math.PI + 0.55, inDaySpan ? dayArc : nightProgress);
  const sunOriginX = isDungeon
    ? 0.5
    : inDaySpan
    ? lerpNum(0.86, 0.14, dayArc)
    : lerpNum(0.84, 0.16, nightProgress);
  const sunOriginY = isDungeon
    ? 0.06
    : inDaySpan
    ? lerpNum(0.24, 0.05, elevation)
    : lerpNum(0.24, 0.09, Math.sin(nightProgress * Math.PI));

  // Light direction points from celestial origin toward scene center (0.5, 0.52)
  const rawDx = 0.5 - sunOriginX;
  const rawDy = 0.52 - sunOriginY;
  const len = Math.hypot(rawDx, rawDy) || 1;
  const sunDirX = rawDx / len;
  const sunDirY = rawDy / len;

  // Ground shadow points along sunDirX, compressed slightly vertically for top-down 2.5D perspective
  const sdx = isDungeon ? 0.22 : sunDirX;
  const sdy = isDungeon ? 0.92 : Math.max(0.28, sunDirY * 0.75 + 0.26);
  const sLen = Math.hypot(sdx, sdy) || 1;
  const shadowDirX = sdx / sLen;
  const shadowDirY = sdy / sLen;

  // Dawn (p ~ 0.015..0.24) and golden sunset (p ~ 0.48..0.72) create dramatic oblique warmth cleanly decaying to 0 at edges
  const dawnWarmth = p >= dayStart && p <= 0.24 ? Math.sin(smoothstep(dayStart, 0.24, p) * Math.PI) : 0;
  const sunsetWarmth = p >= 0.48 && p <= dayEnd ? Math.sin(smoothstep(0.48, dayEnd, p) * Math.PI) : 0;
  const warmth = isDungeon ? 0.08 : clamp01(Math.max(dawnWarmth * 0.9, sunsetWarmth * 1.0));

  // Sun & moon smoothly cross over at EXACTLY 0 intensity (p = 0.015 and p = 0.72) so directional shadows & light never pop
  const directLightStrength = isDungeon
    ? 0.28
    : inDaySpan
    ? clamp01(smoothstep(dayStart, 0.18, p) * (1 - smoothstep(0.54, dayEnd, p)))
    : 0;

  const moonStrength = isDungeon
    ? 0.55
    : inDaySpan
    ? 0
    : clamp01(smoothstep(0.0, 0.34, nightProgress) * (1 - smoothstep(0.66, 1.0, nightProgress)));

  const dayShadowLen = lerpNum(1.88, 0.58, Math.pow(elevation, 0.75));
  const nightShadowLen = 1.42;
  const dayShadowBlend = smoothstep(0.0, 0.14, directLightStrength);
  const shadowLengthMult = isDungeon ? 0.68 : lerpNum(nightShadowLen, dayShadowLen, dayShadowBlend);

  const shadowAlpha = isDungeon
    ? 0.26
    : clamp01(0.16 + directLightStrength * 0.24 + warmth * 0.05 + moonStrength * 0.16);

  const sunbeamStrength = isDungeon
    ? 0
    : clamp01(directLightStrength * (0.08 + warmth * 0.62));

  // Color palette: crisp daylight <-> golden amber horizon <-> violet twilight <-> cool silver-blue moonlight
  const goldenRgb: [number, number, number] = [255, 194, 120];
  const noonRgb: [number, number, number] = [255, 243, 220];
  const twilightRgb: [number, number, number] = [194, 138, 178];
  const nightRgb: [number, number, number] = [142, 182, 250];

  const dayColor = lerpRgb(noonRgb, goldenRgb, warmth);
  const twilightMix = clamp01(directLightStrength / 0.38);
  const dayWithTwilight = lerpRgb(twilightRgb, dayColor, twilightMix);
  const moonAppear = clamp01(moonStrength / 0.38);
  const nightWithTwilight = lerpRgb(twilightRgb, nightRgb, moonAppear);
  const sunColorRgb = isDungeon
    ? ([155, 178, 225] as [number, number, number])
    : inDaySpan
    ? dayWithTwilight
    : nightWithTwilight;

  // Deep midnight navy ambient vs cool morning/day sky fill — zero step jumps
  const ambientDay = lerpRgb([200, 216, 238], [228, 202, 180], warmth * 0.55);
  const ambientTwilight: [number, number, number] = isDungeon ? [30, 38, 66] : [36, 44, 78];
  const ambientNight: [number, number, number] = isDungeon ? [24, 32, 58] : [12, 18, 40];
  const ambientTintRgb = isDungeon
    ? ambientNight
    : inDaySpan
    ? lerpRgb(ambientTwilight, ambientDay, clamp01(directLightStrength / 0.55))
    : lerpRgb(ambientTwilight, ambientNight, clamp01(moonStrength / 0.65));

  const shadowDay = lerpRgb([16, 24, 44], [44, 26, 22], warmth * 0.6);
  const shadowTwilight: [number, number, number] = [10, 14, 32];
  const shadowNight: [number, number, number] = [4, 7, 16];
  const shadowTintRgb = isDungeon
    ? shadowTwilight
    : inDaySpan
    ? lerpRgb(shadowTwilight, shadowDay, clamp01(directLightStrength / 0.55))
    : lerpRgb(shadowTwilight, shadowNight, clamp01(moonStrength / 0.65));

  return {
    cycleProgress: p,
    stageLabel,
    elevation,
    azimuthAngle,
    sunDirX,
    sunDirY,
    shadowDirX,
    shadowDirY,
    shadowLengthMult,
    shadowAlpha,
    directLightStrength,
    moonStrength,
    warmth,
    sunbeamStrength,
    sunScreenX: sunOriginX,
    sunScreenY: sunOriginY,
    sunColorRgb,
    ambientTintRgb,
    shadowTintRgb,
  };
}

// ---- Smooth Weather Interpolation & Lighting Coupling ----

export const ALL_WEATHER_KINDS: WeatherKind[] = [
  'clear',
  'breeze',
  'drizzle',
  'thunderstorm',
  'fog',
  'snow',
];

export function createWeatherSystemState(initialKind: WeatherKind = 'clear'): WeatherSystemState {
  return {
    currentKind: initialKind,
    targetKind: initialKind,
    transitionProgress: 1,
    transitionDuration: 5.5,
  };
}

export function stepWeatherSystem(
  state: WeatherSystemState,
  nextTargetKind: WeatherKind,
  dt: number
): WeatherSystemState {
  const safeDt = clampFrameDt(dt, 0.25);
  let currentKind = state.currentKind;
  let targetKind = state.targetKind;
  let transitionProgress = clamp01(state.transitionProgress);
  const transitionDuration = Math.max(1, state.transitionDuration || 5.5);

  if (nextTargetKind !== targetKind) {
    // If already past halfway into the previous transition, lock previous target as base
    if (transitionProgress >= 0.5) {
      currentKind = targetKind;
      transitionProgress = 1 - transitionProgress;
    }
    targetKind = nextTargetKind;
  }

  if (currentKind === targetKind) {
    transitionProgress = 1;
  } else if (safeDt > 0) {
    transitionProgress = Math.min(1, transitionProgress + safeDt / transitionDuration);
    if (transitionProgress >= 1) {
      currentKind = targetKind;
    }
  }

  return {
    currentKind,
    targetKind,
    transitionProgress,
    transitionDuration,
  };
}

interface WeatherVisualSpec {
  sunAttenuation: number;
  shadowAttenuation: number;
  contrastScale: number;
  fogHaze: number;
  wetness: number;
  windX: number;
  windY: number;
  overlayRgb: [number, number, number];
  overlayAlpha: number;
}

const WEATHER_VISUAL_SPECS: Record<WeatherKind, WeatherVisualSpec> = {
  clear: {
    sunAttenuation: 1.0,
    shadowAttenuation: 1.0,
    contrastScale: 1.03,
    fogHaze: 0.02,
    wetness: 0.08,
    windX: -14,
    windY: 8,
    overlayRgb: [255, 224, 178],
    overlayAlpha: 0.0,
  },
  breeze: {
    sunAttenuation: 0.96,
    shadowAttenuation: 0.96,
    contrastScale: 1.02,
    fogHaze: 0.04,
    wetness: 0.1,
    windX: -62,
    windY: 24,
    overlayRgb: [255, 214, 168],
    overlayAlpha: 0.03,
  },
  drizzle: {
    sunAttenuation: 0.44,
    shadowAttenuation: 0.52,
    contrastScale: 0.94,
    fogHaze: 0.14,
    wetness: 0.78,
    windX: -72,
    windY: 220,
    overlayRgb: [46, 78, 122],
    overlayAlpha: 0.12,
  },
  thunderstorm: {
    sunAttenuation: 0.18,
    shadowAttenuation: 0.34,
    contrastScale: 0.92,
    fogHaze: 0.22,
    wetness: 1.0,
    windX: -165,
    windY: 370,
    overlayRgb: [22, 36, 74],
    overlayAlpha: 0.22,
  },
  fog: {
    sunAttenuation: 0.36,
    shadowAttenuation: 0.44,
    contrastScale: 0.90,
    fogHaze: 0.44,
    wetness: 0.38,
    windX: -28,
    windY: 8,
    overlayRgb: [118, 144, 174],
    overlayAlpha: 0.18,
  },
  snow: {
    sunAttenuation: 0.62,
    shadowAttenuation: 0.68,
    contrastScale: 0.95,
    fogHaze: 0.18,
    wetness: 0.22,
    windX: -38,
    windY: 56,
    overlayRgb: [192, 228, 255],
    overlayAlpha: 0.13,
  },
};

export function computeEffectiveWeatherVisuals(
  state: WeatherSystemState,
  sun?: SunLightingState
): EffectiveWeatherVisuals {
  const weights: Record<WeatherKind, number> = {
    clear: 0,
    breeze: 0,
    drizzle: 0,
    thunderstorm: 0,
    fog: 0,
    snow: 0,
  };

  const t = state.currentKind === state.targetKind ? 1 : smoothstep(0, 1, state.transitionProgress);
  if (state.currentKind === state.targetKind) {
    weights[state.targetKind] = 1;
  } else {
    weights[state.currentKind] = 1 - t;
    weights[state.targetKind] = t;
  }

  let sunAttenuation = 0;
  let shadowAttenuation = 0;
  let contrastScale = 0;
  let fogHaze = 0;
  let wetness = 0;
  let windX = 0;
  let windY = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  let overlayAlpha = 0;

  for (const kind of ALL_WEATHER_KINDS) {
    const w = weights[kind];
    if (w <= 0) continue;
    const spec = WEATHER_VISUAL_SPECS[kind];
    sunAttenuation += spec.sunAttenuation * w;
    shadowAttenuation += spec.shadowAttenuation * w;
    contrastScale += spec.contrastScale * w;
    fogHaze += spec.fogHaze * w;
    wetness += spec.wetness * w;
    windX += spec.windX * w;
    windY += spec.windY * w;
    r += spec.overlayRgb[0] * w;
    g += spec.overlayRgb[1] * w;
    b += spec.overlayRgb[2] * w;
    overlayAlpha += spec.overlayAlpha * w;
  }

  // Keep clear morning air crisp; only add a hint of mist during deep golden-hour twilight
  if (sun && sun.directLightStrength > 0.05 && sun.warmth > 0.55) {
    fogHaze = clamp01(fogHaze + (sun.warmth - 0.55) * 0.05 * sunAttenuation);
  }

  return {
    weights,
    sunAttenuation: clamp01(sunAttenuation),
    shadowAttenuation: clamp01(shadowAttenuation),
    contrastScale,
    fogHaze: clamp01(fogHaze),
    wetness: clamp01(wetness),
    windX,
    windY,
    overlayRgb: [Math.round(r), Math.round(g), Math.round(b)],
    overlayAlpha: clamp01(overlayAlpha),
  };
}
