import assert from 'node:assert/strict';
import test from 'node:test';
import {
  collectPortalPreloadChunkCoords,
  computePortalCameraPose,
  computePortalRenderBudget,
  getWorldSunBrightnessScale,
  resolvePortalTargetAtmosphere,
  shouldRenderPortalTargetFrame,
} from './portalProjectionLogic';

test('getWorldSunBrightnessScale gives distinct solar intensity per realm', () => {
  const city = getWorldSunBrightnessScale('grand_city');
  const dawn = getWorldSunBrightnessScale('world1');
  const abyss = getWorldSunBrightnessScale('world2');
  const dungeon = getWorldSunBrightnessScale('dungeon');

  assert.ok(city >= dawn);
  assert.ok(dawn > abyss);
  assert.ok(abyss > dungeon);
});

test('resolvePortalTargetAtmosphere computes independent weather & brightness per world', () => {
  const cityAtmo = resolvePortalTargetAtmosphere({
    targetWorldId: 'grand_city',
    cycleProgress: 0.36,
    gameTime: 220,
    weatherSeedOffset: 7,
    forcedWeatherKind: 'clear',
  });
  const abyssAtmo = resolvePortalTargetAtmosphere({
    targetWorldId: 'world2',
    cycleProgress: 0.36,
    gameTime: 220,
    weatherSeedOffset: 7,
    forcedWeatherKind: 'thunderstorm',
  });

  assert.equal(cityAtmo.weatherInfo.kind, 'clear');
  assert.equal(abyssAtmo.weatherInfo.kind, 'thunderstorm');
  assert.ok(cityAtmo.effectiveSunIntensityScale > abyssAtmo.effectiveSunIntensityScale * 2);
  assert.ok(abyssAtmo.fogParams.fogDensity > cityAtmo.fogParams.fogDensity);

  // Also test deterministic weather selection without override
  const naturalDungeon = resolvePortalTargetAtmosphere({
    targetWorldId: 'dungeon',
    cycleProgress: 0.36,
    gameTime: 220,
    weatherSeedOffset: 3,
  });
  assert.notEqual(naturalDungeon.weatherInfo.kind, 'clear');
  assert.ok(naturalDungeon.effectiveSunIntensityScale < cityAtmo.effectiveSunIntensityScale);
});

test('collectPortalPreloadChunkCoords selects nearest spawn chunks first within bounds', () => {
  const coords = collectPortalPreloadChunkCoords({
    spawnX: 105 * 32 + 16,
    spawnY: 110 * 32 + 16,
    worldWidth: 210,
    worldHeight: 210,
    radius: 1,
    limit: 9,
  });

  assert.equal(coords.length, 9);
  assert.equal(coords[0].cx, 6);
  assert.equal(coords[0].cy, 6);
  assert.equal(coords[0].dist2, 0);
  for (let i = 1; i < coords.length; i++) {
    assert.ok(coords[i].dist2 >= coords[i - 1].dist2);
  }

  // Edge world (dungeon 54x54 -> chunks 0..3) stays strictly within bounds
  const edge = collectPortalPreloadChunkCoords({
    spawnX: 27 * 32,
    spawnY: 53 * 32,
    worldWidth: 54,
    worldHeight: 54,
    radius: 1,
    limit: 9,
  });
  assert.ok(edge.length > 0 && edge.length <= 6);
  for (const c of edge) {
    assert.ok(c.cx >= 0 && c.cx <= 3);
    assert.ok(c.cy >= 0 && c.cy <= 3);
  }
});

test('computePortalCameraPose applies 3D perspective parallax from viewer offset', () => {
  const centerPose = computePortalCameraPose({
    targetWorldId: 'grand_city',
    spawnX: 105 * 32,
    spawnY: 110 * 32,
    viewerDeltaX: 0,
    viewerDeltaY: 0,
    gameTime: 0,
  });
  const rightPose = computePortalCameraPose({
    targetWorldId: 'grand_city',
    spawnX: 105 * 32,
    spawnY: 110 * 32,
    viewerDeltaX: 1.2,
    viewerDeltaY: 0.4,
    gameTime: 0,
  });

  assert.ok(rightPose.posX > centerPose.posX);
  assert.ok(rightPose.lookX < centerPose.lookX);
  assert.ok(rightPose.posZ > rightPose.lookZ);
});

test('computePortalRenderBudget & shouldRenderPortalTargetFrame respect allocation and culling rules', () => {
  const offBudget = computePortalRenderBudget({
    portalWindowEnabled: false,
    preset: 'extreme',
    isSoftwareGl: false,
  });
  assert.equal(offBudget.allocated, false);
  assert.equal(offBudget.width, 0);

  const extremeBudget = computePortalRenderBudget({
    portalWindowEnabled: true,
    preset: 'extreme',
    isSoftwareGl: false,
  });
  const highBudget = computePortalRenderBudget({
    portalWindowEnabled: true,
    preset: 'high',
    isSoftwareGl: false,
  });
  assert.equal(extremeBudget.allocated, true);
  assert.ok(extremeBudget.width > highBudget.width);
  assert.ok(extremeBudget.refreshStrideFrames <= highBudget.refreshStrideFrames);

  assert.equal(
    shouldRenderPortalTargetFrame({
      portalWindowEnabled: true,
      hasTargetWorld: true,
      distToCameraSq: 30 * 30,
      frameCounter: 4,
      strideFrames: 2,
      forceDirty: true,
      parallaxDeltaSq: 1,
    }),
    false
  );

  assert.equal(
    shouldRenderPortalTargetFrame({
      portalWindowEnabled: true,
      hasTargetWorld: true,
      distToCameraSq: 8 * 8,
      frameCounter: 3,
      strideFrames: 2,
      forceDirty: false,
      parallaxDeltaSq: 0.01,
    }),
    true
  );
});
