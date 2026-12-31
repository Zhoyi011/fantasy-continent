import * as THREE from 'three';
import type { BossEntity, WarningEntity } from '../entities';
import { clamp, TAU, type TileSpriteAtlas, type WorldData } from '../world';
import type {
  EffectiveWeatherVisuals,
  GraphicsPresetId,
  WeatherKind,
  WorldId,
} from '../../game/types';
import {
  buildSpatialGrid,
  PX_PER_UNIT,
  selectNearestFromGrid,
  selectNearestIndices,
  type NearestCandidate,
  type SpatialGrid,
} from './math';
import {
  bakeTerrainChunkCanvas,
  buildChunkWaterSurfaceData,
  CHUNK_TILES,
  computeChunkFogSignature,
  getWorldWaterTint,
  ProceduralTextureBank,
} from './ThreeTextures';
import {
  buildRockClusterGeometry,
  buildTreeGeometries,
} from './environmentGeometry';
import {
  collectVisibleFoliage,
  FLOWER_MAX_VISIBLE_CLUSTERS,
  GRASS_MAX_VISIBLE_TUFTS,
  type FlowerScatterItem,
  type GrassScatterItem,
} from './grassScatter';
import {
  buildAltarGeometries,
  buildPortalArchGeometries,
  buildSocialBoardGeometries,
} from './landmarkGeometry';
import { createSocialBoardTexture } from './portalPreview';
import {
  buildWorldDataCacheKey,
  ThreePortalWindow,
  type PortalWindowRenderStatus,
  type PrebakedChunkTransfer,
} from './ThreePortalWindow';

interface CachedChunk {
  cx: number;
  cy: number;
  key: string;
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  terrainMesh: THREE.Mesh;
  waterMesh: THREE.Mesh | null;
  fogRev: number;
  fogSig: number;
  lastUsedFrame: number;
}

const MAX_CHUNKS = 42;
const MAX_VISIBLE_TREES = 480;
const MAX_VISIBLE_ROCKS = 220;
const PROP_CULL_RADIUS_SQ = 22 * 22;
const MAX_TORCHES = 24;
const MAX_TORCH_SPARKS = 72;
const MAX_CHESTS = 32;
const MAX_SIGNPOSTS = 24;

interface TorchSparkItem {
  tx: number;
  tz: number;
  age: number;
  life: number;
  driftX: number;
  driftZ: number;
  phase: number;
}

export class ThreeWorld {
  private readonly root = new THREE.Group();
  private readonly chunkGroup = new THREE.Group();
  private readonly propGroup = new THREE.Group();
  private readonly sigilGroup = new THREE.Group();
  private readonly chunks = new Map<string, CachedChunk>();
  private readonly chunkPool: CachedChunk[] = [];
  private readonly maxPooledChunks = 24;

  private readonly chunkGeo: THREE.PlaneGeometry;
  private readonly terrainNormalScale = new THREE.Vector2(0.32, 0.32);
  private readonly waterMat: THREE.MeshStandardMaterial;
  private readonly waterUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.72, 0.5).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.9, 0.74) },
    uShallowColor: { value: new THREE.Color(0x52d6e8) },
    uFoamColor: { value: new THREE.Color(0xf0f9ff) },
    uSpecularStrength: { value: 1.0 },
    uWetness: { value: 0.1 },
    uRtStrength: { value: 0.0 },
  };
  private readonly terrainNormalMap: THREE.CanvasTexture;
  private readonly terrainRoughnessMap: THREE.CanvasTexture;

  private decoWorldKey = '';
  // Merged composite instanced props: trees (4 -> 2 draw calls), rocks (2 -> 1 draw call)
  private treeWoodMesh!: THREE.InstancedMesh;
  private treeCanopyMesh!: THREE.InstancedMesh;
  private treeCanopyDepthMat!: THREE.MeshDepthMaterial;
  private rockClusterMesh!: THREE.InstancedMesh;
  private rockEntries: { x: number; z: number; sc: number; rot: number; squash: number; tint: number }[] = [];
  private treeEntries: { x: number; z: number; scXZ: number; scY: number; rot: number; tint: number }[] = [];
  private treeGrid: SpatialGrid = { cellSize: CHUNK_TILES, cells: new Map() };
  private rockGrid: SpatialGrid = { cellSize: CHUNK_TILES, cells: new Map() };
  private visibleTreeIndices: number[] = [];
  private visibleRockIndices: number[] = [];
  private readonly nearestScratch: NearestCandidate[] = [];
  private readonly propIdxScratch: number[] = [];
  private readonly propPosScratch: { x: number; z: number }[] = [];
  private readonly missingCoordsScratch: { cx: number; cy: number; key: string; dist2: number }[] = [];
  private readonly fogDirtyScratch: { entry: CachedChunk; sig: number; dist2: number }[] = [];
  private readonly evictScratch: CachedChunk[] = [];
  private lastRockCullX = Number.NaN;
  private lastRockCullZ = Number.NaN;
  private lastTreeCullX = Number.NaN;
  private lastTreeCullZ = Number.NaN;
  private lastTerrainWetness = -1;

  private readonly treeUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.25 },
    uWindBias: { value: 0.0 },
  };
  private readonly rockUniforms = {
    uMossColor: { value: new THREE.Color(0x4f9a45) },
    uMossStrength: { value: 0.58 },
  };
  private readonly treeWoodMat: THREE.MeshStandardMaterial;
  private readonly treeCanopyMat: THREE.MeshStandardMaterial;
  private readonly rockMat: THREE.MeshStandardMaterial;
  private grassTuftMesh!: THREE.InstancedMesh;
  private flowerStemMesh!: THREE.InstancedMesh;
  private flowerPetalMesh!: THREE.InstancedMesh;
  private flowerCenterMesh!: THREE.InstancedMesh;
  private grassMat!: THREE.MeshStandardMaterial;
  private flowerStemMat!: THREE.MeshStandardMaterial;
  private flowerPetalMat!: THREE.MeshStandardMaterial;
  private flowerCenterMat!: THREE.MeshStandardMaterial;
  private readonly foliageUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.25 },
    uWindBias: { value: 0.0 },
  };
  private readonly grassScatterScratch: GrassScatterItem[] = [];
  private readonly flowerScatterScratch: FlowerScatterItem[] = [];
  private lastFoliageCullX = Number.NaN;
  private lastFoliageCullZ = Number.NaN;
  private lastFoliageBudgetKey = '';
  private readonly colorScratch = new THREE.Color();

  // Composite Landmark Props
  private readonly torchGroups: { group: THREE.Group; flame: THREE.Mesh; halo: THREE.Mesh; ph: number }[] = [];
  private readonly torchFlameUniforms = { uTime: { value: 0 } };
  private torchFlameShaderMat!: THREE.ShaderMaterial;
  private torchHaloMat!: THREE.MeshBasicMaterial;
  private torchSparkMesh!: THREE.InstancedMesh;
  private torchSparkMat!: THREE.MeshBasicMaterial;
  private readonly torchSparkItems: TorchSparkItem[] = [];
  private readonly chestGroups: { group: THREE.Group; lidPivot: THREE.Group; gem: THREE.Mesh }[] = [];
  private readonly signpostGroups: { group: THREE.Group; board: THREE.Mesh }[] = [];
  private altarGroup!: THREE.Group;
  private altarCrystal!: THREE.Mesh;
  private altarRuneOrbs!: THREE.Mesh;
  private altarHalo!: THREE.Mesh;
  private altarRing!: THREE.Mesh;
  private portalGroup!: THREE.Group;
  private portalApertureMesh!: THREE.Mesh;
  private portalVortexDisc!: THREE.Mesh;
  private portalRuneAccentMesh!: THREE.Mesh;
  private portalFloorRing!: THREE.Mesh;
  private portalHalo!: THREE.Mesh;
  private portalWindowMat!: THREE.ShaderMaterial;
  private portalFallbackMat!: THREE.MeshBasicMaterial;
  private readonly portalWindowUniforms = {
    uTime: { value: 0 },
    uPreviewTex: { value: null as THREE.Texture | null },
    uTint: { value: new THREE.Color(0x38bdf8) },
    uLocked: { value: 0 },
  };
  private portalWindow!: ThreePortalWindow;
  private portalWindowEnabledLast = false;
  private portalPreviewWorldLast: WorldId | null = null;
  private lastPortalHandoffCount = 0;
  private lastPortalStatus: PortalWindowRenderStatus = {
    texture: null,
    rtAllocated: false,
    rtActive: false,
    preloadedWorld: null,
    prebakedChunks: 0,
    targetWeather: null,
    targetSunStrength: null,
  };
  private gateGroup!: THREE.Group;
  private gateVortex!: THREE.Mesh;
  private boardGroup!: THREE.Group;
  private boardLanternMat!: THREE.MeshStandardMaterial;
  private boardPanelTex: THREE.CanvasTexture | null = null;
  private safeRing!: THREE.Mesh;
  private readonly landmarkGeosToDispose: THREE.BufferGeometry[] = [];
  private readonly landmarkMatsToDispose: THREE.Material[] = [];

  // Boss arena sigils + dynamic combat warnings/telegraphs
  private readonly arenaRingPool: THREE.Mesh[] = [];
  private readonly warningRingPool: THREE.Mesh[] = [];
  private readonly warningDiscPool: THREE.Mesh[] = [];
  private readonly warningLinePool: THREE.Mesh[] = [];

  private readonly dummyObj = new THREE.Object3D();
  private frameCounter = 0;

  constructor(scene: THREE.Scene, textures: ProceduralTextureBank) {
    this.terrainNormalMap = textures.terrainNormalMap;
    this.terrainRoughnessMap = textures.terrainRoughnessMap;

    this.chunkGeo = new THREE.PlaneGeometry(CHUNK_TILES, CHUNK_TILES);
    this.chunkGeo.rotateX(-Math.PI / 2);

    // Upgraded stylized water (MeshStandardMaterial avoids expensive clearcoat pass while adding depth tint,
    // animated shoreline foam, crossing caustics, Fresnel sky reflection, rain ripples & real shadow readability)
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x0e6ba0,
      normalMap: textures.waterNormalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughness: 0.16,
      metalness: 0.14,
      envMapIntensity: 1.45,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
    this.waterMat.customProgramCacheKey = () => 'omnige-hd2d-water-v4';
    this.waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.waterUniforms.uTime;
      shader.uniforms.uSunDir = this.waterUniforms.uSunDir;
      shader.uniforms.uSunColor = this.waterUniforms.uSunColor;
      shader.uniforms.uShallowColor = this.waterUniforms.uShallowColor;
      shader.uniforms.uFoamColor = this.waterUniforms.uFoamColor;
      shader.uniforms.uSpecularStrength = this.waterUniforms.uSpecularStrength;
      shader.uniforms.uWetness = this.waterUniforms.uWetness;
      shader.uniforms.uRtStrength = this.waterUniforms.uRtStrength;

      shader.vertexShader =
        `
        attribute float aShore;
        uniform float uTime;
        varying vec3 vWaterWorldPos;
        varying float vShore;
        ` +
        shader.vertexShader
          .replace(
            '#include <begin_vertex>',
            `
            #include <begin_vertex>
            vShore = aShore;
            vec4 wPosPre = modelMatrix * vec4(transformed, 1.0);
            float swellMask = 1.0 - smoothstep(0.32, 0.96, aShore);
            transformed.y += (sin(wPosPre.x * 1.4 + uTime * 1.25) * 0.008 + cos(wPosPre.z * 1.65 - uTime * 1.0) * 0.007) * swellMask;
            `
          )
          .replace(
            '#include <project_vertex>',
            `
            #include <project_vertex>
            vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
            `
          );

      shader.fragmentShader =
        `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uShallowColor;
        uniform vec3 uFoamColor;
        uniform float uSpecularStrength;
        uniform float uWetness;
        uniform float uRtStrength;
        varying vec3 vWaterWorldPos;
        varying float vShore;
        ` +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            `
            #include <color_fragment>
            vec2 wpC = vWaterWorldPos.xz;
            // Isotropic organic warp so ripples & foam never align into diagonal zebra bands
            float warpA = sin(wpC.x * 1.7 + wpC.y * 0.8 + uTime * 0.72) * 0.5 + 0.5;
            float warpB = cos(wpC.x * -0.9 + wpC.y * 1.9 - uTime * 0.64) * 0.5 + 0.5;
            float organic = (warpA + warpB) * 0.5;

            // Smooth jewel depth absorption: sapphire basin -> luminous aquamarine shelf
            float shallow = smoothstep(0.06, 0.98, vShore);
            diffuseColor.rgb = mix(diffuseColor.rgb, uShallowColor, shallow * 0.58);
            diffuseColor.rgb *= 0.94 + organic * 0.12;

            // Delicate broken sea-foam hairline right along bank edges (zero chalky thick borders!)
            float foamBreak = smoothstep(0.32, 0.76, sin(wpC.x * 4.1 - wpC.y * 2.9 + uTime * 1.15) * 0.5 + 0.5)
              * smoothstep(0.24, 0.72, cos(wpC.x * 2.4 + wpC.y * 4.7 - uTime * 0.95) * 0.5 + 0.5);
            float shoreNoise = (organic - 0.5) * 0.14;
            float foamHairline = smoothstep(0.84, 0.995, vShore + shoreNoise) * (0.45 + 0.55 * foamBreak);
            float rippleRing = smoothstep(0.86, 0.97, sin(vShore * 5.2 - uTime * 1.35 + organic * 3.1)) * smoothstep(0.45, 0.82, vShore) * (1.0 - smoothstep(0.92, 1.0, vShore)) * 0.24 * foamBreak;
            float foamMask = clamp(foamHairline * 0.54 + rippleRing, 0.0, 0.60);
            diffuseColor.rgb = mix(diffuseColor.rgb, uFoamColor, foamMask);

            // Crystal-clear transparency over shallows so underwater stone bed & cast shadows stay legible
            diffuseColor.a = clamp(mix(0.86, 0.68, shallow * 0.75) + foamMask * 0.16, 0.58, 0.92);
            `
          )
          .replace(
            '#include <emissivemap_fragment>',
            `
            #include <emissivemap_fragment>
            vec2 wp = vWaterWorldPos.xz;
            // Rotated non-orthogonal wave domains for cellular sunlit caustic web (no linear stripes!)
            vec2 p1 = vec2(wp.x * 2.25 + wp.y * 1.05, -wp.x * 1.05 + wp.y * 2.25);
            vec2 p2 = vec2(wp.x * 1.65 - wp.y * 2.15,  wp.x * 2.15 + wp.y * 1.65);
            float w1 = sin(p1.x + sin(p2.y * 0.75 + uTime * 0.95) * 0.85 + uTime * 1.05);
            float w2 = cos(p2.x + cos(p1.y * 0.80 - uTime * 0.85) * 0.85 - uTime * 1.15);
            float rainRipple = sin(wp.x * 9.8 + uTime * 5.2) * cos(wp.y * 9.4 - uTime * 4.5) * uWetness * 0.2;
            vec3 rippleN = normalize(vec3((w1 + rainRipple) * 0.13, 1.0, (w2 + rainRipple) * 0.13));
            vec3 viewDirW = normalize(cameraPosition - vWaterWorldPos);
            float fresnel = pow(1.0 - max(0.0, dot(rippleN, viewDirW)), 3.2);

            // Bright delicate cellular caustic filaments dancing brightest over shallow sand
            float cellA = abs(sin(p1.x * 0.85 + w2 * 0.55 + uTime * 0.65));
            float cellB = abs(cos(p2.y * 0.88 - w1 * 0.55 - uTime * 0.58));
            float causticWeb = pow(1.0 - clamp(cellA * cellB, 0.0, 1.0), 3.4);
            float causticMask = mix(0.24, 0.68, smoothstep(0.08, 0.92, vShore));
            totalEmissiveRadiance += mix(uShallowColor, uSunColor, 0.30) * causticWeb * causticMask * (0.14 + 0.22 * uSpecularStrength);

            // Sky Fresnel reflection & pinpoint water glints
            if (uSpecularStrength > 0.01 || uRtStrength > 0.01) {
              vec3 halfV = normalize(normalize(uSunDir) + viewDirW);
              float ndh = max(0.0, dot(rippleN, halfV));
              float broadSheen = pow(ndh, 28.0) * 0.18;
              float sparkleGlint = pow(ndh, 136.0) * 1.55;
              totalEmissiveRadiance += uSunColor * (broadSheen + sparkleGlint * (0.35 + 0.65 * causticWeb)) * uSpecularStrength;
              vec3 skyReflect = mix(vec3(0.08, 0.26, 0.54), uSunColor * 0.95, smoothstep(0.20, 0.88, uSunDir.y));
              totalEmissiveRadiance += skyReflect * fresnel * (0.14 + uRtStrength * 0.36);
            }
            `
          );
    };

    // Composite stylized 3D trees (merged roots/trunk/branches + multi-tier sunlit AO canopy = 2 draw calls instead of 4!)
    const { woodGeo, canopyGeo } = buildTreeGeometries();
    this.treeWoodMat = new THREE.MeshStandardMaterial({
      color: 0x5c3a22,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.treeCanopyMat = new THREE.MeshStandardMaterial({
      color: 0x3da84f,
      vertexColors: true,
      roughness: 0.74,
      metalness: 0.02,
    });
    this.applyTreeSwayShader(this.treeWoodMat, false);
    this.applyTreeSwayShader(this.treeCanopyMat, false);

    this.treeCanopyDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
    });
    this.applyTreeSwayShader(this.treeCanopyDepthMat, true);

    this.treeWoodMesh = new THREE.InstancedMesh(woodGeo, this.treeWoodMat, MAX_VISIBLE_TREES);
    this.treeCanopyMesh = new THREE.InstancedMesh(canopyGeo, this.treeCanopyMat, MAX_VISIBLE_TREES);
    this.treeCanopyMesh.customDepthMaterial = this.treeCanopyDepthMat;
    this.colorScratch.setHex(0xffffff);
    for (let i = 0; i < MAX_VISIBLE_TREES; i++) {
      this.treeWoodMesh.setColorAt(i, this.colorScratch);
      this.treeCanopyMesh.setColorAt(i, this.colorScratch);
    }
    for (const im of [this.treeWoodMesh, this.treeCanopyMesh]) {
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      im.count = 0;
      this.root.add(im);
    }

    // Composite hard-faceted stratified rock outcrop cluster (1 draw call instead of 2!)
    const rockGeo = buildRockClusterGeometry();
    this.rockMat = new THREE.MeshStandardMaterial({
      color: 0x6c7a89,
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.08,
    });
    this.applyRockMossShader(this.rockMat);

    this.rockClusterMesh = new THREE.InstancedMesh(rockGeo, this.rockMat, MAX_VISIBLE_ROCKS);
    for (let i = 0; i < MAX_VISIBLE_ROCKS; i++) {
      this.rockClusterMesh.setColorAt(i, this.colorScratch);
    }
    this.rockClusterMesh.castShadow = true;
    this.rockClusterMesh.receiveShadow = true;
    this.rockClusterMesh.frustumCulled = false;
    this.rockClusterMesh.count = 0;
    this.root.add(this.rockClusterMesh);

    this.initFoliageInstances();
    this.initLandmarkProps(textures);
    this.portalWindow = new ThreePortalWindow({
      textures,
      chunkGeo: this.chunkGeo,
      treeWoodGeo: woodGeo,
      treeCanopyGeo: canopyGeo,
      rockGeo,
      terrainNormalScale: this.terrainNormalScale,
    });
    this.root.add(this.chunkGroup, this.propGroup, this.sigilGroup);
    scene.add(this.root);
  }

  private applyTreeSwayShader(
    mat: THREE.MeshStandardMaterial | THREE.MeshDepthMaterial,
    isDepth: boolean
  ): void {
    mat.customProgramCacheKey = () => (isDepth ? 'omnige-hd2d-tree-depth-sway-v1' : 'omnige-hd2d-tree-sway-v1');
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.treeUniforms.uTime;
      shader.uniforms.uWindStrength = this.treeUniforms.uWindStrength;
      shader.uniforms.uWindBias = this.treeUniforms.uWindBias;

      shader.vertexShader =
        `
        uniform float uTime;
        uniform float uWindStrength;
        uniform float uWindBias;
        ` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 treeOrigin = instanceMatrix[3].xyz;
          #else
            vec3 treeOrigin = vec3(0.0);
          #endif
          // Strictly anchored at root base (y <= 0.2 stays motionless so trunks never slide)
          float hTree = clamp((position.y - 0.18) / 2.1, 0.0, 1.0);
          float bendTree = hTree * hTree;
          float phase = treeOrigin.x * 0.43 + treeOrigin.z * 0.37;
          float gust = sin(uTime * (1.25 + uWindStrength * 1.1) + phase) * 0.068;
          float leafFlutter = cos(uTime * 2.6 + position.x * 2.1 + phase) * 0.018;
          float treeSwayX = (gust + leafFlutter) * (0.45 + uWindStrength * 0.85) + uWindBias * 0.28;
          transformed.x += treeSwayX * bendTree;
          transformed.z += treeSwayX * 0.38 * bendTree;
          `
        );
    };
  }

  private applyRockMossShader(mat: THREE.MeshStandardMaterial): void {
    mat.customProgramCacheKey = () => 'omnige-hd2d-rock-moss-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uMossColor = this.rockUniforms.uMossColor;
      shader.uniforms.uMossStrength = this.rockUniforms.uMossStrength;

      shader.vertexShader =
        `
        varying vec3 vRockLocalPos;
        varying vec3 vRockWorldNorm;
        ` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          vRockLocalPos = position;
          #ifdef USE_INSTANCING
            vRockWorldNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
          #else
            vRockWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
          #endif
          `
        );

      shader.fragmentShader =
        `
        uniform vec3 uMossColor;
        uniform float uMossStrength;
        varying vec3 vRockLocalPos;
        varying vec3 vRockWorldNorm;
        ` +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
          #include <color_fragment>
          float upFace = smoothstep(0.56, 0.9, vRockWorldNorm.y);
          float ledgeH = smoothstep(0.18, 0.42, vRockLocalPos.y);
          float mossNoise = 0.65 + 0.35 * sin(vRockLocalPos.x * 7.5 + vRockLocalPos.z * 6.2);
          float mossMask = clamp(upFace * ledgeH * mossNoise * uMossStrength, 0.0, 0.72);
          diffuseColor.rgb = mix(diffuseColor.rgb, uMossColor, mossMask);
          `
        );
    };
  }

  private applyFoliageWindShader(mat: THREE.MeshStandardMaterial): void {
    mat.customProgramCacheKey = () => 'omnige-hd2d-foliage-wind-v2';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.foliageUniforms.uTime;
      shader.uniforms.uWindStrength = this.foliageUniforms.uWindStrength;
      shader.uniforms.uWindBias = this.foliageUniforms.uWindBias;

      shader.vertexShader =
        `
        uniform float uTime;
        uniform float uWindStrength;
        uniform float uWindBias;
        ` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 instOrigin = instanceMatrix[3].xyz;
          #else
            vec3 instOrigin = vec3(0.0);
          #endif
          float hNorm = clamp(position.y / 0.42, 0.0, 1.0);
          float bend = hNorm * hNorm;
          float gustWave = sin(uTime * (1.8 + uWindStrength * 1.6) + instOrigin.x * 0.62 + instOrigin.z * 0.44);
          float flutter = cos(uTime * 3.3 + instOrigin.x * 1.9 - instOrigin.z * 1.6) * 0.28;
          float sway = (gustWave * 0.062 + flutter * 0.024) * (0.5 + uWindStrength * 0.95) + uWindBias * 0.1;
          transformed.x += sway * bend;
          transformed.z += sway * 0.42 * bend;
          `
        );

      // Translucent foliage lighting: never negate upward-biased normals on back faces of DoubleSide blades/petals
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        THREE.ShaderChunk.normal_fragment_begin.replace(
          'normal *= faceDirection;',
          '// Keep skyward foliage normal unflipped for soft translucent back-face shading'
        )
      );
    };
  }

  private buildGrassTuftGeometry(): THREE.BufferGeometry {
    // 5 gracefully arched, tapered 3D blades radiating around the tuft origin with root-to-tip AO colors
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    const blades = [
      { ang: 0.0, offsetR: 0.04, h: 0.36, w: 0.046, lean: 0.12 },
      { ang: 1.28, offsetR: 0.05, h: 0.31, w: 0.042, lean: 0.14 },
      { ang: 2.52, offsetR: 0.045, h: 0.42, w: 0.048, lean: 0.16 },
      { ang: 3.84, offsetR: 0.055, h: 0.29, w: 0.04, lean: 0.11 },
      { ang: 5.05, offsetR: 0.04, h: 0.34, w: 0.044, lean: 0.15 },
    ];

    const pushVert = (
      vx: number,
      vy: number,
      vz: number,
      nx: number,
      ny: number,
      nz: number,
      cr: number,
      cg: number,
      cb: number
    ) => {
      positions.push(vx, vy, vz);
      normals.push(nx, ny, nz);
      colors.push(cr, cg, cb);
    };

    let vBase = 0;
    for (const b of blades) {
      const ca = Math.cos(b.ang);
      const sa = Math.sin(b.ang);
      // Tangent perpendicular to blade lean direction (forms curved blade width)
      const tx = -sa;
      const tz = ca;
      const bx = ca * b.offsetR;
      const bz = sa * b.offsetR;

      // Soft upward-biased normal catches directional sun & hemisphere sky fill nicely
      const nx = ca * 0.28;
      const ny = 0.92;
      const nz = sa * 0.28;

      const w0 = b.w;
      const w1 = b.w * 0.68;
      const y1 = b.h * 0.52;
      const l1 = b.lean * 0.34;
      const y2 = b.h;
      const l2 = b.lean;

      // Root (soft natural grassy AO without harsh black base)
      pushVert(bx - tx * w0, 0, bz - tz * w0, nx, ny, nz, 0.62, 0.72, 0.52);
      pushVert(bx + tx * w0, 0, bz + tz * w0, nx, ny, nz, 0.62, 0.72, 0.52);
      // Mid (fresh meadow green)
      pushVert(bx + ca * l1 - tx * w1, y1, bz + sa * l1 - tz * w1, nx, ny, nz, 0.88, 0.96, 0.74);
      pushVert(bx + ca * l1 + tx * w1, y1, bz + sa * l1 + tz * w1, nx, ny, nz, 0.88, 0.96, 0.74);
      // Tip (sunlit chartreuse sheen)
      pushVert(bx + ca * l2, y2, bz + sa * l2, nx * 0.6, 0.96, nz * 0.6, 1.12, 1.18, 0.86);

      indices.push(vBase + 0, vBase + 1, vBase + 3);
      indices.push(vBase + 0, vBase + 3, vBase + 2);
      indices.push(vBase + 2, vBase + 3, vBase + 4);
      vBase += 5;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeBoundingSphere();
    return geo;
  }

  private buildFlowerClusterGeometries(): {
    stemGeo: THREE.BufferGeometry;
    petalGeo: THREE.BufferGeometry;
    centerGeo: THREE.BufferGeometry;
  } {
    // 3 organic flower heads per cluster so each bloom reads clearly at HD-2D camera distance
    const flowers = [
      { ox: 0.0, oz: 0.0, h: 0.41, tipDx: 0.02, tipDz: 0.05, r: 0.125, tiltX: 0.52, rotY: 0.2 },
      { ox: -0.17, oz: 0.1, h: 0.32, tipDx: -0.05, tipDz: 0.04, r: 0.104, tiltX: 0.6, rotY: 1.5 },
      { ox: 0.16, oz: -0.08, h: 0.29, tipDx: 0.06, tipDz: -0.02, r: 0.098, tiltX: 0.48, rotY: 2.7 },
    ];

    const sPos: number[] = [];
    const sNorm: number[] = [];
    const sCol: number[] = [];
    const sIdx: number[] = [];

    const pPos: number[] = [];
    const pNorm: number[] = [];
    const pCol: number[] = [];
    const pIdx: number[] = [];

    const cPos: number[] = [];
    const cNorm: number[] = [];
    const cCol: number[] = [];
    const cIdx: number[] = [];

    const addTri = (
      arrP: number[],
      arrN: number[],
      arrC: number[],
      arrI: number[],
      ax: number,
      ay: number,
      az: number,
      bx: number,
      by: number,
      bz: number,
      cx: number,
      cy: number,
      cz: number,
      nx: number,
      ny: number,
      nz: number,
      colA: [number, number, number],
      colB: [number, number, number],
      colC: [number, number, number]
    ) => {
      const base = arrP.length / 3;
      arrP.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      arrN.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      arrC.push(colA[0], colA[1], colA[2], colB[0], colB[1], colB[2], colC[0], colC[1], colC[2]);
      arrI.push(base, base + 1, base + 2);
    };

    for (const f of flowers) {
      const tipX = f.ox + f.tipDx;
      const tipY = f.h;
      const tipZ = f.oz + f.tipDz;

      // Crossed slender 3D stem ribbon (2 orthogonal tapered quads for visible thickness from every angle)
      for (let side = 0; side < 2; side++) {
        const sx = side === 0 ? 0.015 : 0;
        const sz = side === 0 ? 0 : 0.015;
        const nX = side === 0 ? 0 : 1;
        const nZ = side === 0 ? 1 : 0;
        const base = sPos.length / 3;
        sPos.push(
          f.ox - sx, 0, f.oz - sz,
          f.ox + sx, 0, f.oz + sz,
          tipX + sx * 0.7, tipY, tipZ + sz * 0.7,
          tipX - sx * 0.7, tipY, tipZ - sz * 0.7
        );
        sNorm.push(nX * 0.35, 0.9, nZ * 0.35, nX * 0.35, 0.9, nZ * 0.35, nX * 0.35, 0.9, nZ * 0.35, nX * 0.35, 0.9, nZ * 0.35);
        sCol.push(0.58, 0.72, 0.48, 0.58, 0.72, 0.48, 0.94, 1.02, 0.8, 0.94, 1.02, 0.8);
        sIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }

      // Two small arched basal leaves near the ground
      for (let lf = 0; lf < 2; lf++) {
        const la = f.rotY + lf * Math.PI + 0.4;
        const lca = Math.cos(la);
        const lsa = Math.sin(la);
        const ltx = -lsa * 0.032;
        const ltz = lca * 0.032;
        addTri(
          sPos, sNorm, sCol, sIdx,
          f.ox - ltx, 0.01, f.oz - ltz,
          f.ox + ltx, 0.01, f.oz + ltz,
          f.ox + lca * 0.13, 0.09, f.oz + lsa * 0.13,
          lca * 0.25, 0.94, lsa * 0.25,
          [0.44, 0.58, 0.38],
          [0.44, 0.58, 0.38],
          [0.95, 1.05, 0.78]
        );
      }

      // Tilted local frame so blossom faces sky + camera gracefully
      const ct = Math.cos(f.tiltX);
      const st = Math.sin(f.tiltX);
      const toWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
        tipX + lx,
        tipY + ly * ct - lz * st,
        tipZ + ly * st + lz * ct,
      ];

      // 5 cupped 3D petals (two-triangle diamond blades slightly cupped upward)
      const petalCount = 5;
      for (let p = 0; p < petalCount; p++) {
        const a = f.rotY + (p * TAU) / petalCount;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const tx = -sa;
        const tz = ca;
        const pRoot = toWorld(ca * f.r * 0.16, 0.0, sa * f.r * 0.16);
        const pL = toWorld(ca * f.r * 0.58 - tx * f.r * 0.34, 0.022, sa * f.r * 0.58 - tz * f.r * 0.34);
        const pR = toWorld(ca * f.r * 0.58 + tx * f.r * 0.34, 0.022, sa * f.r * 0.58 + tz * f.r * 0.34);
        const pTip = toWorld(ca * f.r * 1.04, 0.042, sa * f.r * 1.04);

        const base = pPos.length / 3;
        // Strictly CCW upward-facing winding (pRoot -> pR -> pTip -> pL) so petals catch sky & sun cleanly
        pPos.push(...pRoot, ...pR, ...pTip, ...pL);
        // Upward-facing soft normals keep petals luminous under morning/noon sun
        pNorm.push(0, 0.9, 0.42, 0, 0.92, 0.38, 0, 0.94, 0.34, 0, 0.92, 0.38);
        pCol.push(0.86, 0.86, 0.86, 1.0, 1.0, 1.0, 1.1, 1.1, 1.1, 1.0, 1.0, 1.0);
        pIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }

      // 5-sided raised golden stamen center dome (strictly CCW outward/upward-facing: v1 -> v0 -> apex)
      const cr = f.r * 0.3;
      const apex = toWorld(0, 0.044, 0);
      for (let p = 0; p < petalCount; p++) {
        const a0 = f.rotY + (p * TAU) / petalCount;
        const a1 = f.rotY + ((p + 1) * TAU) / petalCount;
        const v0 = toWorld(Math.cos(a0) * cr, 0.012, Math.sin(a0) * cr);
        const v1 = toWorld(Math.cos(a1) * cr, 0.012, Math.sin(a1) * cr);
        addTri(
          cPos, cNorm, cCol, cIdx,
          v1[0], v1[1], v1[2],
          v0[0], v0[1], v0[2],
          apex[0], apex[1], apex[2],
          0, 0.92, 0.38,
          [0.9, 0.9, 0.84],
          [0.9, 0.9, 0.84],
          [1.14, 1.14, 1.02]
        );
      }
    }

    const stemGeo = new THREE.BufferGeometry();
    stemGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
    stemGeo.setAttribute('normal', new THREE.Float32BufferAttribute(sNorm, 3));
    stemGeo.setAttribute('color', new THREE.Float32BufferAttribute(sCol, 3));
    stemGeo.setIndex(sIdx);
    stemGeo.computeBoundingSphere();

    const petalGeo = new THREE.BufferGeometry();
    petalGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
    petalGeo.setAttribute('normal', new THREE.Float32BufferAttribute(pNorm, 3));
    petalGeo.setAttribute('color', new THREE.Float32BufferAttribute(pCol, 3));
    petalGeo.setIndex(pIdx);
    petalGeo.computeBoundingSphere();

    const centerGeo = new THREE.BufferGeometry();
    centerGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
    centerGeo.setAttribute('normal', new THREE.Float32BufferAttribute(cNorm, 3));
    centerGeo.setAttribute('color', new THREE.Float32BufferAttribute(cCol, 3));
    centerGeo.setIndex(cIdx);
    centerGeo.computeBoundingSphere();

    return { stemGeo, petalGeo, centerGeo };
  }

  private initFoliageInstances(): void {
    const grassGeo = this.buildGrassTuftGeometry();
    this.grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    this.applyFoliageWindShader(this.grassMat);
    this.grassTuftMesh = new THREE.InstancedMesh(grassGeo, this.grassMat, GRASS_MAX_VISIBLE_TUFTS);
    this.grassTuftMesh.receiveShadow = true;
    this.grassTuftMesh.castShadow = false;
    this.grassTuftMesh.frustumCulled = false;
    this.grassTuftMesh.count = 0;

    const { stemGeo, petalGeo, centerGeo } = this.buildFlowerClusterGeometries();
    this.flowerStemMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.8,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    this.flowerPetalMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    this.flowerCenterMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    this.applyFoliageWindShader(this.flowerStemMat);
    this.applyFoliageWindShader(this.flowerPetalMat);
    this.applyFoliageWindShader(this.flowerCenterMat);

    this.flowerStemMesh = new THREE.InstancedMesh(stemGeo, this.flowerStemMat, FLOWER_MAX_VISIBLE_CLUSTERS);
    this.flowerPetalMesh = new THREE.InstancedMesh(petalGeo, this.flowerPetalMat, FLOWER_MAX_VISIBLE_CLUSTERS);
    this.flowerCenterMesh = new THREE.InstancedMesh(centerGeo, this.flowerCenterMat, FLOWER_MAX_VISIBLE_CLUSTERS);

    this.colorScratch.setHex(0xffffff);
    for (let i = 0; i < GRASS_MAX_VISIBLE_TUFTS; i++) {
      this.grassTuftMesh.setColorAt(i, this.colorScratch);
    }
    for (let i = 0; i < FLOWER_MAX_VISIBLE_CLUSTERS; i++) {
      this.flowerStemMesh.setColorAt(i, this.colorScratch);
      this.flowerPetalMesh.setColorAt(i, this.colorScratch);
      this.flowerCenterMesh.setColorAt(i, this.colorScratch);
    }

    for (const im of [this.flowerStemMesh, this.flowerPetalMesh, this.flowerCenterMesh]) {
      im.receiveShadow = true;
      im.castShadow = false;
      im.frustumCulled = false;
      im.count = 0;
    }

    this.root.add(this.grassTuftMesh, this.flowerStemMesh, this.flowerPetalMesh, this.flowerCenterMesh);
  }

  private initLandmarkProps(textures: ProceduralTextureBank): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      normalMap: textures.terrainNormalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.82,
      metalness: 0.12,
    });
    const darkStoneMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      normalMap: textures.terrainNormalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.85,
      metalness: 0.16,
    });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4d2b, roughness: 0.84, metalness: 0.04 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.3, metalness: 0.78 });

    // 1. Torches pool (stone plinth + stake + iron brazier + glowing ember bed + shader flame + atmospheric halo + rising sparks)
    const plinthGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.16, 6);
    plinthGeo.translate(0, 0.08, 0);
    const stakeGeo = new THREE.CylinderGeometry(0.06, 0.085, 0.92, 6);
    stakeGeo.translate(0, 0.54, 0);
    const bowlGeo = new THREE.CylinderGeometry(0.21, 0.11, 0.22, 8);
    bowlGeo.translate(0, 1.02, 0);
    const emberBedGeo = new THREE.SphereGeometry(0.16, 8, 5);
    emberBedGeo.scale(1, 0.5, 1);
    emberBedGeo.translate(0, 1.1, 0);
    const emberBedMat = new THREE.MeshStandardMaterial({
      color: 0xff6a00,
      emissive: 0xff4500,
      emissiveIntensity: 2.6,
      roughness: 0.45,
    });

    // Anchor flame base at local y = 0 so scale/sway stays rooted inside brazier bowl without bouncing
    const flameGeo = new THREE.ConeGeometry(0.19, 0.54, 9, 5);
    flameGeo.translate(0, 0.27, 0);
    this.torchFlameShaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.torchFlameUniforms.uTime,
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying float vH;
        void main() {
          vUv = uv;
          vH = clamp(position.y / 0.54, 0.0, 1.0);
          vec3 p = position;
          float wave = sin(uTime * 11.0 + p.y * 9.0 + p.x * 6.0) * 0.036 * vH * vH;
          float waveZ = cos(uTime * 8.5 + p.y * 7.0) * 0.025 * vH * vH;
          p.x += wave;
          p.z += waveZ;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying float vH;
        void main() {
          float flicker = 0.88 + 0.12 * sin(uTime * 15.0 + vH * 5.0 + vUv.x * 6.283);
          float tipFade = smoothstep(1.0, 0.58, vH);
          vec3 coreCol = vec3(3.3, 2.55, 1.15);
          vec3 midCol = vec3(2.25, 0.88, 0.14);
          vec3 tipCol = vec3(1.15, 0.24, 0.03);
          vec3 col = mix(coreCol, midCol, smoothstep(0.06, 0.48, vH));
          col = mix(col, tipCol, smoothstep(0.45, 0.94, vH));
          float alpha = clamp(mix(0.98, 0.18, pow(vH, 1.25)) * tipFade * flicker + (1.0 - vH) * 0.25, 0.0, 1.0);
          gl_FragColor = vec4(col * flicker, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const haloGeo = new THREE.PlaneGeometry(1.75, 1.75);
    this.torchHaloMat = new THREE.MeshBasicMaterial({
      map: textures.flareTex,
      color: new THREE.Color(1.85, 0.92, 0.34),
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    for (let i = 0; i < MAX_TORCHES; i++) {
      const g = new THREE.Group();
      const plinth = new THREE.Mesh(plinthGeo, darkStoneMat);
      const post = new THREE.Mesh(stakeGeo, woodMat);
      post.castShadow = true;
      const bowl = new THREE.Mesh(bowlGeo, darkStoneMat);
      const emberBed = new THREE.Mesh(emberBedGeo, emberBedMat);
      const flame = new THREE.Mesh(flameGeo, this.torchFlameShaderMat);
      flame.position.set(0, 1.06, 0);
      const halo = new THREE.Mesh(haloGeo, this.torchHaloMat);
      halo.position.set(0, 1.28, 0.06);
      halo.rotation.x = -0.42;
      halo.renderOrder = 6;
      g.add(plinth, post, bowl, emberBed, flame, halo);
      g.visible = false;
      this.propGroup.add(g);
      this.torchGroups.push({ group: g, flame, halo, ph: i });
    }

    // Rising glowing ember sparks from visible torches (1 single InstancedMesh draw call)
    const sparkGeo = new THREE.PlaneGeometry(0.085, 0.085);
    this.torchSparkMat = new THREE.MeshBasicMaterial({
      map: textures.softCircleTex,
      color: new THREE.Color(2.4, 1.25, 0.32),
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.torchSparkMesh = new THREE.InstancedMesh(sparkGeo, this.torchSparkMat, MAX_TORCH_SPARKS);
    this.torchSparkMesh.frustumCulled = false;
    this.torchSparkMesh.count = 0;
    this.torchSparkMesh.visible = false;
    this.torchSparkMesh.renderOrder = 7;
    for (let i = 0; i < MAX_TORCH_SPARKS; i++) {
      this.torchSparkItems.push({
        tx: 0,
        tz: 0,
        age: Math.random() * 1.4,
        life: 0.9 + Math.random() * 0.8,
        driftX: (Math.random() - 0.5) * 0.35,
        driftZ: (Math.random() - 0.5) * 0.35,
        phase: Math.random() * TAU,
      });
    }
    this.propGroup.add(this.torchSparkMesh);

    // 2. Chests pool (banded oak base + arched gilded lid + hovering prism gem)
    const cBaseGeo = new THREE.BoxGeometry(0.7, 0.34, 0.5);
    cBaseGeo.translate(0, 0.17, 0);
    const cLidGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.72, 10, 1, false, 0, Math.PI);
    cLidGeo.rotateZ(Math.PI / 2);
    cLidGeo.translate(0, 0.01, 0.25);
    const cGemGeo = new THREE.OctahedronGeometry(0.11, 0);
    const chestWoodMat = new THREE.MeshStandardMaterial({ color: 0x854d0e, roughness: 0.7, metalness: 0.14 });
    const gemMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });

    for (let i = 0; i < MAX_CHESTS; i++) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(cBaseGeo, chestWoodMat);
      base.castShadow = true;
      base.receiveShadow = true;
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 0.34, -0.25);
      const lid = new THREE.Mesh(cLidGeo, goldMat);
      lidPivot.add(lid);
      const gem = new THREE.Mesh(cGemGeo, gemMat);
      gem.position.set(0, 0.36, 0.27);
      g.add(base, lidPivot, gem);
      g.visible = false;
      this.propGroup.add(g);
      this.chestGroups.push({ group: g, lidPivot, gem });
    }

    // 3. Signposts pool (beveled post + pointed directional sign)
    const spPostGeo = new THREE.CylinderGeometry(0.06, 0.08, 0.92, 6);
    spPostGeo.translate(0, 0.46, 0);
    const spBoardGeo = new THREE.BoxGeometry(0.76, 0.28, 0.09);
    for (let i = 0; i < MAX_SIGNPOSTS; i++) {
      const g = new THREE.Group();
      const post = new THREE.Mesh(spPostGeo, woodMat);
      post.castShadow = true;
      const board = new THREE.Mesh(spBoardGeo, woodMat);
      board.position.set(0, 0.74, 0);
      board.castShadow = true;
      g.add(post, board);
      g.visible = false;
      this.propGroup.add(g);
      this.signpostGroups.push({ group: g, board });
    }

    // 4. Ancient Awakening Altar (multi-stepped octagonal dais + 4 rune obelisks + bronze astrolabe cradle + crystal prism)
    this.altarGroup = new THREE.Group();
    const altarGeos = buildAltarGeometries();
    const vtxStoneMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      vertexColors: true,
      normalMap: textures.terrainNormalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.78,
      metalness: 0.14,
    });
    const vtxDarkStoneMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      vertexColors: true,
      normalMap: textures.terrainNormalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.82,
      metalness: 0.18,
    });
    const vtxBronzeMat = new THREE.MeshStandardMaterial({
      color: 0xd99b26,
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.78,
    });
    const altarOrbMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.9,
      roughness: 0.18,
      metalness: 0.12,
    });
    const altarPrismMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      vertexColors: true,
      emissive: 0x0ea5e9,
      emissiveIntensity: 2.0,
      roughness: 0.14,
      metalness: 0.24,
    });
    const altarHaloMat = new THREE.MeshBasicMaterial({
      map: textures.flareTex,
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const altarRingMat = new THREE.MeshBasicMaterial({
      map: textures.magicCircleTex,
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const aStoneMesh = new THREE.Mesh(altarGeos.stoneGeo, vtxStoneMat);
    aStoneMesh.castShadow = true;
    aStoneMesh.receiveShadow = true;
    const aDarkMesh = new THREE.Mesh(altarGeos.darkStoneGeo, vtxDarkStoneMat);
    aDarkMesh.castShadow = true;
    aDarkMesh.receiveShadow = true;
    const aMetalMesh = new THREE.Mesh(altarGeos.metalGeo, vtxBronzeMat);
    aMetalMesh.castShadow = true;
    this.altarRuneOrbs = new THREE.Mesh(altarGeos.runeOrbGeo, altarOrbMat);
    this.altarCrystal = new THREE.Mesh(altarGeos.crystalGeo, altarPrismMat);
    this.altarCrystal.position.y = 1.48;
    this.altarCrystal.castShadow = true;

    const aHaloGeo = new THREE.PlaneGeometry(2.15, 2.15);
    this.altarHalo = new THREE.Mesh(aHaloGeo, altarHaloMat);
    this.altarHalo.position.y = 1.48;
    this.altarHalo.rotation.x = -0.34;
    const aRingGeo = new THREE.PlaneGeometry(3.25, 3.25);
    this.altarRing = new THREE.Mesh(aRingGeo, altarRingMat);
    this.altarRing.rotation.x = -Math.PI / 2;
    this.altarRing.position.y = 0.042;

    this.altarGroup.add(
      aStoneMesh,
      aDarkMesh,
      aMetalMesh,
      this.altarRuneOrbs,
      this.altarCrystal,
      this.altarHalo,
      this.altarRing
    );
    this.propGroup.add(this.altarGroup);
    this.landmarkGeosToDispose.push(
      altarGeos.stoneGeo,
      altarGeos.darkStoneGeo,
      altarGeos.metalGeo,
      altarGeos.crystalGeo,
      altarGeos.runeOrbGeo,
      aHaloGeo,
      aRingGeo
    );
    this.landmarkMatsToDispose.push(
      vtxStoneMat,
      vtxDarkStoneMat,
      vtxBronzeMat,
      altarOrbMat,
      altarPrismMat,
      altarHaloMat,
      altarRingMat
    );

    // 5. Monumental Grand World Portal Archway + Parallax Other-World Window
    this.portalGroup = new THREE.Group();
    const portalGeos = buildPortalArchGeometries();
    const pRuneAccentMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.15,
      roughness: 0.2,
      metalness: 0.15,
    });
    const pStoneMesh = new THREE.Mesh(portalGeos.stoneGeo, vtxStoneMat);
    pStoneMesh.castShadow = true;
    pStoneMesh.receiveShadow = true;
    const pDarkMesh = new THREE.Mesh(portalGeos.darkStoneGeo, vtxDarkStoneMat);
    pDarkMesh.castShadow = true;
    pDarkMesh.receiveShadow = true;
    const pMetalMesh = new THREE.Mesh(portalGeos.metalGeo, vtxBronzeMat);
    pMetalMesh.castShadow = true;
    this.portalRuneAccentMesh = new THREE.Mesh(portalGeos.runeAccentGeo, pRuneAccentMat);

    this.portalWindowMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.portalWindowUniforms.uTime,
        uPreviewTex: this.portalWindowUniforms.uPreviewTex,
        uTint: this.portalWindowUniforms.uTint,
        uLocked: this.portalWindowUniforms.uLocked,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vViewLocal;
        void main() {
          vUv = uv;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vec4 camLocal = vec4(cameraPosition - worldPos.xyz, 0.0);
          // Transform view vector into portal group XY plane for clean parallax offset
          vec3 right = normalize(vec3(modelMatrix[0][0], modelMatrix[0][1], modelMatrix[0][2]));
          vec3 up = normalize(vec3(modelMatrix[1][0], modelMatrix[1][1], modelMatrix[1][2]));
          vec3 fwd = normalize(vec3(modelMatrix[2][0], modelMatrix[2][1], modelMatrix[2][2]));
          vec3 viewDir = normalize(cameraPosition - worldPos.xyz);
          vViewLocal = vec3(dot(viewDir, right), dot(viewDir, up), dot(viewDir, fwd));
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uPreviewTex;
        uniform vec3 uTint;
        uniform float uLocked;
        varying vec2 vUv;
        varying vec3 vViewLocal;
        void main() {
          // Live 3D WebGLRenderTarget already captures genuine camera perspective parallax;
          // apply subtle dimensional sheen & shimmering ripple along the portal plane membrane
          float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
          float edgeBand = 1.0 - smoothstep(0.0, 0.16, edgeDist);
          float ripple = sin(vUv.y * 20.0 - uTime * 2.5 + vUv.x * 7.0) * 0.0028 * (0.28 + edgeBand * 0.72);
          vec2 sampleUv = clamp(vUv + vec2(ripple, cos(vUv.x * 16.0 + uTime * 2.0) * 0.002), vec2(0.008), vec2(0.992));

          vec3 vista = texture2D(uPreviewTex, sampleUv).rgb;
          float archShadow = smoothstep(0.0, 0.14, edgeDist);
          vista *= mix(0.72, 1.04, archShadow);

          // Chromatic dimensional rim glow around the stone archway frame
          float rimPulse = 0.78 + 0.22 * sin(uTime * 3.1 + vUv.y * 9.0);
          vec3 rimCol = uTint * (1.15 * rimPulse);
          vec3 finalCol = mix(vista, rimCol, edgeBand * 0.44);
          finalCol += uTint * (0.04 * sin(uTime * 2.0 + vUv.x * 6.28) + 0.04) * (1.0 - uLocked);

          // Locked state: sealed slate arcane veil
          float luma = dot(finalCol, vec3(0.2126, 0.7152, 0.0722));
          vec3 lockedCol = mix(vec3(luma * 0.45), vec3(0.16, 0.2, 0.3), 0.55);
          finalCol = mix(finalCol, lockedCol, clamp(uLocked, 0.0, 1.0));

          float alpha = mix(0.98, 0.78, clamp(uLocked, 0.0, 1.0));
          gl_FragColor = vec4(finalCol, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: true,
    });

    this.portalFallbackMat = new THREE.MeshBasicMaterial({
      map: textures.magicCircleTex,
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.portalApertureMesh = new THREE.Mesh(portalGeos.apertureGeo, this.portalFallbackMat);
    this.portalApertureMesh.renderOrder = 3;

    const pVortexGeo = new THREE.CircleGeometry(1.18, 32);
    const pVortexMat = new THREE.MeshBasicMaterial({
      map: textures.magicCircleTex,
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.portalVortexDisc = new THREE.Mesh(pVortexGeo, pVortexMat);
    this.portalVortexDisc.position.set(0, 1.65, 0.04);
    this.portalVortexDisc.renderOrder = 4;

    const pFloorRingGeo = new THREE.PlaneGeometry(4.4, 2.8);
    const pFloorRingMat = new THREE.MeshBasicMaterial({
      map: textures.magicCircleTex,
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.portalFloorRing = new THREE.Mesh(pFloorRingGeo, pFloorRingMat);
    this.portalFloorRing.rotation.x = -Math.PI / 2;
    this.portalFloorRing.position.y = 0.036;

    const pHaloGeo = new THREE.PlaneGeometry(4.6, 4.6);
    const pHaloMat = new THREE.MeshBasicMaterial({
      map: textures.flareTex,
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.portalHalo = new THREE.Mesh(pHaloGeo, pHaloMat);
    this.portalHalo.position.set(0, 1.85, -0.18);
    this.portalHalo.rotation.x = -0.22;

    this.portalGroup.add(
      pStoneMesh,
      pDarkMesh,
      pMetalMesh,
      this.portalRuneAccentMesh,
      this.portalApertureMesh,
      this.portalVortexDisc,
      this.portalFloorRing,
      this.portalHalo
    );
    this.propGroup.add(this.portalGroup);
    this.landmarkGeosToDispose.push(
      portalGeos.stoneGeo,
      portalGeos.darkStoneGeo,
      portalGeos.metalGeo,
      portalGeos.runeAccentGeo,
      portalGeos.apertureGeo,
      pVortexGeo,
      pFloorRingGeo,
      pHaloGeo
    );
    this.landmarkMatsToDispose.push(
      pRuneAccentMat,
      this.portalWindowMat,
      this.portalFallbackMat,
      pVortexMat,
      pFloorRingMat,
      pHaloMat
    );

    // 6. Dungeon Stone Archway Gate (carved rune arch + keystone + glowing arcane curtain)
    this.gateGroup = new THREE.Group();
    const gColL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.62, 0.38), stoneMat);
    gColL.position.set(-0.64, 0.81, 0);
    gColL.castShadow = true;
    const gColR = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.62, 0.38), stoneMat);
    gColR.position.set(0.64, 0.81, 0);
    gColR.castShadow = true;
    const gLintel = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.36, 0.46), darkStoneMat);
    gLintel.position.set(0, 1.68, 0);
    gLintel.castShadow = true;
    const gKeystone = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      new THREE.MeshStandardMaterial({ color: 0xe879f9, emissive: 0xa855f7, emissiveIntensity: 1.7 })
    );
    gKeystone.position.set(0, 1.88, 0.14);
    this.gateVortex = new THREE.Mesh(
      new THREE.PlaneGeometry(0.98, 1.44),
      new THREE.MeshBasicMaterial({
        map: textures.magicCircleTex,
        color: 0xc084fc,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.gateVortex.position.set(0, 0.78, 0);
    this.gateGroup.add(gColL, gColR, gLintel, gKeystone, this.gateVortex);
    this.propGroup.add(this.gateGroup);

    // 7. Guild Social / Party Board (stone footings + heavy timber + pitched gable roof + lanterns + painted notices)
    this.boardGroup = new THREE.Group();
    const boardGeos = buildSocialBoardGeometries();
    const vtxTimberMat = new THREE.MeshStandardMaterial({
      color: 0x854d27,
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.06,
    });
    const vtxRoofMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d6b,
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.12,
    });
    this.boardLanternMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.95,
      roughness: 0.25,
    });
    this.boardPanelTex = createSocialBoardTexture();
    const boardPanelMat = new THREE.MeshStandardMaterial({
      map: this.boardPanelTex,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.02,
    });

    const bStone = new THREE.Mesh(boardGeos.stoneGeo, vtxStoneMat);
    bStone.castShadow = true;
    bStone.receiveShadow = true;
    const bTimber = new THREE.Mesh(boardGeos.timberGeo, vtxTimberMat);
    bTimber.castShadow = true;
    const bRoof = new THREE.Mesh(boardGeos.roofGeo, vtxRoofMat);
    bRoof.castShadow = true;
    const bMetal = new THREE.Mesh(boardGeos.metalGeo, vtxBronzeMat);
    bMetal.castShadow = true;
    const bLantern = new THREE.Mesh(boardGeos.lanternGlassGeo, this.boardLanternMat);
    const bPanel = new THREE.Mesh(boardGeos.panelGeo, boardPanelMat);
    bPanel.castShadow = false;
    bPanel.receiveShadow = true;

    this.boardGroup.add(bStone, bTimber, bRoof, bMetal, bLantern, bPanel);
    this.propGroup.add(this.boardGroup);
    this.landmarkGeosToDispose.push(
      boardGeos.stoneGeo,
      boardGeos.timberGeo,
      boardGeos.roofGeo,
      boardGeos.metalGeo,
      boardGeos.panelGeo,
      boardGeos.lanternGlassGeo
    );
    this.landmarkMatsToDispose.push(
      vtxTimberMat,
      vtxRoofMat,
      this.boardLanternMat,
      boardPanelMat
    );

    // 8. Safe-zone boundary ring
    this.safeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.985, 1.0, 72),
      new THREE.MeshBasicMaterial({ color: 0x34d399, side: THREE.DoubleSide, transparent: true, opacity: 0.3 })
    );
    this.safeRing.rotation.x = -Math.PI / 2;
    this.safeRing.position.y = 0.025;
    this.sigilGroup.add(this.safeRing);

    // Pooled Boss Arena (arcane magic circles) + Warning discs/rings
    const arenaGeo = new THREE.PlaneGeometry(2.15, 2.15);
    arenaGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(
        arenaGeo,
        new THREE.MeshBasicMaterial({
          map: textures.magicCircleTex,
          color: 0xfb7185,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.62,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      m.position.y = 0.032;
      m.visible = false;
      this.sigilGroup.add(m);
      this.arenaRingPool.push(m);
    }
    for (let i = 0; i < 16; i++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.91, 1.0, 36),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      ring.visible = false;
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(1.0, 32),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e, side: THREE.DoubleSide, transparent: true, opacity: 0.24 })
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.032;
      disc.visible = false;
      this.sigilGroup.add(ring, disc);
      this.warningRingPool.push(ring);
      this.warningDiscPool.push(disc);
    }
    for (let i = 0; i < 10; i++) {
      const line = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 0.14),
        new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.82 })
      );
      line.rotation.x = -Math.PI / 2;
      line.position.y = 0.045;
      line.visible = false;
      this.sigilGroup.add(line);
      this.warningLinePool.push(line);
    }
  }

  private syncDecosIfWorldChanged(
    world: WorldData,
    useMipmapsOnTerrain: boolean
  ): void {
    const key = `${world.worldId}:${world.width}x${world.height}:${world.seed}:${world.dungeonFloor ?? 0}:${world.decos.length}`;
    if (this.decoWorldKey === key) return;
    this.decoWorldKey = key;

    // Recycle old-world chunks into pool, then immediately promote any pre-baked portal chunks for instant arrival!
    this.recycleAllChunksToPool();
    const worldKey = buildWorldDataCacheKey(world);
    const handoff = this.portalWindow.extractPrebakedChunksForHandoff(worldKey);
    this.lastPortalHandoffCount = handoff.length;
    for (let i = 0; i < handoff.length; i++) {
      const promoted = this.promotePrebakedChunk(handoff[i], worldKey, useMipmapsOnTerrain);
      this.chunks.set(promoted.key, promoted);
    }

    const isW2 = world.worldId === 'world2';
    const isCity = world.worldId === 'grand_city';
    const isDungeon = world.worldId === 'dungeon';

    this.treeWoodMat.color.setHex(isW2 ? 0x3b222c : isCity ? 0x594230 : isDungeon ? 0x2c3042 : 0x5c3a22);
    this.treeCanopyMat.color.setHex(isW2 ? 0xb8353b : isCity ? 0x2f917a : isDungeon ? 0x435785 : 0x3da84f);
    this.rockMat.color.setHex(isW2 ? 0x4b3c42 : isCity ? 0x8291a3 : isDungeon ? 0x444e63 : 0x6c7a89);
    this.rockUniforms.uMossColor.value.setHex(isW2 ? 0x9a4d2c : isCity ? 0x56a36b : isDungeon ? 0x6d5fa8 : 0x4f9a45);
    this.rockUniforms.uMossStrength.value = isW2 ? 0.42 : isDungeon ? 0.48 : 0.62;
    this.waterMat.color.setHex(getWorldWaterTint(world.worldId));
    this.waterUniforms.uShallowColor.value.setHex(
      isW2 ? 0xf59e0b : isCity ? 0x26b6e0 : isDungeon ? 0x6366f1 : 0x20b2c9
    );
    this.waterUniforms.uFoamColor.value.setHex(isW2 ? 0xfef08a : isDungeon ? 0xc4b5fd : 0xdff8ff);

    this.treeEntries.length = 0;
    this.visibleTreeIndices.length = 0;
    this.rockEntries.length = 0;
    this.visibleRockIndices.length = 0;
    this.lastRockCullX = Number.NaN;
    this.lastRockCullZ = Number.NaN;
    this.lastTreeCullX = Number.NaN;
    this.lastTreeCullZ = Number.NaN;
    this.lastTerrainWetness = -1;
    this.lastFoliageCullX = Number.NaN;
    this.lastFoliageCullZ = Number.NaN;

    for (let i = 0; i < world.decos.length; i++) {
      const dc = world.decos[i];
      const wx = dc.x / PX_PER_UNIT;
      const wz = dc.y / PX_PER_UNIT;
      const tint = 0.88 + ((dc.v * 7.31) % 1) * 0.24;
      if (dc.kind === 'tree') {
        const scXZ = 0.84 + dc.v * 0.36;
        const scY = 0.82 + ((dc.v * 5.17) % 1) * 0.44;
        this.treeEntries.push({ x: wx, z: wz, scXZ, scY, rot: dc.v * TAU, tint });
      } else {
        const sc = 0.8 + dc.v * 0.54;
        this.rockEntries.push({ x: wx, z: wz, sc, rot: dc.v * TAU, squash: 0.82 + dc.v * 0.36, tint });
      }
    }
    this.treeGrid = buildSpatialGrid(this.treeEntries, CHUNK_TILES);
    this.rockGrid = buildSpatialGrid(this.rockEntries, CHUNK_TILES);
  }

  private updateVisibleRocks(centerX: number, centerZ: number): void {
    if (
      Number.isFinite(this.lastRockCullX) &&
      Math.hypot(centerX - this.lastRockCullX, centerZ - this.lastRockCullZ) < 1.8
    ) {
      return;
    }
    this.lastRockCullX = centerX;
    this.lastRockCullZ = centerZ;

    const vis = selectNearestFromGrid(
      this.rockEntries,
      this.rockGrid,
      centerX,
      centerZ,
      PROP_CULL_RADIUS_SQ,
      MAX_VISIBLE_ROCKS,
      this.visibleRockIndices,
      this.nearestScratch
    );
    const rockCount = vis.length;
    for (let k = 0; k < rockCount; k++) {
      const r = this.rockEntries[vis[k]];
      this.dummyObj.position.set(r.x, 0, r.z);
      this.dummyObj.rotation.set(0, r.rot, 0);
      this.dummyObj.scale.set(r.sc, r.sc * r.squash, r.sc);
      this.dummyObj.updateMatrix();
      this.rockClusterMesh.setMatrixAt(k, this.dummyObj.matrix);
      this.colorScratch.setRGB(r.tint * 0.98, r.tint * 0.99, r.tint * 1.03);
      this.rockClusterMesh.setColorAt(k, this.colorScratch);
    }
    this.rockClusterMesh.count = rockCount;
    this.rockClusterMesh.instanceMatrix.needsUpdate = true;
    if (this.rockClusterMesh.instanceColor) this.rockClusterMesh.instanceColor.needsUpdate = true;
  }

  private updateVisibleTrees(
    gameTime: number,
    windX: number,
    centerX: number,
    centerZ: number
  ): void {
    // Wind sway is 100% GPU-driven via uniforms: zero CPU matrix writes or buffer uploads during idle/walk!
    this.treeUniforms.uTime.value = gameTime;
    this.treeUniforms.uWindStrength.value = clamp(Math.abs(windX) / 140, 0.08, 1.0);
    this.treeUniforms.uWindBias.value = clamp(-windX / 450, -0.18, 0.18);

    if (
      Number.isFinite(this.lastTreeCullX) &&
      Math.hypot(centerX - this.lastTreeCullX, centerZ - this.lastTreeCullZ) < 1.6
    ) {
      return;
    }
    this.lastTreeCullX = centerX;
    this.lastTreeCullZ = centerZ;

    const entries = this.treeEntries;
    const vis = selectNearestFromGrid(
      entries,
      this.treeGrid,
      centerX,
      centerZ,
      PROP_CULL_RADIUS_SQ,
      MAX_VISIBLE_TREES,
      this.visibleTreeIndices,
      this.nearestScratch
    );
    const count = vis.length;

    for (let k = 0; k < count; k++) {
      const t = entries[vis[k]];
      this.dummyObj.position.set(t.x, 0, t.z);
      this.dummyObj.rotation.set(0, t.rot, 0);
      this.dummyObj.scale.set(t.scXZ, t.scY, t.scXZ);
      this.dummyObj.updateMatrix();
      this.treeWoodMesh.setMatrixAt(k, this.dummyObj.matrix);
      this.treeCanopyMesh.setMatrixAt(k, this.dummyObj.matrix);

      this.colorScratch.setRGB(t.tint * 0.96, t.tint * 0.94, t.tint * 0.9);
      this.treeWoodMesh.setColorAt(k, this.colorScratch);
      // Stable world-space sunlit hue jitter per tree (never shifts when neighbors enter/leave cull list)
      const seedNorm = ((t.rot * 0.7182818) % 1 + 1) % 1;
      const hueShift = seedNorm * 0.16 - 0.08;
      this.colorScratch.setRGB(t.tint * (0.98 + hueShift), t.tint * 1.02, t.tint * (0.94 - hueShift * 0.8));
      this.treeCanopyMesh.setColorAt(k, this.colorScratch);
    }
    this.treeWoodMesh.count = count;
    this.treeCanopyMesh.count = count;
    this.treeWoodMesh.instanceMatrix.needsUpdate = true;
    this.treeCanopyMesh.instanceMatrix.needsUpdate = true;
    if (this.treeWoodMesh.instanceColor) this.treeWoodMesh.instanceColor.needsUpdate = true;
    if (this.treeCanopyMesh.instanceColor) this.treeCanopyMesh.instanceColor.needsUpdate = true;
  }

  public getFoliageStats(): {
    grassCount: number;
    flowerCount: number;
    grassCapacity: number;
    flowerCapacity: number;
  } {
    return {
      grassCount: this.grassTuftMesh.count,
      flowerCount: this.flowerPetalMesh.count,
      grassCapacity: GRASS_MAX_VISIBLE_TUFTS,
      flowerCapacity: FLOWER_MAX_VISIBLE_CLUSTERS,
    };
  }

  private updateVisibleFoliage(
    world: WorldData,
    gameTime: number,
    windX: number,
    wetness: number,
    centerX: number,
    centerZ: number,
    maxGrass: number,
    maxFlowers: number,
    radiusX: number,
    radiusZ: number,
    denseBoost: boolean
  ): void {
    // Update lightweight GPU wind uniforms every frame (zero CPU matrix loop during idle/walk)
    this.foliageUniforms.uTime.value = gameTime;
    this.foliageUniforms.uWindStrength.value = clamp(Math.abs(windX) / 140, 0.08, 1.0);
    this.foliageUniforms.uWindBias.value = clamp(-windX / 420, -0.35, 0.35);

    const gRough = clamp(0.78 - wetness * 0.28, 0.48, 0.82);
    const pRough = clamp(0.62 - wetness * 0.22, 0.38, 0.66);
    this.grassMat.roughness = gRough;
    this.flowerStemMat.roughness = gRough;
    this.flowerPetalMat.roughness = pRough;

    const clampedGrass = clamp(Math.round(maxGrass), 0, GRASS_MAX_VISIBLE_TUFTS);
    const clampedFlowers = clamp(Math.round(maxFlowers), 0, FLOWER_MAX_VISIBLE_CLUSTERS);
    const budgetKey = `${world.worldId}|${clampedGrass}|${clampedFlowers}|${radiusX}|${radiusZ}|${denseBoost ? 1 : 0}`;

    if (
      budgetKey === this.lastFoliageBudgetKey &&
      Number.isFinite(this.lastFoliageCullX) &&
      Math.hypot(centerX - this.lastFoliageCullX, centerZ - this.lastFoliageCullZ) < 1.8
    ) {
      return;
    }
    this.lastFoliageBudgetKey = budgetKey;
    this.lastFoliageCullX = centerX;
    this.lastFoliageCullZ = centerZ;

    const { grassCount, flowerCount } = collectVisibleFoliage({
      world,
      centerX,
      centerZ,
      outGrass: this.grassScatterScratch,
      outFlowers: this.flowerScatterScratch,
      maxGrass: clampedGrass,
      maxFlowers: clampedFlowers,
      radiusX,
      radiusZ,
      denseBoost,
    });

    for (let i = 0; i < grassCount; i++) {
      const g = this.grassScatterScratch[i];
      this.dummyObj.position.set(g.x, 0, g.z);
      this.dummyObj.rotation.set(0, g.rotY, 0);
      this.dummyObj.scale.set(g.scaleXZ, g.scaleY, g.scaleXZ);
      this.dummyObj.updateMatrix();
      this.grassTuftMesh.setMatrixAt(i, this.dummyObj.matrix);
      this.colorScratch.setRGB(g.r, g.g, g.b, THREE.SRGBColorSpace);
      this.grassTuftMesh.setColorAt(i, this.colorScratch);
    }
    this.grassTuftMesh.count = grassCount;
    this.grassTuftMesh.instanceMatrix.needsUpdate = true;
    if (this.grassTuftMesh.instanceColor) this.grassTuftMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < flowerCount; i++) {
      const f = this.flowerScatterScratch[i];
      this.dummyObj.position.set(f.x, 0, f.z);
      this.dummyObj.rotation.set(0, f.rotY, 0);
      this.dummyObj.scale.setScalar(f.scale);
      this.dummyObj.updateMatrix();
      this.flowerStemMesh.setMatrixAt(i, this.dummyObj.matrix);
      this.flowerPetalMesh.setMatrixAt(i, this.dummyObj.matrix);
      this.flowerCenterMesh.setMatrixAt(i, this.dummyObj.matrix);

      this.colorScratch.setRGB(f.stemR, f.stemG, f.stemB, THREE.SRGBColorSpace);
      this.flowerStemMesh.setColorAt(i, this.colorScratch);
      this.colorScratch.setRGB(f.petalR, f.petalG, f.petalB, THREE.SRGBColorSpace);
      this.flowerPetalMesh.setColorAt(i, this.colorScratch);
      this.colorScratch.setRGB(f.centerR, f.centerG, f.centerB, THREE.SRGBColorSpace);
      this.flowerCenterMesh.setColorAt(i, this.colorScratch);
    }
    this.flowerStemMesh.count = flowerCount;
    this.flowerPetalMesh.count = flowerCount;
    this.flowerCenterMesh.count = flowerCount;
    this.flowerStemMesh.instanceMatrix.needsUpdate = true;
    this.flowerPetalMesh.instanceMatrix.needsUpdate = true;
    this.flowerCenterMesh.instanceMatrix.needsUpdate = true;
    if (this.flowerStemMesh.instanceColor) this.flowerStemMesh.instanceColor.needsUpdate = true;
    if (this.flowerPetalMesh.instanceColor) this.flowerPetalMesh.instanceColor.needsUpdate = true;
    if (this.flowerCenterMesh.instanceColor) this.flowerCenterMesh.instanceColor.needsUpdate = true;
  }

  public update(params: {
    renderer: THREE.WebGLRenderer;
    world: WorldData;
    atlas: TileSpriteAtlas;
    centerX: number;
    centerZ: number;
    fogBitmap: Uint8Array | null;
    fogRevision: number;
    gameTime: number;
    dt: number;
    cycleProgress: number;
    weatherSeedOffset: number;
    weather: EffectiveWeatherVisuals;
    sunDir: THREE.Vector3;
    sunColorRgb: [number, number, number];
    waterSpecularStrength: number;
    boss: BossEntity | null;
    warnings: WarningEntity[];
    bossRespawns?: Record<string, number>;
    dungeonCleared: boolean;
    preset: GraphicsPresetId;
    isSoftwareGl: boolean;
    chunkTilePx?: 32 | 48;
    chunkViewRadius?: 1 | 2;
    maxCachedChunks?: number;
    maxChunksBakedPerFrame?: number;
    useMipmapsOnTerrain?: boolean;
    treeSwayHz?: number;
    maxGrassTufts?: number;
    maxFlowerClusters?: number;
    foliageRadiusX?: number;
    foliageRadiusZ?: number;
    denseFoliageBoost?: boolean;
    rayTracingStrength?: number;
    portalWindowEnabled?: boolean;
    portalTargetWorld?: WorldData | null;
    portalTargetFogBitmap?: Uint8Array | null;
    portalTargetFogRevision?: number;
    forcedTargetWeather?: WeatherKind | null;
  }): void {
    const {
      renderer,
      world,
      atlas,
      centerX,
      centerZ,
      fogBitmap,
      fogRevision,
      gameTime,
      dt,
      cycleProgress,
      weatherSeedOffset,
      weather,
      sunDir,
      sunColorRgb,
      waterSpecularStrength,
      boss,
      warnings,
      bossRespawns,
      dungeonCleared,
      preset,
      isSoftwareGl,
      chunkTilePx = 32,
      chunkViewRadius = 1,
      maxCachedChunks = MAX_CHUNKS,
      maxChunksBakedPerFrame = 2,
      useMipmapsOnTerrain = false,
      maxGrassTufts = 680,
      maxFlowerClusters = 190,
      foliageRadiusX = 16,
      foliageRadiusZ = 14,
      denseFoliageBoost = false,
      rayTracingStrength = 0,
      portalWindowEnabled = false,
      portalTargetWorld = null,
      portalTargetFogBitmap = null,
      portalTargetFogRevision = 0,
      forcedTargetWeather = null,
    } = params;

    this.frameCounter++;
    this.syncDecosIfWorldChanged(world, useMipmapsOnTerrain);

    // Scroll water normal waves smoothly via dt + drive solar specular glint & wet surface sheen
    const rt = clamp(rayTracingStrength, 0, 1);
    this.waterMat.normalMap!.offset.x = (this.waterMat.normalMap!.offset.x + dt * 0.045) % 1;
    this.waterMat.normalMap!.offset.y = (this.waterMat.normalMap!.offset.y + dt * 0.032) % 1;
    this.waterMat.roughness = clamp(0.16 - weather.wetness * 0.05 - rt * 0.05, 0.05, 0.2);
    this.waterMat.envMapIntensity = clamp(1.25 + weather.wetness * 0.35 + rt * 0.65, 1.15, 2.25);
    this.waterUniforms.uTime.value = gameTime;
    this.waterUniforms.uSunDir.value.copy(sunDir);
    this.waterUniforms.uSunColor.value.setRGB(sunColorRgb[0] / 255, sunColorRgb[1] / 255, sunColorRgb[2] / 255);
    this.waterUniforms.uSpecularStrength.value = waterSpecularStrength * (1 + rt * 0.28);
    this.waterUniforms.uWetness.value = weather.wetness;
    this.waterUniforms.uRtStrength.value = rt;

    // Wet sheen response on stone rocks and ground surfaces during rain/fog or ray tracing reflections
    this.rockMat.roughness = clamp(0.84 - weather.wetness * 0.42 - rt * 0.14, 0.3, 0.88);
    this.rockMat.envMapIntensity = clamp(0.32 + weather.wetness * 0.5 + rt * 0.46, 0.25, 1.35);

    const terrainRoughness = clamp(0.92 - weather.wetness * 0.46 - rt * 0.12, 0.38, 0.94);
    const terrainEnvIntensity = clamp(0.24 + weather.wetness * 0.36 + rt * 0.36, 0.2, 0.96);
    const wetnessDirty = Math.abs(weather.wetness - this.lastTerrainWetness) > 0.02;
    if (wetnessDirty) {
      this.lastTerrainWetness = weather.wetness;
    }

    // Update visible trees, rocks, and 3D wild grass/flowers around camera center
    this.updateVisibleRocks(centerX, centerZ);
    this.updateVisibleTrees(gameTime, weather.windX, centerX, centerZ);
    this.updateVisibleFoliage(
      world,
      gameTime,
      weather.windX,
      weather.wetness,
      centerX,
      centerZ,
      maxGrassTufts,
      maxFlowerClusters,
      foliageRadiusX,
      foliageRadiusZ,
      denseFoliageBoost
    );

    // Stream 16x16 terrain & water chunks around camera center (budgeted per frame to avoid hitches)
    const maxChunkX = Math.max(0, Math.ceil(world.width / CHUNK_TILES) - 1);
    const maxChunkY = Math.max(0, Math.ceil(world.height / CHUNK_TILES) - 1);
    const centerCx = Math.floor(centerX / CHUNK_TILES);
    const centerCy = Math.floor(centerZ / CHUNK_TILES);
    const cx0 = clamp(centerCx - chunkViewRadius, 0, maxChunkX);
    const cx1 = clamp(centerCx + chunkViewRadius, 0, maxChunkX);
    const cy0 = clamp(centerCy - chunkViewRadius, 0, maxChunkY);
    const cy1 = clamp(centerCy + chunkViewRadius, 0, maxChunkY);

    const worldKey = `${world.worldId}:${world.width}x${world.height}:${world.seed}:${world.dungeonFloor ?? 0}`;
    const missingCoords = this.missingCoordsScratch;
    missingCoords.length = 0;
    const fogDirty = this.fogDirtyScratch;
    fogDirty.length = 0;

    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const key = `${worldKey}:${cx},${cy}`;
        const entry = this.chunks.get(key);
        if (!entry) {
          const dx = cx - centerCx;
          const dy = cy - centerCy;
          missingCoords.push({ cx, cy, key, dist2: dx * dx + dy * dy });
        } else {
          entry.lastUsedFrame = this.frameCounter;
          if (wetnessDirty) {
            const mat = entry.terrainMesh.material as THREE.MeshStandardMaterial;
            mat.roughness = terrainRoughness;
            mat.envMapIntensity = terrainEnvIntensity;
          }
          if (entry.fogRev !== fogRevision) {
            const sig = computeChunkFogSignature(fogBitmap, world.width, world.height, cx, cy);
            if (sig === entry.fogSig) {
              // Fog changed elsewhere on the map; this chunk is identical, skip Canvas2D re-bake!
              entry.fogRev = fogRevision;
            } else {
              const dx = cx - centerCx;
              const dy = cy - centerCy;
              fogDirty.push({ entry, sig, dist2: dx * dx + dy * dy });
            }
          }
        }
      }
    }

    // Re-bake at most 1 fog-changed chunk per frame (nearest first) to prevent movement frame spikes
    if (fogDirty.length > 0) {
      if (fogDirty.length > 1) fogDirty.sort((a, b) => a.dist2 - b.dist2);
      const item = fogDirty[0];
      bakeTerrainChunkCanvas(item.entry.canvas, world, atlas, item.entry.cx, item.entry.cy, fogBitmap, chunkTilePx);
      item.entry.tex.needsUpdate = true;
      item.entry.fogRev = fogRevision;
      item.entry.fogSig = item.sig;
    }

    // Bake nearest missing chunks first; on empty cache (map load/switch) bake up to 4 center chunks
    // right away behind the transition veil so arrivals look solid with no missing corners.
    if (missingCoords.length > 0) {
      if (missingCoords.length > 1) missingCoords.sort((a, b) => a.dist2 - b.dist2);
      const bakeLimit =
        this.chunks.size === 0
          ? Math.min(missingCoords.length, 4)
          : Math.max(1, maxChunksBakedPerFrame);
      const toBake = Math.min(missingCoords.length, bakeLimit);
      for (let i = 0; i < toBake; i++) {
        const { cx, cy, key } = missingCoords[i];
        const entry = this.acquireChunkEntry(
          world,
          atlas,
          cx,
          cy,
          key,
          fogBitmap,
          fogRevision,
          chunkTilePx,
          terrainRoughness,
          terrainEnvIntensity,
          useMipmapsOnTerrain
        );
        this.chunks.set(key, entry);
      }
    }

    // Recycle oldest unused chunks back into pool when cache exceeds cap
    const cap = Math.max(9, maxCachedChunks);
    if (this.chunks.size > cap) {
      const evictList = this.evictScratch;
      evictList.length = 0;
      for (const c of this.chunks.values()) {
        evictList.push(c);
      }
      evictList.sort((a, b) => a.lastUsedFrame - b.lastUsedFrame);
      let idx = 0;
      while (this.chunks.size > cap && idx < evictList.length) {
        const victim = evictList[idx++];
        this.chunks.delete(victim.key);
        this.releaseChunkToPool(victim);
      }
    }

    // Update composite 3D landmarks & live portal world projection
    this.updateLandmarks(
      renderer,
      world,
      atlas,
      gameTime,
      dt,
      cycleProgress,
      weatherSeedOffset,
      weather.windX,
      boss,
      warnings,
      bossRespawns,
      dungeonCleared,
      centerX,
      centerZ,
      preset,
      isSoftwareGl,
      chunkTilePx,
      useMipmapsOnTerrain,
      portalWindowEnabled,
      portalTargetWorld,
      portalTargetFogBitmap,
      portalTargetFogRevision,
      forcedTargetWeather
    );
  }

  public getPortalPreviewStatus(): {
    portalWindowEnabled: boolean;
    portalPreviewWorld: WorldId | null;
    portalRtAllocated: boolean;
    portalRtActive: boolean;
    portalPreloadedWorld: WorldId | null;
    portalPrebakedChunks: number;
    portalChunkHandoffCount: number;
    portalTargetWeather: WeatherKind | null;
    portalTargetSunStrength: number | null;
  } {
    return {
      portalWindowEnabled: this.portalWindowEnabledLast,
      portalPreviewWorld: this.portalPreviewWorldLast,
      portalRtAllocated: this.lastPortalStatus.rtAllocated,
      portalRtActive: this.lastPortalStatus.rtActive,
      portalPreloadedWorld: this.lastPortalStatus.preloadedWorld,
      portalPrebakedChunks: this.lastPortalStatus.prebakedChunks,
      portalChunkHandoffCount: this.lastPortalHandoffCount,
      portalTargetWeather: this.lastPortalStatus.targetWeather,
      portalTargetSunStrength: this.lastPortalStatus.targetSunStrength,
    };
  }

  private updateLandmarks(
    renderer: THREE.WebGLRenderer,
    world: WorldData,
    atlas: TileSpriteAtlas,
    gameTime: number,
    dt: number,
    cycleProgress: number,
    weatherSeedOffset: number,
    windX: number,
    boss: BossEntity | null,
    warnings: WarningEntity[],
    bossRespawns: Record<string, number> | undefined,
    dungeonCleared: boolean,
    centerX: number,
    centerZ: number,
    preset: GraphicsPresetId,
    isSoftwareGl: boolean,
    chunkTilePx: 32 | 48,
    useMipmapsOnTerrain: boolean,
    portalWindowEnabled: boolean,
    portalTargetWorld: WorldData | null,
    portalTargetFogBitmap: Uint8Array | null,
    portalTargetFogRevision: number,
    forcedTargetWeather: WeatherKind | null
  ): void {
    const collectNearestProp = (items: readonly { x: number; y: number }[], limit: number): number[] => {
      this.propPosScratch.length = items.length;
      for (let i = 0; i < items.length; i++) {
        let p = this.propPosScratch[i];
        const x = items[i].x / PX_PER_UNIT;
        const z = items[i].y / PX_PER_UNIT;
        if (!p) {
          p = { x, z };
          this.propPosScratch[i] = p;
        } else {
          p.x = x;
          p.z = z;
        }
      }
      return selectNearestIndices(
        this.propPosScratch,
        centerX,
        centerZ,
        PROP_CULL_RADIUS_SQ,
        limit,
        this.propIdxScratch,
        this.nearestScratch
      );
    };

    // Torches (nearest-first distance-culled; flame base anchored at local y = 0 inside bowl + pulsing halo + rising sparks)
    this.torchFlameUniforms.uTime.value = gameTime;
    const torchVis = collectNearestProp(world.torches, this.torchGroups.length);
    for (let i = 0; i < torchVis.length; i++) {
      const slot = this.torchGroups[i];
      const t = world.torches[torchVis[i]];
      slot.group.visible = true;
      slot.group.position.set(t.x / PX_PER_UNIT, 0, t.y / PX_PER_UNIT);
      const flickX = 0.94 + Math.sin(gameTime * 11 + t.ph * 4) * 0.09;
      const flickY = 0.94 + Math.cos(gameTime * 14 + t.ph) * 0.14;
      slot.flame.scale.set(flickX, flickY, flickX);
      const haloScale = 0.95 + Math.sin(gameTime * 9.5 + t.ph * 2.3) * 0.11;
      slot.halo.scale.setScalar(haloScale);
    }
    for (let i = torchVis.length; i < this.torchGroups.length; i++) {
      this.torchGroups[i].group.visible = false;
    }

    // Rising glowing ember sparks from active visible torches
    const sparksPerTorch = 3;
    const sparkCount = Math.min(MAX_TORCH_SPARKS, torchVis.length * sparksPerTorch);
    const windBias = clamp(windX / 320, -0.35, 0.35);
    for (let i = 0; i < sparkCount; i++) {
      const t = world.torches[torchVis[Math.floor(i / sparksPerTorch)]];
      const sp = this.torchSparkItems[i];
      sp.age += dt;
      if (sp.age >= sp.life) {
        sp.age = sp.age % sp.life;
        sp.tx = t.x / PX_PER_UNIT + (Math.random() - 0.5) * 0.18;
        sp.tz = t.y / PX_PER_UNIT + (Math.random() - 0.5) * 0.18;
      } else if (sp.tx === 0 && sp.tz === 0) {
        sp.tx = t.x / PX_PER_UNIT;
        sp.tz = t.y / PX_PER_UNIT;
      }
      const p = clamp(sp.age / sp.life, 0, 1);
      const rise = 1.18 + p * 1.15;
      const swirlX = Math.sin(gameTime * 4.2 + sp.phase) * 0.12 + sp.driftX * p + windBias * p;
      const swirlZ = Math.cos(gameTime * 3.6 + sp.phase) * 0.1 + sp.driftZ * p;
      const fadeSc = (1 - p * p) * (0.65 + 0.35 * Math.sin(gameTime * 16 + sp.phase));
      this.dummyObj.position.set(sp.tx + swirlX, rise, sp.tz + swirlZ);
      this.dummyObj.rotation.set(-0.5, 0, 0);
      this.dummyObj.scale.setScalar(Math.max(0.05, fadeSc));
      this.dummyObj.updateMatrix();
      this.torchSparkMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.torchSparkMesh.count = sparkCount;
    this.torchSparkMesh.visible = sparkCount > 0;
    if (sparkCount > 0) {
      this.torchSparkMesh.instanceMatrix.needsUpdate = true;
    }

    // Chests (nearest-first distance-culled)
    const chestVis = collectNearestProp(world.chests, this.chestGroups.length);
    for (let i = 0; i < chestVis.length; i++) {
      const slot = this.chestGroups[i];
      const c = world.chests[chestVis[i]];
      slot.group.visible = true;
      slot.group.position.set(c.x / PX_PER_UNIT, 0, c.y / PX_PER_UNIT);
      slot.lidPivot.rotation.x = c.opened ? -1.1 : 0;
      slot.gem.visible = !c.opened;
      slot.gem.rotation.y = gameTime * 2.2 + c.ph;
    }
    for (let i = chestVis.length; i < this.chestGroups.length; i++) {
      this.chestGroups[i].group.visible = false;
    }

    // Signposts (nearest-first distance-culled)
    const spVis = collectNearestProp(world.signposts, this.signpostGroups.length);
    for (let i = 0; i < spVis.length; i++) {
      const slot = this.signpostGroups[i];
      const sp = world.signposts[spVis[i]];
      slot.group.visible = true;
      slot.group.position.set(sp.x / PX_PER_UNIT, 0, sp.y / PX_PER_UNIT);
      slot.board.rotation.y = -sp.angle;
    }
    for (let i = spVis.length; i < this.signpostGroups.length; i++) {
      this.signpostGroups[i].group.visible = false;
    }

    // Altar
    if (world.altar.x > -500) {
      this.altarGroup.visible = true;
      this.altarGroup.position.set(world.altar.x / PX_PER_UNIT, 0, world.altar.y / PX_PER_UNIT);
      this.altarCrystal.rotation.y = gameTime * 1.35;
      const cy = 1.48 + Math.sin(gameTime * 1.9 + world.altar.ph) * 0.055;
      this.altarCrystal.position.y = cy;
      this.altarHalo.position.y = cy;
      this.altarRuneOrbs.position.y = Math.sin(gameTime * 2.4 + world.altar.ph) * 0.032;
      const pulse = 0.97 + Math.sin(gameTime * 2.1) * 0.03;
      this.altarRing.scale.set(pulse, pulse, 1);
      this.altarRing.rotation.z = gameTime * 0.48;
    } else {
      this.altarGroup.visible = false;
    }

    // Grand World Portal + Parallax Other-World Window
    this.portalWindowEnabledLast = portalWindowEnabled;
    if (world.portal.x > -500) {
      this.portalGroup.visible = true;
      this.portalGroup.position.set(world.portal.x / PX_PER_UNIT, 0, world.portal.y / PX_PER_UNIT);
      const targetWorld = world.portal.targetWorld;
      const isDungeonNext = targetWorld === 'dungeon';
      const locked = isDungeonNext && !dungeonCleared;
      const pCol = locked
        ? 0x64748b
        : isDungeonNext
        ? 0x22d3ee
        : targetWorld === 'world2'
        ? 0xfb7185
        : targetWorld === 'grand_city'
        ? 0xfbbf24
        : 0x38bdf8;

      const runeMat = this.portalRuneAccentMesh.material as THREE.MeshStandardMaterial;
      runeMat.color.setHex(pCol);
      runeMat.emissive.setHex(pCol);
      runeMat.emissiveIntensity = locked ? 0.55 : 1.95 + Math.sin(gameTime * 3.1) * 0.35;

      const floorMat = this.portalFloorRing.material as THREE.MeshBasicMaterial;
      floorMat.color.setHex(pCol);
      floorMat.opacity = locked ? 0.18 : 0.54 + Math.sin(gameTime * 2.2) * 0.08;
      this.portalFloorRing.rotation.z = gameTime * (locked ? 0.2 : 0.65);

      const haloMat = this.portalHalo.material as THREE.MeshBasicMaterial;
      haloMat.color.setHex(pCol);
      haloMat.opacity = locked ? 0.1 : 0.32 + Math.sin(gameTime * 2.0) * 0.06;

      if (portalWindowEnabled && portalTargetWorld) {
        const portalX = world.portal.x / PX_PER_UNIT;
        const portalZ = world.portal.y / PX_PER_UNIT;
        this.lastPortalStatus = this.portalWindow.updateAndRender({
          renderer,
          portalWindowEnabled,
          preset,
          isSoftwareGl,
          targetWorld: portalTargetWorld,
          targetFogBitmap: portalTargetFogBitmap,
          targetFogRevision: portalTargetFogRevision,
          atlas,
          cycleProgress,
          gameTime,
          dt,
          weatherSeedOffset,
          forcedTargetWeather,
          portalX,
          portalZ,
          mainCamX: centerX,
          mainCamZ: centerZ,
          chunkTilePx,
          useMipmapsOnTerrain,
        });
        if (this.lastPortalStatus.texture) {
          this.portalWindowUniforms.uPreviewTex.value = this.lastPortalStatus.texture;
          this.portalWindowUniforms.uTime.value = gameTime;
          this.portalWindowUniforms.uTint.value.setHex(pCol);
          this.portalWindowUniforms.uLocked.value = locked ? 1 : 0;
          if (this.portalApertureMesh.material !== this.portalWindowMat) {
            this.portalApertureMesh.material = this.portalWindowMat;
          }
          this.portalVortexDisc.visible = false;
          this.portalPreviewWorldLast = targetWorld;
        } else {
          this.portalApertureMesh.material = this.portalFallbackMat;
          this.portalVortexDisc.visible = true;
          this.portalPreviewWorldLast = null;
        }
      } else {
        if (this.lastPortalStatus.rtAllocated || this.lastPortalStatus.prebakedChunks > 0) {
          this.portalWindow.releaseResources();
        }
        this.lastPortalStatus = {
          texture: null,
          rtAllocated: false,
          rtActive: false,
          preloadedWorld: null,
          prebakedChunks: 0,
          targetWeather: null,
          targetSunStrength: null,
        };
        this.portalWindowUniforms.uPreviewTex.value = null;
        this.portalPreviewWorldLast = null;
        this.portalFallbackMat.color.setHex(pCol);
        this.portalFallbackMat.opacity = locked ? 0.28 : 0.52 + Math.sin(gameTime * 2.4) * 0.08;
        if (this.portalApertureMesh.material !== this.portalFallbackMat) {
          this.portalApertureMesh.material = this.portalFallbackMat;
        }
        this.portalVortexDisc.visible = true;
        const vortexMat = this.portalVortexDisc.material as THREE.MeshBasicMaterial;
        vortexMat.color.setHex(pCol);
        vortexMat.opacity = locked ? 0.32 : 0.85 + Math.sin(gameTime * 2.6) * 0.1;
        this.portalVortexDisc.rotation.z = -gameTime * (locked ? 0.35 : 1.05);
      }
    } else {
      this.portalGroup.visible = false;
      this.portalPreviewWorldLast = null;
      if (!portalWindowEnabled && (this.lastPortalStatus.rtAllocated || this.lastPortalStatus.prebakedChunks > 0)) {
        this.portalWindow.releaseResources();
        this.lastPortalStatus = {
          texture: null,
          rtAllocated: false,
          rtActive: false,
          preloadedWorld: null,
          prebakedChunks: 0,
          targetWeather: null,
          targetSunStrength: null,
        };
      }
    }

    // Dungeon Gate
    if (world.dungeonGate && world.dungeonGate.x > -500) {
      this.gateGroup.visible = true;
      this.gateGroup.position.set(world.dungeonGate.x / PX_PER_UNIT, 0, world.dungeonGate.y / PX_PER_UNIT);
      (this.gateVortex.material as THREE.MeshBasicMaterial).opacity = 0.72 + Math.sin(gameTime * 3.2) * 0.16;
    } else {
      this.gateGroup.visible = false;
    }

    // Guild Social / Party Board
    if (world.socialBoard && world.socialBoard.x > -500) {
      this.boardGroup.visible = true;
      this.boardGroup.position.set(world.socialBoard.x / PX_PER_UNIT, 0, world.socialBoard.y / PX_PER_UNIT);
      this.boardLanternMat.emissiveIntensity = 1.78 + Math.sin(gameTime * 6.5 + world.socialBoard.ph) * 0.24;
    } else {
      this.boardGroup.visible = false;
    }

    // Safe Zone Circle
    if (world.safeRadius > 0) {
      this.safeRing.visible = true;
      const sr = world.safeRadius / PX_PER_UNIT;
      this.safeRing.position.set(world.spawnX / PX_PER_UNIT, 0.025, world.spawnY / PX_PER_UNIT);
      this.safeRing.scale.set(sr, sr, 1);
      (this.safeRing.material as THREE.MeshBasicMaterial).color.setHex(
        world.worldId === 'world2' ? 0xf472b6 : 0x34d399
      );
    } else {
      this.safeRing.visible = false;
    }

    // Boss Arena Rings (Spinning runic circles)
    for (let i = 0; i < this.arenaRingPool.length; i++) {
      const m = this.arenaRingPool[i];
      const arena = world.bossArenas[i];
      if (!arena) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      const rad = 112 / PX_PER_UNIT;
      m.position.set(arena.x / PX_PER_UNIT, 0.032, arena.y / PX_PER_UNIT);
      m.scale.set(rad, 1, rad);
      m.rotation.y = gameTime * 0.35;
      const cd = bossRespawns?.[arena.id] ?? 0;
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.set(cd > 0 ? '#64748b' : arena.color);
      mat.opacity = cd > 0 ? 0.3 : 0.6 + Math.sin(gameTime * 2.2) * 0.16;
    }

    // Combat Warnings & Boss Telegraphs
    let warnIdx = 0;
    let lineIdx = 0;

    const pushWarn = (wx: number, wy: number, rPx: number, color: string, fillAlpha: number, prog?: number) => {
      if (warnIdx >= this.warningRingPool.length) return;
      const ring = this.warningRingPool[warnIdx];
      const disc = this.warningDiscPool[warnIdx];
      warnIdx++;
      const ru = Math.max(0.2, rPx / PX_PER_UNIT);
      const x = wx / PX_PER_UNIT;
      const z = wy / PX_PER_UNIT;

      ring.visible = true;
      ring.position.set(x, 0.04, z);
      ring.scale.set(ru, ru, 1);
      (ring.material as THREE.MeshBasicMaterial).color.set(color);

      disc.visible = true;
      disc.position.set(x, 0.032, z);
      const dScale = prog !== undefined ? ru * Math.max(0.12, prog) : ru;
      disc.scale.set(dScale, dScale, 1);
      const dm = disc.material as THREE.MeshBasicMaterial;
      dm.color.set(color);
      dm.opacity = fillAlpha;
    };

    for (let i = 0; i < warnings.length; i++) {
      const w = warnings[i];
      const prog = 1 - clamp(w.life / Math.max(0.01, w.maxLife), 0, 1);
      pushWarn(w.x, w.y, w.r, w.color, 0.22 + prog * 0.25);
    }

    if (boss?.telegraph) {
      const tf = boss.telegraph;
      const prog = 1 - clamp(tf.timer / Math.max(0.01, tf.maxTimer), 0, 1);
      const tc = tf.color || '#fb7185';
      const targets = tf.subTargets && tf.subTargets.length > 0 ? tf.subTargets : [{ x: tf.x, y: tf.y, r: tf.r }];
      for (let i = 0; i < targets.length; i++) {
        const st = targets[i];
        pushWarn(st.x, st.y, st.r ?? tf.r, tc, 0.16 + prog * 0.26, prog);
      }

      if ((tf.kind === 'dash_strike' || tf.kind === 'blink_execute') && lineIdx < this.warningLinePool.length) {
        const line = this.warningLinePool[lineIdx++];
        const x1 = boss.x / PX_PER_UNIT;
        const z1 = boss.y / PX_PER_UNIT;
        const x2 = tf.x / PX_PER_UNIT;
        const z2 = tf.y / PX_PER_UNIT;
        const len = Math.hypot(x2 - x1, z2 - z1);
        if (len > 0.1) {
          line.visible = true;
          line.position.set((x1 + x2) * 0.5, 0.045, (z1 + z2) * 0.5);
          line.scale.set(len, 1, 1);
          line.rotation.set(-Math.PI / 2, 0, -Math.atan2(z2 - z1, x2 - x1));
          (line.material as THREE.MeshBasicMaterial).color.setHex(
            tf.kind === 'blink_execute' ? 0xf43f5e : 0xfde047
          );
        }
      } else if (tf.kind === 'cross_slash') {
        const baseA = tf.ang ?? 0;
        const arms = boss.rage >= 0.5 ? 8 : 4;
        const ru = tf.r / PX_PER_UNIT;
        for (let k = 0; k < arms && lineIdx < this.warningLinePool.length; k++) {
          const wa = baseA + (TAU * k) / arms;
          const line = this.warningLinePool[lineIdx++];
          line.visible = true;
          line.position.set(
            boss.x / PX_PER_UNIT + Math.cos(wa) * ru * 0.5,
            0.045,
            boss.y / PX_PER_UNIT + Math.sin(wa) * ru * 0.5
          );
          line.scale.set(ru, 1, 1);
          line.rotation.set(-Math.PI / 2, 0, -wa);
          (line.material as THREE.MeshBasicMaterial).color.set(tc);
        }
      }
    }

    for (let i = warnIdx; i < this.warningRingPool.length; i++) {
      this.warningRingPool[i].visible = false;
      this.warningDiscPool[i].visible = false;
    }
    for (let i = lineIdx; i < this.warningLinePool.length; i++) {
      this.warningLinePool[i].visible = false;
    }
  }

  private buildWaterChunkGeometry(world: WorldData, cx: number, cy: number): THREE.BufferGeometry | null {
    const data = buildChunkWaterSurfaceData(world, cx, cy, CHUNK_TILES);
    if (data.quadCount <= 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
    geo.setAttribute('aShore', new THREE.BufferAttribute(data.shore, 1));
    geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geo.computeBoundingSphere();
    return geo;
  }

  private acquireChunkEntry(
    world: WorldData,
    atlas: TileSpriteAtlas,
    cx: number,
    cy: number,
    key: string,
    fogBitmap: Uint8Array | null,
    fogRevision: number,
    chunkTilePx: 32 | 48,
    terrainRoughness: number,
    terrainEnvIntensity: number,
    useMipmapsOnTerrain: boolean
  ): CachedChunk {
    const recycled = this.chunkPool.pop();
    const canvas = recycled ? recycled.canvas : document.createElement('canvas');
    const { hasWater } = bakeTerrainChunkCanvas(canvas, world, atlas, cx, cy, fogBitmap, chunkTilePx);
    const fogSig = computeChunkFogSignature(fogBitmap, world.width, world.height, cx, cy);

    let tex: THREE.CanvasTexture;
    let terrainMesh: THREE.Mesh;
    let waterMesh: THREE.Mesh | null;
    const targetMinFilter = useMipmapsOnTerrain ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;

    if (recycled) {
      tex = recycled.tex;
      if (tex.generateMipmaps !== useMipmapsOnTerrain || tex.minFilter !== targetMinFilter) {
        tex.generateMipmaps = useMipmapsOnTerrain;
        tex.minFilter = targetMinFilter;
        tex.anisotropy = useMipmapsOnTerrain ? 4 : 1;
      }
      tex.needsUpdate = true;

      terrainMesh = recycled.terrainMesh;
      const mat = terrainMesh.material as THREE.MeshStandardMaterial;
      mat.roughness = terrainRoughness;
      mat.envMapIntensity = terrainEnvIntensity;
      waterMesh = recycled.waterMesh;
    } else {
      tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = useMipmapsOnTerrain;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = targetMinFilter;
      tex.anisotropy = useMipmapsOnTerrain ? 4 : 1;
      tex.needsUpdate = true;

      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        normalMap: this.terrainNormalMap,
        normalScale: this.terrainNormalScale,
        roughnessMap: this.terrainRoughnessMap,
        roughness: terrainRoughness,
        metalness: 0.02,
        envMapIntensity: terrainEnvIntensity,
      });
      terrainMesh = new THREE.Mesh(this.chunkGeo, mat);
      terrainMesh.receiveShadow = true;
      waterMesh = null;
    }

    const posX = cx * CHUNK_TILES + CHUNK_TILES * 0.5;
    const posZ = cy * CHUNK_TILES + CHUNK_TILES * 0.5;
    terrainMesh.position.set(posX, 0, posZ);
    this.chunkGroup.add(terrainMesh);

    if (hasWater) {
      const nextWaterGeo = this.buildWaterChunkGeometry(world, cx, cy);
      if (nextWaterGeo) {
        if (waterMesh) {
          waterMesh.geometry.dispose();
          waterMesh.geometry = nextWaterGeo;
        } else {
          waterMesh = new THREE.Mesh(nextWaterGeo, this.waterMat);
          waterMesh.receiveShadow = true;
        }
        waterMesh.position.set(posX, 0.015, posZ);
        waterMesh.visible = true;
        this.chunkGroup.add(waterMesh);
      } else if (waterMesh) {
        waterMesh.visible = false;
      }
    } else if (waterMesh) {
      waterMesh.visible = false;
    }

    if (recycled) {
      recycled.cx = cx;
      recycled.cy = cy;
      recycled.key = key;
      recycled.waterMesh = waterMesh;
      recycled.fogRev = fogRevision;
      recycled.fogSig = fogSig;
      recycled.lastUsedFrame = this.frameCounter;
      return recycled;
    }

    return {
      cx,
      cy,
      key,
      canvas,
      tex,
      terrainMesh,
      waterMesh,
      fogRev: fogRevision,
      fogSig,
      lastUsedFrame: this.frameCounter,
    };
  }

  private releaseChunkToPool(entry: CachedChunk): void {
    this.chunkGroup.remove(entry.terrainMesh);
    if (entry.waterMesh) {
      this.chunkGroup.remove(entry.waterMesh);
      entry.waterMesh.visible = false;
    }
    if (this.chunkPool.length < this.maxPooledChunks) {
      this.chunkPool.push(entry);
    } else {
      this.disposeChunkEntry(entry);
    }
  }

  private recycleAllChunksToPool(): void {
    for (const entry of this.chunks.values()) {
      this.releaseChunkToPool(entry);
    }
    this.chunks.clear();
  }

  private promotePrebakedChunk(
    transfer: PrebakedChunkTransfer,
    worldKey: string,
    useMipmapsOnTerrain: boolean
  ): CachedChunk {
    const { cx, cy, canvas, tex, waterGeo, fogRev, fogSig } = transfer;
    const targetMinFilter = useMipmapsOnTerrain ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    if (tex.generateMipmaps !== useMipmapsOnTerrain || tex.minFilter !== targetMinFilter) {
      tex.generateMipmaps = useMipmapsOnTerrain;
      tex.minFilter = targetMinFilter;
      tex.anisotropy = useMipmapsOnTerrain ? 4 : 1;
      tex.needsUpdate = true;
    }

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      normalMap: this.terrainNormalMap,
      normalScale: this.terrainNormalScale,
      roughnessMap: this.terrainRoughnessMap,
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.24,
    });
    const terrainMesh = new THREE.Mesh(this.chunkGeo, mat);
    terrainMesh.receiveShadow = true;
    const posX = cx * CHUNK_TILES + CHUNK_TILES * 0.5;
    const posZ = cy * CHUNK_TILES + CHUNK_TILES * 0.5;
    terrainMesh.position.set(posX, 0, posZ);
    this.chunkGroup.add(terrainMesh);

    let waterMesh: THREE.Mesh | null = null;
    if (waterGeo) {
      waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
      waterMesh.receiveShadow = true;
      waterMesh.position.set(posX, 0.015, posZ);
      this.chunkGroup.add(waterMesh);
    }

    return {
      cx,
      cy,
      key: `${worldKey}:${cx},${cy}`,
      canvas,
      tex,
      terrainMesh,
      waterMesh,
      fogRev,
      fogSig,
      lastUsedFrame: this.frameCounter,
    };
  }

  private disposeChunkEntry(entry: CachedChunk): void {
    this.chunkGroup.remove(entry.terrainMesh);
    if (entry.waterMesh) {
      this.chunkGroup.remove(entry.waterMesh);
      entry.waterMesh.geometry.dispose();
    }
    entry.tex.dispose();
    (entry.terrainMesh.material as THREE.Material).dispose();
  }

  private disposeChunks(): void {
    for (const entry of this.chunks.values()) {
      this.disposeChunkEntry(entry);
    }
    this.chunks.clear();
    while (this.chunkPool.length > 0) {
      const pooled = this.chunkPool.pop()!;
      this.disposeChunkEntry(pooled);
    }
  }

  public dispose(): void {
    this.disposeChunks();
    this.chunkGeo.dispose();
    this.waterMat.dispose();
    this.torchFlameShaderMat.dispose();
    this.torchHaloMat.dispose();
    this.torchSparkMesh.geometry.dispose();
    this.torchSparkMat.dispose();
    this.treeWoodMesh.geometry.dispose();
    this.treeCanopyMesh.geometry.dispose();
    this.treeCanopyDepthMat.dispose();
    this.rockClusterMesh.geometry.dispose();
    this.treeWoodMat.dispose();
    this.treeCanopyMat.dispose();
    this.rockMat.dispose();
    this.grassTuftMesh.geometry.dispose();
    this.flowerStemMesh.geometry.dispose();
    this.flowerPetalMesh.geometry.dispose();
    this.flowerCenterMesh.geometry.dispose();
    this.grassMat.dispose();
    this.flowerStemMat.dispose();
    this.flowerPetalMat.dispose();
    this.flowerCenterMat.dispose();
    this.portalWindow.dispose();
    this.portalWindowUniforms.uPreviewTex.value = null;
    this.boardPanelTex?.dispose();
    this.boardPanelTex = null;
    for (const geo of this.landmarkGeosToDispose) geo.dispose();
    this.landmarkGeosToDispose.length = 0;
    for (const mat of this.landmarkMatsToDispose) mat.dispose();
    this.landmarkMatsToDispose.length = 0;
    if (this.arenaRingPool[0]) {
      this.arenaRingPool[0].geometry.dispose();
      for (const m of this.arenaRingPool) (m.material as THREE.Material).dispose();
    }
  }
}
