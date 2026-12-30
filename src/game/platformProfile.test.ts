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
  const desktopUltra = resolvePlatformRenderLimits('desktop', {
    isSoftwareGl: false,
    viewportWidth: 1440,
    viewportHeight: 900,
    hardwareConcurrency: 8,
    userPreset: 'ultra',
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
    userPreset: 'high_mid',
  });
  const browserSwiftShader = resolvePlatformRenderLimits('browser', {
    isSoftwareGl: true,
    viewportWidth: 1440,
    viewportHeight: 900,
    hardwareConcurrency: 4,
    userPreset: 'ultra',
  });

  // Desktop gets higher caps than mobile APK
  assert.equal(desktopUltra.shadowMapMax, 2048);
  assert.equal(desktopUltra.chunkTilePx, 48);
  assert.equal(desktopUltra.actorTexScale, 2);
  assert.equal(desktopUltra.maxLocalLights, 8);
  assert.equal(desktopUltra.allowDof, true);

  // Mobile APK uses lighter terrain, tighter view radius, lower DPR cap, and no DOF
  assert.equal(mobileHigh.chunkTilePx, 32);
  assert.equal(mobileHigh.chunkViewRadius, 1);
  assert.equal(mobileHigh.dprCap, 1.25);
  assert.equal(mobileHigh.actorTexScale, 1);
  assert.equal(mobileHigh.allowDof, false);
  assert.ok(mobileHigh.particleCapScale < desktopUltra.particleCapScale);

  // Standard browser keeps sharp 1x cutouts and lighter 32px terrain chunks
  assert.equal(browserDefault.chunkTilePx, 32);
  assert.equal(browserDefault.actorTexScale, 1);
  assert.equal(browserDefault.maxLocalLights, 4);
  assert.equal(browserDefault.allowComposer, true);

  // Software GL safely drops composer, DOF, IBL, and caps DPR to 1.0
  assert.equal(browserSwiftShader.dprCap, 1.0);
  assert.equal(browserSwiftShader.allowComposer, false);
  assert.equal(browserSwiftShader.allowDof, false);
  assert.equal(browserSwiftShader.allowEnvIbl, false);
  assert.equal(browserSwiftShader.shadowMapMax, 512);
});

test('applyPlatformBudgetCaps respects user disabled settings and never enables off effects', () => {
  const lowBudget = getRenderQualityBudget(applyGraphicsPresetToSettings(DEFAULT_SETTINGS, 'low'));
  const desktopLimits = resolvePlatformRenderLimits('desktop', { isSoftwareGl: false, userPreset: 'low' });
  const cappedLow = applyPlatformBudgetCaps(lowBudget, desktopLimits);
  assert.equal(cappedLow.dynamicShadows, false);
  assert.equal(cappedLow.useWebGlPost, false);
  assert.equal(cappedLow.dofStrength, 0);

  const ultraBudget = getRenderQualityBudget(applyGraphicsPresetToSettings(DEFAULT_SETTINGS, 'ultra'));
  const mobileLimits = resolvePlatformRenderLimits('mobile_apk', { isSoftwareGl: false, userPreset: 'ultra' });
  const cappedMobile = applyPlatformBudgetCaps(ultraBudget, mobileLimits);
  assert.equal(cappedMobile.useWebGlPost, true);
  assert.equal(cappedMobile.dofStrength, 0);
  assert.ok(cappedMobile.particleScale < ultraBudget.particleScale);

  const swLimits = resolvePlatformRenderLimits('browser', { isSoftwareGl: true, userPreset: 'ultra' });
  const cappedSw = applyPlatformBudgetCaps(ultraBudget, swLimits);
  assert.equal(cappedSw.useWebGlPost, false);
  assert.equal(cappedSw.bloomStrength, 0);
  assert.equal(cappedSw.sunShaftStrength, 0);
  assert.equal(cappedSw.dofStrength, 0);
});

test('computeEffectiveDpr and quantizeAnimBucket produce stable bounded values', () => {
  const mobileLimits = resolvePlatformRenderLimits('mobile_apk', { isSoftwareGl: false });
  assert.equal(computeEffectiveDpr(3, mobileLimits), 1.25);
  assert.equal(computeEffectiveDpr(1, mobileLimits), 1);
  assert.equal(computeEffectiveDpr(Number.NaN, mobileLimits), 1);

  assert.equal(quantizeAnimBucket(0.05, 6), 0);
  assert.equal(quantizeAnimBucket(0.16, 6), 0);
  assert.equal(quantizeAnimBucket(0.17, 6), 1);
  assert.equal(quantizeAnimBucket(Number.NaN, 6), 0);
});
