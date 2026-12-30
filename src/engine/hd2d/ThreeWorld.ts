import * as THREE from 'three';
import type { BossEntity, WarningEntity } from '../entities';
import { clamp, TAU, type TileSpriteAtlas, type WorldData } from '../world';
import type { EffectiveWeatherVisuals, WorldId } from '../../game/types';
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
  buildChunkWaterQuadData,
  CHUNK_TILES,
  computeChunkFogSignature,
  getWorldWaterTint,
  ProceduralTextureBank,
} from './ThreeTextures';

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
  private readonly waterMat: THREE.MeshPhysicalMaterial;
  private readonly waterUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.72, 0.5).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.9, 0.74) },
    uSpecularStrength: { value: 1.0 },
    uWetness: { value: 0.1 },
  };
  private readonly terrainNormalMap: THREE.CanvasTexture;
  private readonly terrainRoughnessMap: THREE.CanvasTexture;

  private decoWorldKey = '';
  private treeTrunks!: THREE.InstancedMesh;
  private treeLowerCrowns!: THREE.InstancedMesh;
  private treeMidCrowns!: THREE.InstancedMesh;
  private treeUpperCrowns!: THREE.InstancedMesh;
  private rockPrimary!: THREE.InstancedMesh;
  private rockSecondary!: THREE.InstancedMesh;
  private rockEntries: { x: number; z: number; sc: number; rot: number; squash: number; tint: number }[] = [];
  private treeEntries: { x: number; z: number; sc: number; ph: number; rot: number; tint: number }[] = [];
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
  private lastTreeSwayAt = -999;
  private lastTerrainWetness = -1;

  private readonly treeTrunkMat: THREE.MeshStandardMaterial;
  private readonly treeLeafMat: THREE.MeshStandardMaterial;
  private readonly treeLeafTopMat: THREE.MeshStandardMaterial;
  private readonly rockMat: THREE.MeshStandardMaterial;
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
  private altarHalo!: THREE.Mesh;
  private altarRing!: THREE.Mesh;
  private portalGroup!: THREE.Group;
  private portalInner!: THREE.Mesh;
  private portalHalo!: THREE.Mesh;
  private portalRing!: THREE.Mesh;
  private gateGroup!: THREE.Group;
  private gateVortex!: THREE.Mesh;
  private boardGroup!: THREE.Group;
  private safeRing!: THREE.Mesh;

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

    this.waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x1d6f96,
      normalMap: textures.waterNormalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughness: 0.08,
      metalness: 0.16,
      clearcoat: 0.96,
      clearcoatRoughness: 0.06,
      ior: 1.333,
      reflectivity: 0.95,
      envMapIntensity: 1.72,
      transparent: true,
      opacity: 0.82,
    });
    this.waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.waterUniforms.uTime;
      shader.uniforms.uSunDir = this.waterUniforms.uSunDir;
      shader.uniforms.uSunColor = this.waterUniforms.uSunColor;
      shader.uniforms.uSpecularStrength = this.waterUniforms.uSpecularStrength;
      shader.uniforms.uWetness = this.waterUniforms.uWetness;

      shader.vertexShader =
        'varying vec3 vWaterWorldPos;\n' +
        shader.vertexShader.replace(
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
        uniform float uSpecularStrength;
        uniform float uWetness;
        varying vec3 vWaterWorldPos;
        ` +
        shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `
          #include <emissivemap_fragment>
          if (uSpecularStrength > 0.01) {
            vec2 wp = vWaterWorldPos.xz;
            float w1 = sin(wp.x * 2.9 + uTime * 1.65 + cos(wp.y * 2.1 - uTime * 1.1));
            float w2 = cos(wp.y * 3.7 - uTime * 1.95 + sin(wp.x * 2.6 + uTime * 0.9));
            float rainRipple = sin(wp.x * 9.5 + uTime * 4.8) * cos(wp.y * 9.2 - uTime * 4.2) * uWetness * 0.18;
            vec3 rippleN = normalize(vec3((w1 + rainRipple) * 0.14, 1.0, (w2 + rainRipple) * 0.14));
            vec3 viewDirW = normalize(cameraPosition - vWaterWorldPos);
            vec3 halfV = normalize(normalize(uSunDir) + viewDirW);
            float ndh = max(0.0, dot(rippleN, halfV));
            float broadSheen = pow(ndh, 24.0) * 0.24;
            float sparkleGlint = pow(ndh, 130.0) * 1.55;
            float causticBand = smoothstep(0.65, 0.98, 0.5 + 0.5 * sin(wp.x * 1.8 + wp.y * 1.4 - uTime * 1.4));
            totalEmissiveRadiance += uSunColor * (broadSheen + sparkleGlint * (0.45 + 0.55 * causticBand)) * uSpecularStrength;
          }
          `
        );
    };

    // Instanced 3-Tier Trees & Faceted Stratified Rocks (low-poly stylized HD-2D geometry: ~4x fewer triangles!)
    const trunkGeo = new THREE.CylinderGeometry(0.11, 0.24, 1.04, 6);
    trunkGeo.translate(0, 0.52, 0);
    const leafGeoA = new THREE.IcosahedronGeometry(0.72, 0);
    leafGeoA.scale(1.1, 0.84, 1.06);
    leafGeoA.translate(0, 1.26, 0);
    const leafGeoMid = new THREE.DodecahedronGeometry(0.56, 0);
    leafGeoMid.scale(1.04, 0.88, 1.0);
    leafGeoMid.translate(-0.22, 1.56, 0.14);
    const leafGeoB = new THREE.IcosahedronGeometry(0.49, 0);
    leafGeoB.scale(0.96, 0.92, 0.96);
    leafGeoB.translate(0.15, 1.84, -0.09);

    this.treeTrunkMat = new THREE.MeshStandardMaterial({
      color: 0x5c3a21,
      normalMap: textures.terrainNormalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.9,
      metalness: 0.02,
    });
    this.treeLeafMat = new THREE.MeshStandardMaterial({
      color: 0x1d5e31,
      normalMap: textures.terrainNormalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.84,
      metalness: 0.03,
    });
    this.treeLeafTopMat = new THREE.MeshStandardMaterial({
      color: 0x52c762,
      normalMap: textures.terrainNormalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.74,
      metalness: 0.03,
    });

    this.treeTrunks = new THREE.InstancedMesh(trunkGeo, this.treeTrunkMat, MAX_VISIBLE_TREES);
    this.treeLowerCrowns = new THREE.InstancedMesh(leafGeoA, this.treeLeafMat, MAX_VISIBLE_TREES);
    this.treeMidCrowns = new THREE.InstancedMesh(leafGeoMid, this.treeLeafMat, MAX_VISIBLE_TREES);
    this.treeUpperCrowns = new THREE.InstancedMesh(leafGeoB, this.treeLeafTopMat, MAX_VISIBLE_TREES);
    this.colorScratch.setHex(0xffffff);
    for (let i = 0; i < MAX_VISIBLE_TREES; i++) {
      this.treeLowerCrowns.setColorAt(i, this.colorScratch);
      this.treeMidCrowns.setColorAt(i, this.colorScratch);
      this.treeUpperCrowns.setColorAt(i, this.colorScratch);
    }
    for (const im of [this.treeTrunks, this.treeLowerCrowns, this.treeMidCrowns, this.treeUpperCrowns]) {
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      im.count = 0;
      this.root.add(im);
    }

    const rockGeoA = new THREE.DodecahedronGeometry(0.52, 0);
    rockGeoA.scale(1.16, 0.8, 0.96);
    rockGeoA.translate(0, 0.3, 0);
    const rockGeoB = new THREE.OctahedronGeometry(0.32, 0);
    rockGeoB.rotateZ(0.35);
    rockGeoB.scale(0.95, 1.15, 0.9);
    rockGeoB.translate(0.34, 0.22, 0.2);
    this.rockMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      normalMap: textures.terrainNormalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: textures.terrainRoughnessMap,
      roughness: 0.86,
      metalness: 0.1,
    });

    this.rockPrimary = new THREE.InstancedMesh(rockGeoA, this.rockMat, MAX_VISIBLE_ROCKS);
    this.rockSecondary = new THREE.InstancedMesh(rockGeoB, this.rockMat, MAX_VISIBLE_ROCKS);
    for (let i = 0; i < MAX_VISIBLE_ROCKS; i++) {
      this.rockPrimary.setColorAt(i, this.colorScratch);
      this.rockSecondary.setColorAt(i, this.colorScratch);
    }
    for (const im of [this.rockPrimary, this.rockSecondary]) {
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      im.count = 0;
      this.root.add(im);
    }

    this.initLandmarkProps(textures);
    this.root.add(this.chunkGroup, this.propGroup, this.sigilGroup);
    scene.add(this.root);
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

    // 4. Ancient Altar (stepped stone dais + 4 mini rune pylons + spinning ground magic circle + crystal core)
    this.altarGroup = new THREE.Group();
    const aBase = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 1.14, 0.28, 8), darkStoneMat);
    aBase.position.y = 0.14;
    aBase.castShadow = true;
    aBase.receiveShadow = true;
    const aTop = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.78, 0.32, 8), stoneMat);
    aTop.position.y = 0.44;
    aTop.castShadow = true;
    const pylonGeo = new THREE.BoxGeometry(0.14, 0.56, 0.14);
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      const py = new THREE.Mesh(pylonGeo, stoneMat);
      py.position.set(Math.cos(a) * 0.84, 0.46, Math.sin(a) * 0.84);
      py.castShadow = true;
      this.altarGroup.add(py);
    }
    this.altarCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({
        color: 0xbae6fd,
        emissive: 0x0ea5e9,
        emissiveIntensity: 2.1,
        roughness: 0.12,
        metalness: 0.22,
      })
    );
    this.altarCrystal.scale.set(0.85, 1.38, 0.85);
    this.altarCrystal.position.y = 1.36;
    this.altarCrystal.castShadow = true;
    this.altarHalo = new THREE.Mesh(
      new THREE.PlaneGeometry(1.95, 1.95),
      new THREE.MeshBasicMaterial({
        map: textures.flareTex,
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.44,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.altarHalo.position.y = 1.36;
    this.altarHalo.rotation.x = -0.34;
    this.altarRing = new THREE.Mesh(
      new THREE.PlaneGeometry(2.65, 2.65),
      new THREE.MeshBasicMaterial({
        map: textures.magicCircleTex,
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.altarRing.rotation.x = -Math.PI / 2;
    this.altarRing.position.y = 0.042;
    this.altarGroup.add(aBase, aTop, this.altarCrystal, this.altarHalo, this.altarRing);
    this.propGroup.add(this.altarGroup);

    // 5. World Portal (stepped dais + twin rune pillars + arched keystone + runic portal ring + vortex)
    this.portalGroup = new THREE.Group();
    const pBase = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 1.12, 0.18, 16), darkStoneMat);
    pBase.position.y = 0.09;
    pBase.receiveShadow = true;
    const pPillarGeo = new THREE.BoxGeometry(0.26, 1.52, 0.28);
    const pPillarL = new THREE.Mesh(pPillarGeo, stoneMat);
    pPillarL.position.set(-0.88, 0.86, 0);
    pPillarL.castShadow = true;
    const pPillarR = new THREE.Mesh(pPillarGeo, stoneMat);
    pPillarR.position.set(0.88, 0.86, 0);
    pPillarR.castShadow = true;
    const pCapL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.34), darkStoneMat);
    pCapL.position.set(-0.88, 1.65, 0);
    const pCapR = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.34), darkStoneMat);
    pCapR.position.set(0.88, 1.65, 0);
    this.portalRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.76, 0.095, 10, 32),
      new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.85,
        roughness: 0.2,
      })
    );
    this.portalRing.position.y = 1.12;
    this.portalRing.rotation.x = -0.26;
    this.portalRing.castShadow = true;
    this.portalInner = new THREE.Mesh(
      new THREE.CircleGeometry(0.68, 32),
      new THREE.MeshBasicMaterial({
        map: textures.magicCircleTex,
        color: 0xbae6fd,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      })
    );
    this.portalInner.position.y = 1.12;
    this.portalInner.rotation.x = -0.26;
    this.portalHalo = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 2.3),
      new THREE.MeshBasicMaterial({
        map: textures.flareTex,
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.portalHalo.position.y = 1.12;
    this.portalHalo.rotation.x = -0.26;
    this.portalGroup.add(pBase, pPillarL, pPillarR, pCapL, pCapR, this.portalRing, this.portalInner, this.portalHalo);
    this.propGroup.add(this.portalGroup);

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

    // 7. Social Board
    this.boardGroup = new THREE.Group();
    const bPostL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.12, 0.1), woodMat);
    bPostL.position.set(-0.5, 0.56, 0);
    bPostL.castShadow = true;
    const bPostR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.12, 0.1), woodMat);
    bPostR.position.set(0.5, 0.56, 0);
    bPostR.castShadow = true;
    const bRoof = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.12, 0.24), darkStoneMat);
    bRoof.position.set(0, 1.2, 0);
    bRoof.castShadow = true;
    const bPanel = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.72, 0.1), new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 }));
    bPanel.position.set(0, 0.82, 0);
    bPanel.castShadow = true;
    const bPaper = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.44), new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.9 }));
    bPaper.position.set(-0.22, 0.83, 0.06);
    this.boardGroup.add(bPostL, bPostR, bRoof, bPanel, bPaper);
    this.propGroup.add(this.boardGroup);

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

  private syncDecosIfWorldChanged(world: WorldData): void {
    const key = `${world.worldId}:${world.width}x${world.height}:${world.seed}:${world.dungeonFloor ?? 0}:${world.decos.length}`;
    if (this.decoWorldKey === key) return;
    this.decoWorldKey = key;

    // Recycle cached chunks into pool across world switches (avoids canvas/material shader churn)
    this.recycleAllChunksToPool();

    const isW2 = world.worldId === 'world2';
    const isCity = world.worldId === 'grand_city';
    const isDungeon = world.worldId === 'dungeon';

    this.treeTrunkMat.color.setHex(isW2 ? 0x321c27 : isDungeon ? 0x262938 : 0x4b331d);
    this.treeLeafMat.color.setHex(isW2 ? 0x881d38 : isCity ? 0x1e6b6b : isDungeon ? 0x2e3b5c : 0x256f3a);
    this.treeLeafTopMat.color.setHex(isW2 ? 0xc23836 : isCity ? 0x359e8d : isDungeon ? 0x465b8a : 0x3da854);
    this.rockMat.color.setHex(isW2 ? 0x45353a : isCity ? 0x7a8899 : isDungeon ? 0x384152 : 0x627082);
    this.waterMat.color.setHex(getWorldWaterTint(world.worldId));

    this.treeEntries.length = 0;
    this.visibleTreeIndices.length = 0;
    this.rockEntries.length = 0;
    this.visibleRockIndices.length = 0;
    this.lastRockCullX = Number.NaN;
    this.lastRockCullZ = Number.NaN;
    this.lastTreeCullX = Number.NaN;
    this.lastTreeCullZ = Number.NaN;
    this.lastTreeSwayAt = -999;
    this.lastTerrainWetness = -1;

    for (let i = 0; i < world.decos.length; i++) {
      const dc = world.decos[i];
      const wx = dc.x / PX_PER_UNIT;
      const wz = dc.y / PX_PER_UNIT;
      const tint = 0.88 + ((dc.v * 7.31) % 1) * 0.24;
      if (dc.kind === 'tree') {
        const sc = 0.85 + dc.v * 0.45;
        this.treeEntries.push({ x: wx, z: wz, sc, ph: dc.ph, rot: dc.v * TAU, tint });
      } else {
        const sc = 0.78 + dc.v * 0.56;
        this.rockEntries.push({ x: wx, z: wz, sc, rot: dc.v * TAU, squash: 0.85 + dc.v * 0.35, tint });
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
      this.rockPrimary.setMatrixAt(k, this.dummyObj.matrix);
      this.rockSecondary.setMatrixAt(k, this.dummyObj.matrix);
      this.colorScratch.setRGB(r.tint, r.tint, r.tint * 1.03);
      this.rockPrimary.setColorAt(k, this.colorScratch);
      this.rockSecondary.setColorAt(k, this.colorScratch);
    }
    this.rockPrimary.count = rockCount;
    this.rockSecondary.count = rockCount;
    this.rockPrimary.instanceMatrix.needsUpdate = true;
    this.rockSecondary.instanceMatrix.needsUpdate = true;
    if (this.rockPrimary.instanceColor) this.rockPrimary.instanceColor.needsUpdate = true;
    if (this.rockSecondary.instanceColor) this.rockSecondary.instanceColor.needsUpdate = true;
  }

  private updateVisibleTrees(
    gameTime: number,
    windX: number,
    centerX: number,
    centerZ: number,
    treeSwayHz: number
  ): void {
    const entries = this.treeEntries;
    const needCull =
      !Number.isFinite(this.lastTreeCullX) ||
      Math.hypot(centerX - this.lastTreeCullX, centerZ - this.lastTreeCullZ) >= 1.6;

    if (needCull) {
      this.lastTreeCullX = centerX;
      this.lastTreeCullZ = centerZ;
      selectNearestFromGrid(
        entries,
        this.treeGrid,
        centerX,
        centerZ,
        PROP_CULL_RADIUS_SQ,
        MAX_VISIBLE_TREES,
        this.visibleTreeIndices,
        this.nearestScratch
      );
      // Upload per-instance crown tints only when visible tree set changes
      const vis = this.visibleTreeIndices;
      for (let k = 0; k < vis.length; k++) {
        const t = entries[vis[k]];
        this.colorScratch.setRGB(t.tint * 0.94, t.tint * 1.01, t.tint * 0.92);
        this.treeLowerCrowns.setColorAt(k, this.colorScratch);
        this.colorScratch.setRGB(t.tint * 0.99, t.tint * 1.03, t.tint * 0.95);
        this.treeMidCrowns.setColorAt(k, this.colorScratch);
        this.colorScratch.setRGB(t.tint * 1.06, t.tint * 1.05, t.tint * 0.96);
        this.treeUpperCrowns.setColorAt(k, this.colorScratch);
      }
      if (this.treeLowerCrowns.instanceColor) this.treeLowerCrowns.instanceColor.needsUpdate = true;
      if (this.treeMidCrowns.instanceColor) this.treeMidCrowns.instanceColor.needsUpdate = true;
      if (this.treeUpperCrowns.instanceColor) this.treeUpperCrowns.instanceColor.needsUpdate = true;
    }

    const minSwayInterval = 1 / Math.max(8, treeSwayHz);
    if (!needCull && gameTime - this.lastTreeSwayAt < minSwayInterval && gameTime >= this.lastTreeSwayAt) {
      return;
    }
    this.lastTreeSwayAt = gameTime;

    const windStrength = clamp(Math.abs(windX) / 140, 0.08, 1.0);
    const windBias = clamp(-windX / 450, -0.14, 0.14);
    const vis = this.visibleTreeIndices;
    const count = vis.length;

    for (let k = 0; k < count; k++) {
      const t = entries[vis[k]];
      const sway = Math.sin(gameTime * (1.2 + windStrength * 1.4) + t.ph) * (0.03 + windStrength * 0.045);
      this.dummyObj.position.set(t.x, 0, t.z);
      if (needCull) {
        this.dummyObj.rotation.set(0, t.rot, 0);
        this.dummyObj.scale.set(t.sc, t.sc, t.sc);
        this.dummyObj.updateMatrix();
        this.treeTrunks.setMatrixAt(k, this.dummyObj.matrix);
      }
      this.dummyObj.rotation.set(sway * 0.4, t.rot, sway + windBias);
      this.dummyObj.scale.set(t.sc, t.sc, t.sc);
      this.dummyObj.updateMatrix();
      this.treeLowerCrowns.setMatrixAt(k, this.dummyObj.matrix);
      this.treeMidCrowns.setMatrixAt(k, this.dummyObj.matrix);
      this.treeUpperCrowns.setMatrixAt(k, this.dummyObj.matrix);
    }
    this.treeTrunks.count = count;
    this.treeLowerCrowns.count = count;
    this.treeMidCrowns.count = count;
    this.treeUpperCrowns.count = count;
    if (needCull) this.treeTrunks.instanceMatrix.needsUpdate = true;
    this.treeLowerCrowns.instanceMatrix.needsUpdate = true;
    this.treeMidCrowns.instanceMatrix.needsUpdate = true;
    this.treeUpperCrowns.instanceMatrix.needsUpdate = true;
  }

  public update(params: {
    world: WorldData;
    atlas: TileSpriteAtlas;
    centerX: number;
    centerZ: number;
    fogBitmap: Uint8Array | null;
    fogRevision: number;
    gameTime: number;
    dt: number;
    weather: EffectiveWeatherVisuals;
    sunDir: THREE.Vector3;
    sunColorRgb: [number, number, number];
    waterSpecularStrength: number;
    boss: BossEntity | null;
    warnings: WarningEntity[];
    bossRespawns?: Record<string, number>;
    dungeonCleared: boolean;
    chunkTilePx?: 32 | 48;
    chunkViewRadius?: 1 | 2;
    maxCachedChunks?: number;
    maxChunksBakedPerFrame?: number;
    useMipmapsOnTerrain?: boolean;
    treeSwayHz?: number;
  }): void {
    const {
      world,
      atlas,
      centerX,
      centerZ,
      fogBitmap,
      fogRevision,
      gameTime,
      dt,
      weather,
      sunDir,
      sunColorRgb,
      waterSpecularStrength,
      boss,
      warnings,
      bossRespawns,
      dungeonCleared,
      chunkTilePx = 32,
      chunkViewRadius = 1,
      maxCachedChunks = MAX_CHUNKS,
      maxChunksBakedPerFrame = 2,
      useMipmapsOnTerrain = false,
      treeSwayHz = 24,
    } = params;

    this.frameCounter++;
    this.syncDecosIfWorldChanged(world);

    // Scroll water normal waves smoothly via dt + drive solar specular glint & wet surface sheen
    this.waterMat.normalMap!.offset.x = (this.waterMat.normalMap!.offset.x + dt * 0.045) % 1;
    this.waterMat.normalMap!.offset.y = (this.waterMat.normalMap!.offset.y + dt * 0.032) % 1;
    this.waterMat.roughness = clamp(0.11 - weather.wetness * 0.04, 0.06, 0.16);
    this.waterMat.envMapIntensity = clamp(1.35 + weather.wetness * 0.35, 1.2, 1.85);
    this.waterUniforms.uTime.value = gameTime;
    this.waterUniforms.uSunDir.value.copy(sunDir);
    this.waterUniforms.uSunColor.value.setRGB(sunColorRgb[0] / 255, sunColorRgb[1] / 255, sunColorRgb[2] / 255);
    this.waterUniforms.uSpecularStrength.value = waterSpecularStrength;
    this.waterUniforms.uWetness.value = weather.wetness;

    // Wet sheen response on stone rocks and ground surfaces during rain/fog (dirty-checked!)
    this.rockMat.roughness = clamp(0.88 - weather.wetness * 0.44, 0.42, 0.9);
    this.rockMat.envMapIntensity = clamp(0.3 + weather.wetness * 0.52, 0.25, 0.92);

    const terrainRoughness = clamp(0.92 - weather.wetness * 0.46, 0.44, 0.94);
    const terrainEnvIntensity = clamp(0.24 + weather.wetness * 0.36, 0.2, 0.64);
    const wetnessDirty = Math.abs(weather.wetness - this.lastTerrainWetness) > 0.02;
    if (wetnessDirty) {
      this.lastTerrainWetness = weather.wetness;
    }

    // Update visible trees & rocks around camera center
    this.updateVisibleRocks(centerX, centerZ);
    this.updateVisibleTrees(gameTime, weather.windX, centerX, centerZ, treeSwayHz);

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

    // Bake nearest missing chunks first; on empty cache (map load/switch) bake only center + closest seam neighbor (2 max)
    // instead of stalling on all 9 chunks synchronously, then stream the surrounding ring smoothly.
    if (missingCoords.length > 0) {
      if (missingCoords.length > 1) missingCoords.sort((a, b) => a.dist2 - b.dist2);
      const bakeLimit =
        this.chunks.size === 0
          ? Math.min(missingCoords.length, 2)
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

    // Update composite 3D landmarks (distance-culled to visible viewport radius)
    this.updateLandmarks(world, gameTime, dt, weather.windX, boss, warnings, bossRespawns, dungeonCleared, centerX, centerZ);
  }

  private updateLandmarks(
    world: WorldData,
    gameTime: number,
    dt: number,
    windX: number,
    boss: BossEntity | null,
    warnings: WarningEntity[],
    bossRespawns: Record<string, number> | undefined,
    dungeonCleared: boolean,
    centerX: number,
    centerZ: number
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
      this.altarCrystal.rotation.y = gameTime * 1.4;
      const cy = 1.34 + Math.sin(gameTime * 1.8 + world.altar.ph) * 0.045;
      this.altarCrystal.position.y = cy;
      this.altarHalo.position.y = cy;
      const pulse = 0.98 + Math.sin(gameTime * 2.0) * 0.025;
      this.altarRing.scale.set(pulse, pulse, 1);
      this.altarRing.rotation.z = gameTime * 0.48;
    } else {
      this.altarGroup.visible = false;
    }

    // Portal
    if (world.portal.x > -500) {
      this.portalGroup.visible = true;
      this.portalGroup.position.set(world.portal.x / PX_PER_UNIT, 0, world.portal.y / PX_PER_UNIT);
      const isDungeonNext = world.portal.targetWorld === 'dungeon';
      const locked = isDungeonNext && !dungeonCleared;
      const pCol = locked
        ? 0x64748b
        : isDungeonNext
        ? 0x22d3ee
        : world.portal.targetWorld === 'world2'
        ? 0xfb7185
        : world.portal.targetWorld === 'grand_city'
        ? 0xfbbf24
        : 0x38bdf8;
      (this.portalRing.material as THREE.MeshStandardMaterial).color.setHex(pCol);
      (this.portalRing.material as THREE.MeshStandardMaterial).emissive.setHex(pCol);
      (this.portalInner.material as THREE.MeshBasicMaterial).color.setHex(pCol);
      (this.portalInner.material as THREE.MeshBasicMaterial).opacity = locked ? 0.35 : 0.8 + Math.sin(gameTime * 2.4) * 0.1;
      (this.portalHalo.material as THREE.MeshBasicMaterial).color.setHex(pCol);
      (this.portalHalo.material as THREE.MeshBasicMaterial).opacity = locked ? 0.12 : 0.36 + Math.sin(gameTime * 2.0) * 0.05;
      this.portalRing.rotation.z = gameTime * (locked ? 0.3 : 0.95);
      this.portalInner.rotation.z = -gameTime * (locked ? 0.4 : 1.2);
    } else {
      this.portalGroup.visible = false;
    }

    // Dungeon Gate
    if (world.dungeonGate && world.dungeonGate.x > -500) {
      this.gateGroup.visible = true;
      this.gateGroup.position.set(world.dungeonGate.x / PX_PER_UNIT, 0, world.dungeonGate.y / PX_PER_UNIT);
      (this.gateVortex.material as THREE.MeshBasicMaterial).opacity = 0.72 + Math.sin(gameTime * 3.2) * 0.16;
    } else {
      this.gateGroup.visible = false;
    }

    // Social Board
    if (world.socialBoard && world.socialBoard.x > -500) {
      this.boardGroup.visible = true;
      this.boardGroup.position.set(world.socialBoard.x / PX_PER_UNIT, 0, world.socialBoard.y / PX_PER_UNIT);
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
    const data = buildChunkWaterQuadData(world, cx, cy, CHUNK_TILES);
    if (data.quadCount <= 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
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
    this.treeTrunks.geometry.dispose();
    this.treeLowerCrowns.geometry.dispose();
    this.treeMidCrowns.geometry.dispose();
    this.treeUpperCrowns.geometry.dispose();
    this.rockPrimary.geometry.dispose();
    this.rockSecondary.geometry.dispose();
    this.treeTrunkMat.dispose();
    this.treeLeafMat.dispose();
    this.treeLeafTopMat.dispose();
    this.rockMat.dispose();
    if (this.arenaRingPool[0]) {
      this.arenaRingPool[0].geometry.dispose();
      for (const m of this.arenaRingPool) (m.material as THREE.Material).dispose();
    }
  }
}
