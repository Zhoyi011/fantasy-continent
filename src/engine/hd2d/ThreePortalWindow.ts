import * as THREE from 'three';
import { clamp, TAU, type TileSpriteAtlas, type WorldData } from '../world';
import type {
  GraphicsPresetId,
  WeatherKind,
  WorldId,
} from '../../game/types';
import {
  clampNum,
  computeSunWorldVector,
  PX_PER_UNIT,
} from './math';
import {
  collectPortalPreloadChunkCoords,
  computePortalCameraPose,
  computePortalRenderBudget,
  resolvePortalTargetAtmosphere,
  shouldRenderPortalTargetFrame,
  type PortalPreloadChunkCoord,
  type PortalTargetAtmosphere,
} from './portalProjectionLogic';
import {
  bakeTerrainChunkCanvas,
  buildChunkWaterSurfaceData,
  CHUNK_TILES,
  computeChunkFogSignature,
  getWorldWaterTint,
  type ProceduralTextureBank,
} from './ThreeTextures';

export interface PrebakedChunkTransfer {
  cx: number;
  cy: number;
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  waterGeo: THREE.BufferGeometry | null;
  fogRev: number;
  fogSig: number;
}

interface PortalChunkEntry {
  cx: number;
  cy: number;
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  terrainMat: THREE.MeshStandardMaterial;
  terrainMesh: THREE.Mesh;
  waterGeo: THREE.BufferGeometry | null;
  waterMesh: THREE.Mesh | null;
  fogRev: number;
  fogSig: number;
}

interface PortalWeatherSpec {
  ox: number;
  oy: number;
  oz: number;
  spd: number;
  ph: number;
  scale: number;
}

export interface PortalWindowRenderStatus {
  texture: THREE.Texture | null;
  rtAllocated: boolean;
  rtActive: boolean;
  preloadedWorld: WorldId | null;
  prebakedChunks: number;
  targetWeather: WeatherKind | null;
  targetSunStrength: number | null;
}

const MAX_PORTAL_TREES = 88;
const MAX_PORTAL_ROCKS = 48;
const MAX_PORTAL_TORCHES = 10;
const MAX_PORTAL_WEATHER = 64;

export function buildWorldDataCacheKey(world: Pick<WorldData, 'worldId' | 'width' | 'height' | 'seed' | 'dungeonFloor'>): string {
  return `${world.worldId}:${world.width}x${world.height}:${world.seed}:${world.dungeonFloor ?? 0}`;
}

export class ThreePortalWindow {
  private readonly portalScene = new THREE.Scene();
  private readonly portalCamera = new THREE.PerspectiveCamera(42, 256 / 304, 0.5, 95);
  private readonly bgColor = new THREE.Color(0x1b2436);
  private readonly fog = new THREE.FogExp2(0x1b2436, 0.004);

  private readonly hemiLight = new THREE.HemisphereLight(0x9bc4ff, 0x1e293b, 0.35);
  private readonly sunLight = new THREE.DirectionalLight(0xffe4b5, 2.0);
  private readonly rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.35);
  private readonly plazaLight = new THREE.PointLight(0xff9c3a, 2.4, 16, 1.3);

  private readonly chunkGroup = new THREE.Group();
  private readonly propGroup = new THREE.Group();

  private readonly textures: ProceduralTextureBank;
  private readonly chunkGeo: THREE.PlaneGeometry;
  private readonly terrainNormalScale: THREE.Vector2;

  private readonly waterMat: THREE.MeshStandardMaterial;
  private readonly treeWoodMat: THREE.MeshStandardMaterial;
  private readonly treeCanopyMat: THREE.MeshStandardMaterial;
  private readonly rockMat: THREE.MeshStandardMaterial;
  private readonly treeWoodMesh: THREE.InstancedMesh;
  private readonly treeCanopyMesh: THREE.InstancedMesh;
  private readonly rockMesh: THREE.InstancedMesh;

  private readonly torchPostGeo: THREE.CylinderGeometry;
  private readonly torchFlameGeo: THREE.ConeGeometry;
  private readonly torchPostMat: THREE.MeshStandardMaterial;
  private readonly torchFlameMat: THREE.MeshBasicMaterial;
  private readonly torchPostsMesh: THREE.InstancedMesh;
  private readonly torchFlamesMesh: THREE.InstancedMesh;
  private readonly torchPositions: { x: number; z: number; ph: number }[] = [];

  private readonly altarBaseGeo: THREE.CylinderGeometry;
  private readonly altarCrystalGeo: THREE.OctahedronGeometry;
  private readonly altarBaseMat: THREE.MeshStandardMaterial;
  private readonly altarCrystalMat: THREE.MeshStandardMaterial;
  private readonly altarBeaconGroup = new THREE.Group();
  private readonly altarCrystalMesh: THREE.Mesh;

  private readonly weatherGeo: THREE.PlaneGeometry;
  private readonly weatherMat: THREE.MeshBasicMaterial;
  private readonly weatherMesh: THREE.InstancedMesh;
  private readonly weatherItems: PortalWeatherSpec[] = [];

  private readonly dummy = new THREE.Object3D();
  private readonly colorScratch = new THREE.Color();

  private rt: THREE.WebGLRenderTarget | null = null;
  private rtWidth = 0;
  private rtHeight = 0;

  private targetWorldKey = '';
  private targetWorldId: WorldId | null = null;
  private desiredCoords: PortalPreloadChunkCoord[] = [];
  private readonly prebakedChunks = new Map<string, PortalChunkEntry>();

  private frameCounter = 0;
  private hasRenderedValidFrame = false;
  private lastParallaxX = 0;
  private lastParallaxY = 0;
  private lastTargetWorldKeyRendered = '';
  private lastWeatherKindRendered: WeatherKind | null = null;
  private lastCycleBucket = -1;

  constructor(opts: {
    textures: ProceduralTextureBank;
    chunkGeo: THREE.PlaneGeometry;
    treeWoodGeo: THREE.BufferGeometry;
    treeCanopyGeo: THREE.BufferGeometry;
    rockGeo: THREE.BufferGeometry;
    terrainNormalScale: THREE.Vector2;
  }) {
    this.textures = opts.textures;
    this.chunkGeo = opts.chunkGeo;
    this.terrainNormalScale = opts.terrainNormalScale;

    this.portalScene.background = this.bgColor;
    this.portalScene.fog = this.fog;

    this.sunLight.castShadow = false;
    this.rimLight.castShadow = false;
    this.plazaLight.castShadow = false;
    this.portalScene.add(
      this.hemiLight,
      this.sunLight,
      this.sunLight.target,
      this.rimLight,
      this.rimLight.target,
      this.plazaLight,
      this.chunkGroup,
      this.propGroup
    );

    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x1d6f96,
      normalMap: this.textures.waterNormalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.14,
      metalness: 0.16,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });

    this.treeWoodMat = new THREE.MeshStandardMaterial({
      color: 0x5c3a22,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
    });
    this.treeCanopyMat = new THREE.MeshStandardMaterial({
      color: 0x3da84f,
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.02,
    });
    this.rockMat = new THREE.MeshStandardMaterial({
      color: 0x6c7a89,
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.08,
    });

    this.treeWoodMesh = new THREE.InstancedMesh(opts.treeWoodGeo, this.treeWoodMat, MAX_PORTAL_TREES);
    this.treeCanopyMesh = new THREE.InstancedMesh(opts.treeCanopyGeo, this.treeCanopyMat, MAX_PORTAL_TREES);
    this.rockMesh = new THREE.InstancedMesh(opts.rockGeo, this.rockMat, MAX_PORTAL_ROCKS);
    this.colorScratch.setHex(0xffffff);
    for (let i = 0; i < MAX_PORTAL_TREES; i++) {
      this.treeWoodMesh.setColorAt(i, this.colorScratch);
      this.treeCanopyMesh.setColorAt(i, this.colorScratch);
    }
    for (let i = 0; i < MAX_PORTAL_ROCKS; i++) {
      this.rockMesh.setColorAt(i, this.colorScratch);
    }
    for (const im of [this.treeWoodMesh, this.treeCanopyMesh, this.rockMesh]) {
      im.frustumCulled = false;
      im.count = 0;
      this.propGroup.add(im);
    }

    // Torches near destination spawn
    this.torchPostGeo = new THREE.CylinderGeometry(0.08, 0.12, 1.05, 6);
    this.torchPostGeo.translate(0, 0.525, 0);
    this.torchFlameGeo = new THREE.ConeGeometry(0.18, 0.48, 7);
    this.torchFlameGeo.translate(0, 1.24, 0);
    this.torchPostMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.82 });
    this.torchFlameMat = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.torchPostsMesh = new THREE.InstancedMesh(this.torchPostGeo, this.torchPostMat, MAX_PORTAL_TORCHES);
    this.torchFlamesMesh = new THREE.InstancedMesh(this.torchFlameGeo, this.torchFlameMat, MAX_PORTAL_TORCHES);
    this.torchPostsMesh.frustumCulled = false;
    this.torchFlamesMesh.frustumCulled = false;
    this.torchPostsMesh.count = 0;
    this.torchFlamesMesh.count = 0;
    this.propGroup.add(this.torchPostsMesh, this.torchFlamesMesh);

    // Central destination beacon / fountain obelisk
    this.altarBaseGeo = new THREE.CylinderGeometry(0.75, 1.05, 0.56, 8);
    this.altarBaseGeo.translate(0, 0.28, 0);
    this.altarCrystalGeo = new THREE.OctahedronGeometry(0.42, 0);
    this.altarBaseMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.72, metalness: 0.18 });
    this.altarCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.8,
      roughness: 0.15,
      metalness: 0.2,
    });
    const baseMesh = new THREE.Mesh(this.altarBaseGeo, this.altarBaseMat);
    this.altarCrystalMesh = new THREE.Mesh(this.altarCrystalGeo, this.altarCrystalMat);
    this.altarCrystalMesh.position.y = 1.35;
    this.altarBeaconGroup.add(baseMesh, this.altarCrystalMesh);
    this.altarBeaconGroup.visible = false;
    this.propGroup.add(this.altarBeaconGroup);

    // Live other-world weather particles (rain / snow / embers / petals / mist)
    this.weatherGeo = new THREE.PlaneGeometry(1, 1);
    this.weatherMat = new THREE.MeshBasicMaterial({
      map: this.textures.softCircleTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.weatherMesh = new THREE.InstancedMesh(this.weatherGeo, this.weatherMat, MAX_PORTAL_WEATHER);
    this.weatherMesh.frustumCulled = false;
    this.weatherMesh.count = 0;
    this.weatherMesh.renderOrder = 6;
    for (let i = 0; i < MAX_PORTAL_WEATHER; i++) {
      this.weatherItems.push({
        ox: (((i * 73) % 97) / 97 - 0.5) * 20,
        oy: ((i * 41) % 83) / 83 * 9,
        oz: (((i * 59) % 89) / 89 - 0.5) * 18,
        spd: 0.65 + ((i * 19) % 10) / 10 * 0.7,
        ph: i * 0.67,
        scale: 0.7 + ((i * 13) % 7) / 14,
      });
    }
    this.portalScene.add(this.weatherMesh);
  }

  public hasPrebakedChunksFor(worldKey: string): boolean {
    return this.targetWorldKey === worldKey && this.prebakedChunks.size > 0;
  }

  public extractPrebakedChunksForHandoff(worldKey: string): PrebakedChunkTransfer[] {
    if (this.targetWorldKey !== worldKey || this.prebakedChunks.size === 0) {
      return [];
    }
    const transfers: PrebakedChunkTransfer[] = [];
    for (const entry of this.prebakedChunks.values()) {
      this.chunkGroup.remove(entry.terrainMesh);
      entry.terrainMat.dispose();
      if (entry.waterMesh) {
        this.chunkGroup.remove(entry.waterMesh);
      }
      transfers.push({
        cx: entry.cx,
        cy: entry.cy,
        canvas: entry.canvas,
        tex: entry.tex,
        waterGeo: entry.waterGeo,
        fogRev: entry.fogRev,
        fogSig: entry.fogSig,
      });
    }
    this.prebakedChunks.clear();
    this.targetWorldKey = '';
    this.desiredCoords = [];
    this.hasRenderedValidFrame = false;
    return transfers;
  }

  private clearChunks(): void {
    for (const entry of this.prebakedChunks.values()) {
      this.chunkGroup.remove(entry.terrainMesh);
      entry.tex.dispose();
      entry.terrainMat.dispose();
      if (entry.waterMesh) {
        this.chunkGroup.remove(entry.waterMesh);
      }
      entry.waterGeo?.dispose();
    }
    this.prebakedChunks.clear();
    this.hasRenderedValidFrame = false;
  }

  private ensureRenderTarget(
    renderer: THREE.WebGLRenderer,
    width: number,
    height: number,
    isSoftwareGl: boolean
  ): THREE.WebGLRenderTarget {
    if (this.rt && this.rtWidth === width && this.rtHeight === height) {
      return this.rt;
    }
    if (this.rt) {
      this.rt.dispose();
      this.rt = null;
    }
    const gl = renderer.getContext();
    const canHalfFloat =
      !isSoftwareGl &&
      renderer.capabilities.isWebGL2 &&
      Boolean(gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float'));

    this.rt = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: canHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.rt.texture.colorSpace = THREE.NoColorSpace;
    this.rt.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.rt.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.rtWidth = width;
    this.rtHeight = height;
    this.hasRenderedValidFrame = false;
    return this.rt;
  }

  public releaseResources(): void {
    if (this.rt) {
      this.rt.dispose();
      this.rt = null;
    }
    this.rtWidth = 0;
    this.rtHeight = 0;
    this.clearChunks();
    this.targetWorldKey = '';
    this.targetWorldId = null;
    this.desiredCoords = [];
    this.treeWoodMesh.count = 0;
    this.treeCanopyMesh.count = 0;
    this.rockMesh.count = 0;
    this.torchPostsMesh.count = 0;
    this.torchFlamesMesh.count = 0;
    this.weatherMesh.count = 0;
    this.altarBeaconGroup.visible = false;
  }

  private syncTargetWorldScene(world: WorldData, chunkPreloadLimit: number): void {
    const key = buildWorldDataCacheKey(world);
    if (this.targetWorldKey === key) return;

    this.clearChunks();
    this.targetWorldKey = key;
    this.targetWorldId = world.worldId;

    this.desiredCoords = collectPortalPreloadChunkCoords({
      spawnX: world.spawnX,
      spawnY: world.spawnY,
      worldWidth: world.width,
      worldHeight: world.height,
      radius: 1,
      limit: chunkPreloadLimit,
    });

    const isW2 = world.worldId === 'world2';
    const isCity = world.worldId === 'grand_city';
    const isDungeon = world.worldId === 'dungeon';

    this.treeWoodMat.color.setHex(isW2 ? 0x3b222c : isCity ? 0x594230 : isDungeon ? 0x2c3042 : 0x5c3a22);
    this.treeCanopyMat.color.setHex(isW2 ? 0xb8353b : isCity ? 0x2f917a : isDungeon ? 0x435785 : 0x3da84f);
    this.rockMat.color.setHex(isW2 ? 0x4b3c42 : isCity ? 0x8291a3 : isDungeon ? 0x444e63 : 0x6c7a89);
    this.waterMat.color.setHex(getWorldWaterTint(world.worldId));

    const sx = world.spawnX / PX_PER_UNIT;
    const sz = world.spawnY / PX_PER_UNIT;

    // Collect nearest trees & rocks around destination spawn so vista reads richly
    const treeCands: { x: number; z: number; scXZ: number; scY: number; rot: number; d2: number }[] = [];
    const rockCands: { x: number; z: number; sc: number; squash: number; rot: number; d2: number }[] = [];
    const maxPropDistSq = 28 * 28;
    for (let i = 0; i < world.decos.length; i++) {
      const dc = world.decos[i];
      const wx = dc.x / PX_PER_UNIT;
      const wz = dc.y / PX_PER_UNIT;
      const dx = wx - sx;
      const dz = wz - sz;
      const d2 = dx * dx + dz * dz;
      if (d2 > maxPropDistSq) continue;
      if (dc.kind === 'tree') {
        treeCands.push({
          x: wx,
          z: wz,
          scXZ: 0.84 + dc.v * 0.36,
          scY: 0.82 + ((dc.v * 5.17) % 1) * 0.44,
          rot: dc.v * TAU,
          d2,
        });
      } else {
        rockCands.push({
          x: wx,
          z: wz,
          sc: 0.8 + dc.v * 0.54,
          squash: 0.82 + dc.v * 0.36,
          rot: dc.v * TAU,
          d2,
        });
      }
    }
    treeCands.sort((a, b) => a.d2 - b.d2);
    rockCands.sort((a, b) => a.d2 - b.d2);

    const tCount = Math.min(MAX_PORTAL_TREES, treeCands.length);
    for (let i = 0; i < tCount; i++) {
      const t = treeCands[i];
      this.dummy.position.set(t.x, 0, t.z);
      this.dummy.rotation.set(0, t.rot, 0);
      this.dummy.scale.set(t.scXZ, t.scY, t.scXZ);
      this.dummy.updateMatrix();
      this.treeWoodMesh.setMatrixAt(i, this.dummy.matrix);
      this.treeCanopyMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.treeWoodMesh.count = tCount;
    this.treeCanopyMesh.count = tCount;
    this.treeWoodMesh.instanceMatrix.needsUpdate = true;
    this.treeCanopyMesh.instanceMatrix.needsUpdate = true;

    const rCount = Math.min(MAX_PORTAL_ROCKS, rockCands.length);
    for (let i = 0; i < rCount; i++) {
      const r = rockCands[i];
      this.dummy.position.set(r.x, 0, r.z);
      this.dummy.rotation.set(0, r.rot, 0);
      this.dummy.scale.set(r.sc, r.sc * r.squash, r.sc);
      this.dummy.updateMatrix();
      this.rockMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.rockMesh.count = rCount;
    this.rockMesh.instanceMatrix.needsUpdate = true;

    // Torches nearest spawn
    const torchCands = world.torches
      .map((t) => {
        const tx = t.x / PX_PER_UNIT;
        const tz = t.y / PX_PER_UNIT;
        return { x: tx, z: tz, ph: t.ph, d2: (tx - sx) * (tx - sx) + (tz - sz) * (tz - sz) };
      })
      .filter((t) => t.d2 <= 24 * 24)
      .sort((a, b) => a.d2 - b.d2);

    this.torchPositions.length = 0;
    const torchCount = Math.min(MAX_PORTAL_TORCHES, torchCands.length);
    for (let i = 0; i < torchCount; i++) {
      const t = torchCands[i];
      this.torchPositions.push({ x: t.x, z: t.z, ph: t.ph });
      this.dummy.position.set(t.x, 0, t.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.torchPostsMesh.setMatrixAt(i, this.dummy.matrix);
      this.torchFlamesMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.torchPostsMesh.count = torchCount;
    this.torchFlamesMesh.count = torchCount;
    this.torchPostsMesh.instanceMatrix.needsUpdate = true;
    this.torchFlamesMesh.instanceMatrix.needsUpdate = true;

    // Central destination beacon (Awakening Altar in world1/world2, fountain spire in grand_city)
    if (isCity) {
      this.altarBeaconGroup.visible = true;
      // Fountain pool is right at (width/2, height/2) -> 5 tiles north of spawn (cx, cy+5)
      this.altarBeaconGroup.position.set(sx, 0, sz - 5);
      this.altarBaseMat.color.setHex(0xe2e8f0);
      this.altarCrystalMat.color.setHex(0x38bdf8);
      this.altarCrystalMat.emissive.setHex(0x0ea5e9);
    } else if (world.altar.x > -500) {
      const ax = world.altar.x / PX_PER_UNIT;
      const az = world.altar.y / PX_PER_UNIT;
      const d2 = (ax - sx) * (ax - sx) + (az - sz) * (az - sz);
      if (d2 <= 22 * 22) {
        this.altarBeaconGroup.visible = true;
        this.altarBeaconGroup.position.set(ax, 0, az);
        this.altarBaseMat.color.setHex(isW2 ? 0x4b3c42 : 0x64748b);
        this.altarCrystalMat.color.setHex(isW2 ? 0xfb7185 : 0x7dd3fc);
        this.altarCrystalMat.emissive.setHex(isW2 ? 0xe11d48 : 0x38bdf8);
      } else {
        this.altarBeaconGroup.visible = false;
      }
    } else {
      this.altarBeaconGroup.visible = false;
    }
  }

  private bakeMissingPreloadChunks(
    world: WorldData,
    atlas: TileSpriteAtlas,
    fogBitmap: Uint8Array | null,
    fogRevision: number,
    chunkTilePx: 32 | 48,
    useMipmapsOnTerrain: boolean,
    chunksPerFrame: number
  ): number {
    let bakedNow = 0;
    const targetLimit = this.prebakedChunks.size === 0 ? Math.min(4, this.desiredCoords.length) : chunksPerFrame;

    for (let i = 0; i < this.desiredCoords.length; i++) {
      if (bakedNow >= targetLimit) break;
      const { cx, cy } = this.desiredCoords[i];
      const key = `${cx},${cy}`;
      if (this.prebakedChunks.has(key)) continue;

      const canvas = document.createElement('canvas');
      const { hasWater } = bakeTerrainChunkCanvas(canvas, world, atlas, cx, cy, fogBitmap, chunkTilePx);
      const fogSig = computeChunkFogSignature(fogBitmap, world.width, world.height, cx, cy);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = useMipmapsOnTerrain;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = useMipmapsOnTerrain ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      tex.anisotropy = useMipmapsOnTerrain ? 4 : 1;
      tex.needsUpdate = true;

      const terrainMat = new THREE.MeshStandardMaterial({
        map: tex,
        normalMap: this.textures.terrainNormalMap,
        normalScale: this.terrainNormalScale,
        roughnessMap: this.textures.terrainRoughnessMap,
        roughness: 0.88,
        metalness: 0.02,
      });
      const terrainMesh = new THREE.Mesh(this.chunkGeo, terrainMat);
      const posX = cx * CHUNK_TILES + CHUNK_TILES * 0.5;
      const posZ = cy * CHUNK_TILES + CHUNK_TILES * 0.5;
      terrainMesh.position.set(posX, 0, posZ);
      this.chunkGroup.add(terrainMesh);

      let waterGeo: THREE.BufferGeometry | null = null;
      let waterMesh: THREE.Mesh | null = null;
      if (hasWater) {
        const wData = buildChunkWaterSurfaceData(world, cx, cy, CHUNK_TILES);
        if (wData.quadCount > 0) {
          waterGeo = new THREE.BufferGeometry();
          waterGeo.setAttribute('position', new THREE.BufferAttribute(wData.positions, 3));
          waterGeo.setAttribute('normal', new THREE.BufferAttribute(wData.normals, 3));
          waterGeo.setAttribute('uv', new THREE.BufferAttribute(wData.uvs, 2));
          waterGeo.setAttribute('aShore', new THREE.BufferAttribute(wData.shore, 1));
          waterGeo.setIndex(new THREE.BufferAttribute(wData.indices, 1));
          waterGeo.computeBoundingSphere();

          waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
          waterMesh.position.set(posX, 0.015, posZ);
          this.chunkGroup.add(waterMesh);
        }
      }

      this.prebakedChunks.set(key, {
        cx,
        cy,
        canvas,
        tex,
        terrainMat,
        terrainMesh,
        waterGeo,
        waterMesh,
        fogRev: fogRevision,
        fogSig,
      });
      bakedNow++;
    }
    return bakedNow;
  }

  private updateSceneAtmosphereAndWeather(
    world: WorldData,
    atmo: PortalTargetAtmosphere,
    gameTime: number
  ): void {
    const { sun, weatherVisuals, fogParams, effectiveSunIntensityScale } = atmo;
    const isW2 = world.worldId === 'world2';
    const isDungeon = world.worldId === 'dungeon';

    const [sr, sg, sb] = fogParams.skyColor;
    const [fr, fg, fb] = fogParams.fogColor;
    this.bgColor.setRGB(sr / 255, sg / 255, sb / 255);
    this.fog.color.setRGB(fr / 255, fg / 255, fb / 255);
    this.fog.density = clamp(fogParams.fogDensity * 1.45, 0.0022, 0.036);

    const sunVec = computeSunWorldVector(sun, world.worldId);
    const sx = world.spawnX / PX_PER_UNIT;
    const sz = world.spawnY / PX_PER_UNIT;

    this.sunLight.target.position.set(sx, 0, sz - 4);
    this.sunLight.position.set(
      sx + sunVec.dirX * 22,
      Math.max(4, sunVec.dirY * 22),
      sz + sunVec.dirZ * 22
    );
    const [sunR, sunG, sunB] = sun.sunColorRgb;
    this.sunLight.color.setRGB(sunR / 255, sunG / 255, sunB / 255);
    if (isW2) {
      // Shift volcanic key slightly ember-amber
      this.sunLight.color.lerp(this.colorScratch.setHex(0xff8c5a), 0.32);
    }

    const dayMix = clampNum(sun.directLightStrength, 0, 1);
    const moonMix = clampNum(sun.moonStrength, 0, 1);
    const smoothDay = dayMix * dayMix * (3 - 2 * dayMix);
    const baseSun = isDungeon
      ? 0.55
      : sunVec.isNight
      ? 0.92 * moonMix
      : (2.15 + sun.warmth * 0.32) * dayMix;
    this.sunLight.intensity = baseSun * effectiveSunIntensityScale;

    this.rimLight.target.position.set(sx, 0, sz - 4);
    this.rimLight.position.set(sx - sunVec.dirX * 14, 7.5, sz - sunVec.dirZ * 14);
    this.rimLight.color.setHex(isW2 ? 0xf97316 : isDungeon ? 0x818cf8 : 0x7dd3fc);
    this.rimLight.intensity = isW2 ? 0.38 : 0.28 * clampNum(0.35 + smoothDay * 0.65, 0.3, 1);

    const [ar, ag, ab] = sun.ambientTintRgb;
    const [shr, shg, shb] = sun.shadowTintRgb;
    this.hemiLight.color.setRGB(ar / 255, ag / 255, ab / 255);
    this.hemiLight.groundColor.setRGB(shr / 255, shg / 255, shb / 255);
    this.hemiLight.intensity = isDungeon
      ? 0.16
      : clampNum((0.12 + 0.18 * smoothDay) * clampNum(atmo.biomeBrightnessScale, 0.55, 1.08), 0.1, 0.34);

    // Local warm torch/crystal light at destination plaza
    this.plazaLight.position.set(sx, 2.2, sz - 3.5);
    this.plazaLight.color.setHex(isW2 ? 0xff5a1f : isDungeon ? 0xa855f7 : 0xff9d3b);
    this.plazaLight.intensity = (isDungeon || isW2 ? 3.2 : 1.4 + (1 - smoothDay) * 2.2) * (0.94 + Math.sin(gameTime * 7.5) * 0.06);

    // Animate beacon & torches
    if (this.altarBeaconGroup.visible) {
      this.altarCrystalMesh.rotation.y = gameTime * 1.4;
      this.altarCrystalMesh.position.y = 1.35 + Math.sin(gameTime * 2.1) * 0.08;
    }
    if (this.torchPositions.length > 0) {
      for (let i = 0; i < this.torchPositions.length; i++) {
        const tp = this.torchPositions[i];
        const fl = 0.88 + Math.sin(gameTime * 11 + tp.ph * 3) * 0.12;
        this.dummy.position.set(tp.x, 0, tp.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(fl, 0.92 + Math.cos(gameTime * 14 + tp.ph) * 0.14, fl);
        this.dummy.updateMatrix();
        this.torchFlamesMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.torchFlamesMesh.instanceMatrix.needsUpdate = true;
    }

    // Animate live target weather particles inside destination vista
    const w = weatherVisuals.weights;
    const isRain = w.drizzle + w.thunderstorm > 0.25;
    const isSnow = w.snow > 0.25 && !isDungeon;
    const isFog = w.fog > 0.25 || isDungeon;
    const isEmber = isW2 && !isRain;
    const isPetal = !isW2 && !isDungeon && !isRain && !isSnow && w.breeze > 0.2;

    let activeCount = 0;
    if (isRain) {
      activeCount = Math.min(MAX_PORTAL_WEATHER, Math.round((w.drizzle * 0.7 + w.thunderstorm * 1.0) * MAX_PORTAL_WEATHER));
      this.weatherMat.color.setHex(0xbbe6ff);
      this.weatherMat.opacity = 0.65;
    } else if (isSnow) {
      activeCount = Math.min(MAX_PORTAL_WEATHER, 42);
      this.weatherMat.color.setHex(0xf0f9ff);
      this.weatherMat.opacity = 0.82;
    } else if (isEmber) {
      activeCount = 34;
      this.weatherMat.color.setHex(0xff9b38);
      this.weatherMat.opacity = 0.88;
    } else if (isFog) {
      activeCount = 24;
      this.weatherMat.color.setRGB(fr / 255, fg / 255, fb / 255);
      this.weatherMat.opacity = 0.26;
    } else if (isPetal) {
      activeCount = 26;
      this.weatherMat.color.setHex(0xfbcfe8);
      this.weatherMat.opacity = 0.78;
    }

    for (let i = 0; i < activeCount; i++) {
      const it = this.weatherItems[i];
      let yOffset: number;
      if (isRain) {
        yOffset = 9 - ((it.oy + gameTime * (15 + it.spd * 6)) % 9);
        this.dummy.scale.set(0.055, 0.78, 1);
        this.dummy.rotation.set(0, 0, -0.14);
      } else if (isEmber) {
        yOffset = (it.oy + gameTime * (1.2 + it.spd * 0.8)) % 7.5;
        this.dummy.scale.set(0.14 * it.scale, 0.14 * it.scale, 1);
        this.dummy.rotation.set(0, 0, gameTime + it.ph);
      } else if (isFog) {
        yOffset = 0.9 + (it.oy % 2.4);
        this.dummy.scale.set(4.2 * it.scale, 2.2 * it.scale, 1);
        this.dummy.rotation.set(-0.35, 0, 0);
      } else {
        yOffset = 8.5 - ((it.oy + gameTime * (1.3 + it.spd * 0.7)) % 8.5);
        this.dummy.scale.set(0.16 * it.scale, 0.16 * it.scale, 1);
        this.dummy.rotation.set(0, 0, gameTime * 1.6 + it.ph);
      }
      const xDrift = isRain
        ? it.ox - ((gameTime * 2.1 + it.ph) % 3)
        : isFog
        ? ((it.ox + gameTime * 0.55 + 10) % 20) - 10
        : it.ox + Math.sin(gameTime * 1.2 + it.ph) * 0.65;

      this.dummy.position.set(sx + xDrift, yOffset, sz - 3.5 + it.oz * 0.65);
      this.dummy.updateMatrix();
      this.weatherMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.weatherMesh.count = activeCount;
    this.weatherMesh.visible = activeCount > 0;
    if (activeCount > 0) {
      this.weatherMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public updateAndRender(params: {
    renderer: THREE.WebGLRenderer;
    portalWindowEnabled: boolean;
    preset: GraphicsPresetId;
    isSoftwareGl: boolean;
    targetWorld: WorldData | null;
    targetFogBitmap: Uint8Array | null;
    targetFogRevision: number;
    atlas: TileSpriteAtlas;
    cycleProgress: number;
    gameTime: number;
    dt: number;
    weatherSeedOffset: number;
    forcedTargetWeather?: WeatherKind | null;
    portalX: number;
    portalZ: number;
    mainCamX: number;
    mainCamZ: number;
    chunkTilePx: 32 | 48;
    useMipmapsOnTerrain: boolean;
  }): PortalWindowRenderStatus {
    const {
      renderer,
      portalWindowEnabled,
      preset,
      isSoftwareGl,
      targetWorld,
      targetFogBitmap,
      targetFogRevision,
      atlas,
      cycleProgress,
      gameTime,
      dt,
      weatherSeedOffset,
      forcedTargetWeather,
      portalX,
      portalZ,
      mainCamX,
      mainCamZ,
      chunkTilePx,
      useMipmapsOnTerrain,
    } = params;

    if (!portalWindowEnabled || !targetWorld) {
      if (this.rt || this.prebakedChunks.size > 0) {
        this.releaseResources();
      }
      return {
        texture: null,
        rtAllocated: false,
        rtActive: false,
        preloadedWorld: null,
        prebakedChunks: 0,
        targetWeather: null,
        targetSunStrength: null,
      };
    }

    this.frameCounter++;
    const budget = computePortalRenderBudget({ portalWindowEnabled, preset, isSoftwareGl });
    this.syncTargetWorldScene(targetWorld, budget.chunkPreloadLimit);

    const bakedNow = this.bakeMissingPreloadChunks(
      targetWorld,
      atlas,
      targetFogBitmap,
      targetFogRevision,
      chunkTilePx,
      useMipmapsOnTerrain,
      budget.chunksPerFrame
    );

    const atmo = resolvePortalTargetAtmosphere({
      targetWorldId: targetWorld.worldId,
      cycleProgress,
      gameTime,
      weatherSeedOffset,
      forcedWeatherKind: forcedTargetWeather,
    });

    const viewerDeltaX = clampNum((mainCamX - portalX) / 10, -1.6, 1.6);
    const viewerDeltaY = clampNum((mainCamZ - portalZ) / 14, -0.8, 0.8);
    const distToCameraSq = (mainCamX - portalX) * (mainCamX - portalX) + (mainCamZ - portalZ) * (mainCamZ - portalZ);
    const parallaxDeltaSq =
      (viewerDeltaX - this.lastParallaxX) * (viewerDeltaX - this.lastParallaxX) +
      (viewerDeltaY - this.lastParallaxY) * (viewerDeltaY - this.lastParallaxY);

    const cycleBucket = Math.round(cycleProgress * 120);
    const forceDirty =
      !this.hasRenderedValidFrame ||
      bakedNow > 0 ||
      this.targetWorldKey !== this.lastTargetWorldKeyRendered ||
      atmo.weatherInfo.kind !== this.lastWeatherKindRendered ||
      cycleBucket !== this.lastCycleBucket;

    const shouldRender = shouldRenderPortalTargetFrame({
      portalWindowEnabled,
      hasTargetWorld: true,
      distToCameraSq,
      maxActiveDistSq: 25 * 25,
      frameCounter: this.frameCounter,
      strideFrames: budget.refreshStrideFrames,
      forceDirty,
      parallaxDeltaSq,
    });

    const rt = this.ensureRenderTarget(renderer, budget.width, budget.height, isSoftwareGl);
    if (shouldRender) {
      this.waterMat.normalMap!.offset.x = (this.waterMat.normalMap!.offset.x + dt * 0.045) % 1;
      this.waterMat.normalMap!.offset.y = (this.waterMat.normalMap!.offset.y + dt * 0.032) % 1;
      this.updateSceneAtmosphereAndWeather(targetWorld, atmo, gameTime);

      const camPose = computePortalCameraPose({
        targetWorldId: targetWorld.worldId,
        spawnX: targetWorld.spawnX,
        spawnY: targetWorld.spawnY,
        viewerDeltaX,
        viewerDeltaY,
        gameTime,
      });
      this.portalCamera.fov = camPose.fovDeg;
      this.portalCamera.aspect = budget.width / Math.max(1, budget.height);
      this.portalCamera.updateProjectionMatrix();
      this.portalCamera.position.set(camPose.posX, camPose.posY, camPose.posZ);
      this.portalCamera.lookAt(camPose.lookX, camPose.lookY, camPose.lookZ);
      this.portalCamera.updateMatrixWorld();

      const prevTarget = renderer.getRenderTarget();
      const prevShadowAuto = renderer.shadowMap.autoUpdate;
      const prevAutoClear = renderer.autoClear;
      renderer.shadowMap.autoUpdate = false;
      renderer.autoClear = true;
      renderer.setRenderTarget(rt);
      renderer.clear(true, true, false);
      renderer.render(this.portalScene, this.portalCamera);
      renderer.setRenderTarget(prevTarget);
      renderer.autoClear = prevAutoClear;
      renderer.shadowMap.autoUpdate = prevShadowAuto;

      this.hasRenderedValidFrame = true;
      this.lastParallaxX = viewerDeltaX;
      this.lastParallaxY = viewerDeltaY;
      this.lastTargetWorldKeyRendered = this.targetWorldKey;
      this.lastWeatherKindRendered = atmo.weatherInfo.kind;
      this.lastCycleBucket = cycleBucket;
    }

    return {
      texture: this.hasRenderedValidFrame ? rt.texture : null,
      rtAllocated: Boolean(this.rt),
      rtActive: this.hasRenderedValidFrame && distToCameraSq <= 25 * 25,
      preloadedWorld: this.targetWorldId,
      prebakedChunks: this.prebakedChunks.size,
      targetWeather: atmo.weatherInfo.kind,
      targetSunStrength: Number(atmo.effectiveSunIntensityScale.toFixed(2)),
    };
  }

  public dispose(): void {
    this.releaseResources();
    this.waterMat.dispose();
    this.treeWoodMat.dispose();
    this.treeCanopyMat.dispose();
    this.rockMat.dispose();
    this.torchPostGeo.dispose();
    this.torchFlameGeo.dispose();
    this.torchPostMat.dispose();
    this.torchFlameMat.dispose();
    this.altarBaseGeo.dispose();
    this.altarCrystalGeo.dispose();
    this.altarBaseMat.dispose();
    this.altarCrystalMat.dispose();
    this.weatherGeo.dispose();
    this.weatherMat.dispose();
  }
}
