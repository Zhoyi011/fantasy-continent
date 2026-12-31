import * as THREE from 'three';

/**
 * Pure procedural 3D geometry builders for HD-2D trees & stratified rock outcrops.
 * Goals:
 *  1. Rich multi-part stylized silhouettes (no single primitive spheres/sticks).
 *  2. Merged into minimal BufferGeometries to halve InstancedMesh & shadow-pass draw calls.
 *  3. Baked vertex AO + sunlit gradient + outward-biased normals for lush depth & soft shading.
 *  4. Strictly bottom-grounded (flush at y = 0) with finite attributes and CCW outward winding.
 */

export interface TreeGeometryPair {
  woodGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
}

function hash3(x: number, y: number, z: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.31) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

/**
 * Merges multiple BufferGeometries into a single non-indexed BufferGeometry containing
 * `position`, `normal`, and `color` (RGB floats). Safely handles both indexed and non-indexed inputs.
 */
export function mergeColoredGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexed = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    totalVerts += g.getAttribute('position').count;
    return g;
  });

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const norm = g.getAttribute('normal') as THREE.BufferAttribute;
    const col = g.getAttribute('color') as THREE.BufferAttribute | undefined;
    const count = pos.count;

    positions.set(pos.array as Float32Array, offset * 3);
    normals.set(norm.array as Float32Array, offset * 3);
    if (col) {
      colors.set(col.array as Float32Array, offset * 3);
    } else {
      for (let i = 0; i < count * 3; i++) {
        colors[offset * 3 + i] = 1;
      }
    }
    offset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

function paintVertexColor(
  geo: THREE.BufferGeometry,
  fn: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => [number, number, number]
): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const [r, g, b] = fn(
      pos.getX(i),
      pos.getY(i),
      pos.getZ(i),
      norm ? norm.getX(i) : 0,
      norm ? norm.getY(i) : 1,
      norm ? norm.getZ(i) : 0
    );
    col[i * 3] = r;
    col[i * 3 + 1] = g;
    col[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/**
 * Builds a stylized 2-part composite broadleaf tree:
 *  - `woodGeo`: 4 flared buttress roots + slightly curved tapered trunk + 3 visible upper boughs
 *  - `canopyGeo`: 7 overlapping sculpted foliage cushions with soft upward-biased normals & baked vertical/radial AO
 */
export function buildTreeGeometries(): TreeGeometryPair {
  const woodParts: THREE.BufferGeometry[] = [];

  // 1. Slightly curved tapered main trunk (7 radial sides, 4 height segments)
  const trunk = new THREE.CylinderGeometry(0.11, 0.25, 1.24, 7, 4);
  trunk.translate(0, 0.59, 0);
  const tPos = trunk.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    let x = tPos.getX(i);
    const y = tPos.getY(i);
    let z = tPos.getZ(i);
    const h = Math.max(0, Math.min(1, y / 1.24));
    // Natural gentle S-curve + stronger flare right at the ground collar
    const flare = 1 + Math.pow(1 - h, 3.2) * 0.42;
    x = x * flare + Math.sin(h * Math.PI * 0.9) * 0.055;
    z = z * flare + Math.cos(h * Math.PI * 0.7) * 0.03;
    tPos.setXYZ(i, x, y, z);
  }
  trunk.computeVertexNormals();
  paintVertexColor(trunk, (_x, y) => {
    const h = Math.max(0, Math.min(1, y / 1.24));
    // Dark damp root base -> warm mid bark -> deeper canopy-underneath shadow
    const baseAo = 0.56 + smoothstep(0.0, 0.32, h) * 0.44;
    const crownShadow = 1.0 - smoothstep(0.62, 1.0, h) * 0.34;
    const s = baseAo * crownShadow;
    return [s * 1.02, s * 0.96, s * 0.88];
  });
  woodParts.push(trunk);

  // 2. Four radiating flared buttress roots seated flush at ground (y = -0.02 .. 0.36)
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + (i % 2 === 0 ? 0.22 : -0.18);
    const rootLen = 0.42 + (i % 2) * 0.08;
    const root = new THREE.CylinderGeometry(0.055, 0.125, rootLen, 5, 1);
    root.rotateZ(Math.PI * 0.36);
    root.translate(rootLen * 0.42, 0.11, 0);
    root.rotateY(ang);
    // Flatten underside softly to stay flush with terrain
    const rPos = root.getAttribute('position') as THREE.BufferAttribute;
    for (let v = 0; v < rPos.count; v++) {
      if (rPos.getY(v) < -0.02) rPos.setY(v, -0.02);
    }
    root.computeVertexNormals();
    paintVertexColor(root, (x, y, z) => {
      const dist = Math.hypot(x, z);
      const s = 0.52 + smoothstep(0.0, 0.28, y) * 0.34 - Math.min(0.12, dist * 0.16);
      return [s * 0.98, s * 0.94, s * 0.86];
    });
    woodParts.push(root);
  }

  // 3. Three primary upper branches fanning outward under the canopy skirt
  const branches = [
    { ang: 0.45, tilt: 0.68, len: 0.62, y: 0.86, rTop: 0.042, rBot: 0.088 },
    { ang: 2.52, tilt: 0.72, len: 0.58, y: 0.82, rTop: 0.04, rBot: 0.082 },
    { ang: 4.62, tilt: 0.62, len: 0.54, y: 0.94, rTop: 0.038, rBot: 0.078 },
  ];
  for (const br of branches) {
    const geo = new THREE.CylinderGeometry(br.rTop, br.rBot, br.len, 5, 1);
    geo.translate(0, br.len * 0.5, 0);
    geo.rotateZ(-br.tilt);
    geo.rotateY(br.ang);
    geo.translate(0.02, br.y, 0.01);
    geo.computeVertexNormals();
    paintVertexColor(geo, (_x, y) => {
      const shade = 0.64 - smoothstep(0.88, 1.38, y) * 0.14;
      return [shade * 0.98, shade * 0.94, shade * 0.88];
    });
    woodParts.push(geo);
  }

  const woodGeo = mergeColoredGeometries(woodParts);
  for (const p of woodParts) p.dispose();

  // 4. Sculpted multi-tiered canopy: 7 overlapping organic foliage cushions
  const puffs = [
    // Primary core dome (detail 1 -> soft rounded stylized crown)
    { x: 0.0, y: 1.54, z: 0.0, sx: 0.92, sy: 0.62, sz: 0.88, detail: 1, seed: 11 },
    // Mid billowing shoulder puffs (detail 1)
    { x: -0.52, y: 1.34, z: 0.24, sx: 0.64, sy: 0.46, sz: 0.6, detail: 1, seed: 23 },
    { x: 0.5, y: 1.38, z: -0.22, sx: 0.62, sy: 0.48, sz: 0.62, detail: 1, seed: 37 },
    // Upper sunlit crown cap (detail 1)
    { x: 0.08, y: 1.98, z: -0.06, sx: 0.66, sy: 0.48, sz: 0.64, detail: 1, seed: 53 },
    // Lower skirt accent tufts & asymmetry (detail 0 -> sharp silhouette breakup, low tri cost)
    { x: 0.34, y: 1.24, z: 0.44, sx: 0.48, sy: 0.36, sz: 0.46, detail: 0, seed: 67 },
    { x: -0.32, y: 1.58, z: -0.44, sx: 0.5, sy: 0.4, sz: 0.48, detail: 0, seed: 79 },
    { x: -0.14, y: 2.26, z: 0.06, sx: 0.38, sy: 0.28, sz: 0.36, detail: 0, seed: 97 },
  ];

  const canopyParts: THREE.BufferGeometry[] = [];
  for (const pf of puffs) {
    const g = new THREE.IcosahedronGeometry(1.0, pf.detail);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const norm = new Float32Array(pos.count * 3);
    const col = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const ly = pos.getY(i);
      const lz = pos.getZ(i);

      // Deterministic bumpy lobe displacement for leafy cushion silhouette (not a smooth sphere!)
      const n = hash3(
        Math.round(lx * 100) / 100,
        Math.round(ly * 100) / 100,
        Math.round(lz * 100) / 100,
        pf.seed
      );
      const lobe = 0.88 + n * 0.22 + 0.08 * Math.sin(lx * 3.8 + pf.seed) * Math.cos(lz * 3.6 - pf.seed);
      // Slightly flatten underside of each puff so tiers layer cleanly like illustrated fantasy foliage
      const bottomFlatten = ly < 0 ? 0.82 : 1.04;

      const wx = lx * pf.sx * lobe + pf.x;
      const wy = ly * pf.sy * lobe * bottomFlatten + pf.y;
      const wz = lz * pf.sz * lobe + pf.z;
      pos.setXYZ(i, wx, wy, wz);

      // Stylized upward-biased crown normal (gives lush painterly sunlight wrap instead of harsh facet seams)
      const cx = wx;
      const cy = wy - 1.56;
      const cz = wz;
      const nx = lx * 0.48 + cx * 0.24;
      const ny = ly * 0.52 + cy * 0.26 + 0.52;
      const nz = lz * 0.48 + cz * 0.24;
      const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
      norm[i * 3] = nx * inv;
      norm[i * 3 + 1] = ny * inv;
      norm[i * 3 + 2] = nz * inv;

      // Baked self-shadow AO + sunlit golden-green crest gradient
      const hNorm = smoothstep(0.95, 2.42, wy);
      const localUnder = smoothstep(-0.75, 0.72, ly);
      const radialOut = smoothstep(0.18, 1.05, Math.hypot(wx, wz));
      const ao = 0.48 + hNorm * 0.44 + localUnder * 0.22 + radialOut * 0.08;
      // Warm sunlit tips, cool shaded underside
      const r = ao * (0.9 + hNorm * 0.22);
      const gr = ao * (0.96 + hNorm * 0.14);
      const b = ao * (1.04 - hNorm * 0.16);
      col[i * 3] = Math.min(1.25, r);
      col[i * 3 + 1] = Math.min(1.28, gr);
      col[i * 3 + 2] = Math.min(1.18, b);
    }

    g.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    canopyParts.push(g);
  }

  const canopyGeo = mergeColoredGeometries(canopyParts);
  for (const p of canopyParts) p.dispose();

  return { woodGeo, canopyGeo };
}

/**
 * Builds a single merged composite stratified rock outcrop with crisp hard-faceted normals:
 *  - Main cleaved flat-top crag boulder
 *  - Tall leaning secondary ridge spire
 *  - Opposite grounded shoulder slab
 *  - Two small angular scree buttress stones
 * Every piece sits flush/slightly seated at y = 0 with baked crevice AO & sunlit ridge contrast.
 */
export function buildRockClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const buildFacetedRock = (opts: {
    r: number;
    sx: number;
    sy: number;
    sz: number;
    ox: number;
    oz: number;
    rotY: number;
    tiltZ: number;
    seed: number;
    flatTop: number;
    detail: number;
  }): THREE.BufferGeometry => {
    const base = new THREE.IcosahedronGeometry(opts.r, opts.detail);
    const nonIdx = base.index ? base.toNonIndexed() : base;
    if (base.index) base.dispose();

    const pos = nonIdx.getAttribute('position') as THREE.BufferAttribute;
    const tmp = new THREE.Vector3();
    const rotQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, opts.rotY, opts.tiltZ));
    let minY = Number.POSITIVE_INFINITY;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      // Quantize coordinate slightly so shared triangle corners stay welded during displacement (no cracks!)
      const qx = Math.round(x * 1000) / 1000;
      const qy = Math.round(y * 1000) / 1000;
      const qz = Math.round(z * 1000) / 1000;
      const n = hash3(qx, qy, qz, opts.seed);
      // Cleaved rock strata shelves
      const strata = Math.sin(qy * 7.5 + opts.seed * 0.7) * 0.08;
      const disp = 0.8 + n * 0.28 + strata;

      x *= opts.sx * disp;
      y *= opts.sy * disp;
      z *= opts.sz * disp;

      // Cleave flat-ish stepped top plateau so moss & sunlight read sharply
      const topLimit = opts.r * opts.sy * opts.flatTop;
      if (y > topLimit) {
        y = topLimit + (y - topLimit) * 0.26;
      }

      tmp.set(x, y, z).applyQuaternion(rotQ);
      pos.setXYZ(i, tmp.x, tmp.y, tmp.z);
      if (tmp.y < minY) minY = tmp.y;
    }

    // Ground flush (seat 0.04m into ground so steep slopes never show air gaps under rocks)
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + opts.ox;
      let y = pos.getY(i) - minY - 0.04;
      const z = pos.getZ(i) + opts.oz;
      if (y < -0.05) y = -0.05;
      pos.setXYZ(i, x, y, z);
    }

    // Hard flat-faceted normals -> crisp stylized stone planes catching sun & moon light
    nonIdx.computeVertexNormals();

    paintVertexColor(nonIdx, (_x, y, _z, _nx, ny) => {
      const baseAo = 0.52 + smoothstep(0.0, 0.34, y) * 0.42;
      const topHighlight = smoothstep(0.32, 0.92, ny) * 0.2;
      const steepShade = (1.0 - Math.abs(ny)) * 0.06;
      const s = Math.max(0.42, Math.min(1.22, baseAo + topHighlight - steepShade));
      // Slight cool mineral tint in shadow crevices, crisp warm highlight on top facets
      return [s * (0.94 + topHighlight * 0.4), s * 0.98, s * (1.05 - topHighlight * 0.3)];
    });

    return nonIdx;
  };

  // 1. Primary flat-topped stratified boulder
  parts.push(
    buildFacetedRock({
      r: 0.56,
      sx: 1.24,
      sy: 0.88,
      sz: 1.02,
      ox: -0.06,
      oz: 0.0,
      rotY: 0.3,
      tiltZ: 0.06,
      seed: 13,
      flatTop: 0.72,
      detail: 1,
    })
  );
  // 2. Tall leaning angular ridge spire wedged against right-rear flank
  parts.push(
    buildFacetedRock({
      r: 0.44,
      sx: 0.84,
      sy: 1.56,
      sz: 0.84,
      ox: 0.38,
      oz: -0.14,
      rotY: 1.1,
      tiltZ: -0.22,
      seed: 29,
      flatTop: 0.9,
      detail: 0,
    })
  );
  // 3. Broad front-left shoulder ledge stone
  parts.push(
    buildFacetedRock({
      r: 0.34,
      sx: 1.15,
      sy: 0.62,
      sz: 0.92,
      ox: -0.44,
      oz: 0.24,
      rotY: -0.65,
      tiltZ: 0.14,
      seed: 47,
      flatTop: 0.68,
      detail: 0,
    })
  );
  // 4. Two small grounded scree stones for authentic natural clustering
  parts.push(
    buildFacetedRock({
      r: 0.19,
      sx: 1.12,
      sy: 0.68,
      sz: 0.92,
      ox: 0.26,
      oz: 0.42,
      rotY: 2.1,
      tiltZ: 0.08,
      seed: 61,
      flatTop: 0.76,
      detail: 0,
    })
  );
  parts.push(
    buildFacetedRock({
      r: 0.16,
      sx: 1.0,
      sy: 0.72,
      sz: 1.1,
      ox: -0.12,
      oz: -0.46,
      rotY: 0.8,
      tiltZ: -0.1,
      seed: 83,
      flatTop: 0.78,
      detail: 0,
    })
  );

  const merged = mergeColoredGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}
