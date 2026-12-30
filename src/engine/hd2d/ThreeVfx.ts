import * as THREE from 'three';
import type { ParticleEntity, ProjectileEntity } from '../entities';
import { clamp, lerp } from '../world';
import { PX_PER_UNIT } from './math';
import type { ProceduralTextureBank } from './ThreeTextures';

const MAX_DOTS = 450;
const MAX_SHARDS = 160;
const MAX_RINGS = 48;
const MAX_RUNES = 24;
const MAX_SLASHES = 48;
const MAX_BEAMS = 16;
const MAX_BOLTS = 16;
const MAX_DOMES = 12;
const MAX_PROJS = 96;
const MAX_TRAILS = 380;

interface PillarPoolItem {
  group: THREE.Group;
  planeA: THREE.Mesh;
  planeB: THREE.Mesh;
  base: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  baseMat: THREE.MeshBasicMaterial;
}

interface DomePoolItem {
  group: THREE.Group;
  shell: THREE.Mesh;
  rim: THREE.Mesh;
  shellMat: THREE.MeshBasicMaterial;
  rimMat: THREE.MeshBasicMaterial;
}

function buildTridentGeometry(): THREE.BufferGeometry {
  // Forward axis: +X, Up: +Y, Width: Z
  const positions: number[] = [];
  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  };
  const pushBlade = (cx: number, cz: number, len: number, halfW: number, halfH: number) => {
    const tipX = cx + len;
    const baseX = cx;
    // Top faces
    pushTri(tipX, 0, cz, baseX, halfH, cz - halfW, baseX, halfH, cz + halfW);
    // Bottom faces
    pushTri(tipX, 0, cz, baseX, -halfH, cz + halfW, baseX, -halfH, cz - halfW);
    // Side faces
    pushTri(tipX, 0, cz, baseX, -halfH, cz - halfW, baseX, halfH, cz - halfW);
    pushTri(tipX, 0, cz, baseX, halfH, cz + halfW, baseX, -halfH, cz + halfW);
    // Cap
    pushTri(baseX, -halfH, cz - halfW, baseX, -halfH, cz + halfW, baseX, halfH, cz + halfW);
    pushTri(baseX, -halfH, cz - halfW, baseX, halfH, cz + halfW, baseX, halfH, cz - halfW);
  };

  // Central long spearhead
  pushBlade(-0.08, 0, 0.56, 0.085, 0.055);
  // Left & right side prongs
  pushBlade(-0.12, -0.17, 0.42, 0.06, 0.042);
  pushBlade(-0.12, 0.17, 0.42, 0.06, 0.042);
  // Crossbar & shaft
  pushBlade(-0.18, 0, 0.12, 0.24, 0.036);
  pushBlade(-0.56, 0, 0.42, 0.038, 0.032);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

export class ThreeVfx {
  private readonly dotMesh: THREE.InstancedMesh;
  private readonly shardMesh: THREE.InstancedMesh;
  private readonly ringPool: THREE.Mesh[] = [];
  private readonly runePool: THREE.Mesh[] = [];
  private readonly slashPool: THREE.Mesh[] = [];
  private readonly beamPool: PillarPoolItem[] = [];
  private readonly boltPool: PillarPoolItem[] = [];
  private readonly domePool: DomePoolItem[] = [];

  private readonly projOrbs: THREE.InstancedMesh;
  private readonly projHalos: THREE.InstancedMesh;
  private readonly projTridents: THREE.InstancedMesh;
  private readonly projCrescents: THREE.InstancedMesh;
  private readonly projTrails: THREE.InstancedMesh;

  private readonly dotMat: THREE.MeshBasicMaterial;
  private readonly shardMat: THREE.MeshBasicMaterial;
  private readonly orbMat: THREE.MeshBasicMaterial;
  private readonly haloMat: THREE.MeshBasicMaterial;
  private readonly tridentMat: THREE.MeshBasicMaterial;
  private readonly crescentMat: THREE.MeshBasicMaterial;
  private readonly trailMat: THREE.MeshBasicMaterial;

  private readonly ringGeo: THREE.PlaneGeometry;
  private readonly runeGeo: THREE.PlaneGeometry;
  private readonly slashGeo: THREE.PlaneGeometry;
  private readonly pillarGeo: THREE.PlaneGeometry;
  private readonly baseFlareGeo: THREE.PlaneGeometry;
  private readonly domeShellGeo: THREE.SphereGeometry;
  private readonly domeRimGeo: THREE.RingGeometry;

  private readonly dummy = new THREE.Object3D();
  private readonly col = new THREE.Color();

  constructor(scene: THREE.Scene, textures: ProceduralTextureBank) {
    // 1. Glowing Dots (soft emissive sparks)
    const dotGeo = new THREE.PlaneGeometry(0.32, 0.32);
    this.dotMat = new THREE.MeshBasicMaterial({
      map: textures.softCircleTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.dotMesh = new THREE.InstancedMesh(dotGeo, this.dotMat, MAX_DOTS);
    this.dotMesh.frustumCulled = false;
    this.dotMesh.castShadow = false;
    this.dotMesh.receiveShadow = false;
    this.dotMesh.count = 0;

    // 2. Angular Shards (faceted crystalline bursts)
    const shardGeo = new THREE.OctahedronGeometry(0.115, 0);
    shardGeo.scale(1.85, 0.55, 0.68);
    this.shardMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.shardMesh = new THREE.InstancedMesh(shardGeo, this.shardMat, MAX_SHARDS);
    this.shardMesh.frustumCulled = false;
    this.shardMesh.castShadow = false;
    this.shardMesh.receiveShadow = false;
    this.shardMesh.count = 0;

    // 3. Expanding Shockwave Ground Rings (textured soft wave ring)
    this.ringGeo = new THREE.PlaneGeometry(2.0, 2.0);
    this.ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_RINGS; i++) {
      const m = new THREE.Mesh(
        this.ringGeo,
        new THREE.MeshBasicMaterial({
          map: textures.ringTex,
          color: 0xfde047,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        })
      );
      m.position.y = 0.06;
      m.castShadow = false;
      m.receiveShadow = false;
      m.visible = false;
      scene.add(m);
      this.ringPool.push(m);
    }

    // 4. Spinning Arcane Magic Circles (high-detail rune texture)
    this.runeGeo = new THREE.PlaneGeometry(2.0, 2.0);
    this.runeGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_RUNES; i++) {
      const m = new THREE.Mesh(
        this.runeGeo,
        new THREE.MeshBasicMaterial({
          map: textures.magicCircleTex,
          color: 0xfde047,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        })
      );
      m.position.y = 0.085;
      m.castShadow = false;
      m.receiveShadow = false;
      m.visible = false;
      scene.add(m);
      this.runePool.push(m);
    }

    // 5. 3D Tilted Slash Ribbons (textured swept crescent arc with HDR bloom glow)
    this.slashGeo = new THREE.PlaneGeometry(2.0, 2.0);
    this.slashGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_SLASHES; i++) {
      const m = new THREE.Mesh(
        this.slashGeo,
        new THREE.MeshBasicMaterial({
          map: textures.slashRibbonTex,
          color: 0xfde047,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        })
      );
      m.position.y = 0.48;
      m.castShadow = false;
      m.receiveShadow = false;
      m.visible = false;
      scene.add(m);
      this.slashPool.push(m);
    }

    // 6. Vertical Energy Pillars (Beams) & Lightning Bolts (crossed vertical planes + ground flare)
    this.pillarGeo = new THREE.PlaneGeometry(1.0, 1.0);
    this.pillarGeo.translate(0, 0.5, 0);
    this.baseFlareGeo = new THREE.PlaneGeometry(2.0, 2.0);
    this.baseFlareGeo.rotateX(-Math.PI / 2);

    const createPillarItem = (tex: THREE.CanvasTexture): PillarPoolItem => {
      const group = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const baseMat = new THREE.MeshBasicMaterial({
        map: textures.flareTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const planeA = new THREE.Mesh(this.pillarGeo, mat);
      const planeB = new THREE.Mesh(this.pillarGeo, mat);
      planeB.rotation.y = Math.PI * 0.5;
      const base = new THREE.Mesh(this.baseFlareGeo, baseMat);
      base.position.y = 0.12;
      group.add(planeA, planeB, base);
      group.visible = false;
      scene.add(group);
      return { group, planeA, planeB, base, mat, baseMat };
    };

    for (let i = 0; i < MAX_BEAMS; i++) this.beamPool.push(createPillarItem(textures.sunbeamTex));
    for (let i = 0; i < MAX_BOLTS; i++) this.boltPool.push(createPillarItem(textures.lightningTex));

    // 7. Translucent Protective / Blast Domes
    this.domeShellGeo = new THREE.SphereGeometry(1.0, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62);
    this.domeRimGeo = new THREE.RingGeometry(0.86, 1.0, 32);
    this.domeRimGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_DOMES; i++) {
      const group = new THREE.Group();
      const shellMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const rimMat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const shell = new THREE.Mesh(this.domeShellGeo, shellMat);
      const rim = new THREE.Mesh(this.domeRimGeo, rimMat);
      rim.position.y = 0.08;
      group.add(shell, rim);
      group.visible = false;
      scene.add(group);
      this.domePool.push({ group, shell, rim, shellMat, rimMat });
    }

    // 8. Distinct 3D Projectile Pools (Orbs + Halos, Tridents, Crescents) + Glowing Trails
    const orbGeo = new THREE.SphereGeometry(0.21, 12, 10);
    this.orbMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    this.projOrbs = new THREE.InstancedMesh(orbGeo, this.orbMat, MAX_PROJS);
    this.projOrbs.frustumCulled = false;
    this.projOrbs.castShadow = false;
    this.projOrbs.count = 0;

    const haloGeo = new THREE.PlaneGeometry(0.95, 0.95);
    this.haloMat = new THREE.MeshBasicMaterial({
      map: textures.flareTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.projHalos = new THREE.InstancedMesh(haloGeo, this.haloMat, MAX_PROJS);
    this.projHalos.frustumCulled = false;
    this.projHalos.castShadow = false;
    this.projHalos.count = 0;

    const tridentGeo = buildTridentGeometry();
    this.tridentMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    this.projTridents = new THREE.InstancedMesh(tridentGeo, this.tridentMat, MAX_PROJS);
    this.projTridents.frustumCulled = false;
    this.projTridents.castShadow = false;
    this.projTridents.count = 0;

    const crescentGeo = new THREE.PlaneGeometry(1.05, 1.05);
    crescentGeo.rotateX(-Math.PI / 2);
    this.crescentMat = new THREE.MeshBasicMaterial({
      map: textures.slashRibbonTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.projCrescents = new THREE.InstancedMesh(crescentGeo, this.crescentMat, MAX_PROJS);
    this.projCrescents.frustumCulled = false;
    this.projCrescents.castShadow = false;
    this.projCrescents.count = 0;

    const trailGeo = new THREE.PlaneGeometry(0.36, 0.36);
    this.trailMat = new THREE.MeshBasicMaterial({
      map: textures.softCircleTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.projTrails = new THREE.InstancedMesh(trailGeo, this.trailMat, MAX_TRAILS);
    this.projTrails.frustumCulled = false;
    this.projTrails.castShadow = false;
    this.projTrails.count = 0;

    scene.add(
      this.dotMesh,
      this.shardMesh,
      this.projOrbs,
      this.projHalos,
      this.projTridents,
      this.projCrescents,
      this.projTrails
    );
  }

  public update(params: {
    particles: ParticleEntity[];
    projectiles: ProjectileEntity[];
    centerX: number;
    centerZ: number;
  }): void {
    const { particles, projectiles, centerX, centerZ } = params;
    const maxDistSq = 30 * 30;

    let dotCount = 0;
    let shardCount = 0;
    let ringCount = 0;
    let runeCount = 0;
    let slashCount = 0;
    let beamCount = 0;
    let boltCount = 0;
    let domeCount = 0;

    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      const px = pt.x / PX_PER_UNIT;
      const pz = pt.y / PX_PER_UNIT;
      const dx = px - centerX;
      const dz = pz - centerZ;
      if (dx * dx + dz * dz > maxDistSq) continue;

      const a = clamp(pt.life / Math.max(0.01, pt.maxLife), 0, 1);
      const t = 1 - a;
      const easeOut = 1 - (1 - t) * (1 - t);
      const kind = pt.kind ?? (pt.ring ? 'ring' : 'dot');

      if (kind === 'rune') {
        if (runeCount < MAX_RUNES) {
          const m = this.runePool[runeCount++];
          const rPx = lerp(pt.r0 ?? 14, pt.r1 ?? 86, easeOut);
          const ru = Math.max(0.25, rPx / PX_PER_UNIT);
          m.visible = true;
          m.position.set(px, 0.085, pz);
          m.rotation.y = -(pt.ang ?? 0);
          m.scale.set(ru, 1, ru);
          const mat = m.material as THREE.MeshBasicMaterial;
          mat.color.set(pt.color).multiplyScalar(1.3);
          mat.opacity = Math.min(1, a * 1.1) * 0.92;
        }
      } else if (kind === 'ring') {
        if (ringCount < MAX_RINGS) {
          const m = this.ringPool[ringCount++];
          const rPx = lerp(pt.r0 ?? 6, pt.r1 ?? 60, t);
          const ru = Math.max(0.16, rPx / PX_PER_UNIT);
          m.visible = true;
          m.position.set(px, 0.065, pz);
          m.scale.set(ru, 1, ru);
          const mat = m.material as THREE.MeshBasicMaterial;
          mat.color.set(pt.color).multiplyScalar(1.25);
          mat.opacity = a * 0.88;
        }
      } else if (kind === 'slash') {
        if (slashCount < MAX_SLASHES) {
          const m = this.slashPool[slashCount++];
          const rPx = lerp(pt.r0 ?? 22, pt.r1 ?? 76, easeOut);
          const ru = Math.max(0.35, rPx / PX_PER_UNIT);
          const spinSign = (pt.spin ?? 0) >= 0 ? 1 : -1;
          const tiltMag = Math.min(0.46, Math.abs(pt.spin ?? 0) * 0.04 + 0.14);
          m.visible = true;
          m.position.set(px, 0.48 + (pt.width ?? 12) * 0.008, pz);
          m.rotation.order = 'YXZ';
          m.rotation.y = -(pt.ang ?? 0);
          m.rotation.x = tiltMag * spinSign;
          m.rotation.z = -tiltMag * 0.45 * spinSign;
          m.scale.set(ru * 1.08, 1, ru * (0.85 + Math.min(0.35, (pt.arc ?? 2) * 0.08)));
          const mat = m.material as THREE.MeshBasicMaterial;
          mat.color.set(pt.color).multiplyScalar(1.42);
          mat.opacity = Math.min(1, a * 1.2) * 0.94;
        }
      } else if (kind === 'beam') {
        if (beamCount < MAX_BEAMS) {
          const item = this.beamPool[beamCount++];
          const wPx = lerp(pt.r0 ?? 18, pt.r1 ?? 46, easeOut);
          const wUnit = Math.max(0.35, wPx / PX_PER_UNIT);
          const hUnit = Math.max(4.5, (pt.width ?? 220) / PX_PER_UNIT);
          item.group.visible = true;
          item.group.position.set(px, 0, pz);
          item.group.rotation.y = pt.ang ?? 0;
          const squeeze = 0.65 + a * 0.55;
          item.planeA.scale.set(wUnit * squeeze, hUnit, 1);
          item.planeB.scale.set(wUnit * squeeze, hUnit, 1);
          item.base.scale.set(wUnit * 1.55, 1, wUnit * 1.55);
          item.mat.color.set(pt.color).multiplyScalar(1.48);
          item.mat.opacity = Math.min(1, a * 1.25) * 0.9;
          item.baseMat.color.set(pt.color).multiplyScalar(1.6);
          item.baseMat.opacity = Math.min(1, a * 1.3) * 0.95;
        }
      } else if (kind === 'bolt') {
        if (boltCount < MAX_BOLTS) {
          const item = this.boltPool[boltCount++];
          const wPx = lerp(pt.r0 ?? 22, pt.r1 ?? 44, easeOut);
          const wUnit = Math.max(0.55, wPx / PX_PER_UNIT);
          const hUnit = Math.max(5.5, (pt.width ?? 280) / PX_PER_UNIT);
          item.group.visible = true;
          item.group.position.set(px, 0, pz);
          item.group.rotation.y = pt.ang ?? 0;
          const flicker = 0.72 + Math.sin(a * 42) * 0.28;
          item.planeA.scale.set(wUnit * (0.75 + a * 0.35), hUnit, 1);
          item.planeB.scale.set(wUnit * (0.75 + a * 0.35), hUnit, 1);
          item.base.scale.set(wUnit * 1.85, 1, wUnit * 1.85);
          item.mat.color.set(pt.color).multiplyScalar(1.65 * flicker);
          item.mat.opacity = Math.min(1, a * 1.5);
          item.baseMat.color.set(pt.color).multiplyScalar(1.75 * flicker);
          item.baseMat.opacity = Math.min(1, a * 1.45);
        }
      } else if (kind === 'dome') {
        if (domeCount < MAX_DOMES) {
          const item = this.domePool[domeCount++];
          const rPx = lerp(pt.r0 ?? 18, pt.r1 ?? 78, easeOut);
          const ru = Math.max(0.35, rPx / PX_PER_UNIT);
          item.group.visible = true;
          item.group.position.set(px, 0, pz);
          item.shell.scale.set(ru, ru * 0.78, ru);
          item.rim.scale.set(ru, 1, ru);
          item.shellMat.color.set(pt.color).multiplyScalar(1.2);
          item.shellMat.opacity = a * 0.32;
          item.rimMat.color.set(pt.color).multiplyScalar(1.45);
          item.rimMat.opacity = a * 0.9;
        }
      } else if (kind === 'shard') {
        if (shardCount < MAX_SHARDS) {
          const sc = ((pt.r ?? 3.4) / 3.4) * (0.55 + a * 0.85);
          this.dummy.position.set(px, 0.38 + a * 0.25, pz);
          this.dummy.rotation.set(a * 4.2, -(pt.ang ?? 0), a * 3.1);
          this.dummy.scale.setScalar(sc);
          this.dummy.updateMatrix();
          this.shardMesh.setMatrixAt(shardCount, this.dummy.matrix);
          this.col.set(pt.color).multiplyScalar(1.38);
          this.shardMesh.setColorAt(shardCount, this.col);
          shardCount++;
        }
      } else if (dotCount < MAX_DOTS) {
        const sc = Math.max(0.22, ((pt.r ?? 2.4) / 3.0) * (0.45 + a * 0.9));
        this.dummy.position.set(px, 0.34 + a * 0.38, pz);
        this.dummy.rotation.set(-0.55, 0, 0);
        this.dummy.scale.setScalar(sc);
        this.dummy.updateMatrix();
        this.dotMesh.setMatrixAt(dotCount, this.dummy.matrix);
        this.col.set(pt.color).multiplyScalar(1.32);
        this.dotMesh.setColorAt(dotCount, this.col);
        dotCount++;
      }
    }

    this.dotMesh.count = dotCount;
    if (dotCount > 0) {
      this.dotMesh.instanceMatrix.needsUpdate = true;
      if (this.dotMesh.instanceColor) this.dotMesh.instanceColor.needsUpdate = true;
    }

    this.shardMesh.count = shardCount;
    if (shardCount > 0) {
      this.shardMesh.instanceMatrix.needsUpdate = true;
      if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;
    }

    for (let i = ringCount; i < MAX_RINGS; i++) this.ringPool[i].visible = false;
    for (let i = runeCount; i < MAX_RUNES; i++) this.runePool[i].visible = false;
    for (let i = slashCount; i < MAX_SLASHES; i++) this.slashPool[i].visible = false;
    for (let i = beamCount; i < MAX_BEAMS; i++) this.beamPool[i].group.visible = false;
    for (let i = boltCount; i < MAX_BOLTS; i++) this.boltPool[i].group.visible = false;
    for (let i = domeCount; i < MAX_DOMES; i++) this.domePool[i].group.visible = false;

    // Distinct 3D Projectiles & Glow Trails
    let orbCount = 0;
    let haloCount = 0;
    let tridentCount = 0;
    let crescentCount = 0;
    let trailCount = 0;

    for (let i = 0; i < projectiles.length; i++) {
      const pr = projectiles[i];
      const px = pr.x / PX_PER_UNIT;
      const pz = pr.y / PX_PER_UNIT;
      const dx = px - centerX;
      const dz = pz - centerZ;
      if (dx * dx + dz * dz > maxDistSq) continue;

      const sc = Math.max(0.68, pr.r / 6.8);
      const ang = Math.atan2(pr.vy, pr.vx);

      if (pr.shape === 'trident') {
        if (tridentCount < MAX_PROJS) {
          this.dummy.position.set(px, 0.48, pz);
          this.dummy.rotation.set(0, -ang, 0);
          this.dummy.scale.set(sc * 1.45, sc * 1.1, sc * 1.25);
          this.dummy.updateMatrix();
          this.projTridents.setMatrixAt(tridentCount, this.dummy.matrix);
          this.col.set(pr.color).multiplyScalar(1.45);
          this.projTridents.setColorAt(tridentCount, this.col);
          tridentCount++;
        }
      } else if (pr.shape === 'crescent') {
        if (crescentCount < MAX_PROJS) {
          this.dummy.position.set(px, 0.48, pz);
          this.dummy.rotation.set(0.18, -ang, 0);
          this.dummy.scale.set(sc * 1.15, 1, sc * 1.25);
          this.dummy.updateMatrix();
          this.projCrescents.setMatrixAt(crescentCount, this.dummy.matrix);
          this.col.set(pr.color).multiplyScalar(1.48);
          this.projCrescents.setColorAt(crescentCount, this.col);
          crescentCount++;
        }
      } else if (orbCount < MAX_PROJS) {
        this.dummy.position.set(px, 0.48, pz);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(sc);
        this.dummy.updateMatrix();
        this.projOrbs.setMatrixAt(orbCount, this.dummy.matrix);
        this.col.set(pr.color).multiplyScalar(1.52);
        this.projOrbs.setColorAt(orbCount, this.col);
        orbCount++;
      }

      if (haloCount < MAX_PROJS) {
        this.dummy.position.set(px, 0.48, pz);
        this.dummy.rotation.set(-0.55, 0, 0);
        this.dummy.scale.setScalar(sc * (pr.explosive ? 1.55 : 1.12));
        this.dummy.updateMatrix();
        this.projHalos.setMatrixAt(haloCount, this.dummy.matrix);
        this.col.set(pr.color).multiplyScalar(1.25);
        this.projHalos.setColorAt(haloCount, this.col);
        haloCount++;
      }

      for (let t = 0; t < pr.trail.length && trailCount < MAX_TRAILS; t++) {
        const tr = pr.trail[t];
        if (tr.life <= 0) continue;
        const a = clamp(tr.life / 0.25, 0, 1);
        this.dummy.position.set(tr.x / PX_PER_UNIT, 0.45, tr.y / PX_PER_UNIT);
        this.dummy.rotation.set(-0.55, 0, 0);
        this.dummy.scale.setScalar(Math.max(0.24, (pr.r / 6.8) * a * 1.25));
        this.dummy.updateMatrix();
        this.projTrails.setMatrixAt(trailCount, this.dummy.matrix);
        this.col.set(pr.color).multiplyScalar(1.18);
        this.projTrails.setColorAt(trailCount, this.col);
        trailCount++;
      }
    }

    this.projOrbs.count = orbCount;
    if (orbCount > 0) {
      this.projOrbs.instanceMatrix.needsUpdate = true;
      if (this.projOrbs.instanceColor) this.projOrbs.instanceColor.needsUpdate = true;
    }

    this.projHalos.count = haloCount;
    if (haloCount > 0) {
      this.projHalos.instanceMatrix.needsUpdate = true;
      if (this.projHalos.instanceColor) this.projHalos.instanceColor.needsUpdate = true;
    }

    this.projTridents.count = tridentCount;
    if (tridentCount > 0) {
      this.projTridents.instanceMatrix.needsUpdate = true;
      if (this.projTridents.instanceColor) this.projTridents.instanceColor.needsUpdate = true;
    }

    this.projCrescents.count = crescentCount;
    if (crescentCount > 0) {
      this.projCrescents.instanceMatrix.needsUpdate = true;
      if (this.projCrescents.instanceColor) this.projCrescents.instanceColor.needsUpdate = true;
    }

    this.projTrails.count = trailCount;
    if (trailCount > 0) {
      this.projTrails.instanceMatrix.needsUpdate = true;
      if (this.projTrails.instanceColor) this.projTrails.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.dotMesh.geometry.dispose();
    this.dotMat.dispose();
    this.shardMesh.geometry.dispose();
    this.shardMat.dispose();
    this.projOrbs.geometry.dispose();
    this.orbMat.dispose();
    this.projHalos.geometry.dispose();
    this.haloMat.dispose();
    this.projTridents.geometry.dispose();
    this.tridentMat.dispose();
    this.projCrescents.geometry.dispose();
    this.crescentMat.dispose();
    this.projTrails.geometry.dispose();
    this.trailMat.dispose();

    this.ringGeo.dispose();
    for (const m of this.ringPool) (m.material as THREE.Material).dispose();
    this.runeGeo.dispose();
    for (const m of this.runePool) (m.material as THREE.Material).dispose();
    this.slashGeo.dispose();
    for (const m of this.slashPool) (m.material as THREE.Material).dispose();

    this.pillarGeo.dispose();
    this.baseFlareGeo.dispose();
    for (const item of this.beamPool) {
      item.mat.dispose();
      item.baseMat.dispose();
    }
    for (const item of this.boltPool) {
      item.mat.dispose();
      item.baseMat.dispose();
    }

    this.domeShellGeo.dispose();
    this.domeRimGeo.dispose();
    for (const item of this.domePool) {
      item.shellMat.dispose();
      item.rimMat.dispose();
    }
  }
}
