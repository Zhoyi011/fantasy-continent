import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { EffectiveWeatherVisuals, RenderQualityBudget, SunLightingState, WorldId } from '../../game/types';
import type { BossEntity, ProjectileEntity, VfxLightFlash } from '../entities';
import {
  clampNum,
  computeShadowProjectionMetrics,
  computeSunWorldVector,
  PX_PER_UNIT,
} from './math';
import { getWorldSunBrightnessScale } from './portalProjectionLogic';
import type { ProceduralTextureBank } from './ThreeTextures';

const MAX_LOCAL_LIGHTS = 8;
const MAX_GLOW_POOLS = 40;

interface LightCandidate {
  x: number;
  y: number;
  z: number;
  color: number;
  intensity: number;
  dist: number;
  sortScore: number;
  isFire: boolean;
}

export class ThreeLighting {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly bounceLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly sunWorldDir = new THREE.Vector3(0.4, 0.75, 0.45).normalize();
  public readonly sunScreenUv = new THREE.Vector2(0.8, 0.2);

  private readonly envRT: THREE.WebGLRenderTarget | null = null;
  private lastFireShadowRes = 384;
  private bounceActive = false;
  private readonly localLights: THREE.PointLight[] = [];
  private readonly candidatePool: LightCandidate[] = [];
  private readonly glowPoolMesh: THREE.InstancedMesh;
  private readonly glowPoolMat: THREE.MeshBasicMaterial;
  private readonly glowDummy = new THREE.Object3D();
  private readonly glowColor = new THREE.Color();
  private readonly beamGroup = new THREE.Group();
  private readonly beamMeshes: THREE.Mesh[] = [];
  private readonly beamMat: THREE.MeshBasicMaterial;
  private readonly beamGeo: THREE.PlaneGeometry;
  private lastShadowMode = '';
  private lastShadowRes = 1024;
  private lastFrustumHalf = 19;

  constructor(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    textures: ProceduralTextureBank,
    opts: { isSoftwareGl: boolean; allowEnvIbl?: boolean; shadowMapMax?: 512 | 1024 | 2048 }
  ) {
    const { isSoftwareGl, allowEnvIbl = !isSoftwareGl, shadowMapMax = isSoftwareGl ? 512 : 1024 } = opts;

    // Subtle IBL only when allowed (skip expensive PMREM on software GL / constrained shells)
    if (allowEnvIbl) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      this.envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = this.envRT.texture;
      scene.environmentIntensity = 0.22;
      roomEnv.dispose();
      pmrem.dispose();
    } else {
      scene.environment = null;
      scene.environmentIntensity = 0;
    }

    // Restrained sky/ground fill so shadow zones retain deep slate/indigo contrast
    this.hemiLight = new THREE.HemisphereLight(0x9bc4ff, 0x172033, 0.28);
    scene.add(this.hemiLight);

    // Primary Solar / Lunar Directional Light (Shadow Caster)
    this.sunLight = new THREE.DirectionalLight(0xffe4b5, 2.55);
    this.sunLight.castShadow = true;
    const initialMapSize = Math.min(shadowMapMax, isSoftwareGl ? 512 : 1024);
    this.lastShadowRes = initialMapSize;
    this.sunLight.shadow.mapSize.set(initialMapSize, initialMapSize);
    this.sunLight.shadow.camera.left = -19;
    this.sunLight.shadow.camera.right = 19;
    this.sunLight.shadow.camera.top = 19;
    this.sunLight.shadow.camera.bottom = -19;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 96;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.024;
    this.sunLight.shadow.radius = 2.4;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // Cool opposite-azimuth Rim / Backlight (carves silhouettes out of shadow without washing darks)
    this.rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.36);
    this.rimLight.castShadow = false;
    scene.add(this.rimLight);
    scene.add(this.rimLight.target);

    // Secondary ground-bounce GI fill light (strictly enabled only when Ray Tracing mode is active)
    this.bounceLight = new THREE.DirectionalLight(0xffcf91, 0);
    this.bounceLight.castShadow = false;
    this.bounceLight.visible = false;
    scene.add(this.bounceLight);
    scene.add(this.bounceLight.target);

    // Pooled dynamic PointLights for torches, altar, portals, boss, and fiery spells
    // Slot 0 is dedicated strictly to the nearest fire source (real 384x384 radial shadow casting)
    for (let i = 0; i < MAX_LOCAL_LIGHTS; i++) {
      const pl = new THREE.PointLight(0xfb923c, 0, 17.5, 1.18);
      if (i === 0 && !isSoftwareGl) {
        pl.castShadow = true;
        pl.shadow.mapSize.set(384, 384);
        pl.shadow.camera.near = 0.45;
        pl.shadow.camera.far = 17.5;
        pl.shadow.bias = -0.0018;
        pl.shadow.normalBias = 0.028;
      } else {
        pl.castShadow = false;
      }
      pl.visible = false;
      scene.add(pl);
      this.localLights.push(pl);
    }

    // Single-draw-call additive ground light pools (smooth Gaussian falloff with zero circular disc border)
    const glowGeo = new THREE.PlaneGeometry(1, 1);
    glowGeo.rotateX(-Math.PI / 2);
    this.glowPoolMat = new THREE.MeshBasicMaterial({
      map: textures.lightPoolTex,
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.glowPoolMesh = new THREE.InstancedMesh(glowGeo, this.glowPoolMat, MAX_GLOW_POOLS);
    this.glowPoolMesh.frustumCulled = false;
    this.glowPoolMesh.count = 0;
    this.glowPoolMesh.visible = false;
    this.glowPoolMesh.renderOrder = 2;
    this.glowColor.setHex(0xffffff);
    for (let i = 0; i < MAX_GLOW_POOLS; i++) {
      this.glowPoolMesh.setColorAt(i, this.glowColor);
    }
    scene.add(this.glowPoolMesh);

    // Subtle low-angle golden-hour volumetric rays (kept delicate & off-center so they never look like white tape)
    this.beamGeo = new THREE.PlaneGeometry(2.6, 18);
    this.beamMat = new THREE.MeshBasicMaterial({
      map: textures.sunbeamTex,
      color: 0xffd28a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const offsets: [number, number, number][] = [
      [-10.5, -5.5, 0.88],
      [9.5, -4.2, 0.94],
      [11.8, 3.0, 0.82],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const mesh = new THREE.Mesh(this.beamGeo, this.beamMat);
      mesh.position.set(offsets[i][0], 6.4, offsets[i][1]);
      mesh.scale.set(offsets[i][2], 1, 1);
      mesh.rotation.y = i % 2 === 0 ? 0.34 : -0.3;
      mesh.renderOrder = 8;
      this.beamGroup.add(mesh);
      this.beamMeshes.push(mesh);
    }
    scene.add(this.beamGroup);
  }

  public getShadowMapResolution(): number {
    return this.sunLight.castShadow ? this.lastShadowRes : 0;
  }

  public isBounceLightActive(): boolean {
    return this.bounceActive;
  }

  public update(params: {
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    targetX: number;
    targetZ: number;
    sun: SunLightingState;
    weather: EffectiveWeatherVisuals;
    quality: RenderQualityBudget;
    worldId: WorldId;
    world: {
      torches: { x: number; y: number; ph: number }[];
      altar: { x: number; y: number };
      portal: { x: number; y: number; targetWorld: WorldId };
      dungeonGate?: { x: number; y: number };
    };
    boss: BossEntity | null;
    projectiles: ProjectileEntity[];
    lightFlashes?: VfxLightFlash[];
    gameTime: number;
    lightningFlash: number;
    isSoftwareGl: boolean;
    maxLocalLights?: number;
    shadowMapMax?: 512 | 1024 | 2048;
    rtShadowMapMax?: 512 | 1024 | 2048;
    rayTracingActive?: boolean;
  }): void {
    const {
      scene,
      renderer,
      targetX,
      targetZ,
      sun,
      weather,
      quality,
      worldId,
      world,
      boss,
      projectiles,
      lightFlashes,
      gameTime,
      lightningFlash,
      isSoftwareGl,
      maxLocalLights = 4,
      shadowMapMax = isSoftwareGl ? 512 : 1024,
      rtShadowMapMax = shadowMapMax,
      rayTracingActive = false,
    } = params;

    const sunVec = computeSunWorldVector(sun, worldId);
    const lightingLevel = quality.lightingQuality;
    const isOff = lightingLevel === 'off';
    const isDungeon = worldId === 'dungeon';

    // 1. Configure Shadow Map Resolution, Type, and Penumbra
    const shadowMode = quality.shadowQuality;
    const wantDynamicShadow =
      shadowMode === 'directional' || shadowMode === 'soft_long' || (rayTracingActive && !isOff);
    const effectiveShadowCap = rayTracingActive ? rtShadowMapMax : shadowMapMax;
    const rawTargetRes = !wantDynamicShadow
      ? 0
      : rayTracingActive
      ? 2048
      : shadowMode === 'soft_long' && (lightingLevel === 'high' || lightingLevel === 'cinematic')
      ? 2048
      : 1024;
    const targetRes = !wantDynamicShadow ? 0 : Math.min(rawTargetRes, effectiveShadowCap);

    if (shadowMode !== this.lastShadowMode || targetRes !== this.lastShadowRes) {
      this.lastShadowMode = shadowMode;
      if (!wantDynamicShadow) {
        this.sunLight.castShadow = false;
        renderer.shadowMap.enabled = false;
        this.lastShadowRes = 0;
      } else {
        renderer.shadowMap.enabled = true;
        this.sunLight.castShadow = true;
        if (this.sunLight.shadow.mapSize.x !== targetRes) {
          this.sunLight.shadow.mapSize.set(targetRes, targetRes);
          if (this.sunLight.shadow.map) {
            this.sunLight.shadow.map.dispose();
            this.sunLight.shadow.map = null;
          }
        }
        this.lastShadowRes = targetRes;
        renderer.shadowMap.type =
          (shadowMode === 'soft_long' || rayTracingActive) && !isSoftwareGl
            ? THREE.PCFSoftShadowMap
            : THREE.PCFShadowMap;
      }
      renderer.shadowMap.needsUpdate = true;
    }

    // Upgrade fire point-light shadow map resolution on RT enable, restore cleanly on disable
    const firePl = this.localLights[0];
    if (firePl && !isSoftwareGl) {
      const targetFireRes = rayTracingActive ? 512 : 384;
      if (this.lastFireShadowRes !== targetFireRes) {
        this.lastFireShadowRes = targetFireRes;
        firePl.shadow.mapSize.set(targetFireRes, targetFireRes);
        if (firePl.shadow.map) {
          firePl.shadow.map.dispose();
          firePl.shadow.map = null;
        }
        renderer.shadowMap.needsUpdate = true;
      }
    }

    // 2. Dynamic Shadow Projection Metrics (wide frustum & lower angle for long dawn/dusk shadows)
    const metrics = computeShadowProjectionMetrics(sunVec, shadowMode);
    if (Math.abs(metrics.frustumHalf - this.lastFrustumHalf) > 0.35 || this.sunLight.shadow.camera.far !== metrics.farPlane) {
      this.lastFrustumHalf = metrics.frustumHalf;
      const sc = this.sunLight.shadow.camera;
      sc.left = -metrics.frustumHalf;
      sc.right = metrics.frustumHalf;
      sc.top = metrics.frustumHalf;
      sc.bottom = -metrics.frustumHalf;
      sc.near = 2;
      sc.far = metrics.farPlane;
      sc.updateProjectionMatrix();
    }
    this.sunLight.shadow.bias = metrics.bias * 0.92;
    this.sunLight.shadow.normalBias = Math.min(metrics.normalBias, 0.022);
    this.sunLight.shadow.radius = metrics.radius;

    // Texel-snap shadow frustum center so directional shadows stay rock-solid while moving
    const mapWidth = Math.max(512, this.sunLight.shadow.mapSize.x);
    const texelWorldSize = (metrics.frustumHalf * 2) / mapWidth;
    const snapX = Math.round(targetX / texelWorldSize) * texelWorldSize;
    const snapZ = Math.round(targetZ / texelWorldSize) * texelWorldSize;

    this.sunLight.target.position.set(snapX, 0, snapZ);
    this.sunLight.position.set(
      snapX + metrics.effDirX * metrics.lightDist,
      metrics.effDirY * metrics.lightDist,
      snapZ + metrics.effDirZ * metrics.lightDist
    );
    this.sunWorldDir.set(metrics.effDirX, metrics.effDirY, metrics.effDirZ).normalize();
    this.sunScreenUv.set(sun.sunScreenX, 1 - sun.sunScreenY);

    // 3. Solar / Lunar color & continuous C1-smooth brightness (zero step jumps at twilight!)
    const [sr, sg, sb] = sun.sunColorRgb;
    this.sunLight.color.setRGB(sr / 255, sg / 255, sb / 255);

    const dayMix = clampNum(sun.directLightStrength, 0, 1);
    const moonMix = clampNum(sun.moonStrength, 0, 1);
    const smoothDay = dayMix * dayMix * (3 - 2 * dayMix);
    const flashBoost = lightningFlash > 0.02 ? lightningFlash * 2.5 : 0;
    const highTierBoost = lightingLevel === 'cinematic' ? 0.26 : lightingLevel === 'high' ? 0.18 : 0.1;

    let directIntensity = 0;
    if (isOff) {
      directIntensity = 1.45;
      this.sunLight.color.setHex(0xfff4e0);
    } else if (isDungeon) {
      directIntensity = 0.72 + flashBoost * 0.5;
    } else if (sunVec.isNight) {
      // Crisp cool silver-blue moonlight sweeping across dark night -> strong contrast & unmistakable moon shadows
      const moonTierGain = lightingLevel === 'cinematic' ? 1.28 : lightingLevel === 'high' ? 1.18 : 1.08;
      directIntensity =
        moonTierGain * moonMix * clampNum(0.45 + weather.sunAttenuation * 0.55, 0.35, 1) + flashBoost;
    } else {
      // Smooth daylight curve peaking at solar noon and fading continuously to 0 at dawn/dusk horizon crossover
      const elevGain = 0.68 + 0.32 * clampNum(sun.elevation, 0, 1);
      const baseDay = (2.06 + sun.warmth * 0.42 + highTierBoost) * elevGain;
      directIntensity =
        baseDay * dayMix * clampNum(weather.sunAttenuation * 0.88 + 0.12, 0.26, 1.0) * getWorldSunBrightnessScale(worldId) +
        flashBoost;
    }
    this.sunLight.intensity = directIntensity;

    // Cool Rim / Back-fill DirectionalLight opposite the sun/moon (smoothly fades with sun/moon)
    const rimStrength = isOff && !rayTracingActive ? 0 : clampNum(quality.rimLightStrength + (rayTracingActive ? 0.22 : 0), 0, 1.0);
    if (rimStrength > 0.01) {
      this.rimLight.visible = true;
      this.rimLight.target.position.set(targetX, 0, targetZ);
      this.rimLight.position.set(
        targetX - metrics.effDirX * 18,
        8.5,
        targetZ - metrics.effDirZ * 18
      );
      if (isDungeon) {
        this.rimLight.color.setHex(0x818cf8);
        this.rimLight.intensity = 0.38 * rimStrength;
      } else {
        const dayRimR = lerpRgbScalar(116, 146, 1 - sun.warmth);
        const dayRimG = lerpRgbScalar(188, 222, 1 - sun.warmth);
        this.rimLight.color.setRGB(
          lerpRgbScalar(88, dayRimR, smoothDay) / 255,
          lerpRgbScalar(148, dayRimG, smoothDay) / 255,
          1.0
        );
        const dayRimInt = (0.34 + sun.warmth * 0.18) * dayMix * clampNum(weather.sunAttenuation + 0.2, 0.3, 1);
        const nightRimInt = (0.14 + 0.18 * moonMix) * (1 - dayMix);
        this.rimLight.intensity = (dayRimInt + nightRimInt) * rimStrength;
      }
    } else {
      this.rimLight.visible = false;
      this.rimLight.intensity = 0;
    }

    // Ray Tracing multi-bounce warm ground fill light (adds soft indirect bounce illuminating undersides of rocks/foliage/plaza edges)
    if (rayTracingActive) {
      this.bounceActive = true;
      this.bounceLight.visible = true;
      this.bounceLight.target.position.set(targetX, 0.4, targetZ);
      this.bounceLight.position.set(
        targetX + metrics.effDirX * 8.0,
        2.6,
        targetZ - metrics.effDirZ * 11.0
      );
      if (isDungeon) {
        this.bounceLight.color.setHex(0xfb923c);
        this.bounceLight.intensity = 0.22;
      } else {
        this.bounceLight.color.setRGB(
          lerpRgbScalar(0.32, 0.96, smoothDay),
          lerpRgbScalar(0.42, 0.84, smoothDay),
          lerpRgbScalar(0.68, 0.62, smoothDay)
        );
        this.bounceLight.intensity = lerpRgbScalar(0.18, 0.42, smoothDay);
      }
    } else {
      this.bounceActive = false;
      this.bounceLight.visible = false;
      this.bounceLight.intensity = 0;
    }

    // Deep dark midnight fill vs cool daytime sky fill — continuously interpolated across 24h cycle
    const [ar, ag, ab] = sun.ambientTintRgb;
    const [shr, shg, shb] = sun.shadowTintRgb;
    this.hemiLight.color.setRGB(ar / 255, ag / 255, ab / 255);
    this.hemiLight.groundColor.setRGB(
      Math.max(4, shr * 0.78) / 255,
      Math.max(7, shg * 0.85) / 255,
      Math.max(16, shb * 1.08) / 255
    );
    const dayHemiBase =
      lightingLevel === 'cinematic'
        ? 0.21
        : lightingLevel === 'high'
        ? 0.24
        : lightingLevel === 'enhanced'
        ? 0.28
        : 0.36;
    const nightHemiBase =
      lightingLevel === 'cinematic' ? 0.085 : lightingLevel === 'high' ? 0.095 : 0.115;
    this.hemiLight.intensity = isOff
      ? 0.84
      : isDungeon
      ? 0.16
      : clampNum(
          lerpRgbScalar(nightHemiBase, dayHemiBase, smoothDay) +
            (1 - weather.sunAttenuation) * (0.03 + 0.05 * smoothDay),
          0.08,
          0.38
        );

    const envRtBoost = rayTracingActive ? 1.65 : 1.0;
    scene.environmentIntensity = !scene.environment
      ? 0
      : isOff && !rayTracingActive
      ? 0.24
      : isDungeon
      ? 0.05 * envRtBoost
      : clampNum(
          lerpRgbScalar(0.022, 0.2, smoothDay * weather.sunAttenuation) * envRtBoost,
          0.02,
          rayTracingActive ? 0.48 : 0.22
        );

    // 4. Pooled local PointLights (bright blazing fires + smooth zero-edge ground glow pools + slot 0 real fire shadow)
    const candidates = this.candidatePool;
    let candCount = 0;
    let glowCount = 0;
    const maxRadiusSq = 30 * 30;
    const darkFactor = isDungeon ? 1.0 : 1 - smoothDay;
    const nightBoost = isDungeon ? 2.45 : lerpRgbScalar(0.88, 2.55, darkFactor);
    const poolBaseAlpha = isDungeon ? 0.62 : lerpRgbScalar(0.18, 0.64, darkFactor) + sun.warmth * 0.08;

    const pushGlow = (lx: number, lz: number, diameter: number, hexColor: number, strength: number) => {
      if (glowCount >= MAX_GLOW_POOLS) return;
      this.glowDummy.position.set(lx, 0.028 + (glowCount % 4) * 0.001, lz);
      this.glowDummy.rotation.set(0, 0, 0);
      this.glowDummy.scale.set(diameter, 1, diameter);
      this.glowDummy.updateMatrix();
      this.glowPoolMesh.setMatrixAt(glowCount, this.glowDummy.matrix);
      this.glowColor.setHex(hexColor).multiplyScalar(clampNum(strength, 0.04, 0.85));
      this.glowPoolMesh.setColorAt(glowCount, this.glowColor);
      glowCount++;
    };

    const pushCand = (
      wx: number,
      wy: number,
      h: number,
      color: number,
      intensity: number,
      dist: number,
      priorityScale = 1,
      poolDiameter = 0,
      poolAlpha = 0,
      isFire = false
    ) => {
      const lx = wx / PX_PER_UNIT;
      const lz = wy / PX_PER_UNIT;
      const dx = lx - targetX;
      const dz = lz - targetZ;
      const d2 = dx * dx + dz * dz;
      if (d2 > maxRadiusSq) return;
      if (poolDiameter > 0 && poolAlpha > 0.02) {
        pushGlow(lx, lz, poolDiameter, color, poolAlpha);
      }
      let slot = candidates[candCount];
      if (!slot) {
        slot = { x: 0, y: 0, z: 0, color: 0, intensity: 0, dist: 0, sortScore: 0, isFire: false };
        candidates[candCount] = slot;
      }
      slot.x = lx;
      slot.y = h;
      slot.z = lz;
      slot.color = color;
      slot.intensity = intensity;
      slot.dist = dist;
      slot.sortScore = d2 * priorityScale;
      slot.isFire = isFire;
      candCount++;
    };

    if (!isOff) {
      if (lightFlashes && lightFlashes.length > 0) {
        const flashMult = lightingLevel === 'cinematic' ? 1.3 : lightingLevel === 'high' ? 1.1 : 0.9;
        for (let i = 0; i < lightFlashes.length; i++) {
          const lf = lightFlashes[i];
          if (lf.life <= 0 || lf.maxLife <= 0) continue;
          const fade = clampNum(lf.life / lf.maxLife, 0, 1);
          pushCand(
            lf.x,
            lf.y,
            lf.height ?? 1.2,
            lf.color,
            lf.intensity * fade * flashMult,
            lf.radius,
            0.22,
            Math.max(2.8, lf.radius * 0.72),
            fade * 0.42,
            false
          );
        }
      }
      if (lightingLevel !== 'basic' || isDungeon || sun.directLightStrength < 0.65) {
        const outerTorchDiam = lerpRgbScalar(5.8, 8.6, darkFactor);
        const innerTorchDiam = lerpRgbScalar(2.6, 3.8, darkFactor);
        for (let i = 0; i < world.torches.length; i++) {
          const t = world.torches[i];
          const flicker = 0.91 + Math.sin(gameTime * 10.5 + t.ph * 3.1) * 0.09;
          const lx = t.x / PX_PER_UNIT;
          const lz = t.y / PX_PER_UNIT;
          const d2 = (lx - targetX) * (lx - targetX) + (lz - targetZ) * (lz - targetZ);
          pushCand(
            t.x,
            t.y,
            1.42,
            0xff8c2a,
            6.2 * nightBoost * flicker,
            17.5,
            0.72,
            outerTorchDiam * (0.95 + flicker * 0.06),
            poolBaseAlpha * flicker * 0.72,
            true
          );
          if (d2 <= maxRadiusSq) {
            pushGlow(
              lx,
              lz,
              innerTorchDiam * flicker,
              0xffb84d,
              poolBaseAlpha * flicker * 0.46
            );
          }
        }
        if (world.altar.x > -500) {
          const ap = 0.92 + Math.sin(gameTime * 2.4) * 0.08;
          pushCand(
            world.altar.x,
            world.altar.y,
            1.25,
            0x22d3ee,
            2.5 * nightBoost * ap,
            10.5,
            0.8,
            4.0 * ap,
            Math.max(poolBaseAlpha * 0.95, 0.2)
          );
        }
        if (world.portal.x > -500) {
          const pCol =
            world.portal.targetWorld === 'world2'
              ? 0xfb7185
              : world.portal.targetWorld === 'grand_city'
              ? 0xfbbf24
              : 0x38bdf8;
          const pp = 0.92 + Math.sin(gameTime * 2.8) * 0.08;
          pushCand(
            world.portal.x,
            world.portal.y,
            1.05,
            pCol,
            2.45 * nightBoost * pp,
            10.5,
            0.85,
            4.4 * pp,
            Math.max(poolBaseAlpha * 0.92, 0.18)
          );
        }
        if (world.dungeonGate && world.dungeonGate.x > -500) {
          pushCand(
            world.dungeonGate.x,
            world.dungeonGate.y,
            1.05,
            0xa855f7,
            2.4 * nightBoost,
            10.5,
            0.85,
            4.2,
            Math.max(poolBaseAlpha * 0.88, 0.18)
          );
        }
        if (boss) {
          pushCand(
            boss.x,
            boss.y,
            1.35,
            boss.rage >= 0.5 ? 0xf43f5e : 0xfbbf24,
            3.0,
            12.0,
            0.7,
            5.0,
            0.24
          );
        }
        for (let i = 0; i < projectiles.length && candCount < 22; i++) {
          const pr = projectiles[i];
          if (pr.isFire || pr.explosive) {
            pushCand(pr.x, pr.y, 0.7, 0xf97316, 2.0, 7.2, 0.65, 2.6, 0.22);
          }
        }
      }
    }

    this.glowPoolMesh.count = glowCount;
    this.glowPoolMesh.visible = glowCount > 0;
    if (glowCount > 0) {
      this.glowPoolMesh.instanceMatrix.needsUpdate = true;
      if (this.glowPoolMesh.instanceColor) this.glowPoolMesh.instanceColor.needsUpdate = true;
    }

    // Pick nearest fire source inside 11 units exclusively for slot 0 (real fire shadow caster)
    const allowNearestFireShadow = wantDynamicShadow && !isSoftwareGl && !isOff;
    let bestFireIdx = -1;
    let bestFireDistSq = 11 * 11;
    for (let i = 0; i < candCount; i++) {
      const c = candidates[i];
      if (!c.isFire) continue;
      const dx = c.x - targetX;
      const dz = c.z - targetZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestFireDistSq) {
        bestFireDistSq = d2;
        bestFireIdx = i;
      }
    }
    if (bestFireIdx > 0) {
      const fireCand = candidates[bestFireIdx];
      candidates[bestFireIdx] = candidates[0];
      candidates[0] = fireCand;
    }

    // Simple in-place partial sort for remaining top active lights (zero array allocation)
    const activeLightBudget = Math.max(0, Math.min(this.localLights.length, maxLocalLights));
    const startSort = bestFireIdx >= 0 ? 1 : 0;
    for (let i = startSort; i < Math.min(candCount, activeLightBudget); i++) {
      let best = i;
      for (let j = i + 1; j < candCount; j++) {
        if (candidates[j].sortScore < candidates[best].sortScore) best = j;
      }
      if (best !== i) {
        const tmp = candidates[i];
        candidates[i] = candidates[best];
        candidates[best] = tmp;
      }
    }

    const fireSlotHasFire = bestFireIdx >= 0 && candCount > 0;
    for (let i = 0; i < this.localLights.length; i++) {
      const pl = this.localLights[i];
      if (i === 0) {
        if (!isSoftwareGl) pl.castShadow = allowNearestFireShadow;
        if (!fireSlotHasFire || activeLightBudget === 0) {
          pl.visible = false;
          pl.intensity = 0;
          continue;
        }
        const cand = candidates[0];
        pl.visible = true;
        pl.position.set(cand.x, cand.y, cand.z);
        pl.color.setHex(cand.color);
        pl.intensity = cand.intensity;
        pl.distance = cand.dist;
        continue;
      }
      const candIdx = fireSlotHasFire ? i : i - 1;
      if (i >= activeLightBudget || candIdx >= candCount) {
        pl.visible = false;
        pl.intensity = 0;
      } else {
        const cand = candidates[candIdx];
        pl.visible = true;
        pl.position.set(cand.x, cand.y, cand.z);
        pl.color.setHex(cand.color);
        pl.intensity = cand.intensity;
        pl.distance = cand.dist;
      }
    }

    // 5. Delicate golden-hour corner rays (only softly visible during low dawn/dusk sun, never midday white stripes)
    const goldenWeight = Math.pow(clampNum(sun.warmth, 0, 1), 1.35);
    const beamAmt =
      isOff || isDungeon
        ? 0
        : quality.volumetricSunbeams * goldenWeight * sun.sunbeamStrength * weather.sunAttenuation;
    if (beamAmt > 0.08) {
      this.beamGroup.visible = true;
      this.beamGroup.position.set(targetX, 0, targetZ);
      this.beamGroup.rotation.z = clampNum(sunVec.dirX * 0.62, -0.6, 0.6);
      this.beamGroup.rotation.x = clampNum(-sunVec.dirZ * 0.24, -0.3, 0.3);
      this.beamMat.color.setRGB(
        clampNum(sr / 255, 0, 1),
        clampNum(sg / 255 * 0.94, 0, 1),
        clampNum(sb / 255 * 0.8, 0, 1)
      );
      this.beamMat.opacity = clampNum(beamAmt * 0.04, 0, 0.036);
      for (let i = 0; i < this.beamMeshes.length; i++) {
        const bm = this.beamMeshes[i];
        bm.position.y = 6.4 + Math.sin(gameTime * 0.38 + i * 1.3) * 0.22;
      }
    } else {
      this.beamGroup.visible = false;
      this.beamMat.opacity = 0;
    }
  }

  public dispose(): void {
    this.envRT?.dispose();
    for (const pl of this.localLights) {
      pl.shadow?.map?.dispose();
    }
    this.glowPoolMesh.geometry.dispose();
    this.glowPoolMat.dispose();
    this.beamGeo.dispose();
    this.beamMat.dispose();
  }
}

function lerpRgbScalar(a: number, b: number, t: number): number {
  return a + (b - a) * clampNum(t, 0, 1);
}
