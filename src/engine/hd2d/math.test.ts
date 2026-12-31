import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyGraphicsPresetToSettings,
  computeEffectiveWeatherVisuals,
  computeSunLightingState,
  createWeatherSystemState,
  getRenderQualityBudget,
} from '../../game/graphics';
import { createDefaultAccountData } from '../../game/rules';
import {
  buildSpatialGrid,
  computeCutoutFoldVertex,
  computeHd2dCameraPose,
  computeShadowProjectionMetrics,
  computeSunWorldVector,
  computeWeatherFogParams,
  PX_PER_UNIT,
  raycastPoseToWorldPx,
  selectNearestFromGrid,
  selectNearestIndices,
  threeToWorldPx,
  worldPxToThree,
} from './math';
import {
  buildChunkWaterQuadData,
  buildChunkWaterSurfaceData,
  CHUNK_TILES,
  computeChunkFogSignature,
} from './ThreeTextures';
import { T_GRASS, T_SAND, T_WATER } from '../world';

test('worldPxToThree & threeToWorldPx round-trip accurately', () => {
  const v = worldPxToThree(1024, 2048, 64);
  assert.equal(v.x, 1024 / PX_PER_UNIT);
  assert.equal(v.y, 64 / PX_PER_UNIT);
  assert.equal(v.z, 2048 / PX_PER_UNIT);
  const back = threeToWorldPx(v.x, v.z);
  assert.equal(back.wx, 1024);
  assert.equal(back.wy, 2048);
});

test('computeHd2dCameraPose and raycastPoseToWorldPx align screen center with logical center on desktop & mobile', () => {
  const desktop = computeHd2dCameraPose(1920, 1440, 1440, 900);
  assert.ok(desktop.position.y > desktop.target.y);
  assert.ok(desktop.position.z > desktop.target.z);
  const centerDesktop = raycastPoseToWorldPx(720, 450, 1440, 900, desktop, desktop.target.y);
  assert.ok(Math.abs(centerDesktop.wx - 1920) < 0.5);
  assert.ok(Math.abs(centerDesktop.wy - 1440) < 0.5);

  const groundPick = raycastPoseToWorldPx(720, 450, 1440, 900, desktop, 0);
  assert.ok(Math.abs(groundPick.wx - 1920) < 0.5);
  assert.ok(groundPick.wy < 1440);

  const mobile = computeHd2dCameraPose(1920, 1440, 390, 844);
  assert.ok(mobile.distance >= desktop.distance * 0.9);
  const centerMobile = raycastPoseToWorldPx(195, 422, 390, 844, mobile, mobile.target.y);
  assert.ok(Math.abs(centerMobile.wx - 1920) < 0.5);
  assert.ok(Math.abs(centerMobile.wy - 1440) < 0.5);
});

test('computeSunWorldVector sweeps east-to-west with oblique dawn/dusk shadows and cool moonlight', () => {
  const dawn = computeSunWorldVector(computeSunLightingState(0.03, 'world1'), 'world1');
  const noon = computeSunWorldVector(computeSunLightingState(0.36, 'world1'), 'world1');
  const dusk = computeSunWorldVector(computeSunLightingState(0.68, 'world1'), 'world1');
  const night = computeSunWorldVector(computeSunLightingState(0.86, 'world1'), 'world1');
  const dungeon = computeSunWorldVector(computeSunLightingState(0.36, 'dungeon'), 'dungeon');

  assert.equal(dawn.isNight, false);
  assert.equal(noon.isNight, false);
  assert.equal(dusk.isNight, false);
  assert.equal(night.isNight, true);
  assert.equal(dungeon.isNight, true);

  // Dawn light comes from East (+X), Dusk settles in West (-X)
  assert.ok(dawn.dirX > 0.45);
  assert.ok(dusk.dirX < -0.45);
  // Noon rises significantly higher than dawn & dusk
  assert.ok(noon.elevationRad > dawn.elevationRad + 0.35);
  assert.ok(noon.elevationRad > dusk.elevationRad + 0.35);
  // Upright 2.5D billboards always get meaningful +Z front lighting
  assert.ok(dawn.dirZ > 0.25 && noon.dirZ > 0.25 && dusk.dirZ > 0.25);
});

test('computeShadowProjectionMetrics widens shadow frustum and lowers angle at dusk for long soft shadows', () => {
  const noon = computeSunWorldVector(computeSunLightingState(0.36, 'world1'), 'world1');
  const dusk = computeSunWorldVector(computeSunLightingState(0.68, 'world1'), 'world1');

  const noonSoft = computeShadowProjectionMetrics(noon, 'soft_long');
  const duskSoft = computeShadowProjectionMetrics(dusk, 'soft_long');
  const duskDir = computeShadowProjectionMetrics(dusk, 'directional');

  assert.ok(duskSoft.effDirY < noonSoft.effDirY - 0.35);
  assert.ok(duskSoft.frustumHalf > noonSoft.frustumHalf + 2.5);
  assert.ok(duskSoft.effDirY < duskDir.effDirY);
  assert.ok(duskSoft.radius > duskDir.radius);

  const night = computeSunWorldVector(computeSunLightingState(0.86, 'world1'), 'world1');
  const nightSoft = computeShadowProjectionMetrics(night, 'soft_long');
  assert.equal(night.isNight, true);
  assert.ok(nightSoft.effDirY >= 0.34 && nightSoft.effDirY <= 0.62);
  assert.ok(Math.hypot(nightSoft.effDirX, nightSoft.effDirZ) > nightSoft.effDirY);
});

test('getRenderQualityBudget enforces progressive post-processing across all 4 tiers', () => {
  const base = createDefaultAccountData().settings;
  const low = getRenderQualityBudget(applyGraphicsPresetToSettings(base, 'low'));
  const med = getRenderQualityBudget(applyGraphicsPresetToSettings(base, 'medium'));
  const high = getRenderQualityBudget(applyGraphicsPresetToSettings(base, 'high'));
  const extreme = getRenderQualityBudget(applyGraphicsPresetToSettings(base, 'extreme'));

  assert.equal(low.useWebGlPost, false);
  assert.equal(med.useWebGlPost, false);
  assert.equal(low.dynamicShadows, false);
  assert.equal(med.dynamicShadows, false);

  assert.equal(high.useWebGlPost, true);
  assert.ok(high.dofStrength > 0 && high.softShadows);
  assert.ok(high.bloomStrength > 0 && high.sunShaftStrength > 0);

  assert.equal(extreme.useWebGlPost, true);
  assert.ok(extreme.bloomStrength > high.bloomStrength);
  assert.ok(extreme.dofStrength > high.dofStrength);
  assert.ok(extreme.sunShaftStrength > high.sunShaftStrength);
  assert.ok(extreme.vignetteStrength > high.vignetteStrength);
  assert.ok(extreme.maxGrassTufts > high.maxGrassTufts);
});

test('computeWeatherFogParams couples weather weights and biome into FogExp2 density and sky color', () => {
  const sunDay = computeSunLightingState(0.35, 'world1');
  const clearVis = computeEffectiveWeatherVisuals(createWeatherSystemState('clear'), sunDay);
  const stormVis = computeEffectiveWeatherVisuals(createWeatherSystemState('thunderstorm'), sunDay);
  const fogVis = computeEffectiveWeatherVisuals(createWeatherSystemState('fog'), sunDay);

  const clearFog = computeWeatherFogParams(sunDay, clearVis, 'world1');
  const stormFog = computeWeatherFogParams(sunDay, stormVis, 'world1');
  const denseFog = computeWeatherFogParams(sunDay, fogVis, 'world1');
  const dungeonFog = computeWeatherFogParams(sunDay, clearVis, 'dungeon');

  assert.ok(stormFog.fogDensity > clearFog.fogDensity);
  assert.ok(denseFog.fogDensity > clearFog.fogDensity);
  assert.ok(dungeonFog.fogDensity > clearFog.fogDensity);
  assert.ok(stormFog.sunAttenuation < clearFog.sunAttenuation);

  // Nighttime fog must stay deep moonlit slate rather than blinding daytime grey chalk
  const sunNight = computeSunLightingState(0.86, 'world1');
  const nightFogVis = computeEffectiveWeatherVisuals(createWeatherSystemState('fog'), sunNight);
  const nightFog = computeWeatherFogParams(sunNight, nightFogVis, 'world1');
  const dayLuma = denseFog.fogColor[0] + denseFog.fogColor[1] + denseFog.fogColor[2];
  const nightLuma = nightFog.fogColor[0] + nightFog.fogColor[1] + nightFog.fogColor[2];
  assert.ok(nightLuma < dayLuma * 0.45);
  assert.ok(nightFog.fogColor[2] >= nightFog.fogColor[0]);
});

test('computeCutoutFoldVertex keeps downward weapons above ground and floor rings without clipping', () => {
  const foot = computeCutoutFoldVertex(0, -0.34);
  const head = computeCutoutFoldVertex(1.5, -0.34);
  const hiltCross = computeCutoutFoldVertex(-0.14, -0.34);
  const swordTip = computeCutoutFoldVertex(-1.05, -0.34);

  // Standing body tilts backward with positive height
  assert.ok(head.y > foot.y);
  assert.ok(head.z < 0);

  // Downward sword stays strictly above terrain (0), water (0.015), altarRing (0.042), and shield ring (0.06)
  assert.ok(foot.y >= 0.02);
  assert.ok(hiltCross.y >= 0.075 && hiltCross.z > 0);
  assert.ok(swordTip.y > hiltCross.y && swordTip.z > hiltCross.z);
});

test('selectNearestIndices always preserves closest trees over distant ones earlier in array order', () => {
  // Distant tree at index 0, close tree at index 2 inside radius
  const entries = [
    { x: 20, z: 0 },
    { x: 18, z: 0 },
    { x: 1.5, z: 0.5 },
    { x: 40, z: 0 }, // outside radius
    { x: 2.0, z: -1.0 },
  ];
  const out = selectNearestIndices(entries, 0, 0, 26 * 26, 2, []);
  assert.deepEqual(out, [2, 4]);
});

test('buildChunkWaterQuadData emits geometry strictly on T_WATER tiles and merges horizontal runs without spilling onto bridges or land', () => {
  const makeEmptyWorld = () => ({
    width: CHUNK_TILES * 2,
    height: CHUNK_TILES * 2,
    tiles: Array.from({ length: CHUNK_TILES * 2 }, () => new Uint8Array(CHUNK_TILES * 2).fill(T_GRASS)),
  });

  // Chunk with zero water tiles produces zero quads
  const dryWorld = makeEmptyWorld();
  const dryData = buildChunkWaterQuadData(dryWorld, 0, 0, CHUNK_TILES);
  assert.equal(dryData.quadCount, 0);
  assert.equal(dryData.positions.length, 0);
  assert.equal(dryData.indices.length, 0);

  // Single isolated water tile at (3, 5) in chunk (0, 0) surrounded by grass and a road tile
  const pondWorld = makeEmptyWorld();
  pondWorld.tiles[5][3] = T_WATER;
  pondWorld.tiles[5][4] = T_SAND;
  const pondData = buildChunkWaterQuadData(pondWorld, 0, 0, CHUNK_TILES);
  assert.equal(pondData.quadCount, 1);
  assert.equal(pondData.indices.length, 6);
  const half = CHUNK_TILES * 0.5;
  // NW vertex = (3 - half, 0, 5 - half), SE vertex = (4 - half, 0, 6 - half)
  assert.equal(pondData.positions[0], 3 - half);
  assert.equal(pondData.positions[1], 0);
  assert.equal(pondData.positions[2], 5 - half);
  assert.equal(pondData.positions[6], 4 - half);
  assert.equal(pondData.positions[8], 6 - half);
  // Upward normal (0, 1, 0)
  assert.equal(pondData.normals[1], 1);
  // UVs match rotated PlaneGeometry
  assert.equal(pondData.uvs[0], 3 / CHUNK_TILES);
  assert.equal(pondData.uvs[1], 1 - 5 / CHUNK_TILES);
  assert.equal(pondData.uvs[4], 4 / CHUNK_TILES);
  assert.equal(pondData.uvs[5], 1 - 6 / CHUNK_TILES);

  // Horizontal river split by a T_SAND bridge in chunk (1, 0)
  const riverWorld = makeEmptyWorld();
  const baseX = CHUNK_TILES;
  for (let lx = 2; lx <= 10; lx++) {
    riverWorld.tiles[7][baseX + lx] = lx === 6 ? T_SAND : T_WATER;
  }
  const riverData = buildChunkWaterQuadData(riverWorld, 1, 0, CHUNK_TILES);
  assert.equal(riverData.quadCount, 2); // [2..6) and [7..11), zero quad over bridge tile lx=6
  assert.equal(riverData.positions[0], 2 - half);
  assert.equal(riverData.positions[6], 6 - half);
  assert.equal(riverData.positions[12], 7 - half);
  assert.equal(riverData.positions[18], 11 - half);
});

test('buildChunkWaterSurfaceData stays strictly on T_WATER and computes smooth shore/shallow/deep attributes', () => {
  const w = CHUNK_TILES;
  const h = CHUNK_TILES;
  const tiles = Array.from({ length: h }, () => new Uint8Array(w).fill(T_GRASS));
  // 7x7 pond in the center so center tile corners are surrounded by water (deep)
  for (let y = 4; y <= 10; y++) {
    for (let x = 4; x <= 10; x++) {
      tiles[y][x] = T_WATER;
    }
  }
  const data = buildChunkWaterSurfaceData({ width: w, height: h, tiles }, 0, 0, CHUNK_TILES);
  assert.equal(data.quadCount, 49);
  assert.equal(data.shore.length, 49 * 4);

  // Corner tile (4, 4) NW touches grass -> shore === 1.0
  assert.equal(data.shore[0], 1.0);
  // Center tile (7, 7) is q = 3 * 7 + 3 = 24 -> all corners are deep water (shore === 0.0)
  const centerIdx = (3 * 7 + 3) * 4;
  assert.equal(data.shore[centerIdx + 0], 0.0);
  assert.equal(data.shore[centerIdx + 1], 0.0);
  assert.equal(data.shore[centerIdx + 2], 0.0);
  assert.equal(data.shore[centerIdx + 3], 0.0);
  // Inner ring tile (5, 5) NW corner (gx=5, gy=5) is inside water but 2-ring touches land -> shallow shelf (~0.44)
  const shelfIdx = (1 * 7 + 1) * 4;
  assert.ok(Math.abs(data.shore[shelfIdx + 0] - 0.44) < 1e-5);
});

test('computeChunkFogSignature ignores fog changes in neighboring chunks and detects local chunk updates', () => {
  const w = CHUNK_TILES * 2;
  const h = CHUNK_TILES * 2;
  const bmp = new Uint8Array(w * h);

  assert.equal(computeChunkFogSignature(null, w, h, 0, 0, CHUNK_TILES), -1);

  const sigBefore = computeChunkFogSignature(bmp, w, h, 0, 0, CHUNK_TILES);
  // Reveal tile inside neighboring chunk (1, 0)
  bmp[2 * w + (CHUNK_TILES + 3)] = 1;
  assert.equal(computeChunkFogSignature(bmp, w, h, 0, 0, CHUNK_TILES), sigBefore);

  // Reveal tile inside chunk (0, 0)
  bmp[4 * w + 5] = 1;
  assert.notEqual(computeChunkFogSignature(bmp, w, h, 0, 0, CHUNK_TILES), sigBefore);
});

test('selectNearestFromGrid matches brute-force selectNearestIndices across cell boundaries', () => {
  const entries = [
    { x: -18, z: -2 },
    { x: 15.8, z: 15.9 },
    { x: 16.2, z: 16.1 },
    { x: 0.5, z: 1.0 },
    { x: 35, z: 35 },
    { x: 14.0, z: 17.2 },
    { x: -1.5, z: 2.3 },
    { x: 40, z: -40 },
  ];
  const grid = buildSpatialGrid(entries, CHUNK_TILES);
  const centers: [number, number][] = [
    [0, 0],
    [16, 16],
    [-12, 4],
  ];
  for (const [cx, cz] of centers) {
    const brute = selectNearestIndices(entries, cx, cz, 22 * 22, 4, []);
    const fast = selectNearestFromGrid(entries, grid, cx, cz, 22 * 22, 4, []);
    assert.deepEqual(fast, brute);
  }
});

test('clear morning lighting preserves crisp visibility, cool-vs-warm separation, and restrained bloom/DOF/shafts', () => {
  const morningSun = computeSunLightingState(0.18, 'world1');
  const clearVis = computeEffectiveWeatherVisuals(createWeatherSystemState('clear'), morningSun);
  const clearFog = computeWeatherFogParams(morningSun, clearVis, 'world1');

  // Morning sun should be warmer than ambient sky fill (cool fill vs warm sun separation)
  assert.ok(morningSun.sunColorRgb[0] - morningSun.sunColorRgb[2] > 20);
  assert.ok(morningSun.ambientTintRgb[2] >= morningSun.ambientTintRgb[0]);

  // Clear morning must stay haze-free (low FogExp2 density & low fogHaze)
  assert.ok(clearVis.fogHaze <= 0.03);
  assert.ok(clearFog.fogDensity <= 0.002);

  // High & extreme presets keep restrained bloom, DOF, and sun-shaft budgets to prevent washout/blur
  const base = createDefaultAccountData().settings;
  const high = getRenderQualityBudget(applyGraphicsPresetToSettings(base, 'high'));
  const extreme = getRenderQualityBudget(applyGraphicsPresetToSettings(base, 'extreme'));
  assert.ok(high.bloomStrength <= 0.16 && extreme.bloomStrength <= 0.24);
  assert.ok(high.dofStrength <= 0.14 && extreme.dofStrength <= 0.28);
  assert.ok(high.sunShaftStrength <= 0.18 && extreme.sunShaftStrength <= 0.3);
});
