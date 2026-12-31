import * as THREE from 'three';
import type {
  EffectiveWeatherVisuals,
  GraphicsPresetId,
  RenderQualityBudget,
  SunLightingState,
  WeatherKind,
  WorldId,
} from '../../game/types';
import {
  applyPlatformBudgetCaps,
  computeEffectiveDpr,
  detectPlatformProfileId,
  resolvePlatformRenderLimits,
  type PlatformProfileId,
  type PlatformRenderLimits,
} from '../../game/platformProfile';
import type {
  AfterimageEntity,
  BossEntity,
  DropEntity,
  MobEntity,
  ParticleEntity,
  PlayerEntity,
  ProjectileEntity,
  RemotePlayerEntity,
  VfxLightFlash,
  WarningEntity,
} from '../entities';
import { clamp, type TileSpriteAtlas, type WorldData } from '../world';
import { clampNum, computeHd2dCameraPose, PX_PER_UNIT, threeToWorldPx } from './math';
import { ThreeActors } from './ThreeActors';
import { ThreeLighting } from './ThreeLighting';
import { ThreePost } from './ThreePost';
import { ProceduralTextureBank } from './ThreeTextures';
import { ThreeVfx } from './ThreeVfx';
import { ThreeWeather } from './ThreeWeather';
import { ThreeWorld } from './ThreeWorld';
import {
  probeRayTracingSupport,
  resolveActiveRayTracingMode,
  type RayTracingMode,
  type RayTracingSupportInfo,
} from './rayTracing';

export interface ThreeStageDiagnostics {
  ready: boolean;
  isSoftwareGl: boolean;
  rendererLabel: string;
  platformProfile: PlatformProfileId;
  platformLabel: string;
  effectiveDpr: number;
  maxLocalLights: number;
  chunkTilePx: number;
  chunkViewRadius: number;
  actorTexScale: number;
  bloomScale: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  composerEnabled: boolean;
  bloomActive: boolean;
  sunShaftsActive: boolean;
  dofActive: boolean;
  cinemaGradeActive: boolean;
  postFallback: boolean;
  shadowMapEnabled: boolean;
  shadowMapResolution: number;
  shadowMapType: number;
  fogDensity: number;
  sunDirection: [number, number, number];
  grassCount: number;
  flowerCount: number;
  grassCapacity: number;
  flowerCapacity: number;
  rayTracingEnabled: boolean;
  rayTracingMode: RayTracingMode;
  rayTracingSupport: RayTracingSupportInfo;
  bounceLightActive: boolean;
  rtPassAllocated: boolean;
  rtPassActive: boolean;
  portalWindowEnabled: boolean;
  portalPreviewWorld: WorldId | null;
  portalRtAllocated: boolean;
  portalRtActive: boolean;
  portalPreloadedWorld: WorldId | null;
  portalPrebakedChunks: number;
  portalChunkHandoffCount: number;
  portalTargetWeather: WeatherKind | null;
  portalTargetSunStrength: number | null;
}

export class ThreeStage {
  private readonly mountEl: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly textures: ProceduralTextureBank;
  private readonly lighting: ThreeLighting;
  private readonly world3d: ThreeWorld;
  private readonly actors: ThreeActors;
  private readonly weather3d: ThreeWeather;
  private readonly vfx: ThreeVfx;
  private readonly post: ThreePost;

  private readonly isSoftwareGl: boolean;
  private readonly rendererLabel: string;
  private readonly rayTracingSupport: RayTracingSupportInfo;
  private lastRayTracingEnabled = false;
  private lastRayTracingMode: RayTracingMode = 'off';
  private readonly platformProfileId: PlatformProfileId;
  private platformLimits: PlatformRenderLimits;
  private effectiveDpr = 1;

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcVec = new THREE.Vector2();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hitVec = new THREE.Vector3();
  private readonly projVec = new THREE.Vector3();

  private vw = 900;
  private vh = 600;
  private dpr = 1;
  private contextLost = false;
  private disposed = false;

  private lastCenterWx = 0;
  private lastCenterWy = 0;
  private lastCameraFov = 38;
  private lastShadowKey = '';
  private shadowFrameCounter = 0;

  private readonly onContextLostBound = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };
  private readonly onContextRestoredBound = () => {
    this.contextLost = false;
  };

  private constructor(
    mountEl: HTMLElement,
    vw: number,
    vh: number,
    dpr: number,
    userPreset: GraphicsPresetId = 'medium'
  ) {
    this.mountEl = mountEl;
    this.vw = Math.max(1, vw);
    this.vh = Math.max(1, vh);
    this.dpr = clampNum(dpr, 1, 2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });

    const gl = this.renderer.getContext();
    let label = '';
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const raw = dbg
        ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '')
        : String(gl.getParameter(gl.RENDERER) ?? '');
      label = raw;
    } catch {
      label = '';
    }
    this.rendererLabel = label;
    this.isSoftwareGl = /swiftshader|llvmpipe|software|mesa offscreen/i.test(label);
    this.rayTracingSupport = probeRayTracingSupport(gl, label, this.isSoftwareGl);

    this.platformProfileId = detectPlatformProfileId(undefined, { viewportWidth: this.vw });
    this.platformLimits = resolvePlatformRenderLimits(this.platformProfileId, {
      isSoftwareGl: this.isSoftwareGl,
      viewportWidth: this.vw,
      viewportHeight: this.vh,
      hardwareConcurrency: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4,
      userPreset,
    });

    const effDpr = computeEffectiveDpr(this.dpr, this.platformLimits);
    this.effectiveDpr = effDpr;
    this.renderer.setPixelRatio(effDpr);
    this.renderer.setSize(this.vw, this.vh, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.shadowMap.type = this.isSoftwareGl
      ? THREE.PCFShadowMap
      : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const canvas = this.renderer.domElement;
    canvas.dataset.testid = 'three-webgl-canvas';
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.pointerEvents = 'none';
    canvas.addEventListener('webglcontextlost', this.onContextLostBound);
    canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    mountEl.replaceChildren(canvas);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, this.vw / this.vh, 0.5, 180);

    this.textures = new ProceduralTextureBank({
      terrainNormalSize: this.platformLimits.terrainNormalSize,
    });
    this.lighting = new ThreeLighting(this.scene, this.renderer, this.textures, {
      isSoftwareGl: this.isSoftwareGl,
      allowEnvIbl: this.platformLimits.allowEnvIbl,
      shadowMapMax: this.platformLimits.shadowMapMax,
    });
    this.world3d = new ThreeWorld(this.scene, this.textures);
    this.actors = new ThreeActors(this.scene, this.textures, {
      actorTexScale: this.platformLimits.actorTexScale,
    });
    this.weather3d = new ThreeWeather(this.scene, this.textures);
    this.vfx = new ThreeVfx(this.scene, this.textures);
    this.post = new ThreePost(
      this.renderer,
      this.scene,
      this.camera,
      this.vw,
      this.vh,
      effDpr,
      this.isSoftwareGl,
      {
        allowComposer: this.platformLimits.allowComposer,
        bloomScale: this.platformLimits.bloomScale,
      }
    );
  }

  public static create(
    mountEl: HTMLElement,
    vw: number,
    vh: number,
    dpr: number,
    userPreset: GraphicsPresetId = 'medium'
  ): ThreeStage | null {
    try {
      return new ThreeStage(mountEl, vw, vh, dpr, userPreset);
    } catch {
      return null;
    }
  }

  public isReady(): boolean {
    return !this.disposed && !this.contextLost;
  }

  public getRayTracingSupport(): RayTracingSupportInfo {
    return this.rayTracingSupport;
  }

  public resize(
    vw: number,
    vh: number,
    dpr: number,
    userPreset: GraphicsPresetId = 'medium'
  ): void {
    if (this.disposed) return;
    this.vw = Math.max(1, vw);
    this.vh = Math.max(1, vh);
    this.dpr = clampNum(dpr, 1, 2);
    this.platformLimits = resolvePlatformRenderLimits(this.platformProfileId, {
      isSoftwareGl: this.isSoftwareGl,
      viewportWidth: this.vw,
      viewportHeight: this.vh,
      hardwareConcurrency: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4,
      userPreset,
    });
    const effDpr = computeEffectiveDpr(this.dpr, this.platformLimits);
    this.effectiveDpr = effDpr;
    this.renderer.setPixelRatio(effDpr);
    this.renderer.setSize(this.vw, this.vh, false);
    this.camera.aspect = this.vw / this.vh;
    this.camera.updateProjectionMatrix();
    this.post.resize(this.vw, this.vh, effDpr);
  }

  public screenToWorldPx(sx: number, sy: number): { wx: number; wy: number } {
    this.ndcVec.set((sx / this.vw) * 2 - 1, 1 - (sy / this.vh) * 2);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, this.hitVec);
    if (!hit) {
      return { wx: this.lastCenterWx, wy: this.lastCenterWy };
    }
    return threeToWorldPx(hit.x, hit.z);
  }

  public worldToScreenPx(
    wx: number,
    wy: number,
    heightPx = 0
  ): { sx: number; sy: number; visible: boolean } {
    this.projVec.set(wx / PX_PER_UNIT, heightPx / PX_PER_UNIT, wy / PX_PER_UNIT);
    this.projVec.project(this.camera);
    return {
      sx: (this.projVec.x * 0.5 + 0.5) * this.vw,
      sy: (-this.projVec.y * 0.5 + 0.5) * this.vh,
      visible: this.projVec.z >= -1 && this.projVec.z <= 1,
    };
  }

  public updateAndRender(params: {
    dt: number;
    gameTime: number;
    camX: number;
    camY: number;
    camShake: number;
    world: WorldData;
    atlas: TileSpriteAtlas;
    fogBitmap: Uint8Array | null;
    fogRevision: number;
    player: PlayerEntity;
    remotePlayers: RemotePlayerEntity[];
    afterimages: AfterimageEntity[];
    mobs: MobEntity[];
    boss: BossEntity | null;
    drops: DropEntity[];
    projectiles: ProjectileEntity[];
    particles: ParticleEntity[];
    lightFlashes?: VfxLightFlash[];
    warnings: WarningEntity[];
    bossRespawns?: Record<string, number>;
    dungeonCleared: boolean;
    lightningFlash: number;
    quality: RenderQualityBudget;
    sun: SunLightingState;
    weather: EffectiveWeatherVisuals;
    weatherSeedOffset?: number;
    portalTargetWorld?: WorldData | null;
    portalTargetFogBitmap?: Uint8Array | null;
    portalTargetFogRevision?: number;
    forcedTargetWeather?: WeatherKind | null;
    cameraZoomBoost?: number;
  }): void {
    if (!this.isReady()) return;

    const {
      dt,
      gameTime,
      camX,
      camY,
      camShake,
      world,
      atlas,
      fogBitmap,
      fogRevision,
      player,
      remotePlayers,
      afterimages,
      mobs,
      boss,
      drops,
      projectiles,
      particles,
      lightFlashes,
      warnings,
      bossRespawns,
      dungeonCleared,
      lightningFlash,
      quality,
      sun,
      weather,
      weatherSeedOffset = 0,
      portalTargetWorld = null,
      portalTargetFogBitmap = null,
      portalTargetFogRevision = 0,
      forcedTargetWeather = null,
      cameraZoomBoost = 0,
    } = params;

    const shakeX = camShake > 0 ? (Math.random() - 0.5) * 2 * camShake : 0;
    const shakeY = camShake > 0 ? (Math.random() - 0.5) * 2 * camShake : 0;
    const centerWx = camX + this.vw * 0.5 + shakeX;
    const centerWy = camY + this.vh * 0.5 + shakeY;
    this.lastCenterWx = centerWx;
    this.lastCenterWy = centerWy;

    // 1. Update HD-2D Perspective Camera (with subtle smooth walk-through portal zoom)
    const pose = computeHd2dCameraPose(centerWx, centerWy, this.vw, this.vh);
    const desiredFov = pose.fovDeg * (1 - clampNum(cameraZoomBoost, 0, 0.28));
    if (Math.abs(desiredFov - this.lastCameraFov) > 0.02 || this.camera.aspect !== pose.aspect) {
      this.camera.fov = desiredFov;
      this.camera.aspect = pose.aspect;
      this.camera.updateProjectionMatrix();
      this.lastCameraFov = desiredFov;
    }
    this.camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    this.camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
    this.camera.updateMatrixWorld();

    const targetX = pose.target.x;
    const targetZ = pose.target.z;

    const effectiveQuality = applyPlatformBudgetCaps(quality, this.platformLimits);
    const rtMode = resolveActiveRayTracingMode(
      effectiveQuality.rayTracingEnabled,
      this.rayTracingSupport,
      this.post.getStatus().rtFallbackActive
    );
    const rayTracingEnhanced = rtMode === 'enhanced' || rtMode === 'native';
    const rayTracingStrength = rayTracingEnhanced ? 1.0 : rtMode === 'software_fallback' ? 0.35 : 0.0;
    this.lastRayTracingEnabled = effectiveQuality.rayTracingEnabled;
    this.lastRayTracingMode = rtMode;

    // 2. Solar & Local Lights
    this.lighting.update({
      scene: this.scene,
      renderer: this.renderer,
      targetX,
      targetZ,
      sun,
      weather,
      quality: effectiveQuality,
      worldId: world.worldId,
      world: {
        torches: world.torches,
        altar: world.altar,
        portal: world.portal,
        dungeonGate: world.dungeonGate,
      },
      boss,
      projectiles,
      lightFlashes,
      gameTime,
      lightningFlash,
      isSoftwareGl: this.isSoftwareGl,
      maxLocalLights: this.platformLimits.maxLocalLights,
      shadowMapMax: this.platformLimits.shadowMapMax,
      rtShadowMapMax: this.platformLimits.rtShadowMapMax,
      rayTracingActive: rayTracingEnhanced,
    });

    // 3. Chunked PBR Terrain, Reflective Specular Water, Instanced Trees & Rocks, Landmarks
    const waterSpecularStrength =
      effectiveQuality.lightingQuality === 'off' && !rayTracingEnhanced
        ? 0
        : effectiveQuality.waterSpecular
        ? effectiveQuality.lightingQuality === 'cinematic'
          ? 1.32
          : effectiveQuality.lightingQuality === 'high'
          ? 1.02
          : 0.72
        : rayTracingEnhanced
        ? 0.9
        : 0.25;

    this.world3d.update({
      renderer: this.renderer,
      world,
      atlas,
      centerX: targetX,
      centerZ: targetZ,
      fogBitmap,
      fogRevision,
      gameTime,
      dt,
      cycleProgress: sun.cycleProgress,
      weatherSeedOffset,
      weather,
      sunDir: this.lighting.sunWorldDir,
      sunColorRgb: sun.sunColorRgb,
      waterSpecularStrength: waterSpecularStrength * clamp(0.35 + weather.sunAttenuation * 0.65, 0.3, 1.0),
      boss,
      warnings,
      bossRespawns,
      dungeonCleared,
      preset: effectiveQuality.preset,
      isSoftwareGl: this.isSoftwareGl,
      chunkTilePx: this.platformLimits.chunkTilePx,
      chunkViewRadius: this.platformLimits.chunkViewRadius,
      maxCachedChunks: this.platformLimits.maxCachedChunks,
      maxChunksBakedPerFrame: this.platformLimits.maxChunksBakedPerFrame,
      useMipmapsOnTerrain: this.platformLimits.useMipmapsOnTerrain,
      treeSwayHz: this.platformLimits.treeSwayHz,
      maxGrassTufts: effectiveQuality.maxGrassTufts,
      maxFlowerClusters: effectiveQuality.maxFlowerClusters,
      foliageRadiusX: effectiveQuality.foliageRadiusX,
      foliageRadiusZ: effectiveQuality.foliageRadiusZ,
      denseFoliageBoost: effectiveQuality.preset === 'extreme',
      rayTracingStrength,
      portalWindowEnabled: effectiveQuality.portalWindowEnabled,
      portalTargetWorld,
      portalTargetFogBitmap,
      portalTargetFogRevision,
      forcedTargetWeather,
    });

    // 4. Upright 2.5D Cutout Actors & Loot
    this.actors.update({
      world,
      player,
      remotePlayers,
      mobs,
      boss,
      drops,
      afterimages,
      centerX: targetX,
      centerZ: targetZ,
      gameTime,
      shadowQuality: effectiveQuality.shadowQuality,
      sunDirectStrength: sun.directLightStrength,
      wetness: weather.wetness,
    });

    // 5. 3D Weather & FogExp2
    this.weather3d.update({
      dt,
      gameTime,
      centerX: targetX,
      centerZ: targetZ,
      sun,
      weather,
      quality: effectiveQuality,
      worldId: world.worldId,
      lightningFlash,
      torches: world.torches,
    });

    // 6. 3D Combat Particles & Projectiles
    this.vfx.update({
      particles,
      projectiles,
      centerX: targetX,
      centerZ: targetZ,
    });

    // Smart shadow-map cadence: avoid re-rasterizing the whole shadow map every frame while moving or idle
    const heroShadowChanged = this.actors.consumeHeroShadowDirty();
    if (this.renderer.shadowMap.enabled) {
      this.shadowFrameCounter++;
      const shadowWorldKey = `${world.worldId}:${world.dungeonFloor ?? 0}`;
      const sKey = `${shadowWorldKey}|${Math.round(targetX)}|${Math.round(targetZ)}|${Math.round(player.x * 0.35)}|${Math.round(player.y * 0.35)}|${Math.round(player.facingAng * 2)}|${Math.round(this.lighting.sunWorldDir.x * 32)}|${Math.round(this.lighting.sunWorldDir.z * 32)}|${player.swing > 0 ? 1 : 0}|${effectiveQuality.shadowQuality}`;
      const activeStride = this.isSoftwareGl ? 4 : this.platformLimits.profileId === 'mobile_apk' ? 4 : 3;
      const idleStride = this.isSoftwareGl ? 8 : 5;
      const worldSwitched = !this.lastShadowKey.startsWith(`${shadowWorldKey}|`);
      const dirty = sKey !== this.lastShadowKey;
      const shouldUpdate =
        this.shadowFrameCounter === 1 ||
        worldSwitched ||
        heroShadowChanged ||
        (dirty && (player.swing > 0 || this.shadowFrameCounter % activeStride === 0)) ||
        (!dirty && this.shadowFrameCounter % idleStride === 0 && Boolean(boss));
      if (shouldUpdate) {
        this.lastShadowKey = sKey;
        this.renderer.shadowMap.needsUpdate = true;
      }
    }

    // 7. ACES Tone Mapping Exposure + Cinematic Post-Processing Stack (continuous across 24h cycle)
    const dayBlend = clampNum(sun.directLightStrength, 0, 1);
    const smoothDayExp = dayBlend * dayBlend * (3 - 2 * dayBlend);
    const nightDarkExp = world.worldId === 'dungeon' ? 0.88 : 0.84 - clampNum(sun.moonStrength, 0, 1) * 0.04;
    const dayExp = 0.98 + sun.warmth * 0.04;
    const baseExp = nightDarkExp + (dayExp - nightDarkExp) * smoothDayExp;
    this.renderer.toneMappingExposure =
      effectiveQuality.lightingQuality === 'off'
        ? 0.98
        : clamp(baseExp + effectiveQuality.bloomStrength * 0.04, 0.78, 1.06);

    this.post.render(this.renderer, this.scene, this.camera, {
      quality: effectiveQuality,
      sun,
      weather,
      worldId: world.worldId,
      sunScreenUv: this.lighting.sunScreenUv,
      gameTime,
      lightningFlash,
      rayTracingActive: rayTracingEnhanced,
    });
  }

  public getDiagnostics(): ThreeStageDiagnostics {
    const sp = this.lighting.sunLight.position;
    const st = this.lighting.sunLight.target.position;
    const dx = sp.x - st.x;
    const dy = sp.y - st.y;
    const dz = sp.z - st.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const fog = this.scene.fog as THREE.FogExp2 | null;
    const postSt = this.post.getStatus();
    const foliageSt = this.world3d.getFoliageStats();
    const portalSt = this.world3d.getPortalPreviewStatus();
    const info = this.renderer.info;
    return {
      ready: this.isReady(),
      isSoftwareGl: this.isSoftwareGl,
      rendererLabel: this.rendererLabel,
      platformProfile: this.platformLimits.profileId,
      platformLabel: this.platformLimits.label,
      effectiveDpr: this.effectiveDpr,
      maxLocalLights: this.platformLimits.maxLocalLights,
      chunkTilePx: this.platformLimits.chunkTilePx,
      chunkViewRadius: this.platformLimits.chunkViewRadius,
      actorTexScale: this.platformLimits.actorTexScale,
      bloomScale: this.platformLimits.bloomScale,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
      composerEnabled: postSt.composerEnabled,
      bloomActive: postSt.bloomActive,
      sunShaftsActive: postSt.sunShaftsActive,
      dofActive: postSt.dofActive,
      cinemaGradeActive: postSt.cinemaGradeActive,
      postFallback: postSt.fallbackActive,
      shadowMapEnabled: this.renderer.shadowMap.enabled,
      shadowMapResolution: this.lighting.getShadowMapResolution(),
      shadowMapType: this.renderer.shadowMap.type,
      fogDensity: fog?.density ?? 0,
      sunDirection: [dx / len, dy / len, dz / len],
      grassCount: foliageSt.grassCount,
      flowerCount: foliageSt.flowerCount,
      grassCapacity: foliageSt.grassCapacity,
      flowerCapacity: foliageSt.flowerCapacity,
      rayTracingEnabled: this.lastRayTracingEnabled,
      rayTracingMode: this.lastRayTracingMode,
      rayTracingSupport: this.rayTracingSupport,
      bounceLightActive: this.lighting.isBounceLightActive(),
      rtPassAllocated: postSt.rtPassAllocated,
      rtPassActive: postSt.rtPassActive,
      portalWindowEnabled: portalSt.portalWindowEnabled,
      portalPreviewWorld: portalSt.portalPreviewWorld,
      portalRtAllocated: portalSt.portalRtAllocated,
      portalRtActive: portalSt.portalRtActive,
      portalPreloadedWorld: portalSt.portalPreloadedWorld,
      portalPrebakedChunks: portalSt.portalPrebakedChunks,
      portalChunkHandoffCount: portalSt.portalChunkHandoffCount,
      portalTargetWeather: portalSt.portalTargetWeather,
      portalTargetSunStrength: portalSt.portalTargetSunStrength,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.post.dispose();
    this.lighting.dispose();
    this.world3d.dispose();
    this.actors.dispose();
    this.weather3d.dispose();
    this.vfx.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.mountEl) {
      this.mountEl.replaceChildren();
    }
  }
}
