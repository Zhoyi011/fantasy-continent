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
  rtShadowMapMax: 512 | 1024 | 2048;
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
  const preset: GraphicsPresetId = hints?.userPreset ?? 'medium';
  const isLow = preset === 'low';
  const isMedium = preset === 'medium';
  const isHigh = preset === 'high';
  const isExtreme = preset === 'extreme';

  if (profileId === 'desktop') {
    // Tauri Windows / Linux / macOS native desktop client
    if (isSoftwareGl) {
      return {
        profileId,
        label: '桌面客户端（软渲染保护）',
        dprCap: 1.0,
        chunkTilePx: 32,
        chunkViewRadius: 1,
        maxCachedChunks: isLow ? 14 : 18,
        maxChunksBakedPerFrame: 2,
        actorTexScale: 1,
        maxLocalLights: isLow ? 2 : 4,
        shadowMapMax: 512,
        rtShadowMapMax: 512,
        bloomScale: 0.3,
        allowComposer: false,
        allowDof: false,
        allowEnvIbl: false,
        treeSwayHz: 12,
        particleCapScale: 0.55,
        useMipmapsOnTerrain: false,
        terrainNormalSize: 256,
        hudIdleIntervalSec: 0.5,
        hudActiveIntervalSec: 0.2,
      };
    }

    const dprCap = isLow
      ? 1.0
      : isMedium
      ? 1.15
      : isHigh
      ? 1.5
      : area <= 2_600_000
      ? 2.0
      : 1.75;

    return {
      profileId,
      label: '桌面客户端（Windows/Linux）',
      dprCap,
      chunkTilePx: isExtreme && cores >= 6 ? 48 : 32,
      chunkViewRadius: isLow || isMedium ? 1 : 2,
      maxCachedChunks: isLow ? 14 : isMedium ? 18 : isHigh ? 26 : 34,
      maxChunksBakedPerFrame: isExtreme ? 3 : 2,
      actorTexScale: isExtreme && cores >= 6 ? 2 : 1,
      maxLocalLights: isLow ? 2 : isMedium ? 3 : isHigh ? 5 : 8,
      shadowMapMax: isLow ? 512 : isMedium ? 512 : isHigh ? 1024 : 2048,
      rtShadowMapMax: 2048,
      bloomScale: isExtreme ? 0.32 : 0.26,
      allowComposer: true,
      allowDof: isHigh || isExtreme,
      allowEnvIbl: true,
      treeSwayHz: isExtreme ? 24 : isHigh ? 16 : 10,
      particleCapScale: isLow ? 0.65 : isMedium ? 0.8 : isHigh ? 0.92 : 1.0,
      useMipmapsOnTerrain: isHigh || isExtreme,
      terrainNormalSize: isExtreme ? 512 : 256,
      hudIdleIntervalSec: 0.5,
      hudActiveIntervalSec: 0.2,
    };
  }

  if (profileId === 'mobile_apk') {
    // Capacitor Android APK / mobile WebView / compact touch device
    return {
      profileId,
      label: '移动客户端（APK/触控端）',
      dprCap: isSoftwareGl ? 1.0 : isLow ? 1.0 : isMedium ? 1.1 : isExtreme ? 1.35 : 1.25,
      chunkTilePx: 32,
      chunkViewRadius: 1,
      maxCachedChunks: isLow ? 12 : isMedium ? 14 : 18,
      maxChunksBakedPerFrame: 1,
      actorTexScale: 1,
      maxLocalLights: isSoftwareGl || isLow ? 2 : isMedium ? 3 : isExtreme ? 5 : 4,
      shadowMapMax: isSoftwareGl || isLow || isMedium ? 512 : 1024,
      rtShadowMapMax: isSoftwareGl ? 512 : 1024,
      bloomScale: 0.24,
      allowComposer: !isSoftwareGl,
      allowDof: false,
      allowEnvIbl: !isSoftwareGl,
      treeSwayHz: 8,
      particleCapScale: isSoftwareGl ? 0.45 : isLow ? 0.45 : 0.6,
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
      maxCachedChunks: isLow ? 12 : 16,
      maxChunksBakedPerFrame: 2,
      actorTexScale: 1,
      maxLocalLights: isLow ? 2 : 3,
      shadowMapMax: 512,
      rtShadowMapMax: 512,
      bloomScale: 0.26,
      allowComposer: false,
      allowDof: false,
      allowEnvIbl: false,
      treeSwayHz: 10,
      particleCapScale: 0.5,
      useMipmapsOnTerrain: false,
      terrainNormalSize: 256,
      hudIdleIntervalSec: 0.55,
      hudActiveIntervalSec: 0.22,
    };
  }

  const tightViewport = area > 1_600_000 || cores <= 4;
  const browserDpr = isLow
    ? 1.0
    : isMedium
    ? 1.15
    : isHigh
    ? tightViewport
      ? 1.25
      : 1.5
    : tightViewport
    ? 1.5
    : 1.75;

  return {
    profileId,
    label: '网页浏览器',
    dprCap: browserDpr,
    chunkTilePx: 32,
    chunkViewRadius: isLow || isMedium || (tightViewport && !isExtreme) ? 1 : 2,
    maxCachedChunks: isLow ? 14 : isMedium ? 18 : tightViewport ? 22 : isExtreme ? 30 : 24,
    maxChunksBakedPerFrame: isExtreme ? 2 : 1,
    actorTexScale: 1,
    maxLocalLights: isLow ? 2 : isMedium ? 3 : isExtreme ? 6 : 4,
    shadowMapMax: isLow || isMedium ? 512 : isHigh ? 1024 : cores >= 6 ? 2048 : 1024,
    rtShadowMapMax: cores >= 6 ? 2048 : 1024,
    bloomScale: isExtreme ? 0.3 : 0.24,
    allowComposer: true,
    allowDof: isHigh || isExtreme,
    allowEnvIbl: true,
    treeSwayHz: isExtreme ? 20 : isHigh ? 12 : 8,
    particleCapScale: isLow ? 0.55 : isMedium ? 0.68 : isExtreme ? 0.92 : 0.78,
    useMipmapsOnTerrain: isExtreme,
    terrainNormalSize: isExtreme && cores >= 6 ? 512 : 256,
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
  // High/cinematic run the multi-pass EffectComposer; enabling Ray Tracing on a hardware GPU also allows composer for the lazy RT enhancement pass
  const wantRtComposer = budget.rayTracingEnabled && limits.allowComposer;
  const useComposer = (budget.useWebGlPost && heavyTier && limits.allowComposer) || wantRtComposer;
  const dofStrength = limits.allowDof && useComposer && heavyTier ? budget.dofStrength : 0;
  const activeShadowMax = budget.rayTracingEnabled ? limits.rtShadowMapMax : limits.shadowMapMax;

  // Keep foliage capped gently on mobile/software GL while preserving full extreme lushness on desktop/browsers
  const foliageScale = limits.profileId === 'mobile_apk' ? 0.62 : 1.0;

  return {
    ...budget,
    particleScale: budget.particleScale * particleCapScale,
    ambientParticleCap: Math.max(
      budget.ambientParticleCap > 0 ? 6 : 0,
      Math.round(budget.ambientParticleCap * particleCapScale)
    ),
    weatherParticleScale: budget.weatherParticleScale * particleCapScale,
    useWebGlPost: useComposer,
    bloomStrength: useComposer && heavyTier ? budget.bloomStrength : 0,
    sunShaftStrength: useComposer && heavyTier ? budget.sunShaftStrength : 0,
    dofStrength,
    softShadows: budget.softShadows && activeShadowMax >= 1024,
    maxGrassTufts: Math.max(80, Math.round(budget.maxGrassTufts * foliageScale)),
    maxFlowerClusters: Math.max(18, Math.round(budget.maxFlowerClusters * foliageScale)),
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
  if (isSoftwareGl) return 'low';
  if (profileId === 'mobile_apk') return 'medium';
  return 'medium';
}
