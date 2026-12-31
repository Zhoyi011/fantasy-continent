import type {
  EffectiveWeatherVisuals,
  GraphicsPresetId,
  SunLightingState,
  WeatherInfo,
  WeatherKind,
  WorldId,
} from '../../game/types';
import {
  computeEffectiveWeatherVisuals,
  computeSunLightingState,
  createWeatherSystemState,
} from '../../game/graphics';
import { resolveWeatherForWorldAndTime, WEATHER_DEFS } from '../../game/rules';
import { clampNum, computeWeatherFogParams, PX_PER_UNIT, type WeatherFogParams } from './math';
import { CHUNK_TILES } from './ThreeTextures';

export interface PortalTargetAtmosphere {
  worldId: WorldId;
  weatherInfo: WeatherInfo;
  weatherVisuals: EffectiveWeatherVisuals;
  sun: SunLightingState;
  fogParams: WeatherFogParams;
  biomeBrightnessScale: number;
  effectiveSunIntensityScale: number;
}

export interface PortalPreloadChunkCoord {
  cx: number;
  cy: number;
  dist2: number;
}

export interface PortalCameraPose {
  posX: number;
  posY: number;
  posZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  fovDeg: number;
}

export interface PortalRenderBudget {
  allocated: boolean;
  width: number;
  height: number;
  refreshStrideFrames: number;
  chunkPreloadLimit: number;
  chunksPerFrame: number;
}

/**
 * Biome-specific solar exposure multiplier so crossing between bright sunlit realms
 * (e.g. Grand City) and ash/cavern realms (Flame Abyss / Dungeon) displays distinct
 * lighting brightness both through the portal window and after arrival.
 */
export function getWorldSunBrightnessScale(worldId: WorldId): number {
  switch (worldId) {
    case 'grand_city':
      return 1.08;
    case 'world2':
      return 0.64;
    case 'dungeon':
      return 0.48;
    default:
      return 1.0;
  }
}

export function resolvePortalTargetAtmosphere(params: {
  targetWorldId: WorldId;
  cycleProgress: number;
  gameTime: number;
  weatherSeedOffset: number;
  forcedWeatherKind?: WeatherKind | null;
}): PortalTargetAtmosphere {
  const { targetWorldId, cycleProgress, gameTime, weatherSeedOffset, forcedWeatherKind } = params;
  const weatherInfo = forcedWeatherKind
    ? WEATHER_DEFS[forcedWeatherKind]
    : resolveWeatherForWorldAndTime(targetWorldId, gameTime, weatherSeedOffset);
  const effectiveKind: WeatherKind = forcedWeatherKind ?? weatherInfo.kind;
  const sun = computeSunLightingState(cycleProgress, targetWorldId);
  const weatherVisuals = computeEffectiveWeatherVisuals(
    createWeatherSystemState(effectiveKind),
    sun
  );
  const fogParams = computeWeatherFogParams(sun, weatherVisuals, targetWorldId);
  const biomeBrightnessScale = getWorldSunBrightnessScale(targetWorldId);
  const effectiveSunIntensityScale = clampNum(
    biomeBrightnessScale * clampNum(weatherVisuals.sunAttenuation * 0.88 + 0.12, 0.24, 1.0),
    0.14,
    1.15
  );

  return {
    worldId: targetWorldId,
    weatherInfo,
    weatherVisuals,
    sun,
    fogParams,
    biomeBrightnessScale,
    effectiveSunIntensityScale,
  };
}

export function computePortalRenderBudget(params: {
  portalWindowEnabled: boolean;
  preset: GraphicsPresetId;
  isSoftwareGl: boolean;
}): PortalRenderBudget {
  const { portalWindowEnabled, preset, isSoftwareGl } = params;
  if (!portalWindowEnabled) {
    return {
      allocated: false,
      width: 0,
      height: 0,
      refreshStrideFrames: 999,
      chunkPreloadLimit: 0,
      chunksPerFrame: 0,
    };
  }
  const isExtreme = preset === 'extreme';
  if (isSoftwareGl) {
    return {
      allocated: true,
      width: 224,
      height: 272,
      refreshStrideFrames: 4,
      chunkPreloadLimit: 9,
      chunksPerFrame: 3,
    };
  }
  return {
    allocated: true,
    width: isExtreme ? 384 : 256,
    height: isExtreme ? 464 : 304,
    refreshStrideFrames: isExtreme ? 2 : 3,
    chunkPreloadLimit: 9,
    chunksPerFrame: isExtreme ? 3 : 2,
  };
}

export function collectPortalPreloadChunkCoords(params: {
  spawnX: number;
  spawnY: number;
  worldWidth: number;
  worldHeight: number;
  radius?: 1 | 2;
  limit?: number;
}): PortalPreloadChunkCoord[] {
  const { spawnX, spawnY, worldWidth, worldHeight, radius = 1, limit = 9 } = params;
  const maxChunkX = Math.max(0, Math.ceil(worldWidth / CHUNK_TILES) - 1);
  const maxChunkY = Math.max(0, Math.ceil(worldHeight / CHUNK_TILES) - 1);
  const centerCx = clampNum(Math.floor(spawnX / PX_PER_UNIT / CHUNK_TILES), 0, maxChunkX);
  const centerCy = clampNum(Math.floor(spawnY / PX_PER_UNIT / CHUNK_TILES), 0, maxChunkY);

  const cx0 = clampNum(centerCx - radius, 0, maxChunkX);
  const cx1 = clampNum(centerCx + radius, 0, maxChunkX);
  const cy0 = clampNum(centerCy - radius, 0, maxChunkY);
  const cy1 = clampNum(centerCy + radius, 0, maxChunkY);

  const out: PortalPreloadChunkCoord[] = [];
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const dx = cx - centerCx;
      const dy = cy - centerCy;
      out.push({ cx, cy, dist2: dx * dx + dy * dy });
    }
  }
  out.sort((a, b) => a.dist2 - b.dist2 || a.cy - b.cy || a.cx - b.cx);
  if (out.length > limit) out.length = limit;
  return out;
}

export function computePortalCameraPose(params: {
  targetWorldId: WorldId;
  spawnX: number;
  spawnY: number;
  viewerDeltaX?: number;
  viewerDeltaY?: number;
  gameTime?: number;
}): PortalCameraPose {
  const {
    targetWorldId,
    spawnX,
    spawnY,
    viewerDeltaX = 0,
    viewerDeltaY = 0,
    gameTime = 0,
  } = params;

  const sx = spawnX / PX_PER_UNIT;
  const sz = spawnY / PX_PER_UNIT;
  const parX = clampNum(viewerDeltaX, -1.6, 1.6);
  const parY = clampNum(viewerDeltaY, -0.8, 0.8);
  const gentleBreath = Math.sin(gameTime * 0.45) * 0.08;

  // Frame the destination plaza/altar/corridor outward from arrival spawn so sky, trees, water/pavers read cleanly
  const isDungeon = targetWorldId === 'dungeon';
  const lookAheadZ = isDungeon ? -7.2 : targetWorldId === 'grand_city' ? -5.8 : -5.4;
  const camBackZ = isDungeon ? 4.8 : 6.6;
  const camHeight = isDungeon ? 3.8 : 4.65;

  return {
    posX: sx + parX * 1.45,
    posY: camHeight + parY * 0.42 + gentleBreath,
    posZ: sz + camBackZ,
    lookX: sx - parX * 0.45,
    lookY: isDungeon ? 1.1 : 1.25,
    lookZ: sz + lookAheadZ,
    fovDeg: 42,
  };
}

export function shouldRenderPortalTargetFrame(params: {
  portalWindowEnabled: boolean;
  hasTargetWorld: boolean;
  distToCameraSq: number;
  maxActiveDistSq?: number;
  frameCounter: number;
  strideFrames: number;
  forceDirty: boolean;
  parallaxDeltaSq: number;
}): boolean {
  const {
    portalWindowEnabled,
    hasTargetWorld,
    distToCameraSq,
    maxActiveDistSq = 25 * 25,
    frameCounter,
    strideFrames,
    forceDirty,
    parallaxDeltaSq,
  } = params;
  if (!portalWindowEnabled || !hasTargetWorld) return false;
  if (distToCameraSq > maxActiveDistSq) return false;
  if (forceDirty) return true;
  if (parallaxDeltaSq > 0.0025) return true;
  return frameCounter % Math.max(1, strideFrames) === 0;
}
