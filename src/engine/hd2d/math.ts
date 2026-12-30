import type { EffectiveWeatherVisuals, SunLightingState, WorldId } from '../../game/types';

export const PX_PER_UNIT = 32;

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface Hd2dCameraPose {
  fovDeg: number;
  pitchRad: number;
  distance: number;
  target: Vec3Like;
  position: Vec3Like;
  aspect: number;
}

export function clampNum(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function worldPxToThree(wx: number, wy: number, heightPx = 0): Vec3Like {
  return {
    x: wx / PX_PER_UNIT,
    y: heightPx / PX_PER_UNIT,
    z: wy / PX_PER_UNIT,
  };
}

export function threeToWorldPx(x: number, z: number): { wx: number; wy: number } {
  return {
    wx: x * PX_PER_UNIT,
    wy: z * PX_PER_UNIT,
  };
}

/**
 * Computes 3D (y, z) coordinates for an HD-2D cutout plane vertex relative to the actor foot line (localY = 0).
 * - Above feet (localY >= 0): tilts backward by tiltX (negative radians) like a classic standing paper cutout.
 * - Below feet (localY < 0, e.g. downward-facing swords/spears/shields): folds smoothly forward ABOVE the ground
 *   and floor rings so the weapon never plunges underground and never gets sliced in half by depth testing.
 */
export function computeCutoutFoldVertex(
  localY: number,
  tiltX = -0.34,
  footLiftY = 0.024
): { y: number; z: number } {
  if (localY >= 0) {
    return {
      y: footLiftY + localY * Math.cos(tiltX),
      z: localY * Math.sin(tiltX),
    };
  }
  const dist = -localY;
  const ramp = clampNum(dist / 0.14, 0, 1);
  return {
    y: footLiftY + ramp * 0.056 + Math.max(0, dist - 0.14) * 0.06,
    z: dist * 0.99,
  };
}

export interface SpatialEntryLike {
  x: number;
  z: number;
}

export interface NearestCandidate {
  idx: number;
  d2: number;
}

/**
 * Collects up to `limit` entries within `maxRadiusSq` sorted strictly nearest-first so nearby
 * forest trees, rocks, and props are never evicted by newly entered distant entries earlier in array order.
 */
export function selectNearestIndices(
  entries: readonly SpatialEntryLike[],
  centerX: number,
  centerZ: number,
  maxRadiusSq: number,
  limit: number,
  out: number[],
  scratch: NearestCandidate[] = []
): number[] {
  out.length = 0;
  let count = 0;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const dx = e.x - centerX;
    const dz = e.z - centerZ;
    const d2 = dx * dx + dz * dz;
    if (d2 > maxRadiusSq) continue;
    let slot = scratch[count];
    if (!slot) {
      slot = { idx: i, d2 };
      scratch[count] = slot;
    } else {
      slot.idx = i;
      slot.d2 = d2;
    }
    count++;
  }
  if (count === 0) return out;
  scratch.length = count;
  if (count > 1) {
    scratch.sort((a, b) => a.d2 - b.d2);
  }
  const take = Math.min(count, Math.max(0, limit));
  for (let k = 0; k < take; k++) {
    out.push(scratch[k].idx);
  }
  return out;
}

export interface SpatialGrid {
  cellSize: number;
  cells: Map<number, number[]>;
}

const GRID_COORD_BIAS = 32768;

function encodeGridKey(cx: number, cz: number): number {
  return (cz + GRID_COORD_BIAS) * 65536 + (cx + GRID_COORD_BIAS);
}

/**
 * Buckets static world prop entries (trees, rocks) into a lightweight spatial hash grid
 * once per world so movement culling only inspects cells intersecting the view radius.
 */
export function buildSpatialGrid(
  entries: readonly SpatialEntryLike[],
  cellSize: number
): SpatialGrid {
  const safeCell = Math.max(1, cellSize);
  const cells = new Map<number, number[]>();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const cx = Math.floor(e.x / safeCell);
    const cz = Math.floor(e.z / safeCell);
    const key = encodeGridKey(cx, cz);
    let bucket = cells.get(key);
    if (!bucket) {
      bucket = [];
      cells.set(key, bucket);
    }
    bucket.push(i);
  }
  return { cellSize: safeCell, cells };
}

/**
 * Selects up to `limit` nearest entries within `maxRadiusSq` using a prebuilt spatial grid.
 * Produces the exact same nearest-first ordering as brute-force `selectNearestIndices` while
 * scanning only the local neighborhood cells.
 */
export function selectNearestFromGrid(
  entries: readonly SpatialEntryLike[],
  grid: SpatialGrid,
  centerX: number,
  centerZ: number,
  maxRadiusSq: number,
  limit: number,
  out: number[],
  scratch: NearestCandidate[] = []
): number[] {
  out.length = 0;
  if (limit <= 0 || maxRadiusSq < 0 || entries.length === 0) return out;
  const r = Math.sqrt(maxRadiusSq);
  const inv = 1 / grid.cellSize;
  const cx0 = Math.floor((centerX - r) * inv);
  const cx1 = Math.floor((centerX + r) * inv);
  const cz0 = Math.floor((centerZ - r) * inv);
  const cz1 = Math.floor((centerZ + r) * inv);

  let count = 0;
  for (let cz = cz0; cz <= cz1; cz++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const bucket = grid.cells.get(encodeGridKey(cx, cz));
      if (!bucket) continue;
      for (let bi = 0; bi < bucket.length; bi++) {
        const idx = bucket[bi];
        const e = entries[idx];
        const dx = e.x - centerX;
        const dz = e.z - centerZ;
        const d2 = dx * dx + dz * dz;
        if (d2 > maxRadiusSq) continue;
        let slot = scratch[count];
        if (!slot) {
          slot = { idx, d2 };
          scratch[count] = slot;
        } else {
          slot.idx = idx;
          slot.d2 = d2;
        }
        count++;
      }
    }
  }
  if (count === 0) return out;
  scratch.length = count;
  if (count > 1) {
    scratch.sort((a, b) => a.d2 - b.d2);
  }
  const take = Math.min(count, limit);
  for (let k = 0; k < take; k++) {
    out.push(scratch[k].idx);
  }
  return out;
}

/**
 * Computes classic HD-2D tilted perspective camera framing aligned with the 2D logical center.
 * Supports desktop (16:9 / 16:10) and mobile portrait viewports cleanly.
 */
export function computeHd2dCameraPose(
  centerWx: number,
  centerWy: number,
  vw: number,
  vh: number
): Hd2dCameraPose {
  const safeW = Math.max(1, vw);
  const safeH = Math.max(1, vh);
  const aspect = safeW / safeH;
  const fovDeg = 38;
  const pitchRad = (52 * Math.PI) / 180;

  // Target ~14.5..19.5 vertical tiles in view, widened gently on narrow portrait viewports so side combat margin stays safe
  const baseVerticalTiles = clampNum(Math.min(safeW, safeH * 1.15) / 50, 12.6, 18.8);
  const portraitBoost = aspect < 1 ? clampNum(1 + (1 - aspect) * 0.42, 1, 1.32) : 1;
  const halfFov = (fovDeg * 0.5 * Math.PI) / 180;
  const distance = clampNum(
    ((baseVerticalTiles * portraitBoost) * 0.5) / Math.tan(halfFov) * 1.12,
    14.5,
    25.5
  );

  const tx = centerWx / PX_PER_UNIT;
  const ty = 0.22;
  const tz = centerWy / PX_PER_UNIT;

  return {
    fovDeg,
    pitchRad,
    distance,
    target: { x: tx, y: ty, z: tz },
    position: {
      x: tx,
      y: ty + Math.sin(pitchRad) * distance,
      z: tz + Math.cos(pitchRad) * distance,
    },
    aspect,
  };
}

/**
 * Pure perspective ray generator & horizontal plane intersection (y = planeY).
 * Used for tests and fallback; live stage uses Three.js camera projection matrices directly.
 */
export function raycastPoseToWorldPx(
  sx: number,
  sy: number,
  vw: number,
  vh: number,
  pose: Hd2dCameraPose,
  planeY = 0
): { wx: number; wy: number } {
  const safeW = Math.max(1, vw);
  const safeH = Math.max(1, vh);
  const ndcX = (sx / safeW) * 2 - 1;
  const ndcY = 1 - (sy / safeH) * 2;

  const fx = pose.target.x - pose.position.x;
  const fy = pose.target.y - pose.position.y;
  const fz = pose.target.z - pose.position.z;
  const fLen = Math.hypot(fx, fy, fz) || 1;
  const fwd = { x: fx / fLen, y: fy / fLen, z: fz / fLen };

  // Up world = (0, 1, 0), right = normalize(fwd x upWorld)
  const rx = fwd.y * 0 - fwd.z * 1;
  const ry = fwd.z * 0 - fwd.x * 0;
  const rz = fwd.x * 1 - fwd.y * 0;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  const right = { x: rx / rLen, y: ry / rLen, z: rz / rLen };

  // trueUp = right x fwd
  const up = {
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x,
  };

  const tanHalf = Math.tan((pose.fovDeg * 0.5 * Math.PI) / 180);
  const dx = fwd.x + right.x * (ndcX * tanHalf * pose.aspect) + up.x * (ndcY * tanHalf);
  const dy = fwd.y + right.y * (ndcX * tanHalf * pose.aspect) + up.y * (ndcY * tanHalf);
  const dz = fwd.z + right.z * (ndcX * tanHalf * pose.aspect) + up.z * (ndcY * tanHalf);

  if (Math.abs(dy) < 1e-5) {
    return { wx: pose.target.x * PX_PER_UNIT, wy: pose.target.z * PX_PER_UNIT };
  }
  const t = (planeY - pose.position.y) / dy;
  if (t <= 0) {
    return { wx: pose.target.x * PX_PER_UNIT, wy: pose.target.z * PX_PER_UNIT };
  }
  return threeToWorldPx(pose.position.x + dx * t, pose.position.z + dz * t);
}

export interface SunWorldVector {
  /** Normalized unit vector pointing FROM scene target TOWARD sun/moon */
  dirX: number;
  dirY: number;
  dirZ: number;
  /** True elevation angle in radians above horizon */
  elevationRad: number;
  isNight: boolean;
}

/**
 * Converts continuous solar cycle into a 3D light direction pointing toward the sun/moon.
 * Ensures dawn comes from +X (East), noon rises overhead-south, sunset sweeps to -X (West)
 * with low oblique angles for dramatic long directional shadows.
 */
export function computeSunWorldVector(
  sun: SunLightingState,
  worldId: WorldId = 'world1'
): SunWorldVector {
  if (worldId === 'dungeon') {
    const len = Math.hypot(0.32, 0.86, 0.4) || 1;
    return {
      dirX: 0.32 / len,
      dirY: 0.86 / len,
      dirZ: 0.4 / len,
      elevationRad: Math.asin(0.86 / len),
      isNight: true,
    };
  }

  const p = ((sun.cycleProgress % 1) + 1) % 1;
  const dayStart = 0.015;
  const dayEnd = 0.72;
  const isDay = p >= dayStart && p <= dayEnd;

  if (!isDay) {
    // Oblique cool moon sweeping east -> west across the night sky so moonlight casts crisp, visible shadows
    const nightT = clampNum((p > dayEnd ? p - dayEnd : p + (1 - dayEnd)) / (1 - (dayEnd - dayStart)), 0, 1);
    const moonArc = Math.sin(nightT * Math.PI);
    const rawMx = Math.cos(nightT * Math.PI) * 0.94;
    const rawMz = 0.44 + 0.18 * moonArc;
    const elevRad = 0.42 + Math.pow(moonArc, 0.8) * 0.28; // ~24° moonrise/set -> ~40° midnight
    const horiz = Math.cos(elevRad);
    const hLen = Math.hypot(rawMx, rawMz) || 1;
    return {
      dirX: (rawMx / hLen) * horiz,
      dirY: Math.sin(elevRad),
      dirZ: (rawMz / hLen) * horiz,
      elevationRad: elevRad,
      isNight: true,
    };
  }

  const dayArc = clampNum((p - dayStart) / (dayEnd - dayStart), 0, 1);
  // Dawn starts in East (+1.0), noon passes south (0.0), sunset settles in West (-1.0)
  const rawX = Math.cos(dayArc * Math.PI);
  // Keep +Z component meaningful so upright 2.5D sprites always catch light and cast crisp shadows
  const rawZ = 0.42 + 0.24 * Math.sin(dayArc * Math.PI);
  // Low elevation at dawn/dusk (~17° -> 0.30 rad) for long golden shadows; high (~58° -> 1.02 rad) at noon
  const elevRad = 0.3 + Math.pow(Math.sin(dayArc * Math.PI), 0.75) * 0.72;
  const horiz = Math.cos(elevRad);
  const hLen = Math.hypot(rawX, rawZ) || 1;

  const dirX = (rawX / hLen) * horiz;
  const dirZ = (rawZ / hLen) * horiz;
  const dirY = Math.sin(elevRad);

  return {
    dirX,
    dirY,
    dirZ,
    elevationRad: elevRad,
    isNight: false,
  };
}

export interface ShadowProjectionMetrics {
  effDirX: number;
  effDirY: number;
  effDirZ: number;
  frustumHalf: number;
  lightDist: number;
  farPlane: number;
  bias: number;
  normalBias: number;
  radius: number;
}

/**
 * Adapts directional shadow frustum size, effective elevation, and penumbra softness
 * to solar angle and shadow quality tier so dawn/dusk cast crisp long oblique shadows
 * without edge clipping, while high noon stays compact and razor-sharp.
 */
export function computeShadowProjectionMetrics(
  sunVec: SunWorldVector,
  shadowQuality: 'off' | 'blob' | 'directional' | 'soft_long'
): ShadowProjectionMetrics {
  const isSoftLong = shadowQuality === 'soft_long';
  const angleStretch = isSoftLong ? 0.62 + 0.34 * sunVec.dirY : 0.78 + 0.18 * sunVec.dirY;
  const effDirY = sunVec.isNight
    ? clampNum(sunVec.dirY * (isSoftLong ? 0.78 : 0.88), isSoftLong ? 0.35 : 0.4, 0.64)
    : isSoftLong
    ? clampNum(sunVec.dirY * angleStretch, 0.2, 0.91)
    : clampNum(sunVec.dirY * angleStretch, 0.26, 0.94);

  const horizRaw = Math.hypot(sunVec.dirX, sunVec.dirZ) || 0.01;
  const targetHoriz = Math.sqrt(Math.max(0.05, 1 - effDirY * effDirY));
  const effDirX = (sunVec.dirX / horizRaw) * targetHoriz;
  const effDirZ = (sunVec.dirZ / horizRaw) * targetHoriz;

  // Low sun -> wider frustum so long tree & building shadows stay covered across viewport
  const lowAngleT = clampNum((0.82 - effDirY) / 0.61, 0, 1);
  const frustumHalf = (isSoftLong ? 17.8 : 17.2) + lowAngleT * (isSoftLong ? 6.2 : 3.6);
  const lightDist = 32 + lowAngleT * 8;

  return {
    effDirX,
    effDirY,
    effDirZ,
    frustumHalf,
    lightDist,
    farPlane: lightDist + frustumHalf * 2.6 + 16,
    bias: isSoftLong ? -0.00042 : -0.00055,
    normalBias: isSoftLong ? 0.022 : 0.03,
    radius: isSoftLong ? 2.8 : 1.25,
  };
}

export interface WeatherFogParams {
  fogColor: [number, number, number];
  skyColor: [number, number, number];
  fogDensity: number;
  sunAttenuation: number;
  ambientScale: number;
}

export function computeWeatherFogParams(
  sun: SunLightingState,
  weather: EffectiveWeatherVisuals,
  worldId: WorldId
): WeatherFogParams {
  const isDungeon = worldId === 'dungeon';
  const isW2 = worldId === 'world2';
  const w = weather.weights;

  // Base sky/fog horizon tint derived from solar/lunar time + biome
  let baseR = 26;
  let baseG = 36;
  let baseB = 58;
  if (isDungeon) {
    baseR = 11;
    baseG = 14;
    baseB = 28;
  } else if (isW2) {
    baseR = Math.round(22 + sun.directLightStrength * 44 + sun.warmth * 28);
    baseG = Math.round(12 + sun.directLightStrength * 20 + sun.warmth * 11);
    baseB = Math.round(20 + sun.directLightStrength * 14);
  } else {
    const dayR = 128 + sun.warmth * 88;
    const dayG = 158 + sun.warmth * 10;
    const dayB = 196 - sun.warmth * 64;
    baseR = Math.round(12 + (dayR - 12) * sun.directLightStrength + sun.moonStrength * 4);
    baseG = Math.round(18 + (dayG - 18) * sun.directLightStrength + sun.moonStrength * 7);
    baseB = Math.round(36 + (dayB - 36) * sun.directLightStrength + sun.moonStrength * 12);
  }

  // Attenuate weather overlay color by celestial light so midnight fog stays deep moonlit slate, never bright chalk grey
  const celestialScale = isDungeon
    ? 0.24
    : clampNum(0.16 + sun.directLightStrength * 0.84 + sun.moonStrength * 0.14, 0.16, 1.0);
  const fogInfluence = clampNum(
    w.drizzle * 0.38 + w.thunderstorm * 0.56 + w.fog * 0.68 + w.snow * 0.48 + w.breeze * 0.12,
    0,
    0.78
  );
  const [wr, wg, wb] = weather.overlayRgb;
  const litWr = wr * celestialScale * 0.94;
  const litWg = wg * celestialScale * 0.97;
  const litWb = Math.min(255, wb * clampNum(celestialScale * 1.06, 0.22, 1.04));

  const fogColor: [number, number, number] = [
    Math.round(baseR * (1 - fogInfluence) + litWr * fogInfluence),
    Math.round(baseG * (1 - fogInfluence) + litWg * fogInfluence),
    Math.round(baseB * (1 - fogInfluence) + litWb * fogInfluence),
  ];

  // Restrained FogExp2 keeps immediate combat & torchlight crisp while distant perimeter fades cleanly;
  // rich atmospheric depth in fog weather comes primarily from layered drifting 3D FBM mist banks.
  const baseDensity = isDungeon ? 0.0085 : 0.0014;
  const weatherDensity =
    weather.fogHaze * (isDungeon ? 0.0055 : 0.0072) +
    w.thunderstorm * 0.0038 +
    w.drizzle * 0.002 +
    w.fog * 0.0092;
  const fogDensity = clampNum(baseDensity + weatherDensity, 0.0012, 0.0215);

  const skyColor: [number, number, number] = [
    Math.round(fogColor[0] * 0.72),
    Math.round(fogColor[1] * 0.76),
    Math.round(fogColor[2] * 0.86),
  ];

  return {
    fogColor,
    skyColor,
    fogDensity,
    sunAttenuation: weather.sunAttenuation,
    ambientScale: clampNum(0.75 + (1 - weather.sunAttenuation) * 0.22, 0.7, 1.0),
  };
}
