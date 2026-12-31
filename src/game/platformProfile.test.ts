import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPlatformBudgetCaps,
  computeEffectiveDpr,
  detectPlatformProfileId,
  quantizeAnimBucket,
  resolvePlatformRenderLimits,
} from './platformProfile';
import { applyGraphicsPresetToSettings, getRenderQualityBudget } from './graphics';
import { DEFAULT_SETTINGS } from './rules';

test('detectPlatformProfileId maps native shells and touch viewports accurately', () => {
  assert.equal(detectPlatformProfileId('windows'), 'desktop');
  assert.equal(detectPlatformProfileId('linux'), 'desktop');
  assert.equal(detectPlatformProfileId('macos'), 'desktop');
  assert.equal(detectPlatformProfileId('android'), 'mobile_apk');
  assert.equal(detectPlatformProfileId('web', { viewportWidth: 1440, hasTouch: false }), 'browser');
  assert.equal(detectPlatformProfileId('web', { viewportWidth: 390, hasTouch: true }), 'mobile_apk');
  assert.equal(detectPlatformProfileId('web', { viewportWidth: 1280, hasTouch: true }), 'browser');
});

test('resolvePlatformRenderLimits differentiates desktop, APK, browser, and software GL', () => {
  const desktopExtreme = resolvePlatformRenderLimits('desktop', {
    isSoftwareGl: false,
    viewportWidth: 1440,
    viewportHeight: 900,
    hardwareConcurrency: 8,
    userPreset: 'extreme',
  });
  const desktopLow = resolvePlatformRenderLimits('desktop', {
    isSoftwareGl: false,
    viewportWidth: 1440,
    viewportHeight: 900,
    hardwareConcurrency: 8,
    userPreset: 'low',
  });
  const mobileHigh = resolvePlatformRenderLimits('mobile_apk', {
    isSoftwareGl: false,
    viewportWidth: 390,
    viewportHeight: 844,
    hardwareConcurrency: 8,
    userPreset: 'high',
  });
  const browserDefault = resolvePlatformRenderLimits('browser', {
    isSoftwareGl: false,
    viewportWidth: 1440,
    viewportHeight: 900,
    hardwareConcurrency: 8,
    userPreset: 'medium',
  });
  const browserSwiftShader = resolvePlatformRenderLimits('browser', {
    isSoftwareGl: true,
    viewportWidth: 1440,
    viewportHeight: 900,
    hardwareConcurrency: 4,
    userPreset: 'extreme',
  });

  // Desktop extreme unlocks 2K shadows, 2.0 DPR, 48px chunks, 2x actor textures, 8 local lights
  assert.equal(desktopExtreme.dprCap, 2.0);
  assert.equal(desktopExtreme.shadowMapMax, 2048);
  assert.equal(desktopExtreme.rtShadowMapMax, 2048);
  assert.equal(desktopExtreme.chunkTilePx, 48);
  assert.equal(desktopExtreme.actorTexScale, 2);
  assert.equal(desktopExtreme.maxLocalLights, 8);
  assert.equal(desktopExtreme.allowDof, true);

  // Desktop low drops DPR, shadows, local lights & chunks aggressively
  assert.equal(desktopLow.dprCap, 1.0);
  assert.equal(desktopLow.shadowMapMax, 512);
  assert.equal(desktopLow.maxLocalLights, 2);

  // Mobile APK uses lighter terrain, tighter view radius, lower DPR cap, and no DOF
  assert.equal(mobileHigh.chunkTilePx, 32);
  assert.equal(mobileHigh.chunkViewRadius, 1);
  assert.equal(mobileHigh.dprCap, 1.25);
  assert.equal(mobileHigh.actorTexScale, 1);
  assert.equal(mobileHigh.allowDof, false);
  assert.ok(mobileHigh.particleCapScale < desktopExtreme.particleCapScale);

  // Standard browser medium keeps conservative caps
  assert.equal(browserDefault.dprCap, 1.15);
  assert.equal(browserDefault.chunkTilePx, 32);
  assert.equal(browserDefault.actorTexScale, 1);
  assert.equal(browserDefault.maxLocalLights, 3);
  assert.equal(browserDefault.allowComposer, true);

  // Software GL safely drops composer, DOF, IBL, and caps DPR/shadow maps to 1.0 / 512
  assert.equal(browserSwiftShader.dprCap, 1.0);
  assert.equal(browserSwiftShader.allowComposer, false);
  assert.equal(browserSwiftShader.allowDof, false);
  assert.equal(browserSwiftShader.allowEnvIbl, false);
  assert.equal(browserSwiftShader.shadowMapMax, 512);
  assert.equal(browserSwiftShader.rtShadowMapMax, 512);
});

test('applyPlatformBudgetCaps respects user disabled settings and enables composer cleanly for hardware RT', () => {
  const lowBudget = getRenderQualityBudget(applyGraphicsPresetToSettings(DEFAULT_SETTINGS, 'low'));
  const desktopLowLimits = resolvePlatformRenderLimits('desktop', { isSoftwareGl: false, userPreset: 'low' });
  const cappedLow = applyPlatformBudgetCaps(lowBudget, desktopLowLimits);
  assert.equal(cappedLow.dynamicShadows, false);
  assert.equal(cappedLow.useWebGlPost, false);
  assert.equal(cappedLow.dofStrength, 0);

  // Independent RT toggle enables composer on low preset when hardware GPU supports it, without turning on heavy bloom/dof
  const lowRtBudget = getRenderQualityBudget({
    ...applyGraphicsPresetToSettings(DEFAULT_SETTINGS, 'low'),
    rayTracingEnabled: true,
  });
  const cappedLowRt = applyPlatformBudgetCaps(lowRtBudget, desktopLowLimits);
  assert.equal(cappedLowRt.useWebGlPost, true);
  assert.equal(cappedLowRt.bloomStrength, 0);
  assert.equal(cappedLowRt.dofStrength, 0);

  const extremeBudget = getRenderQualityBudget(applyGraphicsPresetToSettings(DEFAULT_SETTINGS, 'extreme'));
  const mobileLimits = resolvePlatformRenderLimits('mobile_apk', { isSoftwareGl: false, userPreset: 'extreme' });
  const cappedMobile = applyPlatformBudgetCaps(extremeBudget, mobileLimits);
  assert.equal(cappedMobile.useWebGlPost, true);
  assert.equal(cappedMobile.dofStrength, 0);
  assert.ok(cappedMobile.particleScale < extremeBudget.particleScale);
  assert.ok(cappedMobile.maxGrassTufts < extremeBudget.maxGrassTufts);

  const swLimits = resolvePlatformRenderLimits('browser', { isSoftwareGl: true, userPreset: 'extreme' });
  const cappedSw = applyPlatformBudgetCaps(extremeBudget, swLimits);
  assert.equal(cappedSw.useWebGlPost, false);
  assert.equal(cappedSw.bloomStrength, 0);
  assert.equal(cappedSw.sunShaftStrength, 0);
  assert.equal(cappedSw.dofStrength, 0);
});

test('computeEffectiveDpr and quantizeAnimBucket produce stable bounded values', () => {
  const mobileDefault = resolvePlatformRenderLimits('mobile_apk', { isSoftwareGl: false });
  const mobileHigh = resolvePlatformRenderLimits('mobile_apk', { isSoftwareGl: false, userPreset: 'high' });
  const mobileExtreme = resolvePlatformRenderLimits('mobile_apk', { isSoftwareGl: false, userPreset: 'extreme' });
  assert.equal(computeEffectiveDpr(3, mobileDefault), 1.1);
  assert.equal(computeEffectiveDpr(3, mobileHigh), 1.25);
  assert.equal(computeEffectiveDpr(3, mobileExtreme), 1.35);
  assert.equal(computeEffectiveDpr(1, mobileDefault), 1);
  assert.equal(computeEffectiveDpr(Number.NaN, mobileDefault), 1);

  assert.equal(quantizeAnimBucket(0.05, 6), 0);
  assert.equal(quantizeAnimBucket(0.16, 6), 0);
  assert.equal(quantizeAnimBucket(0.17, 6), 1);
  assert.equal(quantizeAnimBucket(Number.NaN, 6), 0);
});
