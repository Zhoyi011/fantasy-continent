import type { BuiltInGraphicsPresetId, GraphicsPresetId, RenderQualityBudget } from './types';
import { detectRuntimePlatform, type RuntimePlatform } from '../services/platform';

export type PlatformProfileId = 'desktop' | 'mobile_apk' | 'browser';

export interface PlatformDetectionHints {
  runtimePlatform?: RuntimePlatform;
  isSoftwareGl?: boolean;
  viewportWidth?: number;
  viewportHeight?: number;
  hardwareConcurrency?: number;
  userPreset?: GraphicsPresetId;
  hasTouch?: boolean;
}

export interface PlatformRenderLimits {
  profileId: PlatformProfileId;
  label: string;
  dprCap: number;
  chunkTilePx: 32 | 48;
  chunkViewRadius: 1 | 2;
  maxCachedChunks: number;
  maxChunksBakedPerFrame: number;
  actorTexScale: 1 | 2;
  maxLocalLights: number;
  shadowMapMax: 512 | 1024 | 2048;
  bloomScale: number;
  allowComposer: boolean;
  allowDof: boolean;
  allowEnvIbl: boolean;
  treeSwayHz: number;
  particleCapScale: number;
  useMipmapsOnTerrain: boolean;
  terrainNormalSize: 256 | 512;
  hudIdleIntervalSec: number;
  hudActiveIntervalSec: number;
}

/**
 * Classifies the runtime into 3 tuning tiers while reusing `detectRuntimePlatform()`:
 * - `desktop`: Tauri native desktop shell (Windows / Linux / macOS)
 * - `mobile_apk`: Capacitor native Android shell or compact touch mobile viewport
 * - `browser`: Standard desktop/laptop Web browser & PWA
 */
export function detectPlatformProfileId(
  runtimePlatform: RuntimePlatform = detectRuntimePlatform(),
  hints?: Pick<PlatformDetectionHints, 'viewportWidth' | 'hasTouch'>
): PlatformProfileId {
  if (runtimePlatform === 'windows' || runtimePlatform === 'linux' || runtimePlatform === 'macos') {
    return 'desktop';
  }
  if (runtimePlatform === 'android') {
    return 'mobile_apk';
  }
  const vw = hints?.viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 1280);
  const hasTouch =
    hints?.hasTouch ??
    (typeof window !== 'undefined' &&
      ((window.matchMedia?.('(pointer: coarse)').matches ?? false) ||
        (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && vw <= 900)));
  if (hasTouch && vw <= 900) {
    return 'mobile_apk';
  }
  return 'browser';
}

export function resolvePlatformRenderLimits(
  profileId: PlatformProfileId,
  hints?: Omit<PlatformDetectionHints, 'runtimePlatform'>
): PlatformRenderLimits {
  const isSoftwareGl = Boolean(hints?.isSoftwareGl);
  const vw = hints?.viewportWidth ?? 1280;
  const vh = hints?.viewportHeight ?? 720;
  const area = vw * vh;
  const cores = hints?.hardwareConcurrency ?? 4;
  const preset: GraphicsPresetId = hints?.userPreset ?? 'high_mid';
  const isHighOrUltra = preset === 'high' || preset === 'ultra';
  const isUltra = preset === 'ultra';

  if (profileId === 'desktop') {
    // Tauri Windows / Linux / macOS native desktop client
    if (isSoftwareGl) {
      return {
        profileId,
        label: '桌面客户端（软渲染保护）',
        dprCap: 1.0,
        chunkTilePx: 32,
        chunkViewRadius: 1,
        maxCachedChunks: 18,
        maxChunksBakedPerFrame: 2,
        actorTexScale: 1,
        maxLocalLights: 4,
        shadowMapMax: 512,
        bloomScale: 0.35,
        allowComposer: false,
        allowDof: false,
        allowEnvIbl: false,
        treeSwayHz: 15,
        particleCapScale: 0.55,
        useMipmapsOnTerrain: false,
        terrainNormalSize: 256,
        hudIdleIntervalSec: 0.5,
        hudActiveIntervalSec: 0.2,
      };
    }

    return {
      profileId,
      label: '桌面客户端（Windows/Linux）',
      dprCap: isHighOrUltra && area <= 1_900_000 ? 1.5 : 1.25,
      chunkTilePx: isUltra && cores >= 6 ? 48 : 32,
      chunkViewRadius: 2,
      maxCachedChunks: 30,
      maxChunksBakedPerFrame: 2,
      actorTexScale: isUltra && cores >= 6 ? 2 : 1,
      maxLocalLights: isUltra ? 8 : 5,
      shadowMapMax: isUltra ? 2048 : 1024,
      bloomScale: 0.28,
      allowComposer: true,
      allowDof: isUltra,
      allowEnvIbl: true,
      treeSwayHz: 12,
      particleCapScale: 0.9,
      useMipmapsOnTerrain: true,
      terrainNormalSize: isUltra ? 512 : 256,
      hudIdleIntervalSec: 0.5,
      hudActiveIntervalSec: 0.2,
    };
  }

  if (profileId === 'mobile_apk') {
    // Capacitor Android APK / mobile WebView / compact touch device
    return {
      profileId,
      label: '移动客户端（APK/触控端）',
      dprCap: isSoftwareGl ? 1.0 : 1.25,
      chunkTilePx: 32,
      chunkViewRadius: 1,
      maxCachedChunks: 16,
      maxChunksBakedPerFrame: 1,
      actorTexScale: 1,
      maxLocalLights: isSoftwareGl ? 3 : 4,
      shadowMapMax: isSoftwareGl ? 512 : 1024,
      bloomScale: 0.25,
      allowComposer: !isSoftwareGl,
      allowDof: false,
      allowEnvIbl: !isSoftwareGl,
      treeSwayHz: 8,
      particleCapScale: isSoftwareGl ? 0.45 : 0.6,
      useMipmapsOnTerrain: false,
      terrainNormalSize: 256,
      hudIdleIntervalSec: 0.55,
      hudActiveIntervalSec: 0.22,
    };
  }

  // Standard Web browser & PWA
  if (isSoftwareGl) {
    return {
      profileId,
      label: '网页浏览器（软渲染保护）',
      dprCap: 1.0,
      chunkTilePx: 32,
      chunkViewRadius: 1,
      maxCachedChunks: 16,
      maxChunksBakedPerFrame: 2,
      actorTexScale: 1,
      maxLocalLights: 3,
      shadowMapMax: 512,
      bloomScale: 0.3,
      allowComposer: false,
      allowDof: false,
      allowEnvIbl: false,
      treeSwayHz: 12,
      particleCapScale: 0.5,
      useMipmapsOnTerrain: false,
      terrainNormalSize: 256,
      hudIdleIntervalSec: 0.55,
      hudActiveIntervalSec: 0.22,
    };
  }

  const tightViewport = area > 1_600_000 || cores <= 4;
  return {
    profileId,
    label: '网页浏览器',
    dprCap: tightViewport ? 1.25 : 1.5,
    chunkTilePx: 32,
    chunkViewRadius: tightViewport && !isUltra ? 1 : 2,
    maxCachedChunks: tightViewport ? 20 : 26,
    maxChunksBakedPerFrame: 1,
    actorTexScale: 1,
    maxLocalLights: isUltra ? 5 : 4,
    shadowMapMax: isUltra && cores >= 6 ? 2048 : 1024,
    bloomScale: 0.24,
    allowComposer: true,
    allowDof: isUltra,
    allowEnvIbl: true,
    treeSwayHz: 10,
    particleCapScale: 0.72,
    useMipmapsOnTerrain: false,
    terrainNormalSize: 256,
    hudIdleIntervalSec: 0.5,
    hudActiveIntervalSec: 0.2,
  };
}

/**
 * Applies hardware & platform guardrails without overriding user preset labels or turning on disabled effects.
 */
export function applyPlatformBudgetCaps(
  budget: RenderQualityBudget,
  limits: PlatformRenderLimits
): RenderQualityBudget {
  const particleCapScale = Math.max(0.25, Math.min(1.0, limits.particleCapScale));
  const heavyTier = budget.lightingQuality === 'high' || budget.lightingQuality === 'cinematic';
  // Only high/cinematic run the multi-pass EffectComposer; low/medium/enhanced use direct ACES rendering for crisp FPS
  const useComposer = budget.useWebGlPost && limits.allowComposer && heavyTier;
  const dofStrength = limits.allowDof && useComposer ? budget.dofStrength : 0;

  return {
    ...budget,
    particleScale: budget.particleScale * particleCapScale,
    ambientParticleCap: Math.max(
      budget.ambientParticleCap > 0 ? 8 : 0,
      Math.round(budget.ambientParticleCap * particleCapScale)
    ),
    weatherParticleScale: budget.weatherParticleScale * particleCapScale,
    useWebGlPost: useComposer,
    bloomStrength: useComposer ? budget.bloomStrength : 0,
    sunShaftStrength: useComposer ? budget.sunShaftStrength : 0,
    dofStrength,
    softShadows: budget.softShadows && limits.shadowMapMax >= 1024,
  };
}

/**
 * Quantizes continuous animation phases/angles into coarse integer buckets for cutout texture dirty-caching.
 */
export function quantizeAnimBucket(value: number, stepsPerUnit: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(stepsPerUnit) || stepsPerUnit <= 0) return 0;
  return Math.floor(value * stepsPerUnit);
}

/**
 * Computes effective DPR capped by platform profile and software-GL guardrail.
 */
export function computeEffectiveDpr(rawDpr: number, limits: PlatformRenderLimits): number {
  const safeRaw = Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1;
  return Math.max(1, Math.min(safeRaw, limits.dprCap));
}

export function getSuggestedPresetForPlatform(
  profileId: PlatformProfileId,
  isSoftwareGl: boolean
): BuiltInGraphicsPresetId {
  if (isSoftwareGl) return 'medium';
  if (profileId === 'mobile_apk') return 'medium';
  return 'high_mid';
}
