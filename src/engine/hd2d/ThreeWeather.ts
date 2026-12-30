import * as THREE from 'three';
import type {
  EffectiveWeatherVisuals,
  RenderQualityBudget,
  SunLightingState,
  WorldId,
} from '../../game/types';
import { clamp, TAU } from '../world';
import { computeWeatherFogParams, PX_PER_UNIT } from './math';
import type { ProceduralTextureBank } from './ThreeTextures';

const MAX_RAIN = 560;
const MAX_SPLASH = 96;
const MAX_PETALS = 120;
const MAX_DUST = 70;
const MAX_SNOW = 160;
const MAX_MIST = 36;
const MAX_MIST_FIRES = 6;

const BOX_W = 36;
const BOX_D = 26;
const BOX_H = 12;
const RAIN_BOX_W = 28;
const RAIN_BOX_D = 20;
const RAIN_BOX_H = 10.5;
const MIST_BOX_W = 30;
const MIST_BOX_D = 21;

interface RainItem {
  ox: number;
  oy: number;
  oz: number;
  spd: number;
  len: number;
  tier: number;
  widthScale: number;
  alphaScale: number;
  depthShade: number;
}

interface SplashItem {
  x: number;
  z: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface PetalItem {
  ox: number;
  oy: number;
  oz: number;
  ph: number;
  fall: number;
  spin: number;
  size: number;
}

interface DustItem {
  ox: number;
  oy: number;
  oz: number;
  ph: number;
  size: number;
}

interface MistItem {
  ox: number;
  oz: number;
  oy: number;
  ph: number;
  scale: number;
  spd: number;
  tiltX: number;
  yaw: number;
  weight: number;
}

function wrapOffset(v: number, halfSpan: number): number {
  const span = halfSpan * 2;
  let r = (v + halfSpan) % span;
  if (r < 0) r += span;
  return r - halfSpan;
}

export class ThreeWeather {
  private readonly fog = new THREE.FogExp2(0x1b2436, 0.008);
  private readonly bgColor = new THREE.Color(0x131927);

  private readonly rainMesh: THREE.InstancedMesh;
  private readonly splashMesh: THREE.InstancedMesh;
  private readonly crownMesh: THREE.InstancedMesh;
  private readonly petalMesh: THREE.InstancedMesh;
  private readonly dustMesh: THREE.InstancedMesh;
  private readonly snowMesh: THREE.InstancedMesh;
  private readonly mistMesh: THREE.InstancedMesh;

  private readonly rainSpecAttr: THREE.InstancedBufferAttribute;
  private readonly mistSpecAttr: THREE.InstancedBufferAttribute;

  private readonly rainMat: THREE.ShaderMaterial;
  private readonly splashMat: THREE.MeshBasicMaterial;
  private readonly crownMat: THREE.MeshBasicMaterial;
  private readonly petalMat: THREE.MeshBasicMaterial;
  private readonly dustMat: THREE.MeshBasicMaterial;
  private readonly snowMat: THREE.MeshBasicMaterial;
  private readonly mistMat: THREE.ShaderMaterial;

  private readonly rainItems: RainItem[] = [];
  private readonly splashItems: SplashItem[] = [];
  private readonly petalItems: PetalItem[] = [];
  private readonly dustItems: DustItem[] = [];
  private readonly snowItems: PetalItem[] = [];
  private readonly mistItems: MistItem[] = [];

  private readonly firePositions: THREE.Vector3[] = Array.from(
    { length: MAX_MIST_FIRES },
    () => new THREE.Vector3()
  );
  private readonly nearestFireDistSq = new Float64Array(MAX_MIST_FIRES);
  private readonly dummy = new THREE.Object3D();
  private readonly colorScratch = new THREE.Color();
  private splashCursor = 0;
  private lastPetalWorldKey = '';
  private mistDriftX = 0;
  private mistDriftZ = 0;

  constructor(scene: THREE.Scene, textures: ProceduralTextureBank) {
    scene.fog = this.fog;
    scene.background = this.bgColor;

    // 1. Velocity-Aligned Tapered Rain Streaks (ShaderMaterial -> always sharp from HD-2D camera)
    const rainGeo = new THREE.PlaneGeometry(1, 1);
    const rainSpecData = new Float32Array(MAX_RAIN * 3);
    this.rainSpecAttr = new THREE.InstancedBufferAttribute(rainSpecData, 3);
    rainGeo.setAttribute('aRainSpec', this.rainSpecAttr);

    this.rainMat = new THREE.ShaderMaterial({
      uniforms: {
        uRainVel: { value: new THREE.Vector2(1.2, 24.0) },
        uRainColor: { value: new THREE.Color(0x9bc7e8) },
        uFireTint: { value: new THREE.Color(0xffb454) },
        uRainOpacity: { value: 0.45 },
        uLightningFlash: { value: 0.0 },
        uFirePositions: { value: this.firePositions },
        uFireCount: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aRainSpec;
        uniform vec2 uRainVel;
        uniform float uLightningFlash;
        uniform vec3 uFirePositions[6];
        uniform int uFireCount;
        varying vec2 vUv;
        varying float vRainAlpha;
        varying float vFireWarmth;

        void main() {
          vec3 instPos = vec3(instanceMatrix[3].xyz);
          float instLen = max(0.25, length(vec3(instanceMatrix[1].xyz)));
          vec3 rainDir = normalize(vec3(uRainVel.x, -max(uRainVel.y, 12.0), uRainVel.x * 0.14));
          vec3 toCam = normalize(cameraPosition - instPos);
          vec3 side = cross(toCam, rainDir);
          float sideLen = length(side);
          side = sideLen > 0.001 ? side / sideLen : vec3(1.0, 0.0, 0.0);

          float streakWidth = 0.028 + aRainSpec.x * 0.022;
          vec3 worldPos = instPos - rainDir * (position.y * instLen) + side * (position.x * streakWidth);

          float fireGlow = 0.0;
          for (int k = 0; k < 6; k++) {
            if (k >= uFireCount) break;
            float fd = length(instPos.xz - uFirePositions[k].xz);
            fireGlow += smoothstep(7.2, 0.7, fd);
          }

          vUv = uv;
          vRainAlpha = aRainSpec.y * aRainSpec.z;
          vFireWarmth = clamp(fireGlow, 0.0, 1.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uRainColor;
        uniform vec3 uFireTint;
        uniform float uRainOpacity;
        uniform float uLightningFlash;
        varying vec2 vUv;
        varying float vRainAlpha;
        varying float vFireWarmth;

        void main() {
          float dx = (vUv.x - 0.5) * 2.0;
          float lateral = exp(-dx * dx * 6.8);
          float tailFade = smoothstep(0.0, 0.07, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.55);
          float headBead = smoothstep(0.015, 0.07, vUv.y) * smoothstep(0.24, 0.07, vUv.y) * 0.62;
          float alpha = lateral * (tailFade * 0.78 + headBead) * vRainAlpha * uRainOpacity;
          if (alpha < 0.005) discard;

          vec3 col = mix(uRainColor, vec3(0.92, 0.97, 1.0), clamp(uLightningFlash * 0.7 + headBead * 0.48, 0.0, 1.0));
          col = mix(col, uFireTint, vFireWarmth * 0.68);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.rainMesh = new THREE.InstancedMesh(rainGeo, this.rainMat, MAX_RAIN);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.count = 0;
    for (let i = 0; i < MAX_RAIN; i++) {
      const tier = i % 3; // 0 = near crisp, 1 = mid, 2 = background sheet
      const spd = tier === 0 ? 25 + Math.random() * 6 : tier === 1 ? 21 + Math.random() * 5 : 17 + Math.random() * 4;
      const len = tier === 0 ? 1.32 + Math.random() * 0.48 : tier === 1 ? 1.08 + Math.random() * 0.38 : 0.88 + Math.random() * 0.32;
      const widthScale = tier === 0 ? 0.95 + Math.random() * 0.35 : tier === 1 ? 0.72 + Math.random() * 0.25 : 0.54 + Math.random() * 0.22;
      const alphaScale = 0.74 + Math.random() * 0.26;
      const depthShade = tier === 0 ? 1.0 : tier === 1 ? 0.78 : 0.56;
      this.rainItems.push({
        ox: (Math.random() - 0.5) * RAIN_BOX_W,
        oy: Math.random() * RAIN_BOX_H,
        oz: (Math.random() - 0.5) * RAIN_BOX_D,
        spd,
        len,
        tier,
        widthScale,
        alphaScale,
        depthShade,
      });
      this.rainSpecAttr.setXYZ(i, widthScale, alphaScale, depthShade);
    }
    this.rainSpecAttr.needsUpdate = true;

    // 2. Ground Rain Ripples + Micro Splash Crowns (soft additive ringTex, zero hard donuts)
    const splashGeo = new THREE.PlaneGeometry(0.68, 0.68);
    splashGeo.rotateX(-Math.PI / 2);
    this.splashMat = new THREE.MeshBasicMaterial({
      map: textures.ringTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.splashMesh = new THREE.InstancedMesh(splashGeo, this.splashMat, MAX_SPLASH);
    this.splashMesh.frustumCulled = false;
    this.splashMesh.count = 0;

    const crownGeo = new THREE.PlaneGeometry(0.24, 0.22);
    this.crownMat = new THREE.MeshBasicMaterial({
      map: textures.flareTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.crownMesh = new THREE.InstancedMesh(crownGeo, this.crownMat, MAX_SPLASH);
    this.crownMesh.frustumCulled = false;
    this.crownMesh.count = 0;

    for (let i = 0; i < MAX_SPLASH; i++) {
      this.splashItems.push({ x: 0, z: 0, life: 0, maxLife: 0.34, scale: 0.8 + Math.random() * 0.45 });
    }

    // 3. Tumbling Petals / Leaves / Embers
    const petalGeo = new THREE.PlaneGeometry(0.18, 0.24);
    this.petalMat = new THREE.MeshBasicMaterial({
      map: textures.petalTex,
      color: 0xffd1dc,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.petalMesh = new THREE.InstancedMesh(petalGeo, this.petalMat, MAX_PETALS);
    this.petalMesh.frustumCulled = false;
    this.petalMesh.count = 0;
    for (let i = 0; i < MAX_PETALS; i++) {
      this.petalItems.push({
        ox: (Math.random() - 0.5) * BOX_W,
        oy: Math.random() * 8.5,
        oz: (Math.random() - 0.5) * BOX_D,
        ph: Math.random() * TAU,
        fall: 0.65 + Math.random() * 0.75,
        spin: 1.5 + Math.random() * 2.5,
        size: 0.75 + Math.random() * 0.65,
      });
    }

    // 4. Sunlit Dust Motes
    const dustGeo = new THREE.PlaneGeometry(0.14, 0.14);
    this.dustMat = new THREE.MeshBasicMaterial({
      map: textures.softCircleTex,
      color: 0xffe9aa,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.dustMesh = new THREE.InstancedMesh(dustGeo, this.dustMat, MAX_DUST);
    this.dustMesh.frustumCulled = false;
    this.dustMesh.count = 0;
    for (let i = 0; i < MAX_DUST; i++) {
      this.dustItems.push({
        ox: (Math.random() - 0.5) * BOX_W,
        oy: 0.4 + Math.random() * 5.2,
        oz: (Math.random() - 0.5) * BOX_D,
        ph: Math.random() * TAU,
        size: 0.7 + Math.random() * 0.85,
      });
    }

    // 5. 3D Snowflakes
    const snowGeo = new THREE.PlaneGeometry(0.15, 0.15);
    this.snowMat = new THREE.MeshBasicMaterial({
      map: textures.softCircleTex,
      color: 0xf1f5f9,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.snowMesh = new THREE.InstancedMesh(snowGeo, this.snowMat, MAX_SNOW);
    this.snowMesh.frustumCulled = false;
    this.snowMesh.count = 0;
    for (let i = 0; i < MAX_SNOW; i++) {
      this.snowItems.push({
        ox: (Math.random() - 0.5) * BOX_W,
        oy: Math.random() * BOX_H,
        oz: (Math.random() - 0.5) * BOX_D,
        ph: Math.random() * TAU,
        fall: 1.6 + Math.random() * 1.1,
        spin: 1.0 + Math.random() * 1.5,
        size: 0.65 + Math.random() * 0.8,
      });
    }

    // 6. Volumetric Layered World-Space FBM Mist (zero flat oval stickers, torch-lit scattering)
    const mistGeo = new THREE.PlaneGeometry(11.0, 8.2);
    const mistSpecData = new Float32Array(MAX_MIST * 3);
    this.mistSpecAttr = new THREE.InstancedBufferAttribute(mistSpecData, 3);
    mistGeo.setAttribute('aMistSpec', this.mistSpecAttr);

    this.mistMat = new THREE.ShaderMaterial({
      uniforms: {
        uMistDrift: { value: new THREE.Vector2(0, 0) },
        uCenterXz: { value: new THREE.Vector2(0, 0) },
        uFogColor: { value: new THREE.Color(0x3a4860) },
        uMistTint: { value: new THREE.Color(0x7c90ad) },
        uFireTint: { value: new THREE.Color(0xff9d42) },
        uMistOpacity: { value: 0.28 },
        uFirePositions: { value: this.firePositions },
        uFireCount: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aMistSpec;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        varying vec3 vMistSpec;

        void main() {
          vec4 worldPos4 = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWorldPos = worldPos4.xyz;
          vUv = uv;
          vMistSpec = aMistSpec;
          gl_Position = projectionMatrix * viewMatrix * worldPos4;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec2 uMistDrift;
        uniform vec2 uCenterXz;
        uniform vec3 uFogColor;
        uniform vec3 uMistTint;
        uniform vec3 uFireTint;
        uniform float uMistOpacity;
        uniform vec3 uFirePositions[6];
        uniform int uFireCount;

        varying vec3 vWorldPos;
        varying vec2 vUv;
        varying vec3 vMistSpec;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm2(vec2 p) {
          float v = 0.0;
          v += 0.62 * noise2(p);
          v += 0.38 * noise2(p * 2.07 + vec2(5.2, 1.3));
          return v;
        }

        void main() {
          vec2 radialVec = (vUv - 0.5) * 2.0;
          float r2 = dot(radialVec, radialVec);
          if (r2 >= 1.0) discard;
          float edge = pow(1.0 - r2, 1.65);

          vec2 p1 = vWorldPos.xz * 0.21 + uMistDrift + vec2(vMistSpec.x * 1.4, vMistSpec.x * 0.7);
          vec2 p2 = vWorldPos.xz * 0.46 - uMistDrift * 1.35 + vec2(3.1, 7.4);
          float n1 = fbm2(p1);
          float n2 = fbm2(p2);
          float wisp = smoothstep(0.18, 0.78, n1 * 0.62 + n2 * 0.38);

          float heroDist = length(vWorldPos.xz - uCenterXz);
          float heroPocket = mix(0.28, 1.0, smoothstep(0.95, 3.8, heroDist));

          float fireGlow = 0.0;
          for (int k = 0; k < 6; k++) {
            if (k >= uFireCount) break;
            float fd = length(vWorldPos.xz - uFirePositions[k].xz);
            fireGlow += exp(-fd * fd * 0.085);
          }

          vec3 baseCol = mix(uFogColor, uMistTint, 0.48 + n2 * 0.3);
          vec3 col = mix(baseCol, uFireTint, clamp(fireGlow * 0.58, 0.0, 0.7));

          float alpha = edge * wisp * heroPocket * vMistSpec.y * uMistOpacity * (1.0 + clamp(fireGlow * 0.38, 0.0, 0.42));
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.mistMesh = new THREE.InstancedMesh(mistGeo, this.mistMat, MAX_MIST);
    this.mistMesh.frustumCulled = false;
    this.mistMesh.count = 0;
    for (let i = 0; i < MAX_MIST; i++) {
      const stratum = i % 4; // 4 staggered horizontal strata from ground hug (0.14) to drifting veil (1.04)
      const item: MistItem = {
        ox: (Math.random() - 0.5) * MIST_BOX_W,
        oz: (Math.random() - 0.5) * MIST_BOX_D,
        oy: 0.14 + stratum * 0.28 + (i % 3) * 0.04,
        ph: Math.random() * TAU,
        scale: 0.85 + stratum * 0.12 + Math.random() * 0.55,
        spd: 0.3 + stratum * 0.1 + Math.random() * 0.35,
        tiltX: -Math.PI / 2,
        yaw: (Math.random() - 0.5) * TAU,
        weight: stratum === 0 ? 1.0 : stratum === 1 ? 0.9 : stratum === 2 ? 0.78 : 0.64,
      };
      this.mistItems.push(item);
      this.mistSpecAttr.setXYZ(i, item.ph, item.weight, item.spd);
    }
    this.mistSpecAttr.needsUpdate = true;

    scene.add(
      this.rainMesh,
      this.splashMesh,
      this.crownMesh,
      this.petalMesh,
      this.dustMesh,
      this.snowMesh,
      this.mistMesh
    );
  }

  public update(params: {
    dt: number;
    gameTime: number;
    centerX: number;
    centerZ: number;
    sun: SunLightingState;
    weather: EffectiveWeatherVisuals;
    quality: RenderQualityBudget;
    worldId: WorldId;
    lightningFlash: number;
    torches?: readonly { x: number; y: number }[];
  }): void {
    const {
      dt,
      gameTime,
      centerX,
      centerZ,
      sun,
      weather,
      quality,
      worldId,
      lightningFlash,
      torches,
    } = params;

    // Collect up to MAX_MIST_FIRES nearest torches in Three.js world space (zero allocations)
    let fireCount = 0;
    if (torches && torches.length > 0) {
      const maxFireDistSq = 22 * 22;
      for (let i = 0; i < torches.length; i++) {
        const tx = torches[i].x / PX_PER_UNIT;
        const tz = torches[i].y / PX_PER_UNIT;
        const dx = tx - centerX;
        const dz = tz - centerZ;
        const d2 = dx * dx + dz * dz;
        if (d2 > maxFireDistSq) continue;

        if (fireCount < MAX_MIST_FIRES) {
          this.firePositions[fireCount].set(tx, 1.1, tz);
          this.nearestFireDistSq[fireCount] = d2;
          fireCount++;
        } else {
          let worstIdx = 0;
          let worstD2 = this.nearestFireDistSq[0];
          for (let k = 1; k < MAX_MIST_FIRES; k++) {
            if (this.nearestFireDistSq[k] > worstD2) {
              worstD2 = this.nearestFireDistSq[k];
              worstIdx = k;
            }
          }
          if (d2 < worstD2) {
            this.firePositions[worstIdx].set(tx, 1.1, tz);
            this.nearestFireDistSq[worstIdx] = d2;
          }
        }
      }
    }

    // 1. Update FogExp2 & Scene Background smoothly
    const fogParams = computeWeatherFogParams(sun, weather, worldId);
    const flashBoost = lightningFlash > 0.02 ? lightningFlash * 0.55 : 0;
    const fr = clamp(fogParams.fogColor[0] / 255 + flashBoost, 0, 1);
    const fg = clamp(fogParams.fogColor[1] / 255 + flashBoost, 0, 1);
    const fb = clamp(fogParams.fogColor[2] / 255 + flashBoost * 1.08, 0, 1);
    this.fog.color.setRGB(fr, fg, fb);
    this.fog.density =
      quality.weatherQuality === 'off' ? (worldId === 'dungeon' ? 0.014 : 0.0035) : fogParams.fogDensity;

    this.bgColor.setRGB(
      clamp(fogParams.skyColor[0] / 255 + flashBoost * 0.65, 0, 1),
      clamp(fogParams.skyColor[1] / 255 + flashBoost * 0.65, 0, 1),
      clamp(fogParams.skyColor[2] / 255 + flashBoost * 0.75, 0, 1)
    );

    const w = weather.weights;
    const windU = weather.windX / 32;
    const particleBudget = quality.particleScale;
    const weatherScale =
      quality.weatherQuality === 'off' ? 0 : quality.weatherParticleScale;
    const ambientScale =
      quality.particleQuality === 'off' ? 0 : clamp(quality.ambientParticleCap / 60, 0, 1.4);
    const dayVisibility = clamp(0.28 + sun.directLightStrength * 0.72 + sun.moonStrength * 0.16, 0.28, 1.0);

    // 2. Velocity-Aligned Rain Streaks & Ground Ripples/Crowns
    const rainWeight = clamp(w.drizzle * 0.72 + w.thunderstorm * 1.0, 0, 1);
    const rainCount =
      weatherScale > 0 && rainWeight > 0.02 && worldId !== 'dungeon'
        ? Math.min(MAX_RAIN, Math.round(rainWeight * MAX_RAIN * weatherScale))
        : 0;
    const rainWindX = windU * (0.95 + w.thunderstorm * 1.9);
    const avgFallSpeed = 19 + w.thunderstorm * 6;

    for (let i = 0; i < rainCount; i++) {
      const it = this.rainItems[i];
      const tierSpeedMult = 0.85 + w.thunderstorm * 0.32;
      it.oy -= it.spd * tierSpeedMult * dt;
      it.ox += rainWindX * (it.tier === 0 ? 1.05 : 0.88) * dt;
      if (it.oy <= 0.05) {
        it.oy += RAIN_BOX_H;
        it.ox = wrapOffset((Math.random() - 0.5) * RAIN_BOX_W, RAIN_BOX_W * 0.5);
        it.oz = wrapOffset((Math.random() - 0.5) * RAIN_BOX_D, RAIN_BOX_D * 0.5);
        if (weatherScale >= 0.42 && i % 3 === 0) {
          const sp = this.splashItems[this.splashCursor];
          this.splashCursor = (this.splashCursor + 1) % MAX_SPLASH;
          sp.x = centerX + it.ox;
          sp.z = centerZ + it.oz;
          sp.life = sp.maxLife;
        }
      } else {
        it.ox = wrapOffset(it.ox, RAIN_BOX_W * 0.5);
      }

      this.dummy.position.set(centerX + it.ox, it.oy, centerZ + it.oz);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, it.len * (0.94 + w.thunderstorm * 0.28), 1);
      this.dummy.updateMatrix();
      this.rainMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.rainMesh.count = rainCount;
    this.rainMesh.visible = rainCount > 0;
    if (rainCount > 0) {
      const u = this.rainMat.uniforms;
      (u.uRainVel.value as THREE.Vector2).set(rainWindX, avgFallSpeed);
      const rainR = clamp((154 + sun.directLightStrength * 74) / 255, 0.52, 0.9);
      const rainG = clamp((184 + sun.directLightStrength * 60) / 255, 0.64, 0.95);
      const rainB = clamp((222 + sun.directLightStrength * 32) / 255, 0.78, 1.0);
      (u.uRainColor.value as THREE.Color).setRGB(rainR, rainG, rainB);
      u.uRainOpacity.value = clamp((0.36 + rainWeight * 0.36) * (0.76 + dayVisibility * 0.24), 0.32, 0.74);
      u.uLightningFlash.value = lightningFlash;
      u.uFireCount.value = fireCount;
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }

    let splashCount = 0;
    let crownCount = 0;
    if (rainCount > 0) {
      const splashTone = clamp(0.32 + sun.directLightStrength * 0.48 + lightningFlash * 0.5, 0.3, 0.85);
      for (let i = 0; i < MAX_SPLASH; i++) {
        const sp = this.splashItems[i];
        if (sp.life <= 0) continue;
        sp.life = Math.max(0, sp.life - dt);
        const prog = 1 - sp.life / sp.maxLife;
        const fade = (1 - prog) * (1 - prog);

        this.dummy.position.set(sp.x, 0.032, sp.z);
        this.dummy.rotation.set(0, 0, 0);
        const sc = (0.3 + prog * 1.15) * sp.scale;
        this.dummy.scale.set(sc, 1, sc);
        this.dummy.updateMatrix();
        this.splashMesh.setMatrixAt(splashCount, this.dummy.matrix);
        this.colorScratch.setRGB(
          splashTone * 0.74 * fade,
          splashTone * 0.88 * fade,
          splashTone * 1.0 * fade
        );
        this.splashMesh.setColorAt(splashCount, this.colorScratch);
        splashCount++;

        if (prog < 0.52) {
          const cProg = prog / 0.52;
          const cArc = Math.sin(cProg * Math.PI);
          const cFade = (1 - cProg) * splashTone;
          this.dummy.position.set(sp.x, 0.045 + cArc * 0.11, sp.z);
          this.dummy.rotation.set(-0.55, 0, 0);
          this.dummy.scale.set(0.6 + cProg * 0.7, 0.45 + cArc * 0.85, 1);
          this.dummy.updateMatrix();
          this.crownMesh.setMatrixAt(crownCount, this.dummy.matrix);
          this.colorScratch.setRGB(cFade * 0.82, cFade * 0.92, cFade * 1.0);
          this.crownMesh.setColorAt(crownCount, this.colorScratch);
          crownCount++;
        }
      }
    }
    this.splashMesh.count = splashCount;
    this.splashMesh.visible = splashCount > 0;
    if (splashCount > 0) {
      this.splashMesh.instanceMatrix.needsUpdate = true;
      if (this.splashMesh.instanceColor) this.splashMesh.instanceColor.needsUpdate = true;
    }
    this.crownMesh.count = crownCount;
    this.crownMesh.visible = crownCount > 0;
    if (crownCount > 0) {
      this.crownMesh.instanceMatrix.needsUpdate = true;
      if (this.crownMesh.instanceColor) this.crownMesh.instanceColor.needsUpdate = true;
    }

    // 3. Tumbling Petals / Leaves / Embers (Clear / Breeze / World2 Embers / Dungeon Motes)
    const isW2 = worldId === 'world2';
    const isDungeon = worldId === 'dungeon';
    const petalStrength = isDungeon
      ? 0.35
      : isW2
      ? clamp(0.45 + w.breeze * 0.5, 0, 1)
      : clamp(w.clear * 0.38 + w.breeze * 1.0, 0, 1);
    const petalCount =
      ambientScale > 0 && petalStrength > 0.04
        ? Math.min(MAX_PETALS, Math.round(petalStrength * 145 * ambientScale))
        : 0;
    const petalWorldKey = `${worldId}:${petalCount}`;
    const updatePetalColors = this.lastPetalWorldKey !== petalWorldKey && petalCount > 0;
    if (updatePetalColors) this.lastPetalWorldKey = petalWorldKey;

    for (let i = 0; i < petalCount; i++) {
      const it = this.petalItems[i];
      if (isW2) {
        it.oy += it.fall * 0.9 * dt;
        if (it.oy > 8.5) it.oy -= 8.5;
      } else {
        it.oy -= it.fall * dt;
        if (it.oy < 0.08) it.oy += 8.5;
      }
      it.ox = wrapOffset(it.ox + (windU * 0.7 + Math.sin(gameTime * 1.4 + it.ph) * 0.45) * dt, BOX_W * 0.5);
      it.oz = wrapOffset(it.oz + Math.cos(gameTime * 1.1 + it.ph) * 0.28 * dt, BOX_D * 0.5);

      this.dummy.position.set(centerX + it.ox, it.oy, centerZ + it.oz);
      this.dummy.rotation.set(
        gameTime * it.spin + it.ph,
        gameTime * it.spin * 0.7 + it.ph,
        Math.sin(gameTime * 2 + it.ph) * 0.8
      );
      this.dummy.scale.setScalar(it.size);
      this.dummy.updateMatrix();
      this.petalMesh.setMatrixAt(i, this.dummy.matrix);

      if (updatePetalColors) {
        if (isW2) {
          this.colorScratch.setHex(i % 3 === 0 ? 0xfbbf24 : 0xf97316);
        } else if (isDungeon) {
          this.colorScratch.setHex(i % 2 === 0 ? 0xa5b4fc : 0x38bdf8);
        } else {
          this.colorScratch.setHex(i % 4 === 0 ? 0xfef08a : i % 3 === 0 ? 0xfda4af : 0xfbcfe8);
        }
        this.petalMesh.setColorAt(i, this.colorScratch);
      }
    }
    this.petalMesh.count = petalCount;
    this.petalMesh.visible = petalCount > 0;
    if (petalCount > 0) {
      this.petalMesh.instanceMatrix.needsUpdate = true;
      if (updatePetalColors && this.petalMesh.instanceColor) this.petalMesh.instanceColor.needsUpdate = true;
    }

    // 4. Sunlit Golden Dust Motes
    const dustWeight = isDungeon
      ? 0.42
      : clamp(sun.directLightStrength * weather.sunAttenuation, 0, 1);
    const dustCount =
      particleBudget > 0 && dustWeight > 0.1
        ? Math.min(MAX_DUST, Math.round(dustWeight * 95 * Math.max(0.38, ambientScale)))
        : 0;
    for (let i = 0; i < dustCount; i++) {
      const it = this.dustItems[i];
      it.ox = wrapOffset(it.ox + Math.sin(gameTime * 0.6 + it.ph) * 0.18 * dt, BOX_W * 0.5);
      it.oz = wrapOffset(it.oz + Math.cos(gameTime * 0.5 + it.ph) * 0.16 * dt, BOX_D * 0.5);
      const fy = it.oy + Math.sin(gameTime * 1.3 + it.ph) * 0.25;
      this.dummy.position.set(centerX + it.ox, fy, centerZ + it.oz);
      this.dummy.rotation.set(-0.5, 0, 0);
      const twinkle = 0.68 + Math.sin(gameTime * 3.1 + it.ph) * 0.32;
      this.dummy.scale.setScalar(it.size * twinkle);
      this.dummy.updateMatrix();
      this.dustMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.dustMesh.count = dustCount;
    this.dustMesh.visible = dustCount > 0;
    if (dustCount > 0) {
      this.dustMat.opacity = clamp(0.2 + sun.warmth * 0.14, 0.18, 0.34);
      this.dustMesh.instanceMatrix.needsUpdate = true;
    }

    // 5. Snowflakes
    const snowCount =
      weatherScale > 0 && w.snow > 0.03 && !isDungeon
        ? Math.min(MAX_SNOW, Math.round(w.snow * 210 * weatherScale))
        : 0;
    for (let i = 0; i < snowCount; i++) {
      const it = this.snowItems[i];
      it.oy -= it.fall * dt;
      if (it.oy < 0.05) it.oy += BOX_H;
      it.ox = wrapOffset(
        it.ox + (windU * 0.4 + Math.sin(gameTime * 1.9 + it.ph) * 0.65) * dt,
        BOX_W * 0.5
      );
      it.oz = wrapOffset(it.oz + Math.cos(gameTime * 1.4 + it.ph) * 0.4 * dt, BOX_D * 0.5);
      this.dummy.position.set(centerX + it.ox, it.oy, centerZ + it.oz);
      this.dummy.rotation.set(-0.4, gameTime + it.ph, 0);
      this.dummy.scale.setScalar(it.size);
      this.dummy.updateMatrix();
      this.snowMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.snowMesh.count = snowCount;
    this.snowMesh.visible = snowCount > 0;
    if (snowCount > 0) this.snowMesh.instanceMatrix.needsUpdate = true;

    // 6. Volumetric Layered World-Space FBM Mist (fog / storm valley mist / dungeon haze)
    const mistStrength = clamp(
      w.fog * 1.0 + Math.max(0, weather.fogHaze - 0.14) * 0.55 + (isDungeon ? 0.32 : 0),
      0,
      1
    );
    const mistCount =
      weatherScale > 0 && mistStrength > 0.14
        ? Math.min(MAX_MIST, Math.round(mistStrength * MAX_MIST * Math.max(0.5, weatherScale)))
        : 0;

    this.mistDriftX += (windU * 0.24 + 0.14) * dt;
    this.mistDriftZ += Math.sin(gameTime * 0.22) * 0.08 * dt;

    for (let i = 0; i < mistCount; i++) {
      const it = this.mistItems[i];
      it.ox = wrapOffset(it.ox + (windU * 0.18 + it.spd * 0.22) * dt, MIST_BOX_W * 0.5);
      this.dummy.position.set(centerX + it.ox, it.oy, centerZ + it.oz);
      this.dummy.rotation.set(it.tiltX, 0, it.yaw + Math.sin(gameTime * 0.12 + it.ph) * 0.08);
      this.dummy.scale.set(it.scale, it.scale, 1);
      this.dummy.updateMatrix();
      this.mistMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mistMesh.count = mistCount;
    this.mistMesh.visible = mistCount > 0;
    if (mistCount > 0) {
      const mu = this.mistMat.uniforms;
      (mu.uMistDrift.value as THREE.Vector2).set(this.mistDriftX, this.mistDriftZ);
      (mu.uCenterXz.value as THREE.Vector2).set(centerX, centerZ);
      (mu.uFogColor.value as THREE.Color).setRGB(fr, fg, fb);
      const mtScale = clamp(0.45 + sun.directLightStrength * 0.55, 0.42, 1.0);
      (mu.uMistTint.value as THREE.Color).setRGB(
        clamp(fr * 1.12 + 0.18 * mtScale, 0, 1),
        clamp(fg * 1.14 + 0.2 * mtScale, 0, 1),
        clamp(fb * 1.16 + 0.24 * mtScale, 0, 1)
      );
      mu.uMistOpacity.value = clamp(
        (0.11 + mistStrength * 0.3) * (0.72 + sun.directLightStrength * 0.36),
        0.09,
        0.44
      );
      mu.uFireCount.value = fireCount;
      this.mistMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    for (const m of [
      this.rainMesh,
      this.splashMesh,
      this.crownMesh,
      this.petalMesh,
      this.dustMesh,
      this.snowMesh,
      this.mistMesh,
    ]) {
      m.geometry.dispose();
    }
    this.rainMat.dispose();
    this.splashMat.dispose();
    this.crownMat.dispose();
    this.petalMat.dispose();
    this.dustMat.dispose();
    this.snowMat.dispose();
    this.mistMat.dispose();
  }
}
