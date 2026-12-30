import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { EffectiveWeatherVisuals, RenderQualityBudget, SunLightingState, WorldId } from '../../game/types';
import { clampNum } from './math';

export interface ThreePostUpdateParams {
  quality: RenderQualityBudget;
  sun: SunLightingState;
  weather: EffectiveWeatherVisuals;
  worldId: WorldId;
  sunScreenUv: THREE.Vector2;
  gameTime: number;
  lightningFlash: number;
}

export interface ThreePostStatus {
  composerEnabled: boolean;
  bloomActive: boolean;
  sunShaftsActive: boolean;
  dofActive: boolean;
  cinemaGradeActive: boolean;
  fallbackActive: boolean;
}

/**
 * Unified single-pass HD-2D Cinema Shader (linear HDR before OutputPass).
 * Merges:
 * 1. Crisp Tilt-Shift Depth of Field (wide razor-sharp center band, subtle edge falloff only)
 * 2. Restrained corner golden-hour sunlight warmth (saves an entire fullscreen render-target pass!)
 * 3. Octopath-style Warm-Highlight / Cool-Indigo Shadow split-toning & crisp filmic S-curve
 * 4. Atmospheric edge vignette anchoring focus on hero & combat arena
 */
const Hd2dCinemaShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uAspect: { value: 1.6 },
    uDofAmount: { value: 0.0 },
    uFocusY: { value: 0.5 },
    uSunUv: { value: new THREE.Vector2(1.04, 1.04) },
    uShaftColor: { value: new THREE.Color(1.0, 0.84, 0.56) },
    uShaftIntensity: { value: 0.0 },
    uTime: { value: 0.0 },
    uGradeAmount: { value: 0.0 },
    uWarmth: { value: 0.0 },
    uNightMix: { value: 0.0 },
    uContrast: { value: 1.0 },
    uVignette: { value: 0.0 },
    uSunTint: { value: new THREE.Color(1.0, 0.9, 0.75) },
    uShadowTint: { value: new THREE.Color(0.12, 0.18, 0.34) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uTexelSize;
    uniform float uAspect;
    uniform float uDofAmount;
    uniform float uFocusY;
    uniform vec2 uSunUv;
    uniform vec3 uShaftColor;
    uniform float uShaftIntensity;
    uniform float uTime;
    uniform float uGradeAmount;
    uniform float uWarmth;
    uniform float uNightMix;
    uniform float uContrast;
    uniform float uVignette;
    uniform vec3 uSunTint;
    uniform vec3 uShadowTint;
    varying vec2 vUv;

    void main() {
      vec4 center = texture2D(tDiffuse, vUv);
      vec3 col = center.rgb;

      // 1. Crisp HD-2D Tilt-Shift Depth of Field (wide razor-sharp center band)
      if (uDofAmount > 0.01) {
        float focusDist = abs(vUv.y - uFocusY) * 1.05 + abs(vUv.x - 0.5) * 0.18;
        float coc = smoothstep(0.40, 0.74, focusDist) * uDofAmount;
        if (coc > 0.02) {
          vec2 r = uTexelSize * (0.85 + coc * 1.75);
          vec3 acc = col * 0.36;
          acc += texture2D(tDiffuse, clamp(vUv + vec2( r.x,  0.65 * r.y), 0.001, 0.999)).rgb * 0.16;
          acc += texture2D(tDiffuse, clamp(vUv + vec2(-r.x, -0.65 * r.y), 0.001, 0.999)).rgb * 0.16;
          acc += texture2D(tDiffuse, clamp(vUv + vec2( 0.65 * r.x, -r.y), 0.001, 0.999)).rgb * 0.16;
          acc += texture2D(tDiffuse, clamp(vUv + vec2(-0.65 * r.x,  r.y), 0.001, 0.999)).rgb * 0.16;
          col = mix(col, acc, clamp(coc, 0.0, 0.42));
        }
      }

      // 2. Restrained directional corner sunlit warmth (merged pass: zero extra RT blit!)
      if (uShaftIntensity > 0.008) {
        vec2 delta = vUv - uSunUv;
        delta.x *= uAspect;
        float dist = length(delta);
        float cornerFade = exp(-dist * 3.0);
        if (cornerFade > 0.02) {
          float shimmer = 0.94 + 0.06 * sin(uTime * 0.25 + delta.x * 2.1 - delta.y * 1.3);
          col += uShaftColor * (cornerFade * shimmer * uShaftIntensity * 0.075);
        }
      }

      // 3. Octopath-style Split-Tone Grading & Crisp Filmic Contrast
      if (uGradeAmount > 0.01) {
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float shadowMask = clamp(1.0 - smoothstep(0.02, 0.36, luma), 0.0, 1.0);
        float highMask = clamp(smoothstep(0.32, 0.96, luma), 0.0, 1.0);

        // Preserve cool sapphire-indigo shadow depth without lifting blacks into gray fog
        vec3 deepShadowMul = mix(vec3(1.0), vec3(0.84, 0.91, 1.12) * (0.72 + uShadowTint * 0.55), 0.38 * uGradeAmount);
        vec3 warmHighMul = mix(vec3(1.0), uSunTint * vec3(1.06, 1.02, 0.95), (0.12 + uWarmth * 0.16) * uGradeAmount);

        vec3 graded = col * mix(vec3(1.0), deepShadowMul, shadowMask) * mix(vec3(1.0), warmHighMul, highMask);

        // Clean filmic S-curve contrast around mid-pivot
        vec3 pivoted = max(vec3(0.0), (graded - 0.17) * mix(1.0, uContrast, uGradeAmount) + 0.17);

        // Rich, tasteful saturation preserving lush greens, golden stone, and cobalt magic
        float gradedLuma = dot(pivoted, vec3(0.2126, 0.7152, 0.0722));
        float satBoost = 1.0 + (0.14 + uWarmth * 0.10 - uNightMix * 0.03) * uGradeAmount;
        graded = mix(vec3(gradedLuma), pivoted, satBoost);
        col = mix(col, max(vec3(0.0), graded), uGradeAmount);
      }

      // 4. Soft Atmospheric Vignette focusing attention on central hero/combat zone
      if (uVignette > 0.005) {
        vec2 centered = (vUv - 0.5) * vec2(1.06, 1.0);
        float rDist = length(centered);
        float vig = smoothstep(0.46, 0.98, rDist) * uVignette * 0.92;
        vec3 vigTint = mix(vec3(0.03, 0.05, 0.11), uShadowTint * 0.45, 0.45);
        col = mix(col, col * vigTint, clamp(vig, 0.0, 0.64));
      }

      gl_FragColor = vec4(max(vec3(0.0), col), center.a);
    }
  `,
};

export class ThreePost {
  private readonly composer: EffectComposer | null = null;
  private readonly bloomPass: UnrealBloomPass | null = null;
  private readonly cinemaPass: ShaderPass | null = null;
  private readonly outputPass: OutputPass | null = null;

  private fallbackActive = false;
  private bloomScale = 0.28;
  private status: ThreePostStatus = {
    composerEnabled: false,
    bloomActive: false,
    sunShaftsActive: false,
    dofActive: false,
    cinemaGradeActive: false,
    fallbackActive: false,
  };

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    vw: number,
    vh: number,
    dpr: number,
    isSoftwareGl: boolean,
    opts?: { allowComposer?: boolean; bloomScale?: number }
  ) {
    this.bloomScale = clampNum(opts?.bloomScale ?? 0.26, 0.2, 0.34);
    if (isSoftwareGl || opts?.allowComposer === false) {
      return;
    }

    try {
      const composer = new EffectComposer(renderer);
      const postDpr = Math.min(dpr, 1.0);
      composer.setPixelRatio(postDpr);
      composer.setSize(vw, vh);

      const renderPass = new RenderPass(scene, camera);
      const bloomW = Math.max(1, Math.floor(vw * this.bloomScale));
      const bloomH = Math.max(1, Math.floor(vh * this.bloomScale));
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(bloomW, bloomH),
        0.13,
        0.34,
        1.14
      );
      const cinemaPass = new ShaderPass(Hd2dCinemaShader);
      cinemaPass.uniforms.uAspect.value = vw / Math.max(1, vh);
      cinemaPass.uniforms.uTexelSize.value.set(1 / Math.max(1, vw), 1 / Math.max(1, vh));
      const outputPass = new OutputPass();

      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      // EffectComposer.addPass overwrites pass size to full viewport; restore scaled bloom resolution
      bloomPass.setSize(bloomW, bloomH);
      composer.addPass(cinemaPass);
      composer.addPass(outputPass);

      this.composer = composer;
      this.bloomPass = bloomPass;
      this.cinemaPass = cinemaPass;
      this.outputPass = outputPass;
    } catch {
      this.fallbackActive = true;
      this.composer?.dispose();
      this.composer = null;
      this.bloomPass = null;
      this.cinemaPass = null;
      this.outputPass = null;
    }
  }

  public resize(vw: number, vh: number, dpr: number): void {
    if (!this.composer || this.fallbackActive) return;
    try {
      const postDpr = Math.min(dpr, 1.0);
      this.composer.setPixelRatio(postDpr);
      this.composer.setSize(vw, vh);
      this.bloomPass?.setSize(
        Math.max(1, Math.floor(vw * this.bloomScale)),
        Math.max(1, Math.floor(vh * this.bloomScale))
      );
      if (this.cinemaPass) {
        this.cinemaPass.uniforms.uAspect.value = vw / Math.max(1, vh);
        this.cinemaPass.uniforms.uTexelSize.value.set(1 / Math.max(1, vw), 1 / Math.max(1, vh));
      }
    } catch {
      this.fallbackActive = true;
    }
  }

  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    params: ThreePostUpdateParams
  ): void {
    const { quality, sun, weather, worldId, sunScreenUv, gameTime, lightningFlash } = params;
    const isOff = quality.lightingQuality === 'off';
    const isDungeon = worldId === 'dungeon';

    const wantComposer =
      Boolean(this.composer) &&
      !this.fallbackActive &&
      quality.useWebGlPost &&
      !isOff;

    if (!wantComposer || !this.composer) {
      this.status = {
        composerEnabled: false,
        bloomActive: false,
        sunShaftsActive: false,
        dofActive: false,
        cinemaGradeActive: false,
        fallbackActive: this.fallbackActive,
      };
      renderer.render(scene, camera);
      return;
    }

    // 1. Silky high-threshold HDR Bloom (smooth day/night threshold transition so torches bloom richly at night)
    const bloomActive = Boolean(this.bloomPass && quality.bloomStrength >= 0.04);
    if (this.bloomPass) {
      this.bloomPass.enabled = bloomActive;
      if (bloomActive) {
        const dayRatio = isDungeon ? 0 : clampNum(sun.directLightStrength / 0.45, 0, 1);
        const smoothDayRatio = dayRatio * dayRatio * (3 - 2 * dayRatio);
        const dayThreshold = clampNum(1.18 - sun.warmth * 0.08, 1.08, 1.24);
        const nightThreshold = 0.88;
        this.bloomPass.strength = clampNum(
          0.06 + quality.bloomStrength * 0.42 + sun.warmth * 0.04 + (1 - smoothDayRatio) * 0.04,
          0.06,
          0.25
        );
        this.bloomPass.radius = clampNum(0.28 + sun.warmth * 0.12 + (1 - smoothDayRatio) * 0.06, 0.26, 0.48);
        this.bloomPass.threshold = nightThreshold + (dayThreshold - nightThreshold) * smoothDayRatio;
      }
    }

    // 2. Unified single-pass DOF + Corner Golden Warmth + Split-Tone Grading + Vignette
    const shaftAmt =
      isDungeon || sun.directLightStrength <= 0.08
        ? 0
        : clampNum(
            quality.sunShaftStrength *
              sun.sunbeamStrength *
              clampNum(weather.sunAttenuation * 0.85, 0, 1) *
              0.65,
            0,
            0.38
          );
    const sunShaftsActive = shaftAmt > 0.012;
    const dofActive = Boolean(this.cinemaPass && quality.dofStrength > 0.02);
    const cinemaGradeActive = Boolean(
      this.cinemaPass && (quality.colorGradingStrength > 0.02 || quality.vignetteStrength > 0.02)
    );

    if (this.cinemaPass) {
      const enabled = dofActive || cinemaGradeActive || sunShaftsActive;
      this.cinemaPass.enabled = enabled;
      if (enabled) {
        const u = this.cinemaPass.uniforms;
        u.uDofAmount.value = quality.dofStrength;
        u.uFocusY.value = 0.5;
        u.uShaftIntensity.value = sunShaftsActive ? shaftAmt : 0;
        if (sunShaftsActive) {
          const cornerX = sunScreenUv.x >= 0.5 ? 1.05 : -0.05;
          u.uSunUv.value.set(cornerX, clampNum(sunScreenUv.y + 0.16, 0.96, 1.12));
          const [sr, sg, sb] = sun.sunColorRgb;
          u.uShaftColor.value.setRGB(
            clampNum(sr / 255, 0, 1),
            clampNum((sg / 255) * 0.94, 0, 1),
            clampNum((sb / 255) * 0.82, 0, 1)
          );
          u.uTime.value = gameTime;
        }
        u.uGradeAmount.value = quality.colorGradingStrength;
        u.uWarmth.value = sun.warmth;
        u.uNightMix.value = clampNum(1 - sun.directLightStrength, 0, 1);
        const flashContrast = lightningFlash > 0.05 ? 0.05 : 0;
        u.uContrast.value = clampNum(
          1.08 + (weather.contrastScale - 1.0) * 0.55 + sun.warmth * 0.08 + flashContrast,
          0.96,
          1.2
        );
        u.uVignette.value = quality.vignetteStrength;
        const [sr, sg, sb] = sun.sunColorRgb;
        const [shr, shg, shb] = sun.shadowTintRgb;
        u.uSunTint.value.setRGB(sr / 255, sg / 255, sb / 255);
        u.uShadowTint.value.setRGB(shr / 255, shg / 255, shb / 255);
      }
    }

    try {
      this.composer.render();
      this.status = {
        composerEnabled: true,
        bloomActive,
        sunShaftsActive,
        dofActive,
        cinemaGradeActive,
        fallbackActive: this.fallbackActive,
      };
    } catch {
      this.fallbackActive = true;
      this.status = {
        composerEnabled: false,
        bloomActive: false,
        sunShaftsActive: false,
        dofActive: false,
        cinemaGradeActive: false,
        fallbackActive: true,
      };
      renderer.render(scene, camera);
    }
  }

  public getStatus(): ThreePostStatus {
    return this.status;
  }

  public dispose(): void {
    this.bloomPass?.dispose();
    this.cinemaPass?.dispose();
    this.outputPass?.dispose();
    this.composer?.dispose();
  }
}
