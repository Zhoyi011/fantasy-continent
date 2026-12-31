import * as THREE from 'three';
import { mergeColoredGeometries } from './environmentGeometry';

/**
 * Pure procedural 3D geometry builders for HD-2D centerpiece landmarks:
 *  - Ancient Altar (tiered octagonal dais + 4 rune obelisks + astrolabe ring + crystal prism)
 *  - Guild Social / Party Board (stone footings + chamfered timber frame + pitched shingle roof + brass lanterns)
 *  - Grand World Portal Archway (wide stepped plinth + fluted twin pillars + 11 beveled voussoir arch blocks
 *    + proud carved keystone + twin crystal sconces + UV-mapped arched walk-through aperture)
 *
 * Every mesh is bottom-grounded near y = 0, merges repeated static materials to keep draw calls low,
 * and bakes vertex AO + sunlit bevel contrast with outward normals.
 */

export interface AltarGeometries {
  stoneGeo: THREE.BufferGeometry;
  darkStoneGeo: THREE.BufferGeometry;
  metalGeo: THREE.BufferGeometry;
  crystalGeo: THREE.BufferGeometry;
  runeOrbGeo: THREE.BufferGeometry;
}

export interface SocialBoardGeometries {
  stoneGeo: THREE.BufferGeometry;
  timberGeo: THREE.BufferGeometry;
  roofGeo: THREE.BufferGeometry;
  metalGeo: THREE.BufferGeometry;
  panelGeo: THREE.BufferGeometry;
  lanternGlassGeo: THREE.BufferGeometry;
}

export interface PortalArchGeometries {
  stoneGeo: THREE.BufferGeometry;
  darkStoneGeo: THREE.BufferGeometry;
  metalGeo: THREE.BufferGeometry;
  runeAccentGeo: THREE.BufferGeometry;
  apertureGeo: THREE.BufferGeometry;
  innerWidth: number;
  innerHeight: number;
  centerY: number;
  archBaseY: number;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1)));
  return t * t * (3 - 2 * t);
}

function paintVerts(
  geo: THREE.BufferGeometry,
  fn: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => [number, number, number]
): THREE.BufferGeometry {
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const [r, g, b] = fn(
      pos.getX(i),
      pos.getY(i),
      pos.getZ(i),
      norm.getX(i),
      norm.getY(i),
      norm.getZ(i)
    );
    col[i * 3] = r;
    col[i * 3 + 1] = g;
    col[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/**
 * Helper to create a hard-beveled vertical/angled masonry block with top-lit & bottom-AO vertex colors.
 */
function buildColoredBox(
  w: number,
  h: number,
  d: number,
  opts?: {
    x?: number;
    y?: number;
    z?: number;
    rotX?: number;
    rotY?: number;
    rotZ?: number;
    aoBase?: number;
    aoTop?: number;
    warmTop?: number;
  }
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  if (opts?.rotX) g.rotateX(opts.rotX);
  if (opts?.rotY) g.rotateY(opts.rotY);
  if (opts?.rotZ) g.rotateZ(opts.rotZ);
  g.translate(opts?.x ?? 0, opts?.y ?? 0, opts?.z ?? 0);
  g.computeVertexNormals();
  const aoBase = opts?.aoBase ?? 0.56;
  const aoTop = opts?.aoTop ?? 1.04;
  const warmTop = opts?.warmTop ?? 0.08;
  const minY = (opts?.y ?? 0) - h * 0.5;
  const maxY = (opts?.y ?? 0) + h * 0.5;
  paintVerts(g, (_x, y, _z, _nx, ny) => {
    const hy = smoothstep(minY, maxY, y);
    const up = smoothstep(0.25, 0.95, ny);
    const s = Math.min(1.22, aoBase + hy * (aoTop - aoBase) + up * warmTop);
    return [s * (1 + up * 0.05), s, s * (1.04 - up * 0.06)];
  });
  return g;
}

/**
 * 1. Ancient Awakening / Talent Altar
 * Rich multi-stepped octagonal dais + 4 carved rune obelisks + bronze astrolabe cradle + crystal prism.
 */
export function buildAltarGeometries(): AltarGeometries {
  const stoneParts: THREE.BufferGeometry[] = [];
  const darkParts: THREE.BufferGeometry[] = [];
  const metalParts: THREE.BufferGeometry[] = [];
  const orbParts: THREE.BufferGeometry[] = [];

  // Stepped wide octagonal bottom plinth
  const step1 = new THREE.CylinderGeometry(1.36, 1.54, 0.16, 8);
  step1.translate(0, 0.08, 0);
  paintVerts(step1, (_x, y, _z, _nx, ny) => {
    const s = 0.56 + smoothstep(0, 0.16, y) * 0.34 + Math.max(0, ny) * 0.12;
    return [s * 0.96, s * 0.98, s * 1.05];
  });
  darkParts.push(step1);

  // Mid octagonal terrace with flared base
  const step2 = new THREE.CylinderGeometry(1.04, 1.18, 0.18, 8);
  step2.translate(0, 0.25, 0);
  paintVerts(step2, (_x, y, _z, _nx, ny) => {
    const s = 0.64 + smoothstep(0.16, 0.34, y) * 0.32 + Math.max(0, ny) * 0.1;
    return [s * 0.97, s * 0.99, s * 1.04];
  });
  stoneParts.push(step2);

  // Central sculpted altar pedestal
  const ped = new THREE.CylinderGeometry(0.62, 0.82, 0.36, 8);
  ped.translate(0, 0.52, 0);
  paintVerts(ped, (_x, y, _z, _nx, ny) => {
    const s = 0.6 + smoothstep(0.34, 0.7, y) * 0.38 + Math.max(0, ny) * 0.12;
    return [s * 0.96, s * 0.98, s * 1.06];
  });
  darkParts.push(ped);

  // Carved top lip slab
  const slab = new THREE.CylinderGeometry(0.74, 0.66, 0.1, 8);
  slab.translate(0, 0.73, 0);
  paintVerts(slab, (_x, _y, _z, _nx, ny) => {
    const s = 0.84 + Math.max(0, ny) * 0.22;
    return [s, s * 1.02, s * 1.08];
  });
  stoneParts.push(slab);

  // Four radiating altar steps (N/S/E/W)
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const stepBlock = buildColoredBox(0.64, 0.12, 0.34, {
      x: Math.cos(a) * 1.38,
      y: 0.06,
      z: Math.sin(a) * 1.38,
      rotY: -a + Math.PI / 2,
      aoBase: 0.52,
      aoTop: 0.96,
    });
    stoneParts.push(stepBlock);
  }

  // Four corner rune obelisks with stepped plinth, tapered shaft, pyramidal cap & glowing crystal finial
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const px = Math.cos(a) * 1.02;
    const pz = Math.sin(a) * 1.02;

    const plinth = buildColoredBox(0.28, 0.16, 0.28, {
      x: px,
      y: 0.24,
      z: pz,
      rotY: -a,
      aoBase: 0.5,
      aoTop: 0.88,
    });
    darkParts.push(plinth);

    const shaft = new THREE.CylinderGeometry(0.08, 0.125, 0.72, 4);
    shaft.rotateY(Math.PI / 4 - a);
    shaft.translate(px, 0.68, pz);
    shaft.computeVertexNormals();
    paintVerts(shaft, (_x, y, _z, _nx, ny) => {
      const s = 0.66 + smoothstep(0.32, 1.04, y) * 0.34 + Math.max(0, ny) * 0.08;
      return [s * 0.95, s * 0.99, s * 1.06];
    });
    stoneParts.push(shaft);

    // Metallic collar band around each obelisk
    const collar = new THREE.CylinderGeometry(0.115, 0.115, 0.05, 4);
    collar.rotateY(Math.PI / 4 - a);
    collar.translate(px, 0.98, pz);
    collar.computeVertexNormals();
    paintVerts(collar, () => [1.05, 0.96, 0.8]);
    metalParts.push(collar);

    // Pyramidal stone cap
    const cap = new THREE.ConeGeometry(0.11, 0.2, 4);
    cap.rotateY(Math.PI / 4 - a);
    cap.translate(px, 1.13, pz);
    cap.computeVertexNormals();
    paintVerts(cap, (_x, _y, _z, _nx, ny) => {
      const s = 0.84 + Math.max(0, ny) * 0.24;
      return [s, s * 1.02, s * 1.08];
    });
    darkParts.push(cap);

    // Small glowing rune crystal hovering right above each obelisk cap
    const orb = new THREE.OctahedronGeometry(0.068, 0);
    orb.scale(0.85, 1.45, 0.85);
    orb.translate(px, 1.32, pz);
    orb.computeVertexNormals();
    paintVerts(orb, () => [1, 1, 1]);
    orbParts.push(orb);
  }

  // Ornate central bronze cradle ring encircling pedestal rim
  const rim = new THREE.TorusGeometry(0.68, 0.036, 8, 24);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, 0.78, 0);
  paintVerts(rim, () => [1.08, 0.95, 0.72]);
  metalParts.push(rim);

  // Floating centerpiece double-pyramid crystal prism (centered at origin for easy bob/spin!)
  const mainPrism = new THREE.OctahedronGeometry(0.42, 0);
  mainPrism.scale(0.76, 1.48, 0.76);
  mainPrism.computeVertexNormals();
  paintVerts(mainPrism, (_x, y, _z, _nx, ny) => {
    const h = smoothstep(-0.62, 0.62, y);
    const s = 0.86 + h * 0.24 + Math.max(0, ny) * 0.1;
    return [s * 0.92, s, s * 1.08];
  });
  const crystalGeo = mergeColoredGeometries([mainPrism]);
  mainPrism.dispose();

  const stoneGeo = mergeColoredGeometries(stoneParts);
  const darkStoneGeo = mergeColoredGeometries(darkParts);
  const metalGeo = mergeColoredGeometries(metalParts);
  const runeOrbGeo = mergeColoredGeometries(orbParts);
  for (const p of stoneParts) p.dispose();
  for (const p of darkParts) p.dispose();
  for (const p of metalParts) p.dispose();
  for (const p of orbParts) p.dispose();

  return { stoneGeo, darkStoneGeo, metalGeo, crystalGeo, runeOrbGeo };
}

/**
 * 2. Guild Social / Party Notice Board
 * Stone footings + chamfered heavy timber frame + knee braces + pitched gable shingle roof + hanging brass lanterns.
 */
export function buildSocialBoardGeometries(): SocialBoardGeometries {
  const stoneParts: THREE.BufferGeometry[] = [];
  const timberParts: THREE.BufferGeometry[] = [];
  const roofParts: THREE.BufferGeometry[] = [];
  const metalParts: THREE.BufferGeometry[] = [];
  const glassParts: THREE.BufferGeometry[] = [];

  // Two carved stone post footings seated flush on the ground
  for (const sx of [-0.74, 0.74]) {
    stoneParts.push(
      buildColoredBox(0.32, 0.22, 0.34, { x: sx, y: 0.11, z: 0, aoBase: 0.48, aoTop: 0.94 }),
      buildColoredBox(0.24, 0.12, 0.26, { x: sx, y: 0.28, z: 0, aoBase: 0.62, aoTop: 1.02 })
    );
    // Heavy vertical timber posts
    timberParts.push(
      buildColoredBox(0.14, 1.38, 0.14, { x: sx, y: 1.0, z: 0, aoBase: 0.56, aoTop: 1.02 })
    );
    // Post top brass collar
    metalParts.push(
      buildColoredBox(0.165, 0.05, 0.165, { x: sx, y: 1.56, z: 0, aoBase: 0.85, aoTop: 1.15 })
    );
    // Decorative angled timber knee-braces supporting eaves
    timberParts.push(
      buildColoredBox(0.08, 0.36, 0.08, {
        x: sx + (sx < 0 ? 0.14 : -0.14),
        y: 1.44,
        z: 0,
        rotZ: sx < 0 ? -0.78 : 0.78,
        aoBase: 0.66,
        aoTop: 0.98,
      })
    );
  }

  // Lower stone curb connecting footings
  stoneParts.push(buildColoredBox(1.26, 0.14, 0.2, { x: 0, y: 0.07, z: 0, aoBase: 0.5, aoTop: 0.88 }));

  // Wooden frame crossbeams, top lintel & bottom sill ledge
  timberParts.push(
    buildColoredBox(1.48, 0.12, 0.18, { x: 0, y: 1.52, z: 0, aoBase: 0.68, aoTop: 0.96 }),
    buildColoredBox(1.52, 0.1, 0.22, { x: 0, y: 0.58, z: 0.03, aoBase: 0.62, aoTop: 1.04 }),
    // Outer frame rails around bulletin board
    buildColoredBox(0.09, 0.92, 0.14, { x: -0.64, y: 1.05, z: 0, aoBase: 0.68, aoTop: 1.02 }),
    buildColoredBox(0.09, 0.92, 0.14, { x: 0.64, y: 1.05, z: 0, aoBase: 0.68, aoTop: 1.02 }),
    // Wooden backing behind bulletin panel so rear view also looks solid & finished
    buildColoredBox(1.36, 0.92, 0.09, { x: 0, y: 1.05, z: -0.02, aoBase: 0.58, aoTop: 0.92 })
  );

  // Overhanging pitched shingle gable roof (front + rear slope + ridge beam + fascia trim)
  const slopeAngle = 0.42;
  roofParts.push(
    buildColoredBox(2.04, 0.09, 0.62, {
      x: 0,
      y: 1.76,
      z: 0.24,
      rotX: slopeAngle,
      aoBase: 0.66,
      aoTop: 1.12,
      warmTop: 0.12,
    }),
    buildColoredBox(2.04, 0.09, 0.62, {
      x: 0,
      y: 1.76,
      z: -0.24,
      rotX: -slopeAngle,
      aoBase: 0.56,
      aoTop: 0.98,
    })
  );
  // Central roof ridge cap beam + brass end finials
  timberParts.push(buildColoredBox(2.14, 0.1, 0.14, { x: 0, y: 1.91, z: 0, aoBase: 0.72, aoTop: 1.08 }));
  for (const fx of [-1.09, 1.09]) {
    const fin = new THREE.OctahedronGeometry(0.075, 0);
    fin.translate(fx, 1.92, 0);
    fin.computeVertexNormals();
    paintVerts(fin, () => [1.1, 0.95, 0.68]);
    metalParts.push(fin);
  }

  // Twin side hanging brass lanterns framing the notice board
  for (const lx of [-0.94, 0.94]) {
    // Support bracket arm
    metalParts.push(
      buildColoredBox(0.24, 0.04, 0.04, {
        x: lx < 0 ? lx + 0.1 : lx - 0.1,
        y: 1.56,
        z: 0.12,
        aoBase: 0.75,
        aoTop: 1.05,
      })
    );
    // Lantern cap & base ring
    metalParts.push(
      buildColoredBox(0.14, 0.045, 0.14, { x: lx, y: 1.46, z: 0.12 }),
      buildColoredBox(0.12, 0.035, 0.12, { x: lx, y: 1.24, z: 0.12 })
    );
    // Glowing amber glass core
    const glass = new THREE.BoxGeometry(0.095, 0.18, 0.095);
    glass.translate(lx, 1.35, 0.12);
    glass.computeVertexNormals();
    paintVerts(glass, () => [1, 1, 1]);
    glassParts.push(glass);
  }

  // Bulletin canvas front plane (positioned slightly forward of wood backing)
  const panelGeo = new THREE.PlaneGeometry(1.24, 0.84);
  panelGeo.translate(0, 1.05, 0.042);

  const stoneGeo = mergeColoredGeometries(stoneParts);
  const timberGeo = mergeColoredGeometries(timberParts);
  const roofGeo = mergeColoredGeometries(roofParts);
  const metalGeo = mergeColoredGeometries(metalParts);
  const lanternGlassGeo = mergeColoredGeometries(glassParts);

  for (const p of stoneParts) p.dispose();
  for (const p of timberParts) p.dispose();
  for (const p of roofParts) p.dispose();
  for (const p of metalParts) p.dispose();
  for (const p of glassParts) p.dispose();

  return { stoneGeo, timberGeo, roofGeo, metalGeo, panelGeo, lanternGlassGeo };
}

/**
 * 3. Monumental Grand World Portal Archway
 * Wide walk-through stepped dais + fluted twin pillars + 11 beveled voussoir arch blocks
 * + carved keystone crest + twin flanking crystal brazier sconces + clean UV-mapped arched doorway aperture.
 */
export function buildPortalArchGeometries(): PortalArchGeometries {
  const stoneParts: THREE.BufferGeometry[] = [];
  const darkParts: THREE.BufferGeometry[] = [];
  const metalParts: THREE.BufferGeometry[] = [];
  const runeParts: THREE.BufferGeometry[] = [];

  const innerHalfW = 1.34;
  const springY = 1.82; // where pillars curve into arch
  const archInnerR = innerHalfW; // 1.34 -> doorway apex at 1.82 + 1.34 = 3.16
  const archOuterR = 1.86;
  const archBaseY = 0.24;

  // Wide low stepped stone landing platform (walkable smooth silhouette, no harsh wall lip)
  const dais1 = new THREE.CylinderGeometry(2.58, 2.86, 0.14, 16);
  dais1.scale(1.0, 1.0, 0.68);
  dais1.translate(0, 0.07, 0);
  paintVerts(dais1, (_x, y, _z, _nx, ny) => {
    const s = 0.56 + smoothstep(0, 0.14, y) * 0.34 + Math.max(0, ny) * 0.12;
    return [s * 0.96, s * 0.98, s * 1.05];
  });
  darkParts.push(dais1);

  const dais2 = new THREE.CylinderGeometry(2.14, 2.34, 0.12, 16);
  dais2.scale(1.0, 1.0, 0.64);
  dais2.translate(0, 0.19, 0);
  paintVerts(dais2, (_x, y, _z, _nx, ny) => {
    const s = 0.66 + smoothstep(0.12, 0.25, y) * 0.3 + Math.max(0, ny) * 0.1;
    return [s * 0.98, s * 1.0, s * 1.05];
  });
  stoneParts.push(dais2);

  // Twin monumental tapered pillars with plinths, fluted shafts & stepped capitals
  for (const side of [-1, 1]) {
    const px = side * (innerHalfW + 0.32);

    // Pillar plinth
    darkParts.push(
      buildColoredBox(0.84, 0.34, 0.9, { x: px, y: archBaseY + 0.14, z: 0, aoBase: 0.5, aoTop: 0.9 }),
      buildColoredBox(0.7, 0.14, 0.76, { x: px, y: archBaseY + 0.37, z: 0, aoBase: 0.6, aoTop: 0.96 })
    );

    // Tapered core shaft
    stoneParts.push(
      buildColoredBox(0.56, 1.24, 0.62, { x: px, y: archBaseY + 1.04, z: 0, aoBase: 0.62, aoTop: 1.02 })
    );

    // Outer stepped buttress pilaster for strong silhouette from isometric 3/4 view
    darkParts.push(
      buildColoredBox(0.24, 1.38, 0.42, {
        x: px + side * 0.32,
        y: archBaseY + 0.94,
        z: 0,
        aoBase: 0.56,
        aoTop: 0.94,
      })
    );

    // Glowing vertical carved rune inlay strip on front face of pillar
    runeParts.push(
      buildColoredBox(0.11, 0.88, 0.04, { x: px, y: archBaseY + 1.04, z: 0.32 })
    );

    // Ornate metallic collar + stone overhanging capital
    metalParts.push(
      buildColoredBox(0.64, 0.07, 0.68, { x: px, y: springY - 0.16, z: 0, aoBase: 0.84, aoTop: 1.16 })
    );
    darkParts.push(
      buildColoredBox(0.78, 0.18, 0.82, { x: px, y: springY - 0.02, z: 0, aoBase: 0.68, aoTop: 1.04 })
    );

    // Flanking crystal brazier sconce sitting cleanly on the wide dais wing
    const sx = side * 2.28;
    const sz = 0.36;
    darkParts.push(
      buildColoredBox(0.42, 0.22, 0.42, { x: sx, y: 0.19, z: sz, aoBase: 0.52, aoTop: 0.92 }),
      buildColoredBox(0.28, 0.42, 0.28, { x: sx, y: 0.5, z: sz, aoBase: 0.62, aoTop: 0.98 })
    );
    metalParts.push(
      buildColoredBox(0.36, 0.08, 0.36, { x: sx, y: 0.74, z: sz, aoBase: 0.84, aoTop: 1.14 })
    );
    const sconceCrystal = new THREE.OctahedronGeometry(0.16, 0);
    sconceCrystal.scale(0.75, 1.45, 0.75);
    sconceCrystal.translate(sx, 1.02, sz);
    sconceCrystal.computeVertexNormals();
    paintVerts(sconceCrystal, () => [1, 1, 1]);
    runeParts.push(sconceCrystal);
  }

  // Curved Romanesque arch constructed from 11 distinct beveled voussoir masonry blocks
  const blockCount = 11;
  const midR = (archInnerR + archOuterR) * 0.5;
  const archThickness = archOuterR - archInnerR; // 0.52
  for (let i = 0; i < blockCount; i++) {
    const t = (i + 0.5) / blockCount;
    const theta = Math.PI * (1 - t); // left -> apex -> right
    const isKeystone = i === Math.floor(blockCount / 2);
    const bw = (Math.PI * midR) / blockCount * (isKeystone ? 1.14 : 0.96);
    const bh = archThickness * (isKeystone ? 1.38 : 1.0);
    const bd = isKeystone ? 0.82 : i % 2 === 0 ? 0.68 : 0.6;
    const bx = Math.cos(theta) * (midR + (isKeystone ? 0.08 : 0));
    const by = springY + Math.sin(theta) * (midR + (isKeystone ? 0.08 : 0));
    const block = buildColoredBox(bw, bh, bd, {
      x: bx,
      y: by,
      z: 0,
      rotZ: theta - Math.PI / 2,
      aoBase: isKeystone ? 0.72 : 0.64,
      aoTop: isKeystone ? 1.14 : 1.06,
      warmTop: 0.12,
    });
    if (isKeystone) {
      darkParts.push(block);
    } else if (i % 2 === 0) {
      stoneParts.push(block);
    } else {
      darkParts.push(block);
    }

    // Small golden trim stud on alternating arch blocks
    if (!isKeystone && i % 2 === 1) {
      metalParts.push(
        buildColoredBox(0.08, 0.08, 0.08, {
          x: Math.cos(theta) * midR,
          y: springY + Math.sin(theta) * midR,
          z: 0.34,
          rotZ: theta - Math.PI / 2,
        })
      );
    }
  }

  // Keystone emblem crystal on front crown
  const keyGem = new THREE.OctahedronGeometry(0.18, 0);
  keyGem.scale(0.8, 1.35, 0.65);
  keyGem.translate(0, springY + midR + 0.08, 0.44);
  keyGem.computeVertexNormals();
  paintVerts(keyGem, () => [1, 1, 1]);
  runeParts.push(keyGem);

  // Inner metallic arch liner ring framing the dimensional window
  const innerRim = new THREE.TorusGeometry(archInnerR + 0.02, 0.055, 8, 28, Math.PI);
  innerRim.translate(0, springY, 0.12);
  paintVerts(innerRim, () => [1.08, 0.96, 0.76]);
  metalParts.push(innerRim);

  // Arched walk-through aperture ShapeGeometry (rect lower doorway + semicircular upper arch)
  const doorShape = new THREE.Shape();
  const apW = innerHalfW - 0.02;
  const apBottom = archBaseY;
  doorShape.moveTo(-apW, apBottom);
  doorShape.lineTo(apW, apBottom);
  doorShape.lineTo(apW, springY);
  doorShape.absarc(0, springY, apW, 0, Math.PI, false);
  doorShape.lineTo(-apW, apBottom);

  const apertureGeo = new THREE.ShapeGeometry(doorShape, 28);
  const apPos = apertureGeo.getAttribute('position') as THREE.BufferAttribute;
  const apUvs = new Float32Array(apPos.count * 2);
  const totalW = apW * 2;
  const topY = springY + apW;
  const totalH = topY - apBottom;
  for (let i = 0; i < apPos.count; i++) {
    apUvs[i * 2] = (apPos.getX(i) + apW) / totalW;
    apUvs[i * 2 + 1] = (apPos.getY(i) - apBottom) / totalH;
  }
  apertureGeo.setAttribute('uv', new THREE.BufferAttribute(apUvs, 2));
  apertureGeo.computeVertexNormals();
  apertureGeo.computeBoundingSphere();

  const stoneGeo = mergeColoredGeometries(stoneParts);
  const darkStoneGeo = mergeColoredGeometries(darkParts);
  const metalGeo = mergeColoredGeometries(metalParts);
  const runeAccentGeo = mergeColoredGeometries(runeParts);

  for (const p of stoneParts) p.dispose();
  for (const p of darkParts) p.dispose();
  for (const p of metalParts) p.dispose();
  for (const p of runeParts) p.dispose();

  return {
    stoneGeo,
    darkStoneGeo,
    metalGeo,
    runeAccentGeo,
    apertureGeo,
    innerWidth: totalW,
    innerHeight: totalH,
    centerY: apBottom + totalH * 0.5,
    archBaseY,
  };
}
