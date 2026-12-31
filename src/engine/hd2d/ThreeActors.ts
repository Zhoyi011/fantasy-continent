import * as THREE from 'three';
import {
  CLASS_DEFS,
  ELITE_AFFIX_DEFS,
  getDropVisualProfile,
  MATERIAL_MAP,
  RARITY_META,
} from '../../game/rules';
import type { ShadowQualityLevel } from '../../game/types';
import { quantizeAnimBucket } from '../../game/platformProfile';
import type {
  AfterimageEntity,
  BossEntity,
  DropEntity,
  MobEntity,
  NpcEntity,
  PlayerEntity,
  RemotePlayerEntity,
} from '../entities';
import { drawMonsterSprite, getMonsterSpriteScale } from '../mobArt';
import {
  type ChibiHeroLike,
  drawBossCutout,
  drawDropCutout,
  drawHeroCutout,
  drawNpcCutout,
} from '../renderer';
import { clamp, TAU, type WorldData } from '../world';
import { computeCutoutFoldVertex, PX_PER_UNIT } from './math';
import {
  createActorIdleState,
  getActorSpriteConfig,
  resolveFacingDirection,
  stepActorIdleState,
  type ActorIdleState,
  type SpriteDirection,
} from './spriteSheetConfig';
import { ActorSpriteSheetManager } from './spriteSheetManager';
import type { ProceduralTextureBank } from './ThreeTextures';

const CUTOUT_TILT_X = -0.34;

interface CutoutSlot {
  group: THREE.Group;
  sprite: THREE.Mesh;
  shadow: THREE.Mesh;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  mat: THREE.MeshStandardMaterial;
  depthMat: THREE.MeshDepthMaterial;
  texScale: number;
  lastKey: string;
  lastHorizontalDir: 'left' | 'right';
  idleStartTime: number;
  idleState: ActorIdleState;
  usingSpriteSheet: boolean;
}

const HERO_SLOT_W = 144;
const HERO_SLOT_H = 144;
const HERO_SLOT_CX = 72;
const HERO_SLOT_CY = 84;
const HERO_SLOT_FOOT_OFFSET = 14;
const HERO_SLOT_FOOT_Y = HERO_SLOT_CY + HERO_SLOT_FOOT_OFFSET;

function applySlotTexture(slot: CutoutSlot, nextTex: THREE.CanvasTexture): boolean {
  let changed = false;
  if (slot.mat.map !== nextTex) {
    slot.mat.map = nextTex;
    slot.mat.needsUpdate = true;
    changed = true;
  }
  if (slot.depthMat.map !== nextTex) {
    slot.depthMat.map = nextTex;
    slot.depthMat.needsUpdate = true;
    changed = true;
  }
  return changed;
}

interface DropSlot extends CutoutSlot {
  beam: THREE.Mesh;
  ring: THREE.Mesh;
}

function buildGroundSafeCutoutGeometry(
  wPx: number,
  hPx: number,
  cxPx: number,
  cyPx: number,
  footOffsetPx: number,
  tiltX: number
): THREE.BufferGeometry {
  const footRow = cyPx + footOffsetPx;
  const xLeft = (0 - cxPx) / PX_PER_UNIT;
  const xRight = (wPx - cxPx) / PX_PER_UNIT;
  const localTop = footRow / PX_PER_UNIT;
  const localBot = (footRow - hPx) / PX_PER_UNIT;
  const localMid = Math.max(localBot, -0.14);

  const rowLocalY = [localTop, 0, localMid, localBot];
  const rowUvV = [
    1,
    1 - footRow / hPx,
    1 - (footRow - localMid * PX_PER_UNIT) / hPx,
    0,
  ];
  const nY = -Math.sin(tiltX);
  const nZ = Math.cos(tiltX);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rowLocalY.length; r++) {
    const folded = computeCutoutFoldVertex(rowLocalY[r], tiltX);
    const v = rowUvV[r];
    positions.push(xLeft, folded.y, folded.z, xRight, folded.y, folded.z);
    // Keep unified upright-cutout normal across the fold so blades show zero lighting seam
    normals.push(0, nY, nZ, 0, nY, nZ);
    uvs.push(0, v, 1, v);
  }
  for (let r = 0; r < rowLocalY.length - 1; r++) {
    const a = r * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function makeCutoutSlot(
  wPx: number,
  hPx: number,
  cxPx: number,
  cyPx: number,
  footOffsetPx: number,
  softShadowTex: THREE.CanvasTexture,
  parent: THREE.Group,
  alphaTest = 0.35,
  texScale = 1,
  bendBelowFeet = true
): CutoutSlot {
  const safeScale = texScale === 2 ? 2 : 1;
  const canvas = document.createElement('canvas');
  canvas.width = wPx * safeScale;
  canvas.height = hPx * safeScale;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.anisotropy = 1;

  let geo: THREE.BufferGeometry;
  if (bendBelowFeet) {
    geo = buildGroundSafeCutoutGeometry(wPx, hPx, cxPx, cyPx, footOffsetPx, CUTOUT_TILT_X);
  } else {
    const planeW = wPx / PX_PER_UNIT;
    const planeH = hPx / PX_PER_UNIT;
    const pg = new THREE.PlaneGeometry(planeW, planeH);
    const footRow = cyPx + footOffsetPx;
    pg.translate((wPx * 0.5 - cxPx) / PX_PER_UNIT, (footRow - hPx * 0.5) / PX_PER_UNIT, 0);
    geo = pg;
  }

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    alphaTest,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.04,
  });

  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: tex,
    alphaTest: Math.min(0.45, alphaTest + 0.05),
    side: THREE.DoubleSide,
  });

  const sprite = new THREE.Mesh(geo, mat);
  sprite.customDepthMaterial = depthMat;
  sprite.castShadow = true;
  sprite.receiveShadow = false;
  sprite.rotation.x = bendBelowFeet ? 0 : CUTOUT_TILT_X;

  const shadowMat = new THREE.MeshBasicMaterial({
    map: softShadowTex,
    color: 0x050914,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const shadowGeo = new THREE.PlaneGeometry(1.15, 0.72);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.018;

  const group = new THREE.Group();
  group.add(shadow, sprite);
  group.visible = false;
  parent.add(group);

  return {
    group,
    sprite,
    shadow,
    canvas,
    ctx,
    tex,
    mat,
    depthMat,
    texScale: safeScale,
    lastKey: '',
    lastHorizontalDir: 'right',
    idleStartTime: 0,
    idleState: createActorIdleState(),
    usingSpriteSheet: false,
  };
}

function disposeSlot(slot: CutoutSlot): void {
  slot.sprite.geometry.dispose();
  slot.mat.dispose();
  slot.depthMat.dispose();
  slot.tex.dispose();
  slot.shadow.geometry.dispose();
  (slot.shadow.material as THREE.Material).dispose();
}

const MAX_MOB_FRAME_CACHE = 96;

interface CachedMobFrame {
  tex: THREE.CanvasTexture;
  lastUsedTick: number;
}

export class ThreeActors {
  private readonly root = new THREE.Group();
  private readonly heroSlot: CutoutSlot;
  private readonly heroSwingArc: THREE.Mesh;
  private readonly heroShieldRing: THREE.Mesh;

  private readonly bossSlot: CutoutSlot;
  private readonly bossAuraRing: THREE.Mesh;

  private readonly npcSlots: CutoutSlot[] = [];
  private readonly mobSlots: CutoutSlot[] = [];
  private readonly mobEliteRings: THREE.Mesh[] = [];
  private readonly mobFrameCache = new Map<string, CachedMobFrame>();
  private mobCacheTick = 0;
  private readonly remoteSlots: CutoutSlot[] = [];
  private readonly dropSlots: DropSlot[] = [];
  private readonly afterimageMeshes: THREE.Mesh[] = [];

  private readonly softShadowTex: THREE.CanvasTexture;
  private readonly afterimageTex: THREE.CanvasTexture;
  private readonly spriteSheets = new ActorSpriteSheetManager();
  private heroShadowDirty = false;
  private frameCount = 0;
  private readonly remoteScratch: ChibiHeroLike = {
    classId: 'knight',
    x: 0,
    y: 0,
    r: 13,
    facingAng: 0,
    moving: false,
    walkPhase: 0,
    swing: 0,
    swingTotal: 0.24,
    swingDir: 1,
    comboStep: 0,
    swingKind: 'basic',
    cloak: 0,
    invuln: 0,
    dashTime: 0,
    hurtFlash: 0,
    shieldHp: 0,
  };

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTextureBank,
    opts?: { actorTexScale?: 1 | 2 }
  ) {
    this.softShadowTex = textures.softCircleTex;
    const sc = opts?.actorTexScale ?? 1;

    // 1. Hero (144x144 canvas gives full clearance for long weapons like spears/celestial blades in all directions)
    this.heroSlot = makeCutoutSlot(
      HERO_SLOT_W,
      HERO_SLOT_H,
      HERO_SLOT_CX,
      HERO_SLOT_CY,
      HERO_SLOT_FOOT_OFFSET,
      this.softShadowTex,
      this.root,
      0.3,
      sc,
      true
    );
    this.heroSwingArc = new THREE.Mesh(
      new THREE.PlaneGeometry(4.5, 4.5),
      new THREE.MeshBasicMaterial({
        map: textures.slashRibbonTex,
        color: 0xfde047,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
    );
    this.heroSwingArc.rotation.x = -Math.PI / 2;
    this.heroSwingArc.position.y = 0.24;
    this.heroSwingArc.visible = false;
    this.heroSlot.group.add(this.heroSwingArc);

    this.heroShieldRing = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.78, 28),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.heroShieldRing.rotation.x = -Math.PI / 2;
    this.heroShieldRing.position.y = 0.06;
    this.heroShieldRing.visible = false;
    this.heroSlot.group.add(this.heroShieldRing);

    // 2. Boss
    this.bossSlot = makeCutoutSlot(196, 196, 98, 126, 26, this.softShadowTex, this.root, 0.3, sc);
    this.bossAuraRing = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.35, 40),
      new THREE.MeshBasicMaterial({
        color: 0xfb7185,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
      })
    );
    this.bossAuraRing.rotation.x = -Math.PI / 2;
    this.bossAuraRing.position.y = 0.04;
    this.bossSlot.group.add(this.bossAuraRing);

    // 3. NPCs (6 town NPCs)
    for (let i = 0; i < 8; i++) {
      this.npcSlots.push(makeCutoutSlot(96, 96, 48, 64, 14, this.softShadowTex, this.root, 0.3, sc));
    }

    // 4. Mobs pool (up to 48 nearby visible mobs)
    const eliteRingGeo = new THREE.RingGeometry(0.65, 0.82, 28);
    eliteRingGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 48; i++) {
      const slot = makeCutoutSlot(120, 128, 60, 84, 17, this.softShadowTex, this.root, 0.28, 1);
      const ring = new THREE.Mesh(
        eliteRingGeo,
        new THREE.MeshBasicMaterial({
          color: 0xfbbf24,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        })
      );
      ring.position.y = 0.04;
      ring.visible = false;
      slot.group.add(ring);
      this.mobSlots.push(slot);
      this.mobEliteRings.push(ring);
    }

    // 5. Remote Players pool
    for (let i = 0; i < 16; i++) {
      this.remoteSlots.push(
        makeCutoutSlot(
          HERO_SLOT_W,
          HERO_SLOT_H,
          HERO_SLOT_CX,
          HERO_SLOT_CY,
          HERO_SLOT_FOOT_OFFSET,
          this.softShadowTex,
          this.root,
          0.3,
          1,
          true
        )
      );
    }

    // 6. Drops pool (with 3D rarity loot beam + landing pulse ring)
    const beamGeo = new THREE.PlaneGeometry(0.62, 2.2);
    beamGeo.translate(0, 1.1, 0);
    const ringGeo = new THREE.RingGeometry(0.32, 0.48, 24);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 40; i++) {
      const base = makeCutoutSlot(56, 56, 28, 28, 12, this.softShadowTex, this.root, 0.22, 1, false);
      const beam = new THREE.Mesh(
        beamGeo,
        new THREE.MeshBasicMaterial({
          map: textures.sunbeamTex,
          color: 0xfbbf24,
          transparent: true,
          opacity: 0.36,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      beam.visible = false;
      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0xfde047,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        })
      );
      ring.position.y = 0.03;
      ring.visible = false;
      base.group.add(beam, ring);
      this.dropSlots.push({ ...base, beam, ring });
    }

    // 7. Dash afterimage billboards (crisp stylized hero silhouette cutout + motion streaks)
    const afCanvas = document.createElement('canvas');
    afCanvas.width = 128;
    afCanvas.height = 128;
    const actx = afCanvas.getContext('2d')!;
    actx.translate(64, 86);
    const ag = actx.createRadialGradient(0, -14, 4, 0, -10, 42);
    ag.addColorStop(0, 'rgba(255,255,255,0.95)');
    ag.addColorStop(0.55, 'rgba(255,255,255,0.48)');
    ag.addColorStop(1, 'rgba(255,255,255,0)');
    actx.fillStyle = ag;
    actx.beginPath();
    actx.arc(0, -10, 42, 0, TAU);
    actx.fill();
    actx.fillStyle = '#ffffff';
    actx.beginPath();
    actx.moveTo(-11, -9);
    actx.quadraticCurveTo(-18, 9, -12, 20);
    actx.lineTo(12, 20);
    actx.quadraticCurveTo(18, 9, 11, -9);
    actx.closePath();
    actx.fill();
    actx.beginPath();
    actx.ellipse(0, -19, 12.5, 11.5, 0, 0, TAU);
    actx.fill();
    this.afterimageTex = new THREE.CanvasTexture(afCanvas);
    this.afterimageTex.colorSpace = THREE.SRGBColorSpace;
    this.afterimageTex.needsUpdate = true;

    const afGeo = new THREE.PlaneGeometry(1.1, 1.45);
    afGeo.translate(0, 0.56, 0);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(
        afGeo,
        new THREE.MeshBasicMaterial({
          map: this.afterimageTex,
          color: 0x38bdf8,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        })
      );
      m.rotation.x = CUTOUT_TILT_X;
      m.visible = false;
      this.root.add(m);
      this.afterimageMeshes.push(m);
    }

    scene.add(this.root);
  }

  public update(params: {
    world: WorldData;
    player: PlayerEntity;
    remotePlayers: RemotePlayerEntity[];
    mobs: MobEntity[];
    boss: BossEntity | null;
    drops: DropEntity[];
    afterimages: AfterimageEntity[];
    centerX: number;
    centerZ: number;
    gameTime: number;
    shadowQuality: ShadowQualityLevel;
    sunDirectStrength?: number;
    wetness?: number;
  }): void {
    const {
      world,
      player,
      remotePlayers,
      mobs,
      boss,
      drops,
      afterimages,
      centerX,
      centerZ,
      gameTime,
      shadowQuality,
      sunDirectStrength = 0.85,
      wetness = 0.1,
    } = params;

    this.frameCount++;
    const showContact = shadowQuality !== 'off';
    const contactOpacity = shadowQuality === 'blob' ? 0.52 : 0.24;
    const contactScale = shadowQuality === 'blob' ? 1.15 : 0.88;
    const castCutoutShadows = shadowQuality === 'directional' || shadowQuality === 'soft_long';
    const maxDistSq = 21 * 21;
    const actorEmissive = clamp(0.032 - sunDirectStrength * 0.018, 0.012, 0.032);
    const actorRoughness = clamp(0.9 - wetness * 0.24, 0.64, 0.92);
    const fireNightGain = clamp(1.3 - sunDirectStrength * 0.85, 0.3, 1.3);

    const computeFireBounce = (wxUnits: number, wzUnits: number): number => {
      const torches = world.torches;
      let best = 0;
      for (let i = 0; i < torches.length; i++) {
        const tx = torches[i].x / PX_PER_UNIT;
        const tz = torches[i].y / PX_PER_UNIT;
        const dx = wxUnits - tx;
        const dz = wzUnits - tz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= 46) continue;
        const t = 1 - Math.sqrt(d2) / 6.8;
        const prox = t * t * (1.2 - 0.2 * t);
        if (prox > best) best = prox;
      }
      return best * fireNightGain;
    };

    // 1. Hero
    const heroXUnits = player.x / PX_PER_UNIT;
    const heroZUnits = player.y / PX_PER_UNIT;
    const heroFire = computeFireBounce(heroXUnits, heroZUnits);
    this.heroSlot.group.visible = true;
    this.heroSlot.group.position.set(heroXUnits, 0, heroZUnits);
    this.heroSlot.sprite.castShadow = castCutoutShadows;
    const heroBaseEmissive = heroFire > 0.02 ? actorEmissive + heroFire * 0.2 : actorEmissive;
    this.heroSlot.mat.emissive.setHex(heroFire > 0.02 ? 0xc2410c : 0x1e293b);
    this.heroSlot.mat.emissiveIntensity = heroBaseEmissive;
    this.heroSlot.mat.roughness = actorRoughness;
    this.heroSlot.shadow.visible = showContact;
    this.heroSlot.shadow.scale.set(contactScale, 1, contactScale);
    (this.heroSlot.shadow.material as THREE.MeshBasicMaterial).opacity = contactOpacity;
    const heroChanged = this.updateHeroSlot(
      this.heroSlot,
      player,
      gameTime,
      heroBaseEmissive,
      false,
      heroFire > 0.02 ? 0xc2410c : 0x1e293b
    );
    if (heroChanged) {
      this.heroShadowDirty = true;
    }

    const cls = CLASS_DEFS[player.classId];
    if (player.swing > 0) {
      const isSkill = player.swingKind === 'skill';
      const isFinisher = player.comboStep === 2;
      const reachUnits =
        ((cls.weaponKind === 'spear'
          ? 94
          : cls.archetype === 'tank' || cls.archetype === 'assassin' || cls.isHidden
          ? 82
          : 64) *
          (isSkill ? 1.16 : isFinisher ? 1.1 : 1)) /
        PX_PER_UNIT;
      this.heroSwingArc.visible = true;
      this.heroSwingArc.scale.setScalar(reachUnits / 2.25);
      this.heroSwingArc.rotation.z = -player.facingAng;
      const mat = this.heroSwingArc.material as THREE.MeshBasicMaterial;
      mat.color.set(isSkill ? '#fde047' : cls.accentColor).multiplyScalar(1.3);
      mat.opacity = clamp((player.swing / Math.max(0.05, player.swingTotal)) * 0.85, 0.16, 0.78);
    } else {
      this.heroSwingArc.visible = false;
    }

    if (player.shieldHp > 0) {
      this.heroShieldRing.visible = true;
      const pulse = 1 + Math.sin(gameTime * 6) * 0.06;
      this.heroShieldRing.scale.set(pulse, pulse, 1);
    } else {
      this.heroShieldRing.visible = false;
    }

    // 2. Boss
    if (boss) {
      const bx = boss.x / PX_PER_UNIT;
      const bz = boss.y / PX_PER_UNIT;
      const dx = bx - centerX;
      const dz = bz - centerZ;
      if (dx * dx + dz * dz <= maxDistSq) {
        this.bossSlot.group.visible = true;
        this.bossSlot.group.position.set(bx, 0, bz);
        this.bossSlot.sprite.castShadow = castCutoutShadows;
        const bossFire = computeFireBounce(bx, bz);
        this.bossSlot.mat.emissive.setHex(bossFire > 0.02 ? 0xc2410c : 0x1e293b);
        this.bossSlot.mat.emissiveIntensity = bossFire > 0.02 ? actorEmissive + bossFire * 0.16 : actorEmissive;
        this.bossSlot.mat.roughness = actorRoughness;
        this.bossSlot.shadow.visible = showContact;
        const bSc = clamp(boss.r / 22, 1.38, 1.88);
        this.bossSlot.shadow.scale.set(1.45 * bSc * contactScale, 1, 1.45 * bSc * contactScale);
        (this.bossSlot.shadow.material as THREE.MeshBasicMaterial).opacity = contactOpacity * 1.1;
        this.bossAuraRing.scale.set(bSc, bSc, 1);
        (this.bossAuraRing.material as THREE.MeshBasicMaterial).color.setHex(
          boss.rage >= 0.5 ? 0xf43f5e : 0xfbbf24
        );
        const la = boss.facingAng ?? Math.atan2(player.y - boss.y, player.x - boss.x);
        const bossHz = boss.hitFlash > 0 || boss.telegraph ? 6 : 2;
        const bossKey = `${boss.name}|${quantizeAnimBucket(la, 2)}|${boss.rage >= 0.5 ? 1 : 0}|${boss.hitFlash > 0 ? 1 : 0}|${boss.telegraph ? 1 : 0}|${quantizeAnimBucket(gameTime, bossHz)}`;
        if (this.bossSlot.lastKey !== bossKey) {
          this.bossSlot.lastKey = bossKey;
          this.paintBoss(this.bossSlot, boss, la, gameTime);
        }
      } else {
        this.bossSlot.group.visible = false;
      }
    } else {
      this.bossSlot.group.visible = false;
    }

    // 3. NPCs
    const npcs: NpcEntity[] =
      world.worldId === 'dungeon'
        ? []
        : [
            world.merchant,
            world.elder,
            world.awakening,
            world.blacksmith,
            world.armorer,
            world.upgrader,
          ].filter((n) => n.x > -500 && n.y > -500);

    for (let i = 0; i < this.npcSlots.length; i++) {
      const slot = this.npcSlots[i];
      const npc = npcs[i];
      if (!npc) {
        slot.group.visible = false;
        continue;
      }
      const nx = npc.x / PX_PER_UNIT;
      const nz = npc.y / PX_PER_UNIT;
      const dx = nx - centerX;
      const dz = nz - centerZ;
      if (dx * dx + dz * dz > maxDistSq) {
        slot.group.visible = false;
        continue;
      }
      slot.group.visible = true;
      slot.group.position.set(nx, 0, nz);
      if (slot.sprite.castShadow !== castCutoutShadows) slot.sprite.castShadow = castCutoutShadows;
      const npcFire = computeFireBounce(nx, nz);
      const npcEmissive = npcFire > 0.02 ? actorEmissive + npcFire * 0.17 : actorEmissive;
      const npcHex = npcFire > 0.02 ? 0xc2410c : 0x1e293b;
      if (Math.abs(slot.mat.emissiveIntensity - npcEmissive) > 0.004 || slot.mat.emissive.getHex() !== npcHex) {
        slot.mat.emissive.setHex(npcHex);
        slot.mat.emissiveIntensity = npcEmissive;
      }
      if (Math.abs(slot.mat.roughness - actorRoughness) > 0.01) {
        slot.mat.roughness = actorRoughness;
      }
      slot.shadow.visible = showContact;
      slot.shadow.scale.set(contactScale * 0.92, 1, contactScale * 0.92);
      const npcShadowMat = slot.shadow.material as THREE.MeshBasicMaterial;
      if (Math.abs(npcShadowMat.opacity - contactOpacity) > 0.005) npcShadowMat.opacity = contactOpacity;
      const npcKey = `${npc.kind ?? npc.label}|${npc.x},${npc.y}|${quantizeAnimBucket(gameTime + i * 0.37, 2)}`;
      if (slot.lastKey !== npcKey) {
        slot.lastKey = npcKey;
        this.paintNpc(slot, npc, gameTime);
      }
    }

    // 4. Mobs (nearest 48 within view range; shared LRU texture cache skips duplicate draws & texImage2D uploads!)
    let mobSlotIdx = 0;
    let idleRepaintsLeft = 6;
    for (let i = 0; i < mobs.length && mobSlotIdx < this.mobSlots.length; i++) {
      const m = mobs[i];
      if (m.hp <= 0) continue;
      const mx = m.x / PX_PER_UNIT;
      const mz = m.y / PX_PER_UNIT;
      const dx = mx - centerX;
      const dz = mz - centerZ;
      if (dx * dx + dz * dz > maxDistSq) continue;

      const slot = this.mobSlots[mobSlotIdx];
      const eliteRing = this.mobEliteRings[mobSlotIdx];
      mobSlotIdx++;

      const visSc = getMonsterSpriteScale(m.r);
      slot.group.visible = true;
      slot.group.position.set(mx, 0, mz);
      slot.sprite.scale.set(visSc, visSc, 1);
      if (slot.sprite.castShadow !== castCutoutShadows) slot.sprite.castShadow = castCutoutShadows;
      const mobFire = computeFireBounce(mx, mz);
      const mobEmissive = mobFire > 0.02 ? actorEmissive + mobFire * 0.16 : actorEmissive;
      const mobHex = mobFire > 0.02 ? 0xc2410c : 0x1e293b;
      if (Math.abs(slot.mat.emissiveIntensity - mobEmissive) > 0.004 || slot.mat.emissive.getHex() !== mobHex) {
        slot.mat.emissive.setHex(mobHex);
        slot.mat.emissiveIntensity = mobEmissive;
      }
      if (Math.abs(slot.mat.roughness - actorRoughness) > 0.01) {
        slot.mat.roughness = actorRoughness;
      }
      slot.shadow.visible = showContact;
      slot.shadow.scale.set(visSc * contactScale, 1, visSc * contactScale);
      const mobShadowMat = slot.shadow.material as THREE.MeshBasicMaterial;
      if (Math.abs(mobShadowMat.opacity - contactOpacity) > 0.005) mobShadowMat.opacity = contactOpacity;

      const eliteDef = m.isElite && m.eliteAffix ? ELITE_AFFIX_DEFS[m.eliteAffix] : null;
      if (eliteDef) {
        eliteRing.visible = true;
        eliteRing.scale.set(visSc * 1.15, visSc * 1.15, 1);
        (eliteRing.material as THREE.MeshBasicMaterial).color.set(eliteDef.color);
      } else {
        eliteRing.visible = false;
      }

      const la = m.chargeTime > 0 ? m.chargeDir : Math.atan2(player.y - m.y, player.x - m.x);
      const urgent = m.hitFlash > 0 || m.lunge > 0.05 || m.chargeTime > 0;
      const mobKey = `${m.name}|${m.r}|${m.color}|${m.level >= 5 ? 1 : 0}|${m.eliteAffix ?? ''}|${quantizeAnimBucket(la, 2)}|${m.hitFlash > 0 ? 1 : 0}|${m.freezeTimer > 0 ? 1 : 0}|${m.stunTimer > 0 ? 1 : 0}|${urgent ? quantizeAnimBucket(m.lunge, 8) : 0}|${quantizeAnimBucket(m.phase, 2)}`;
      if (slot.lastKey !== mobKey) {
        const cached = this.mobFrameCache.get(mobKey);
        if (cached) {
          cached.lastUsedTick = ++this.mobCacheTick;
          slot.lastKey = mobKey;
          applySlotTexture(slot, cached.tex);
        } else if (urgent || slot.lastKey === '' || idleRepaintsLeft > 0) {
          if (!urgent && slot.lastKey !== '') idleRepaintsLeft--;
          slot.lastKey = mobKey;
          const sharedTex = this.bakeSharedMobTexture(mobKey, m, la, gameTime, visSc);
          applySlotTexture(slot, sharedTex);
        }
      }
    }
    for (let i = mobSlotIdx; i < this.mobSlots.length; i++) {
      this.mobSlots[i].group.visible = false;
    }

    // 5. Remote Players
    let remoteIdx = 0;
    for (let i = 0; i < remotePlayers.length && remoteIdx < this.remoteSlots.length; i++) {
      const rp = remotePlayers[i];
      const rx = rp.x / PX_PER_UNIT;
      const rz = rp.y / PX_PER_UNIT;
      const dx = rx - centerX;
      const dz = rz - centerZ;
      if (dx * dx + dz * dz > maxDistSq) continue;
      const slot = this.remoteSlots[remoteIdx++];
      slot.group.visible = true;
      slot.group.position.set(rx, 0, rz);
      slot.sprite.castShadow = castCutoutShadows;
      slot.shadow.visible = showContact;
      slot.shadow.scale.set(contactScale, 1, contactScale);
      (slot.shadow.material as THREE.MeshBasicMaterial).opacity = contactOpacity;

      this.remoteScratch.classId = rp.classId;
      this.remoteScratch.x = rp.x;
      this.remoteScratch.y = rp.y;
      this.remoteScratch.facingAng = rp.facingAng;
      this.remoteScratch.moving = rp.moving;
      this.remoteScratch.walkPhase = rp.walkPhase;
      this.remoteScratch.swing = rp.swing;
      this.remoteScratch.swingTotal = rp.swingTotal || 0.24;
      this.remoteScratch.swingDir = rp.swingDir ?? 1;
      this.remoteScratch.comboStep = rp.comboStep ?? 0;
      this.remoteScratch.swingKind = rp.swingKind ?? 'basic';
      this.remoteScratch.cloak = rp.cloak ?? 0;
      this.remoteScratch.invuln = rp.invuln ?? 0;
      this.remoteScratch.dashTime = rp.dashTime ?? 0;
      this.remoteScratch.hurtFlash = rp.hurtFlash ?? 0;
      this.remoteScratch.shieldHp = rp.shieldHp ?? 0;
      slot.mat.roughness = actorRoughness;
      this.updateHeroSlot(slot, this.remoteScratch, gameTime, actorEmissive, true, 0x1e293b);
    }
    for (let i = remoteIdx; i < this.remoteSlots.length; i++) {
      this.remoteSlots[i].group.visible = false;
    }

    // 6. Drops (with 3D bounce height + loot rarity beam)
    let dropIdx = 0;
    for (let i = 0; i < drops.length && dropIdx < this.dropSlots.length; i++) {
      const d = drops[i];
      const dxu = d.x / PX_PER_UNIT;
      const dzu = d.y / PX_PER_UNIT;
      const dx = dxu - centerX;
      const dz = dzu - centerZ;
      if (dx * dx + dz * dz > maxDistSq) continue;

      const slot = this.dropSlots[dropIdx++];
      slot.group.visible = true;
      slot.group.position.set(dxu, 0, dzu);

      const heightPx = d.z ?? 0;
      const settledBob = d.settled !== false ? Math.sin(gameTime * 3.4 + d.bob) * 0.08 : 0;
      const spriteY = Math.max(0, heightPx / PX_PER_UNIT) + 0.14 + settledBob;
      slot.sprite.position.y = spriteY;
      slot.sprite.castShadow = false;
      slot.shadow.visible = showContact;
      const shadowScale = clamp(1 - heightPx / 95, 0.35, 1.0) * 0.72 * contactScale;
      slot.shadow.scale.set(shadowScale, 1, shadowScale);
      (slot.shadow.material as THREE.MeshBasicMaterial).opacity = contactOpacity * clamp(1 - heightPx / 95, 0.3, 1);

      const rarity =
        d.gearItem?.rarity ??
        d.skillBook?.rarity ??
        (d.materialId ? MATERIAL_MAP[d.materialId]?.rarity : undefined);
      const prof = getDropVisualProfile(d.kind, rarity);
      const rank = rarity ? RARITY_META[rarity].rank : 1;

      if (prof.hasLightBeam || prof.beamHeight > 0 || rank >= 2 || d.kind === 'soulstone') {
        slot.beam.visible = true;
        slot.beam.scale.set(rank >= 4 ? 1.35 : 0.9, Math.max(0.55, prof.beamHeight / 42), 1);
        const bm = slot.beam.material as THREE.MeshBasicMaterial;
        bm.color.set(prof.color);
        bm.opacity = clamp(0.2 + rank * 0.08 + Math.sin(gameTime * 4 + d.bob) * 0.06, 0.18, 0.55);
      } else {
        slot.beam.visible = false;
      }

      if (d.landPulse && d.landPulse > 0.03) {
        slot.ring.visible = true;
        const rp = 1 + (1 - d.landPulse) * 1.4;
        slot.ring.scale.set(rp, rp, 1);
        const rm = slot.ring.material as THREE.MeshBasicMaterial;
        rm.color.set(prof.coreColor);
        rm.opacity = d.landPulse * 0.65;
      } else {
        slot.ring.visible = false;
      }

      const dropKey = `${d.kind}|${rarity ?? ''}|${d.materialId ?? ''}|${d.gearItem?.name ?? ''}|${d.skillBook?.name ?? ''}|${quantizeAnimBucket(gameTime + d.bob, 2)}`;
      if (slot.lastKey !== dropKey && (slot.lastKey === '' || idleRepaintsLeft > 0)) {
        if (slot.lastKey !== '') idleRepaintsLeft--;
        slot.lastKey = dropKey;
        this.paintDrop(slot, d, gameTime);
      }
    }
    for (let i = dropIdx; i < this.dropSlots.length; i++) {
      this.dropSlots[i].group.visible = false;
    }

    // 7. Dash Afterimages
    let afIdx = 0;
    for (let i = 0; i < afterimages.length && afIdx < this.afterimageMeshes.length; i++) {
      const af = afterimages[i];
      const m = this.afterimageMeshes[afIdx++];
      m.visible = true;
      m.position.set(af.x / PX_PER_UNIT, 0, af.y / PX_PER_UNIT);
      const a = clamp(af.life / Math.max(0.01, af.maxLife), 0, 1);
      m.scale.set(Math.cos(af.facingAng) < 0 ? -1 : 1, 0.88 + a * 0.16, 1);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.set(CLASS_DEFS[af.classId].accentColor).multiplyScalar(1.3);
      mat.opacity = a * 0.56;
    }
    for (let i = afIdx; i < this.afterimageMeshes.length; i++) {
      this.afterimageMeshes[i].visible = false;
    }
  }

  public consumeHeroShadowDirty(): boolean {
    const dirty = this.heroShadowDirty;
    this.heroShadowDirty = false;
    return dirty;
  }

  public getSpriteSheetDiagnostics(): {
    loadedSheets: number;
    errorSheets: number;
    cachedFrames: number;
  } {
    return this.spriteSheets.getDiagnostics();
  }

  private updateHeroSlot(
    slot: CutoutSlot,
    hero: ChibiHeroLike,
    gameTime: number,
    baseEmissive: number,
    isRemote: boolean,
    emissiveHex = 0x1e293b
  ): boolean {
    const facingDir: SpriteDirection = resolveFacingDirection(hero.facingAng);
    if (facingDir === 'left' || facingDir === 'right') {
      slot.lastHorizontalDir = facingDir;
    }
    const isBusy = hero.moving || hero.swing > 0 || hero.dashTime > 0 || hero.hurtFlash > 0;
    if (isBusy) {
      slot.idleStartTime = gameTime;
    }

    const spriteCfg = getActorSpriteConfig(hero.classId);
    if (spriteCfg) {
      const idleElapsedSec = Math.max(0, gameTime - slot.idleStartTime);
      const preferredSheet =
        spriteCfg.sheets[slot.lastHorizontalDir] ?? spriteCfg.sheets[facingDir] ?? null;
      const idleOverride = stepActorIdleState({
        idleState: slot.idleState,
        gameTime,
        isBusy,
        config: spriteCfg,
        preferredSheet,
      });
      const resolved = this.spriteSheets.resolveFrame({
        classId: hero.classId,
        state: hero,
        lastHorizontalDir: slot.lastHorizontalDir,
        idleElapsedSec,
        idleOverride,
        slotWidthPx: HERO_SLOT_W,
        slotHeightPx: HERO_SLOT_H,
        slotAnchorX: HERO_SLOT_CX,
        slotFootY: HERO_SLOT_FOOT_Y,
        texScale: slot.texScale,
      });

      if (resolved) {
        const texChanged = applySlotTexture(slot, resolved.texture);
        const keyChanged = slot.lastKey !== resolved.key;
        slot.lastKey = resolved.key;
        slot.usingSpriteSheet = true;

        // Apply crisp hit flash and invulnerability blink on material without mutating the cached frame
        const blinking =
          hero.invuln > 0 && hero.dashTime <= 0 && Math.floor(hero.invuln * 16) % 2 === 0;
        slot.mat.opacity = blinking ? 0.45 : 1;
        if (hero.hurtFlash > 0) {
          slot.mat.emissive.setHex(0x991b1b);
          slot.mat.emissiveIntensity = Math.min(0.65, 0.28 + hero.hurtFlash * 1.1);
        } else {
          slot.mat.emissive.setHex(emissiveHex);
          slot.mat.emissiveIntensity = baseEmissive;
        }
        return texChanged || keyChanged;
      }
    }

    // Smooth fallback to original pure Canvas2D procedural drawing (other classes, loading, error, unmapped state)
    const switchedBack = applySlotTexture(slot, slot.tex);
    slot.usingSpriteSheet = false;
    slot.mat.opacity = 1;
    slot.mat.emissive.setHex(emissiveHex);
    slot.mat.emissiveIntensity = baseEmissive;

    const animHz = isRemote
      ? hero.swing > 0
        ? 10
        : hero.moving
        ? 5
        : 2
      : hero.swing > 0
      ? 15
      : hero.moving
      ? 6
      : 2;
    const heroKey = isRemote
      ? `2d|${hero.classId}|${quantizeAnimBucket(hero.facingAng, 3)}|${hero.moving ? 1 : 0}|${hero.moving ? quantizeAnimBucket(hero.walkPhase, 4) : 0}|${hero.swing > 0 ? quantizeAnimBucket(hero.swing, 10) : 0}|${hero.dashTime ? 1 : 0}|${hero.hurtFlash ? 1 : 0}|${hero.shieldHp ? 1 : 0}|${quantizeAnimBucket(gameTime, animHz)}`
      : `2d|${hero.classId}|${quantizeAnimBucket(hero.facingAng, 3)}|${hero.moving ? 1 : 0}|${hero.moving ? quantizeAnimBucket(hero.walkPhase, 4) : 0}|${hero.swing > 0 ? quantizeAnimBucket(hero.swing, 15) : 0}|${hero.comboStep}|${hero.swingKind}|${hero.cloak > 0 ? 1 : 0}|${hero.dashTime > 0 ? 1 : 0}|${hero.hurtFlash > 0 ? 1 : 0}|${(hero.shieldHp ?? 0) > 0 ? 1 : 0}|${quantizeAnimBucket(gameTime, animHz)}`;

    if (switchedBack || slot.lastKey !== heroKey) {
      slot.lastKey = heroKey;
      this.paintHero(slot, hero, gameTime);
      return true;
    }
    return false;
  }

  private paintHero(slot: CutoutSlot, hero: ChibiHeroLike, gameTime: number): void {
    const ctx = slot.ctx;
    ctx.clearRect(0, 0, slot.canvas.width, slot.canvas.height);
    ctx.save();
    ctx.scale(slot.texScale, slot.texScale);
    ctx.translate(HERO_SLOT_CX, HERO_SLOT_CY);
    drawHeroCutout(ctx, hero, gameTime, { includeSwingSector: false, includeAura: false });
    ctx.restore();
    slot.tex.needsUpdate = true;
  }

  private paintBoss(slot: CutoutSlot, boss: BossEntity, facingAng: number, gameTime: number): void {
    const ctx = slot.ctx;
    ctx.clearRect(0, 0, slot.canvas.width, slot.canvas.height);
    ctx.save();
    ctx.scale(slot.texScale, slot.texScale);
    ctx.translate(98, 126);
    drawBossCutout(ctx, boss, facingAng, gameTime);
    ctx.restore();
    slot.tex.needsUpdate = true;
  }

  private paintNpc(slot: CutoutSlot, npc: NpcEntity, gameTime: number): void {
    const ctx = slot.ctx;
    ctx.clearRect(0, 0, slot.canvas.width, slot.canvas.height);
    ctx.save();
    ctx.scale(slot.texScale, slot.texScale);
    ctx.translate(48, 64);
    drawNpcCutout(ctx, npc, gameTime);
    ctx.restore();
    slot.tex.needsUpdate = true;
  }

  private bakeSharedMobTexture(
    mobKey: string,
    m: MobEntity,
    facingAng: number,
    gameTime: number,
    visSc: number
  ): THREE.CanvasTexture {
    if (this.mobFrameCache.size >= MAX_MOB_FRAME_CACHE) {
      let oldestKey: string | null = null;
      let oldestTick = Infinity;
      for (const [k, v] of this.mobFrameCache) {
        if (v.lastUsedTick < oldestTick) {
          oldestTick = v.lastUsedTick;
          oldestKey = k;
        }
      }
      if (oldestKey) {
        const evicted = this.mobFrameCache.get(oldestKey);
        evicted?.tex.dispose();
        this.mobFrameCache.delete(oldestKey);
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = 120;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.save();
    const bob = Math.sin(m.phase * 1.45) * 1.8;
    const lunge = m.lunge * 7;
    ctx.translate(60 + (Math.cos(facingAng) * lunge) / Math.max(0.5, visSc), 84 + bob);

    drawMonsterSprite(ctx, {
      name: m.name,
      r: m.r,
      color: m.color,
      phase: m.phase,
      gameTime,
      facingAng,
      flash: m.hitFlash > 0,
      frozen: m.freezeTimer > 0,
      scaleOverride: 1,
    });

    if (m.stunTimer > 0) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -24, 10, 3.8, 0, 0, TAU);
      ctx.stroke();
    } else if (m.freezeTimer > 0) {
      ctx.strokeStyle = '#a5f3fc';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(16, -2);
      ctx.lineTo(0, 17);
      ctx.lineTo(-16, -2);
      ctx.closePath();
      ctx.stroke();
    }

    const eliteDef = m.isElite && m.eliteAffix ? ELITE_AFFIX_DEFS[m.eliteAffix] : null;
    if (eliteDef) {
      const crownY = -24.5;
      ctx.fillStyle = eliteDef.color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(-6.5, crownY);
      ctx.lineTo(-4.5, crownY - 7.5);
      ctx.lineTo(0, crownY - 3.2);
      ctx.lineTo(4.5, crownY - 7.5);
      ctx.lineTo(6.5, crownY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (m.level >= 5) {
      ctx.fillStyle = 'rgba(251,191,36,.95)';
      ctx.beginPath();
      ctx.arc(0, -24.2, 2.8, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.anisotropy = 1;
    tex.needsUpdate = true;
    this.mobFrameCache.set(mobKey, { tex, lastUsedTick: ++this.mobCacheTick });
    return tex;
  }

  private paintDrop(slot: CutoutSlot, d: DropEntity, gameTime: number): void {
    const ctx = slot.ctx;
    ctx.clearRect(0, 0, slot.canvas.width, slot.canvas.height);
    ctx.save();
    ctx.scale(slot.texScale, slot.texScale);
    ctx.translate(28, 28);
    drawDropCutout(ctx, d, gameTime, { includeGlow: false });
    ctx.restore();
    slot.tex.needsUpdate = true;
  }

  public dispose(): void {
    disposeSlot(this.heroSlot);
    this.heroSwingArc.geometry.dispose();
    (this.heroSwingArc.material as THREE.Material).dispose();
    this.heroShieldRing.geometry.dispose();
    (this.heroShieldRing.material as THREE.Material).dispose();

    disposeSlot(this.bossSlot);
    this.bossAuraRing.geometry.dispose();
    (this.bossAuraRing.material as THREE.Material).dispose();

    for (const s of this.npcSlots) disposeSlot(s);
    for (const s of this.mobSlots) disposeSlot(s);
    if (this.mobEliteRings[0]) {
      this.mobEliteRings[0].geometry.dispose();
      for (const r of this.mobEliteRings) (r.material as THREE.Material).dispose();
    }
    for (const s of this.remoteSlots) disposeSlot(s);
    if (this.dropSlots[0]) {
      this.dropSlots[0].beam.geometry.dispose();
      this.dropSlots[0].ring.geometry.dispose();
      for (const s of this.dropSlots) {
        disposeSlot(s);
        (s.beam.material as THREE.Material).dispose();
        (s.ring.material as THREE.Material).dispose();
      }
    }
    if (this.afterimageMeshes[0]) {
      this.afterimageMeshes[0].geometry.dispose();
      for (const m of this.afterimageMeshes) (m.material as THREE.Material).dispose();
    }
    this.afterimageTex.dispose();
    for (const cached of this.mobFrameCache.values()) {
      cached.tex.dispose();
    }
    this.mobFrameCache.clear();
    this.spriteSheets.dispose();
  }
}
