import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyGraphicsDetailChange,
  applyGraphicsPresetToSettings,
  clampFrameDt,
  computeEffectiveWeatherVisuals,
  computeSunLightingState,
  createWeatherSystemState,
  DEFAULT_GRAPHICS_PRESET,
  expDampFactor,
  FOLIAGE_DENSITY_BY_PRESET,
  FpsWindowTracker,
  getRenderQualityBudget,
  GRAPHICS_PRESET_CONFIGS,
  GRAPHICS_PRESET_META,
  migrateLegacyGraphicsPresetId,
  resolveGraphicsPresetFromDetails,
  resolvePortalWindowEnabled,
  stepWeatherSystem,
} from './graphics';
import {
  DAY_CYCLE_DURATION,
  DEFAULT_SETTINGS,
  getTimeOfDay,
  resolveWeatherForWorldAndTime,
  sanitizeGameSettings,
  WEATHER_DEFS,
} from './rules';
import {
  GRAPHICS_PREFS_STORAGE_KEY,
  loadGraphicsPrefs,
  mergeStoredGraphicsPrefsIntoSettings,
  sanitizeGraphicsPrefs,
  saveGraphicsPrefs,
} from '../services/graphicsPrefs';

test('clampFrameDt & expDampFactor guarantee frame-rate independent time stepping', () => {
  assert.equal(clampFrameDt(-0.2), 0);
  assert.equal(clampFrameDt(Number.NaN), 0);
  assert.equal(clampFrameDt(0.016), 0.016);
  assert.equal(clampFrameDt(0.45, 0.05), 0.05);

  // Frame-rate invariance check: 1 big step of 0.06s vs 4 small steps of 0.015s
  let single = 100;
  single += (0 - single) * expDampFactor(11, 0.06);

  let multi = 100;
  for (let i = 0; i < 4; i++) {
    multi += (0 - multi) * expDampFactor(11, 0.015);
  }
  assert.ok(Math.abs(single - multi) < 1e-9);
});

test('FpsWindowTracker computes real average FPS from frame timestamps and resets cleanly', () => {
  const tracker = new FpsWindowTracker(600);
  assert.equal(tracker.recordFrame(1000), null);
  assert.equal(tracker.recordFrame(1016.6667), null); // only 1 interval so far
  const s60 = tracker.recordFrame(1033.3334);
  assert.ok(s60 !== null);
  assert.equal(s60.fps, 60);
  assert.ok(Math.abs(s60.frameMs - 16.7) <= 0.1);

  // Switch cadence to ~30 FPS over >600ms so old 60fps frames age out of window
  let t = 1100;
  let lastSample = null;
  for (let i = 0; i < 24; i++) {
    lastSample = tracker.recordFrame(t);
    t += 33.3333;
  }
  assert.ok(lastSample !== null);
  assert.equal(lastSample.fps, 30);

  // Massive tab-switch gap (>250ms) resets sample window instead of producing 1 FPS garbage
  tracker.recordFrame(t + 5000);
  assert.equal(tracker.recordFrame(t + 5016.6667), null);

  tracker.reset();
  assert.equal(tracker.recordFrame(10000), null);
});

test('four graphics presets, legacy migration, foliage budgets, and custom detail resolution behave deterministically', () => {
  assert.equal(DEFAULT_GRAPHICS_PRESET, 'medium');
  assert.equal(DEFAULT_SETTINGS.graphicsPreset, 'medium');
  assert.equal(DEFAULT_SETTINGS.showFps, false);
  assert.equal(DEFAULT_SETTINGS.rayTracingEnabled, false);
  assert.deepEqual(
    GRAPHICS_PRESET_META.map((m) => m.id),
    ['low', 'medium', 'high', 'extreme']
  );
  assert.deepEqual(
    GRAPHICS_PRESET_META.map((m) => m.label),
    ['流畅', '标准', '超高', '极限']
  );

  // Ensure every built-in preset has a unique 4-tuple
  const tuples = new Set(
    GRAPHICS_PRESET_META.map((m) => {
      const cfg = GRAPHICS_PRESET_CONFIGS[m.id];
      return `${cfg.particleQuality}|${cfg.weatherQuality}|${cfg.shadowQuality}|${cfg.lightingQuality}`;
    })
  );
  assert.equal(tuples.size, 4);

  // Legacy preset ID migration
  assert.equal(migrateLegacyGraphicsPresetId('high_mid'), 'medium');
  assert.equal(migrateLegacyGraphicsPresetId('ultra'), 'high');
  assert.equal(migrateLegacyGraphicsPresetId('extreme'), 'extreme');
  assert.equal(migrateLegacyGraphicsPresetId('bogus'), null);

  const lowSettings = applyGraphicsPresetToSettings(DEFAULT_SETTINGS, 'low');
  const medSettings = applyGraphicsPresetToSettings(DEFAULT_SETTINGS, 'medium');
  const highSettings = applyGraphicsPresetToSettings(DEFAULT_SETTINGS, 'high');
  const extremeSettings = applyGraphicsPresetToSettings(DEFAULT_SETTINGS, 'extreme');

  const lowBudget = getRenderQualityBudget(lowSettings);
  const medBudget = getRenderQualityBudget(medSettings);
  const highBudget = getRenderQualityBudget(highSettings);
  const extremeBudget = getRenderQualityBudget(extremeSettings);

  assert.equal(lowBudget.dynamicShadows, false);
  assert.equal(lowBudget.useWebGlPost, false);
  assert.equal(lowBudget.volumetricSunbeams, 0);

  assert.equal(highBudget.dynamicShadows, true);
  assert.equal(highBudget.softShadows, true);
  assert.equal(highBudget.useWebGlPost, true);

  assert.equal(extremeBudget.dynamicShadows, true);
  assert.equal(extremeBudget.softShadows, true);
  assert.equal(extremeBudget.useWebGlPost, true);
  assert.equal(extremeBudget.volumetricSunbeams, 1);
  assert.ok(extremeBudget.bloomStrength > highBudget.bloomStrength);
  assert.ok(extremeBudget.maxGrassTufts > highBudget.maxGrassTufts);
  assert.ok(highBudget.maxGrassTufts > medBudget.maxGrassTufts);
  assert.ok(medBudget.maxGrassTufts > lowBudget.maxGrassTufts);
  assert.equal(extremeBudget.maxGrassTufts, FOLIAGE_DENSITY_BY_PRESET.extreme.maxGrassTufts);
  assert.equal(extremeBudget.maxFlowerClusters, FOLIAGE_DENSITY_BY_PRESET.extreme.maxFlowerClusters);

  // rayTracingEnabled stays independent when switching presets or editing sub-details
  const withRt = applyGraphicsPresetToSettings({ ...extremeSettings, rayTracingEnabled: true }, 'low');
  assert.equal(withRt.graphicsPreset, 'low');
  assert.equal(withRt.rayTracingEnabled, true);
  const customWithRt = applyGraphicsDetailChange(withRt, { shadowQuality: 'blob' });
  assert.equal(customWithRt.graphicsPreset, 'custom');
  assert.equal(customWithRt.rayTracingEnabled, true);

  // Altering a sub-setting switches preset to 'custom'
  const custom = applyGraphicsDetailChange(extremeSettings, { shadowQuality: 'off' });
  assert.equal(custom.graphicsPreset, 'custom');
  assert.equal(custom.shadowQuality, 'off');

  // Reverting sub-setting restores exact built-in preset id
  const reverted = applyGraphicsDetailChange(custom, { shadowQuality: 'soft_long' });
  assert.equal(reverted.graphicsPreset, 'extreme');
  assert.equal(resolveGraphicsPresetFromDetails(reverted), 'extreme');

  // Portal other-world window auto-gating: enabled ONLY on high (超高) and extreme (极限) by default
  assert.equal(resolvePortalWindowEnabled('auto', 'low', 'off'), false);
  assert.equal(resolvePortalWindowEnabled('auto', 'medium', 'basic'), false);
  assert.equal(resolvePortalWindowEnabled('auto', 'high', 'high'), true);
  assert.equal(resolvePortalWindowEnabled('auto', 'extreme', 'cinematic'), true);
  assert.equal(resolvePortalWindowEnabled('on', 'low', 'off'), true);
  assert.equal(resolvePortalWindowEnabled('off', 'extreme', 'cinematic'), false);

  assert.equal(lowBudget.portalWindowEnabled, false);
  assert.equal(medBudget.portalWindowEnabled, false);
  assert.equal(highBudget.portalWindowEnabled, true);
  assert.equal(extremeBudget.portalWindowEnabled, true);

  // portalWindowMode persists cleanly across preset & detail changes
  const forcedPortalOn = applyGraphicsPresetToSettings({ ...extremeSettings, portalWindowMode: 'on' }, 'low');
  assert.equal(forcedPortalOn.portalWindowMode, 'on');
  assert.equal(getRenderQualityBudget(forcedPortalOn).portalWindowEnabled, true);
  const forcedPortalOff = applyGraphicsDetailChange(
    { ...extremeSettings, portalWindowMode: 'off' },
    { shadowQuality: 'blob' }
  );
  assert.equal(forcedPortalOff.portalWindowMode, 'off');
  assert.equal(getRenderQualityBudget(forcedPortalOff).portalWindowEnabled, false);
});

test('graphics preferences sanitize, persist to localStorage, and merge safely', () => {
  const sanitized = sanitizeGameSettings({
    ...DEFAULT_SETTINGS,
    graphicsPreset: 'extreme',
    particleQuality: 'ultra',
    weatherQuality: 'ultra',
    shadowQuality: 'soft_long',
    lightingQuality: 'cinematic',
    showFps: true,
    rayTracingEnabled: true,
  });
  assert.equal(sanitized.graphicsPreset, 'extreme');
  assert.equal(sanitized.showFps, true);
  assert.equal(sanitized.rayTracingEnabled, true);

  // Legacy saved preset migrates safely
  const migrated = sanitizeGameSettings({
    graphicsPreset: 'high_mid' as never,
    particleQuality: 'medium',
    weatherQuality: 'medium',
    shadowQuality: 'blob',
    lightingQuality: 'basic',
  });
  assert.equal(migrated.graphicsPreset, 'medium');

  // Corrupted settings fall back cleanly
  const recovered = sanitizeGameSettings({
    graphicsPreset: 'bogus' as never,
    particleQuality: 'bogus' as never,
    showFps: 'yes' as never,
    rayTracingEnabled: 'yes' as never,
  });
  assert.equal(recovered.graphicsPreset, 'medium');
  assert.equal(recovered.showFps, false);
  assert.equal(recovered.rayTracingEnabled, false);

  const prefs = sanitizeGraphicsPrefs({
    graphicsPreset: 'custom',
    particleQuality: 'high',
    weatherQuality: 'low',
    shadowQuality: 'directional',
    lightingQuality: 'cinematic',
    showFps: true,
    rayTracingEnabled: true,
    portalWindowMode: 'on',
  });
  assert.equal(prefs.graphicsPreset, 'custom');
  assert.equal(prefs.showFps, true);
  assert.equal(prefs.rayTracingEnabled, true);
  assert.equal(prefs.portalWindowMode, 'on');

  // Exercise localStorage persistence + merge round-trip
  const store = new Map<string, string>();
  const origLs = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  try {
    saveGraphicsPrefs(prefs);
    assert.ok(store.has(GRAPHICS_PREFS_STORAGE_KEY));
    const loaded = loadGraphicsPrefs();
    assert.ok(loaded !== null);
    assert.equal(loaded.graphicsPreset, 'custom');
    assert.equal(loaded.weatherQuality, 'low');
    assert.equal(loaded.rayTracingEnabled, true);
    assert.equal(loaded.portalWindowMode, 'on');

    const merged = mergeStoredGraphicsPrefsIntoSettings(DEFAULT_SETTINGS);
    assert.equal(merged.graphicsPreset, 'custom');
    assert.equal(merged.weatherQuality, 'low');
    assert.equal(merged.lightingQuality, 'cinematic');
    assert.equal(merged.showFps, true);
    assert.equal(merged.rayTracingEnabled, true);
    assert.equal(merged.portalWindowMode, 'on');
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = origLs;
  }
});

test('solar lighting model tracks stage labels, east-west sweep, and golden-hour shadow elongation', () => {
  const dawn = computeSunLightingState(0.06, 'world1');
  const noon = computeSunLightingState(0.36, 'world1');
  const dusk = computeSunLightingState(0.64, 'world1');
  const night = computeSunLightingState(0.86, 'world1');

  assert.equal(dawn.stageLabel, '清晨');
  assert.equal(noon.stageLabel, '正午');
  assert.equal(dusk.stageLabel, '傍晚');
  assert.equal(night.stageLabel, '夜晚');

  // Noon elevation is highest and casts the shortest shadows
  assert.ok(noon.elevation > dawn.elevation);
  assert.ok(noon.elevation > dusk.elevation);
  assert.ok(noon.shadowLengthMult < dawn.shadowLengthMult);
  assert.ok(noon.shadowLengthMult < dusk.shadowLengthMult);

  // Dawn sun is on the east (right, shadow points left -X); dusk sun is on the west (left, shadow points right +X)
  assert.ok(dawn.sunScreenX > 0.6 && dawn.shadowDirX < 0);
  assert.ok(dusk.sunScreenX < 0.4 && dusk.shadowDirX > 0);
  assert.ok(dusk.warmth > noon.warmth);
  assert.ok(night.moonStrength > noon.moonStrength);

  const todNoon = getTimeOfDay((0.36 - 0.22) * DAY_CYCLE_DURATION);
  assert.equal(todNoon.stageLabel, '正午');

  // Verify full 24h cycle transitions smoothly with zero step jumps across 240 samples
  const N = 240;
  let prev = computeSunLightingState(0, 'world1');
  let prevTod = getTimeOfDay(((0 - 0.22 + 1) % 1) * DAY_CYCLE_DURATION, DAY_CYCLE_DURATION);
  for (let i = 1; i <= N; i++) {
    const p = (i % N) / N;
    const cur = computeSunLightingState(p, 'world1');
    const curTod = getTimeOfDay(((p - 0.22 + 1) % 1) * DAY_CYCLE_DURATION, DAY_CYCLE_DURATION);

    assert.ok(Math.abs(cur.directLightStrength - prev.directLightStrength) < 0.07, `directLight jump at p=${p}`);
    assert.ok(Math.abs(cur.moonStrength - prev.moonStrength) < 0.07, `moonStrength jump at p=${p}`);
    assert.ok(Math.abs(cur.shadowLengthMult - prev.shadowLengthMult) < 0.14, `shadowLength jump at p=${p}`);
    assert.ok(Math.abs(cur.shadowAlpha - prev.shadowAlpha) < 0.04, `shadowAlpha jump at p=${p}`);
    assert.ok(Math.abs(curTod.darkness - prevTod.darkness) < 0.06, `getTimeOfDay darkness jump at p=${p}`);
    for (let c = 0; c < 3; c++) {
      assert.ok(Math.abs(cur.sunColorRgb[c] - prev.sunColorRgb[c]) <= 18, `sunColor jump at p=${p}`);
      assert.ok(Math.abs(cur.ambientTintRgb[c] - prev.ambientTintRgb[c]) <= 22, `ambient jump at p=${p}`);
    }
    // Sun & moon must never both be bright at the same instant (seamless crossover through 0)
    assert.ok(cur.directLightStrength * cur.moonStrength === 0);
    prev = cur;
    prevTod = curTod;
  }

  // Night ambient is genuinely dark compared to daytime
  const nightAmbientLuma = night.ambientTintRgb[0] + night.ambientTintRgb[1] + night.ambientTintRgb[2];
  const noonAmbientLuma = noon.ambientTintRgb[0] + noon.ambientTintRgb[1] + noon.ambientTintRgb[2];
  assert.ok(nightAmbientLuma < noonAmbientLuma * 0.2);
});

test('weather system supports breeze, smooth transitions, and sun/shadow attenuation', () => {
  assert.ok(WEATHER_DEFS.breeze);
  assert.equal(WEATHER_DEFS.breeze.label, '微风落英');

  let state = createWeatherSystemState('clear');
  const clearVisuals = computeEffectiveWeatherVisuals(state);
  assert.equal(clearVisuals.weights.clear, 1);
  assert.equal(clearVisuals.sunAttenuation, 1);

  // Step halfway toward thunderstorm (11 x 0.25s = 2.75s of 5.5s transitionDuration)
  for (let i = 0; i < 11; i++) {
    state = stepWeatherSystem(state, 'thunderstorm', 0.25);
  }
  assert.equal(state.currentKind, 'clear');
  assert.equal(state.targetKind, 'thunderstorm');
  assert.ok(state.transitionProgress > 0.45 && state.transitionProgress < 0.55);

  const midVisuals = computeEffectiveWeatherVisuals(state);
  assert.ok(midVisuals.weights.clear > 0.4 && midVisuals.weights.thunderstorm > 0.4);
  assert.ok(midVisuals.sunAttenuation < 1 && midVisuals.sunAttenuation > 0.25);

  // Finish transition (another 16 x 0.25s = 4.0s)
  for (let i = 0; i < 16; i++) {
    state = stepWeatherSystem(state, 'thunderstorm', 0.25);
  }
  assert.equal(state.currentKind, 'thunderstorm');
  assert.equal(state.transitionProgress, 1);

  const stormVisuals = computeEffectiveWeatherVisuals(state);
  assert.ok(stormVisuals.sunAttenuation < 0.25);
  assert.ok(stormVisuals.fogHaze > clearVisuals.fogHaze);

  // Normal worlds ('world1', 'grand_city') should predominantly produce clear/breeze
  let dayClearOrBreeze = 0;
  for (let seed = 0; seed < 50; seed++) {
    const w = resolveWeatherForWorldAndTime('world1', 180, seed * 13);
    if (w.kind === 'clear' || w.kind === 'breeze') dayClearOrBreeze++;
  }
  assert.ok(dayClearOrBreeze >= 28, `expected >=28 clear/breeze in world1 daytime, got ${dayClearOrBreeze}`);

  let grandCityClearOrBreeze = 0;
  for (let epoch = 0; epoch < 10; epoch++) {
    for (let seed = 0; seed < 10; seed++) {
      const w = resolveWeatherForWorldAndTime('grand_city', epoch * 180, seed * 17);
      if (w.kind === 'clear' || w.kind === 'breeze') grandCityClearOrBreeze++;
    }
  }
  assert.ok(grandCityClearOrBreeze >= 52, `expected >=52% clear/breeze in grand_city, got ${grandCityClearOrBreeze}`);
});
