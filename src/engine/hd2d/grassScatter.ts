import { clamp, fbm, hash2, TAU, T_DIRT, T_GRASS, T_ROCK, T_SAND, T_TREE, T_WATER, type WorldData } from '../world';
import type { WorldId } from '../../game/types';

export const GRASS_MAX_VISIBLE_TUFTS = 1200;
export const FLOWER_MAX_VISIBLE_CLUSTERS = 360;
export const FOLIAGE_CULL_RADIUS_X = 16;
export const FOLIAGE_CULL_RADIUS_Z = 14;

export interface GrassScatterItem {
  x: number;
  z: number;
  rotY: number;
  scaleXZ: number;
  scaleY: number;
  phase: number;
  r: number;
  g: number;
  b: number;
}

export interface FlowerScatterItem {
  x: number;
  z: number;
  rotY: number;
  scale: number;
  phase: number;
  petalR: number;
  petalG: number;
  petalB: number;
  centerR: number;
  centerG: number;
  centerB: number;
  stemR: number;
  stemG: number;
  stemB: number;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

/**
 * Curated HD-2D wildflower petal palettes per world biome.
 * Bright enough to read as charming speckles under sunlight while avoiding harsh neon saturation.
 */
export const BIOME_FLOWER_PALETTES: Record<WorldId, readonly RgbColor[]> = {
  world1: [
    { r: 0.99, g: 0.97, b: 0.88 }, // 奶油雏菊
    { r: 0.99, g: 0.87, b: 0.32 }, // 阳光毛茛
    { r: 0.64, g: 0.82, b: 0.99 }, // 勿忘我浅蓝
    { r: 0.98, g: 0.77, b: 0.86 }, // 樱粉小野花
    { r: 0.85, g: 0.79, b: 0.99 }, // 淡紫薰衣草
  ],
  grand_city: [
    { r: 1.0, g: 0.98, b: 0.9 },   // 象牙玫瑰
    { r: 0.99, g: 0.84, b: 0.38 }, // 金盏郁金香
    { r: 0.98, g: 0.68, b: 0.82 }, // 蔷薇粉
    { r: 0.76, g: 0.72, b: 0.99 }, // 鸢尾浅紫
  ],
  world2: [
    { r: 0.98, g: 0.56, b: 0.24 }, // 余烬橙花
    { r: 0.94, g: 0.32, b: 0.38 }, // 绯红灰烬芽
    { r: 0.99, g: 0.74, b: 0.44 }, // 琥珀火花苞
  ],
  dungeon: [],
};

/**
 * Converts HSL (h: 0..360, s: 0..100, l: 0..100) to sRGB-like [0..1] channels.
 */
export function hslToRgb01(hDeg: number, sPct: number, lPct: number): RgbColor {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const s = clamp(sPct / 100, 0, 1);
  const l = clamp(lPct / 100, 0, 1);
  if (s === 0) return { r: l, g: l, b: l };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return {
    r: hue2rgb(h + 1 / 3),
    g: hue2rgb(h),
    b: hue2rgb(h - 1 / 3),
  };
}

/**
 * Computes harmonious grass albedo HSL for both baked terrain and 3D wild grass tufts,
 * eliminating seams between flat meadow tiles and 3D blades.
 */
export function sampleMeadowGrassHsl(
  worldId: WorldId,
  macro: number,
  micro: number
): { h: number; s: number; l: number } {
  const m = clamp(macro, 0, 1);
  const u = clamp(micro, 0, 1);
  if (worldId === 'world2') {
    return {
      h: 342 + m * 18,
      s: 26 + u * 12,
      l: 14.5 + m * 6.5 + u * 3.0,
    };
  }
  if (worldId === 'grand_city') {
    return {
      h: 108 + m * 16 - (u - 0.5) * 4,
      s: 40 + u * 12,
      l: 27 + m * 8.5 + u * 4.5,
    };
  }
  // Lush sunlit emerald/chartreuse meadow for Dawn Continent (`world1`)
  return {
    h: 94 + m * 22 + (u - 0.5) * 5,
    s: 36 + u * 14 + m * 4,
    l: 24.5 + m * 9.5 + u * 4.5,
  };
}

function sampleTile(world: Pick<WorldData, 'width' | 'height' | 'tiles'>, tx: number, ty: number): number {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) return T_ROCK;
  return world.tiles[ty][tx];
}

function isHardEdgeTile(t: number): boolean {
  return t === T_WATER || t === T_ROCK;
}

function isPathTile(t: number): boolean {
  return t === T_SAND || t === T_DIRT;
}

/**
 * Ensures scattered grass/flowers never poke through water banks, cliffs, or stone plaza edges.
 */
function clampOffsetWithinTile(
  world: Pick<WorldData, 'width' | 'height' | 'tiles'>,
  tx: number,
  ty: number,
  lx: number,
  ly: number,
  pathMargin: number,
  hardMargin: number
): { x: number; z: number } | null {
  const nUp = sampleTile(world, tx, ty - 1);
  const nDn = sampleTile(world, tx, ty + 1);
  const nLf = sampleTile(world, tx - 1, ty);
  const nRt = sampleTile(world, tx + 1, ty);

  const mTop = isHardEdgeTile(nUp) ? hardMargin : isPathTile(nUp) ? pathMargin : 0.04;
  const mBot = isHardEdgeTile(nDn) ? hardMargin : isPathTile(nDn) ? pathMargin : 0.04;
  const mLeft = isHardEdgeTile(nLf) ? hardMargin : isPathTile(nLf) ? pathMargin : 0.04;
  const mRight = isHardEdgeTile(nRt) ? hardMargin : isPathTile(nRt) ? pathMargin : 0.04;

  const ox = mLeft + lx * Math.max(0.05, 1 - mLeft - mRight);
  const oz = mTop + ly * Math.max(0.05, 1 - mTop - mBot);
  if (ox < mLeft - 0.001 || ox > 1 - mRight + 0.001) return null;
  if (oz < mTop - 0.001 || oz > 1 - mBot + 0.001) return null;
  return { x: tx + ox, z: ty + oz };
}

/**
 * Deterministically collects visible 3D wild grass tufts and flower clusters around `(centerX, centerZ)`
 * directly from world tiles with zero startup memory cost and instant world switching.
 */
export function collectVisibleFoliage(params: {
  world: Pick<WorldData, 'worldId' | 'width' | 'height' | 'seed' | 'tiles'>;
  centerX: number;
  centerZ: number;
  outGrass: GrassScatterItem[];
  outFlowers: FlowerScatterItem[];
  maxGrass?: number;
  maxFlowers?: number;
  radiusX?: number;
  radiusZ?: number;
  denseBoost?: boolean;
}): { grassCount: number; flowerCount: number } {
  const {
    world,
    centerX,
    centerZ,
    outGrass,
    outFlowers,
    maxGrass = 680,
    maxFlowers = 190,
    radiusX = FOLIAGE_CULL_RADIUS_X,
    radiusZ = FOLIAGE_CULL_RADIUS_Z,
    denseBoost = false,
  } = params;

  outGrass.length = 0;
  outFlowers.length = 0;

  if (world.worldId === 'dungeon') {
    return { grassCount: 0, flowerCount: 0 };
  }

  const isW2 = world.worldId === 'world2';
  const isCity = world.worldId === 'grand_city';
  const seed = world.seed | 0;
  const flowerPalette = BIOME_FLOWER_PALETTES[world.worldId];

  const tx0 = Math.max(0, Math.floor(centerX - radiusX));
  const tx1 = Math.min(world.width - 1, Math.ceil(centerX + radiusX));
  const tz0 = Math.max(0, Math.floor(centerZ - radiusZ));
  const tz1 = Math.min(world.height - 1, Math.ceil(centerZ + radiusZ));

  // Build tile coordinates sorted roughly nearest-first so dense meadows around the hero are never culled
  const candidates: Array<{ tx: number; ty: number; d2: number }> = [];
  for (let ty = tz0; ty <= tz1; ty++) {
    const row = world.tiles[ty];
    if (!row) continue;
    const dz = ty + 0.5 - centerZ;
    for (let tx = tx0; tx <= tx1; tx++) {
      const tile = row[tx];
      if (tile !== T_GRASS && tile !== T_TREE) continue;
      const dx = tx + 0.5 - centerX;
      candidates.push({ tx, ty, d2: dx * dx + dz * dz });
    }
  }
  candidates.sort((a, b) => a.d2 - b.d2);

  for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
    if (outGrass.length >= maxGrass && outFlowers.length >= maxFlowers) break;
    const { tx, ty } = candidates[cIdx];
    const tile = world.tiles[ty][tx];

    const macro = fbm(tx * 0.14, ty * 0.14, seed + 19);
    const micro = fbm(tx * 0.42, ty * 0.42, seed + 83);
    const edgeAdjPath =
      isPathTile(sampleTile(world, tx, ty - 1)) ||
      isPathTile(sampleTile(world, tx, ty + 1)) ||
      isPathTile(sampleTile(world, tx - 1, ty)) ||
      isPathTile(sampleTile(world, tx + 1, ty));

    // 1. 3D wild grass tufts (lush clusters in clearings & softening road borders)
    if (outGrass.length < maxGrass) {
      const baseCount = isW2 ? (tile === T_TREE ? 1 : 2) : denseBoost ? 4 : 3;
      const extraRoll = hash2(tx, ty, seed + 191);
      const count = extraRoll > (edgeAdjPath ? 0.24 : 0.44) ? baseCount + 1 : baseCount;
      for (let k = 0; k < count && outGrass.length < maxGrass; k++) {
        const lx = hash2(tx, ty, seed + 307 + k * 23);
        const ly = hash2(tx, ty, seed + 509 + k * 31);
        const pos = clampOffsetWithinTile(world, tx, ty, lx, ly, edgeAdjPath ? 0.11 : 0.14, 0.22);
        if (!pos) continue;

        const vH = hash2(tx, ty, seed + 701 + k * 17);
        const vW = hash2(tx, ty, seed + 827 + k * 13);
        const hsl = sampleMeadowGrassHsl(world.worldId, macro, micro);
        // Slightly brighter & warmer tips than ground soil so sunlit grass blades shimmer clearly
        const tint = hslToRgb01(
          hsl.h + (vH - 0.5) * 14,
          clamp(hsl.s + (isW2 ? 22 : 14), 0, 100),
          clamp(hsl.l + (isW2 ? 12 : 17) + (vW - 0.5) * 8, 12, 72)
        );

        const edgeShrink = edgeAdjPath ? 0.86 : 1.0;
        const treeBoost = tile === T_TREE ? 1.08 : 1.0;
        outGrass.push({
          x: pos.x,
          z: pos.z,
          rotY: vH * TAU,
          scaleXZ: (0.78 + vW * 0.54) * edgeShrink,
          scaleY: (0.72 + vH * 0.62) * edgeShrink * treeBoost,
          phase: (pos.x * 0.73 + pos.z * 0.51 + vH * TAU),
          r: tint.r,
          g: tint.g,
          b: tint.b,
        });
      }
    }

    // 2. 3D wildflower clusters (exclusively on open T_GRASS; denser in sunlit patches & along garden curbs)
    if (outFlowers.length < maxFlowers && tile === T_GRASS && flowerPalette.length > 0) {
      const fRoll = hash2(tx, ty, seed + 1237);
      const chance = isW2
        ? denseBoost
          ? 0.24
          : 0.18
        : isCity
        ? edgeAdjPath
          ? denseBoost
            ? 0.9
            : 0.8
          : denseBoost
          ? 0.68
          : 0.54
        : edgeAdjPath
        ? denseBoost
          ? 0.84
          : 0.72
        : denseBoost
        ? 0.6
        : 0.46;
      if (fRoll < chance) {
        const subCount = !isW2 && fRoll < chance * (denseBoost ? 0.58 : 0.42) ? 2 : 1;
        for (let k = 0; k < subCount && outFlowers.length < maxFlowers; k++) {
          const lx = hash2(tx, ty, seed + 1409 + k * 41);
          const ly = hash2(tx, ty, seed + 1607 + k * 53);
          const pos = clampOffsetWithinTile(world, tx, ty, lx, ly, 0.16, 0.28);
          if (!pos) continue;

          const pPick = hash2(tx, ty, seed + 1871 + k * 19);
          // Group neighboring flowers by macro patch so meadows form organic drifting color blooms
          const patchBias = Math.floor(clamp((macro * 0.75 + pPick * 0.45) % 1, 0, 0.999) * flowerPalette.length);
          const petal = flowerPalette[patchBias];
          const brightVar = 0.92 + hash2(tx, ty, seed + 2011 + k * 29) * 0.14;
          const sc = 0.8 + hash2(tx, ty, seed + 2203 + k * 37) * 0.45;
          const stemRgb = isW2
            ? { r: 0.36, g: 0.2, b: 0.16 }
            : isCity
            ? { r: 0.24, g: 0.56, b: 0.28 }
            : { r: 0.28, g: 0.58, b: 0.24 };

          outFlowers.push({
            x: pos.x,
            z: pos.z,
            rotY: pPick * TAU,
            scale: sc,
            phase: pos.x * 0.73 + pos.z * 0.51 + pPick * TAU,
            petalR: clamp(petal.r * brightVar, 0, 1),
            petalG: clamp(petal.g * brightVar, 0, 1),
            petalB: clamp(petal.b * brightVar, 0, 1),
            centerR: isW2 ? 1.0 : 0.98,
            centerG: isW2 ? 0.86 : 0.76,
            centerB: isW2 ? 0.36 : 0.18,
            stemR: stemRgb.r,
            stemG: stemRgb.g,
            stemB: stemRgb.b,
          });
        }
      }
    }
  }

  return { grassCount: outGrass.length, flowerCount: outFlowers.length };
}
