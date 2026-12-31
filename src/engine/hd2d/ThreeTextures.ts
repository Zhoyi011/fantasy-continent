import * as THREE from 'three';
import {
  clamp,
  fbm,
  hash2,
  TAU,
  T_DIRT,
  T_GRASS,
  T_ROCK,
  T_SAND,
  T_TREE,
  T_WATER,
  type TileSpriteAtlas,
  type WorldData,
} from '../world';
import type { WorldId } from '../../game/types';
import { sampleMeadowGrassHsl } from './grassScatter';

export const CHUNK_TILES = 16;
export const CHUNK_TILE_PX = 32; // Default 512x512 chunk (4x faster bake & memory vs 1024x1024)

export class ProceduralTextureBank {
  public readonly terrainNormalMap: THREE.CanvasTexture;
  public readonly terrainRoughnessMap: THREE.CanvasTexture;
  public readonly waterNormalMap: THREE.CanvasTexture;
  public readonly softCircleTex: THREE.CanvasTexture;
  public readonly lightPoolTex: THREE.CanvasTexture;
  public readonly sunbeamTex: THREE.CanvasTexture;
  public readonly petalTex: THREE.CanvasTexture;
  public readonly ringTex: THREE.CanvasTexture;
  public readonly magicCircleTex: THREE.CanvasTexture;
  public readonly slashRibbonTex: THREE.CanvasTexture;
  public readonly lightningTex: THREE.CanvasTexture;
  public readonly flareTex: THREE.CanvasTexture;

  constructor(opts?: { terrainNormalSize?: 256 | 512 }) {
    const normSize = opts?.terrainNormalSize ?? 256;
    this.terrainNormalMap = createTerrainDetailNormalMap(normSize);
    this.terrainRoughnessMap = createTerrainRoughnessMap(normSize);
    this.waterNormalMap = createWaterNormalMap(256);
    this.softCircleTex = createSoftCircleTexture(64);
    this.lightPoolTex = createLightPoolTexture(128);
    this.sunbeamTex = createSunbeamTexture(128, 256);
    this.petalTex = createPetalTexture(64);
    this.ringTex = createRingTexture(128);
    this.magicCircleTex = createMagicCircleTexture(256);
    this.slashRibbonTex = createSlashRibbonTexture(128);
    this.lightningTex = createLightningTexture(128, 256);
    this.flareTex = createFlareTexture(128);
  }

  public dispose(): void {
    this.terrainNormalMap.dispose();
    this.terrainRoughnessMap.dispose();
    this.waterNormalMap.dispose();
    this.softCircleTex.dispose();
    this.lightPoolTex.dispose();
    this.sunbeamTex.dispose();
    this.petalTex.dispose();
    this.ringTex.dispose();
    this.magicCircleTex.dispose();
    this.slashRibbonTex.dispose();
    this.lightningTex.dispose();
    this.flareTex.dispose();
  }
}

function createTerrainDetailNormalMap(size: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  // Multi-octave tileable organic heightfield for crisp grazing light micro-relief
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = (y / size) * TAU;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * TAU;
      const macro =
        Math.sin(u * 4 + Math.cos(v * 3)) * 0.34 +
        Math.cos(v * 5 - Math.sin(u * 4)) * 0.32;
      const mid =
        Math.sin(u * 12 - v * 9) * 0.16 +
        Math.cos(u * 15 + v * 14) * 0.14;
      const micro = (hash2(x & 127, y & 127, 913) - 0.5) * 0.22;
      h[y * size + x] = macro * 0.62 + mid * 0.26 + micro;
    }
  }

  const strength = 1.35;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (h[y * size + xp] - h[y * size + xm]) * strength;
      const dy = (h[yp * size + x] - h[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.needsUpdate = true;
  return tex;
}

function createTerrainRoughnessMap(size: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const v = (y / size) * TAU;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * TAU;
      const wave = 0.5 + 0.5 * Math.sin(u * 6 + Math.cos(v * 5));
      const n = hash2(x & 127, y & 127, 409);
      const val = Math.round(162 + wave * 34 + n * 44);
      const idx = (y * size + x) * 4;
      d[idx] = val;
      d[idx + 1] = val;
      d[idx + 2] = val;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.needsUpdate = true;
  return tex;
}

function createWaterNormalMap(size: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = (y / size) * TAU;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * TAU;
      h[y * size + x] =
        Math.sin(u * 3 + v * 2) * 0.38 +
        Math.cos(u * 5 - v * 4) * 0.26 +
        Math.sin(u * 8 + v * 6) * 0.16 +
        Math.cos(u * 13 - v * 11) * 0.09 +
        Math.sin(u * 2 - v * 7) * 0.12;
    }
  }

  const strength = 3.1;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (h[y * size + xp] - h[y * size + xm]) * strength;
      const dy = (h[yp * size + x] - h[ym * size + x]) * strength;
      const inv = 1 / Math.hypot(-dx, -dy, 1);
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((1 * inv * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

function createSoftCircleTexture(size: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 1, half, half, half - 1);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Smooth Gaussian / inverse-square falloff light pool texture with zero visible outer edge
 * so ground torchlight and altar glow spill organically across cobblestones.
 */
function createLightPoolTexture(size: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    const dy = (y - half) / half;
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const r = Math.hypot(dx, dy);
      const edgeFade = clamp(1 - r, 0, 1);
      const falloff = Math.exp(-r * r * 3.6) * edgeFade * edgeFade;
      const a = Math.round(clamp(falloff, 0, 1) * 255);
      const idx = (y * size + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSunbeamTexture(w: number, h: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    const ny = y / (h - 1);
    const vFade = Math.sin(ny * Math.PI) * (1 - ny * 0.48);
    const halfWidth = 0.14 + ny * 0.34;
    for (let x = 0; x < w; x++) {
      const nx = Math.abs(x / (w - 1) - 0.5) / halfWidth;
      const lat = nx < 1 ? Math.pow(Math.cos(nx * Math.PI * 0.5), 1.8) : 0;
      const a = Math.round(clamp(vFade * lat, 0, 1) * 255);
      const idx = (y * w + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 250;
      d[idx + 2] = 236;
      d[idx + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPetalTexture(size: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;
  ctx.translate(half, half);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -half * 0.72);
  ctx.bezierCurveTo(half * 0.58, -half * 0.3, half * 0.44, half * 0.55, 0, half * 0.72);
  ctx.bezierCurveTo(-half * 0.44, half * 0.55, -half * 0.58, -half * 0.3, 0, -half * 0.72);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRingTexture(size: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, half * 0.56, half, half, half * 0.96);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  grad.addColorStop(0.76, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.76, 0, TAU);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createMagicCircleTexture(size: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const h = size / 2;
  ctx.translate(h, h);

  // Soft outer aura
  const aura = ctx.createRadialGradient(0, 0, h * 0.3, 0, 0, h * 0.96);
  aura.addColorStop(0, 'rgba(255,255,255,0.04)');
  aura.addColorStop(0.7, 'rgba(255,255,255,0.22)');
  aura.addColorStop(0.88, 'rgba(255,255,255,0.45)');
  aura.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, h * 0.96, 0, TAU);
  ctx.fill();

  // Concentric rune rings
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 0, h * 0.88, 0, TAU);
  ctx.stroke();

  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, h * 0.76, 0, TAU);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, h * 0.62, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  // 8-pointed overlapping rune squares (sacred star polygon)
  ctx.strokeStyle = 'rgba(255,255,255,0.78)';
  ctx.lineWidth = 2.0;
  for (let rot = 0; rot < 2; rot++) {
    ctx.save();
    ctx.rotate((rot * Math.PI) / 4);
    const s = h * 0.54;
    ctx.strokeRect(-s, -s, s * 2, s * 2);
    ctx.restore();
  }

  // Radial rune ticks & cardinal diamonds
  for (let i = 0; i < 16; i++) {
    const a = (i * TAU) / 16;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    if (i % 2 === 0) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ca * h * 0.82, sa * h * 0.82, i % 4 === 0 ? 4.5 : 2.6, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.82)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ca * h * 0.71, sa * h * 0.71);
    ctx.lineTo(ca * h * 0.77, sa * h * 0.77);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSlashRibbonTexture(size: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const h = size / 2;

  // Build sleek needle-tapered crescent blade oriented right (+X)
  ctx.save();
  ctx.translate(h, h);

  // Outer wispy energy aura
  const auraGrad = ctx.createRadialGradient(-h * 0.05, 0, h * 0.45, 0, 0, h * 0.96);
  auraGrad.addColorStop(0, 'rgba(255,255,255,0)');
  auraGrad.addColorStop(0.55, 'rgba(255,255,255,0.14)');
  auraGrad.addColorStop(0.82, 'rgba(255,255,255,0.55)');
  auraGrad.addColorStop(0.92, 'rgba(255,255,255,0.22)');
  auraGrad.addColorStop(1, 'rgba(255,255,255,0)');

  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.moveTo(0, -h * 0.94);
  ctx.quadraticCurveTo(h * 1.18, -h * 0.48, h * 0.94, 0);
  ctx.quadraticCurveTo(h * 1.18, h * 0.48, 0, h * 0.94);
  ctx.quadraticCurveTo(h * 0.56, h * 0.34, h * 0.48, 0);
  ctx.quadraticCurveTo(h * 0.56, -h * 0.34, 0, -h * 0.94);
  ctx.closePath();
  ctx.fill();

  // Sharp core blade ribbon
  const coreGrad = ctx.createRadialGradient(h * 0.14, 0, h * 0.38, h * 0.06, 0, h * 0.9);
  coreGrad.addColorStop(0, 'rgba(255,255,255,0)');
  coreGrad.addColorStop(0.45, 'rgba(255,255,255,0.12)');
  coreGrad.addColorStop(0.76, 'rgba(255,255,255,0.88)');
  coreGrad.addColorStop(0.92, 'rgba(255,255,255,1)');
  coreGrad.addColorStop(1, 'rgba(255,255,255,0)');

  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.moveTo(h * 0.06, -h * 0.9);
  ctx.quadraticCurveTo(h * 1.12, -h * 0.44, h * 0.9, 0);
  ctx.quadraticCurveTo(h * 1.12, h * 0.44, h * 0.06, h * 0.9);
  ctx.quadraticCurveTo(h * 0.72, h * 0.32, h * 0.68, 0);
  ctx.quadraticCurveTo(h * 0.72, -h * 0.32, h * 0.06, -h * 0.9);
  ctx.closePath();
  ctx.fill();

  // Razor leading edge streak
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = Math.max(2, size * 0.028);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(h * 0.18, -h * 0.8);
  ctx.quadraticCurveTo(h * 1.04, -h * 0.38, h * 0.86, 0);
  ctx.quadraticCurveTo(h * 1.04, h * 0.38, h * 0.18, h * 0.8);
  ctx.stroke();

  // Trailing energy streak filament
  ctx.strokeStyle = 'rgba(255,255,255,0.38)';
  ctx.lineWidth = Math.max(1.2, size * 0.015);
  ctx.beginPath();
  ctx.moveTo(h * 0.1, -h * 0.66);
  ctx.quadraticCurveTo(h * 0.66, -h * 0.28, h * 0.52, 0);
  ctx.quadraticCurveTo(h * 0.66, h * 0.28, h * 0.1, h * 0.66);
  ctx.stroke();

  ctx.restore();

  // Softly taper longitudinal alpha so neither end ever looks hard-clipped
  ctx.globalCompositeOperation = 'destination-in';
  const maskGrad = ctx.createRadialGradient(h * 0.88, h, h * 0.15, h * 0.82, h, h * 0.96);
  maskGrad.addColorStop(0, 'rgba(255,255,255,1)');
  maskGrad.addColorStop(0.75, 'rgba(255,255,255,0.9)');
  maskGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = maskGrad;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createLightningTexture(w: number, h: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const pts: [number, number][] = [];
  const segs = 14;
  for (let i = 0; i <= segs; i++) {
    const ny = i / segs;
    const jitter = i === 0 || i === segs ? 0 : (hash2(i, 7, 303) - 0.5) * w * 0.34;
    pts.push([w * 0.5 + jitter, ny * h]);
  }

  // Outer electric plasma glow
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.34)';
  ctx.lineWidth = 18;
  ctx.beginPath();
  pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
  ctx.stroke();

  // Mid arc
  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  ctx.lineWidth = 7.5;
  ctx.stroke();

  // Razor-sharp core bolt
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Forked side arcs
  ctx.lineWidth = 2.0;
  for (let i = 3; i < segs - 2; i += 3) {
    const [bx, by] = pts[i];
    const dir = i % 2 === 0 ? 1 : -1;
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + dir * w * 0.18, by + h * 0.08);
    ctx.lineTo(bx + dir * w * 0.28, by + h * 0.16);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createFlareTexture(size: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const h = size / 2;

  const rad = ctx.createRadialGradient(h, h, 1, h, h, h * 0.72);
  rad.addColorStop(0, 'rgba(255,255,255,1)');
  rad.addColorStop(0.32, 'rgba(255,255,255,0.55)');
  rad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  for (const ang of [0, Math.PI * 0.5]) {
    ctx.save();
    ctx.translate(h, h);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(-h * 0.92, 0);
    ctx.quadraticCurveTo(0, -h * 0.1, h * 0.92, 0);
    ctx.quadraticCurveTo(0, h * 0.1, -h * 0.92, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Bakes a 16x16 terrain tile chunk canvas at 2x texel density (1024x1024) with continuous world-space fbm
 * tonal variation, multi-neighbor curved organic tile transitions, town ashlar cobblestones,
 * automatic wooden bridge planks over water crossings, and soft explored fog-of-war shading.
 */
export function bakeTerrainChunkCanvas(
  canvas: HTMLCanvasElement,
  world: WorldData,
  _atlas: TileSpriteAtlas,
  cxIdx: number,
  cyIdx: number,
  fogBitmap: Uint8Array | null,
  tilePx: number = CHUNK_TILE_PX
): { hasWater: boolean } {
  const S = 64; // internal drawing coordinates stay normalized at 64px/tile
  const outTilePx = Math.max(16, Math.round(tilePx));
  const sizePx = CHUNK_TILES * outTilePx;
  const scale = outTilePx / S;
  if (canvas.width !== sizePx || canvas.height !== sizePx) {
    canvas.width = sizePx;
    canvas.height = sizePx;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.save();
  ctx.scale(scale, scale);
  const logicalSize = CHUNK_TILES * S;
  const baseTx = cxIdx * CHUNK_TILES;
  const baseTy = cyIdx * CHUNK_TILES;
  const isW2 = world.worldId === 'world2';
  const isCity = world.worldId === 'grand_city';
  const isDungeon = world.worldId === 'dungeon';
  const seed = world.seed;

  let hasWater = false;
  ctx.fillStyle = isW2 ? '#1c0f16' : isDungeon ? '#0f1320' : '#182b1e';
  ctx.fillRect(0, 0, logicalSize, logicalSize);

  const sampleTile = (tx: number, ty: number, fallback: number): number => {
    if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) return fallback;
    return world.tiles[ty][tx];
  };

  // Pass 1: Continuous world-space macro base layer + detailed 2x surface craft
  for (let ly = 0; ly < CHUNK_TILES; ly++) {
    const ty = baseTy + ly;
    if (ty < 0 || ty >= world.height) continue;
    const py = ly * S;

    for (let lx = 0; lx < CHUNK_TILES; lx++) {
      const tx = baseTx + lx;
      if (tx < 0 || tx >= world.width) continue;
      const t = world.tiles[ty][tx];
      const px = lx * S;

      // World-space continuous fbm breaks up per-tile monotony across large meadows & plazas
      const macro = fbm(tx * 0.14, ty * 0.14, seed + 19);
      const micro = fbm(tx * 0.42, ty * 0.42, seed + 83);
      const h0 = hash2(tx, ty, 311);
      const h1 = hash2(tx, ty, 523);

      const nUp = sampleTile(tx, ty - 1, t);
      const nDn = sampleTile(tx, ty + 1, t);
      const nLf = sampleTile(tx - 1, ty, t);
      const nRt = sampleTile(tx + 1, ty, t);

      if (t === T_WATER) {
        hasWater = true;
        // Depth-varied riverbed beneath translucent animated water plane (shallower sandy shelf near banks)
        const nearLand = nUp !== T_WATER || nDn !== T_WATER || nLf !== T_WATER || nRt !== T_WATER;
        const depth = clamp((nearLand ? 0.18 : 0.55) + macro * 0.45, 0, 1);
        ctx.fillStyle = isW2
          ? `hsl(${16 + depth * 8}, 68%, ${nearLand ? 24 : 12 + depth * 6}%)`
          : isDungeon
          ? `hsl(${256 + depth * 12}, 44%, ${nearLand ? 22 : 12 + depth * 6}%)`
          : `hsl(${196 + depth * 10}, ${nearLand ? 46 : 58}%, ${nearLand ? 28 : 12 + depth * 8}%)`;
        ctx.fillRect(px, py, S, S);
        // Subtle sunlit sandy shelf strip adjacent to land banks
        if (nearLand) {
          ctx.fillStyle = isW2 ? 'rgba(251, 146, 60, 0.22)' : isDungeon ? 'rgba(129, 140, 248, 0.18)' : 'rgba(194, 178, 138, 0.24)';
          if (nUp !== T_WATER) ctx.fillRect(px, py, S, S * 0.24);
          if (nDn !== T_WATER) ctx.fillRect(px, py + S * 0.76, S, S * 0.24);
          if (nLf !== T_WATER) ctx.fillRect(px, py, S * 0.24, S);
          if (nRt !== T_WATER) ctx.fillRect(px + S * 0.76, py, S * 0.24, S);
        }
        // Submerged smooth river cobbles & caustic flecks
        const cobbleCount = nearLand ? 3 : 2;
        for (let k = 0; k < cobbleCount; k++) {
          const cx0 = px + 10 + hash2(tx, ty, 617 + k * 29) * (S - 20);
          const cy0 = py + 10 + hash2(tx, ty, 691 + k * 31) * (S - 20);
          ctx.fillStyle = isW2
            ? `rgba(249, 115, 22, ${nearLand ? 0.24 : 0.16})`
            : isDungeon
            ? `rgba(139, 92, 246, ${nearLand ? 0.22 : 0.14})`
            : nearLand
            ? 'rgba(125, 211, 252, 0.2)'
            : 'rgba(56, 189, 248, 0.14)';
          ctx.beginPath();
          ctx.ellipse(cx0, cy0, 6 + h0 * 6, 3.8 + h1 * 4, (h0 + k) * Math.PI, 0, TAU);
          ctx.fill();
        }
        continue;
      }

      if (t === T_GRASS || t === T_TREE) {
        if (isDungeon) {
          // Carved obsidian dungeon floor flagstones
          const lum = 12 + macro * 5 + (h0 - 0.5) * 2.5;
          ctx.fillStyle = `hsl(${234 + macro * 8}, 22%, ${lum.toFixed(1)}%)`;
          ctx.fillRect(px, py, S, S);
          ctx.strokeStyle = 'rgba(8, 12, 24, 0.62)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px, py + S * 0.5);
          ctx.lineTo(px + S, py + S * 0.5);
          ctx.moveTo(px + S * 0.5, py);
          ctx.lineTo(px + S * 0.5, py + S * 0.5);
          ctx.moveTo(px + S * 0.25, py + S * 0.5);
          ctx.lineTo(px + S * 0.25, py + S);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(129, 140, 248, 0.15)';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(px + 2, py + 2, S * 0.5 - 4, S * 0.5 - 4);
          if (h1 > 0.72) {
            ctx.fillStyle = 'rgba(167, 139, 250, 0.28)';
            ctx.beginPath();
            ctx.arc(px + S * 0.72, py + S * 0.74, 3.2, 0, TAU);
            ctx.fill();
          }
        } else {
          // Seamless continuous meadow base using 4x4 sub-tile world-space fbm (eliminates square grid seams)
          const sub = 4;
          const cell = S / sub;
          for (let sy = 0; sy < sub; sy++) {
            const wy = ty + (sy + 0.5) / sub;
            for (let sx = 0; sx < sub; sx++) {
              const wx = tx + (sx + 0.5) / sub;
              const sMacro = fbm(wx * 0.14, wy * 0.14, seed + 19);
              const sMicro = fbm(wx * 0.42, wy * 0.42, seed + 83);
              const hsl = sampleMeadowGrassHsl(world.worldId, sMacro, sMicro);
              ctx.fillStyle = `hsl(${hsl.h.toFixed(1)}, ${hsl.s.toFixed(1)}%, ${hsl.l.toFixed(1)}%)`;
              ctx.fillRect(px + sx * cell - 0.5, py + sy * cell - 0.5, cell + 1, cell + 1);
            }
          }

          const baseHsl = sampleMeadowGrassHsl(world.worldId, macro, micro);
          const hue = baseHsl.h;
          const sat = baseHsl.s;
          const lum = baseHsl.l;

          // Layered soft sunlit dapple + cool moss/clover hollow patches
          ctx.fillStyle = isW2
            ? `hsla(${10 + macro * 14}, 38%, 11%, 0.3)`
            : `hsla(${hue + 9}, ${clamp(sat + 12, 0, 100)}%, ${clamp(lum - 6, 8, 60)}%, 0.28)`;
          ctx.beginPath();
          ctx.ellipse(
            px + 14 + h0 * 36,
            py + 14 + h1 * 36,
            18 + micro * 11,
            13 + macro * 8,
            h0 * Math.PI,
            0,
            TAU
          );
          ctx.fill();

          if (!isW2) {
            // Warm sunlit meadow highlight patch
            ctx.fillStyle = `hsla(${hue - 8}, ${clamp(sat + 14, 0, 100)}%, ${clamp(lum + 10, 12, 70)}%, 0.22)`;
            ctx.beginPath();
            ctx.ellipse(
              px + 12 + h1 * 40,
              py + 12 + h0 * 40,
              15 + macro * 9,
              11 + micro * 7,
              h1 * Math.PI,
              0,
              TAU
            );
            ctx.fill();
          }

          // Subtle soft clover clusters (3-leaf silhouettes) for grounded botanical storytelling
          if (!isW2 && h1 > 0.32) {
            const cCount = isCity ? 2 : 3;
            for (let cl = 0; cl < cCount; cl++) {
              const cx = px + 10 + hash2(tx, ty, 613 + cl * 17) * (S - 20);
              const cy = py + 10 + hash2(tx, ty, 647 + cl * 23) * (S - 20);
              const ca = hash2(tx, ty, 677 + cl * 11) * TAU;
              ctx.fillStyle = `hsla(${hue + 14}, ${clamp(sat + 16, 0, 100)}%, ${clamp(lum + 7, 12, 65)}%, 0.42)`;
              for (let lf = 0; lf < 3; lf++) {
                const a = ca + (lf * TAU) / 3;
                ctx.beginPath();
                ctx.arc(cx + Math.cos(a) * 2.5, cy + Math.sin(a) * 2.5, 2.0, 0, TAU);
                ctx.fill();
              }
            }
          }

          // Soft grounded meadow tufts (kept subtle so 3D instanced grass blades & flowers pop cleanly)
          const tuftCount = isW2 ? 3 : t === T_TREE ? 5 : 4;
          ctx.lineCap = 'round';
          for (let k = 0; k < tuftCount; k++) {
            const gx = px + 8 + hash2(tx, ty, 701 + k * 13) * (S - 16);
            const gy = py + 11 + hash2(tx, ty, 809 + k * 17) * (S - 16);
            const sc = 0.72 + hash2(tx, ty, 853 + k * 7) * 0.42;
            const lean = (hash2(tx, ty, 881 + k * 11) - 0.5) * 2.6;

            // Soft root ambient occlusion dab
            ctx.fillStyle = isW2 ? 'rgba(18, 6, 8, 0.18)' : 'rgba(18, 42, 22, 0.18)';
            ctx.beginPath();
            ctx.ellipse(gx, gy + 2.4, 4.8 * sc, 2.0 * sc, 0, 0, TAU);
            ctx.fill();

            // Subtle tonal blade strokes
            ctx.strokeStyle = isW2
              ? `hsla(${16 + h0 * 18}, 68%, ${36 + micro * 12}%, 0.36)`
              : `hsla(${hue - 3 + (k % 3) * 4}, ${clamp(sat + 14, 0, 100)}%, ${clamp(lum + 8 + (k & 1) * 4, 15, 62)}%, 0.38)`;
            ctx.lineWidth = 1.45 * sc;
            ctx.beginPath();
            ctx.moveTo(gx - 0.5, gy + 2.2);
            ctx.quadraticCurveTo(gx - 3.0 * sc + lean, gy - 3.0 * sc, gx - 4.6 * sc + lean, gy - 5.6 * sc);
            ctx.moveTo(gx, gy + 2.2);
            ctx.quadraticCurveTo(gx + lean * 0.5, gy - 4.0 * sc, gx + 0.6 * sc + lean, gy - 6.8 * sc);
            ctx.moveTo(gx + 0.6, gy + 2.2);
            ctx.quadraticCurveTo(gx + 3.0 * sc + lean, gy - 3.2 * sc, gx + 4.4 * sc + lean, gy - 5.4 * sc);
            ctx.stroke();
          }

          // Sparse tiny ground petals complementing the 3D wildflower clusters
          if (h0 > 0.72 && t === T_GRASS) {
            const fx = px + 14 + h1 * 36;
            const fy = py + 14 + ((h0 * 13.7) % 1) * 36;
            const petalCol = isW2
              ? 'rgba(251, 146, 60, 0.55)'
              : isCity
              ? h1 > 0.5 ? 'rgba(254, 240, 138, 0.68)' : 'rgba(251, 207, 232, 0.68)'
              : h1 > 0.66
              ? 'rgba(254, 249, 195, 0.68)'
              : h1 > 0.33
              ? 'rgba(251, 207, 232, 0.68)'
              : 'rgba(186, 230, 253, 0.68)';
            ctx.fillStyle = petalCol;
            for (let f = 0; f < 3; f++) {
              const a = (f * TAU) / 3 + h0 * 5;
              ctx.beginPath();
              ctx.arc(fx + Math.cos(a) * 3.0, fy + Math.sin(a) * 3.0, 1.5, 0, TAU);
              ctx.fill();
            }
          }
        }
      } else if (t === T_DIRT) {
        if (isCity) {
          // Royal inner avenue brick tiles
          const lum = 35 + macro * 6;
          ctx.fillStyle = `hsl(33, 28%, ${lum.toFixed(1)}%)`;
          ctx.fillRect(px, py, S, S);
          ctx.strokeStyle = 'rgba(41, 27, 16, 0.34)';
          ctx.lineWidth = 1.6;
          for (let row = 0; row < 2; row++) {
            const ry = py + row * (S * 0.5);
            ctx.strokeRect(px + 1, ry + 1, S * 0.5 - 2, S * 0.5 - 2);
            ctx.strokeRect(px + S * 0.5 + 1, ry + 1, S * 0.5 - 2, S * 0.5 - 2);
          }
        } else if (isDungeon) {
          ctx.fillStyle = `hsl(${250 + macro * 8}, 20%, ${(17 + macro * 5).toFixed(1)}%)`;
          ctx.fillRect(px, py, S, S);
          ctx.strokeStyle = 'rgba(139, 92, 246, 0.22)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(px + 4, py + 4, S - 8, S - 8);
        } else {
          // Earthy forest dirt / scorched magma-vein soil
          const lum = isW2 ? 14 + macro * 5 : 19 + macro * 6;
          ctx.fillStyle = isW2
            ? `hsl(${12 + macro * 8}, 26%, ${lum.toFixed(1)}%)`
            : `hsl(${28 + macro * 8}, 29%, ${lum.toFixed(1)}%)`;
          ctx.fillRect(px, py, S, S);
          // Soil texture patches + scattered pebbles
          ctx.fillStyle = isW2 ? 'rgba(249, 115, 22, 0.14)' : 'rgba(120, 88, 56, 0.28)';
          ctx.beginPath();
          ctx.ellipse(px + 20 + h0 * 24, py + 22 + h1 * 20, 14, 9, h0 * Math.PI, 0, TAU);
          ctx.fill();
          for (let k = 0; k < 5; k++) {
            const sx = px + 8 + hash2(tx, ty, 331 + k) * (S - 16);
            const sy = py + 8 + hash2(tx, ty, 443 + k) * (S - 16);
            ctx.fillStyle = isW2 ? 'rgba(251, 146, 60, 0.34)' : 'rgba(180, 148, 108, 0.36)';
            ctx.beginPath();
            ctx.ellipse(sx, sy, 3.2, 2.2, k, 0, TAU);
            ctx.fill();
          }
        }
      } else if (t === T_SAND) {
        // Check if this road tile bridges or borders water -> Wooden Plank Bridge!
        const adjWater = nUp === T_WATER || nDn === T_WATER || nLf === T_WATER || nRt === T_WATER;
        const isNsBridge =
          (nLf === T_WATER || nRt === T_WATER) && nUp !== T_WATER && nDn !== T_WATER;
        const isEwBridge =
          (nUp === T_WATER || nDn === T_WATER) && nLf !== T_WATER && nRt !== T_WATER;

        if (adjWater && (isNsBridge || isEwBridge) && !isCity && !isDungeon) {
          ctx.fillStyle = isW2 ? '#3b1d1a' : '#6f4726';
          ctx.fillRect(px, py, S, S);
          const plankCount = 4;
          const step = S / plankCount;
          for (let p = 0; p < plankCount; p++) {
            const tone = 0.88 + hash2(tx, ty, 900 + p) * 0.22;
            ctx.fillStyle = isW2
              ? `rgb(${Math.round(74 * tone)}, ${Math.round(38 * tone)}, ${Math.round(32 * tone)})`
              : `rgb(${Math.round(138 * tone)}, ${Math.round(92 * tone)}, ${Math.round(52 * tone)})`;
            if (isNsBridge) {
              ctx.fillRect(px + 3, py + p * step + 1.5, S - 6, step - 3);
              ctx.fillStyle = 'rgba(255,240,210,0.14)';
              ctx.fillRect(px + 4, py + p * step + 2, S - 8, 2);
            } else {
              ctx.fillRect(px + p * step + 1.5, py + 3, step - 3, S - 6);
              ctx.fillStyle = 'rgba(255,240,210,0.14)';
              ctx.fillRect(px + p * step + 2, py + 4, 2, S - 8);
            }
          }
          // Bridge side rails
          ctx.fillStyle = isW2 ? '#572822' : '#4a2c16';
          if (isNsBridge) {
            ctx.fillRect(px, py, 4, S);
            ctx.fillRect(px + S - 4, py, 4, S);
          } else {
            ctx.fillRect(px, py, S, 4);
            ctx.fillRect(px, py + S - 4, S, 4);
          }
        } else if (isDungeon) {
          // Arcane rune-inlaid avenue tiles
          ctx.fillStyle = `hsl(${244 + macro * 6}, 20%, ${(23 + macro * 5).toFixed(1)}%)`;
          ctx.fillRect(px, py, S, S);
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 1, py + 1, S - 2, S - 2);
          ctx.strokeStyle = 'rgba(167, 139, 250, 0.34)';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(px + 6, py + 6, S - 12, S - 12);
          ctx.fillStyle = 'rgba(196, 181, 253, 0.32)';
          ctx.beginPath();
          ctx.arc(px + S * 0.5, py + S * 0.5, 4.2, 0, TAU);
          ctx.fill();
        } else {
          // Calm weathered limestone flagstones (staggered running-bond breaks tile grid symmetry)
          const lum = isCity ? 59 + macro * 5.2 : isW2 ? 28 + macro * 5 : 51 + macro * 5.5;
          const hue = isCity ? 40 + macro * 4.5 : isW2 ? 18 + macro * 6 : 38 + macro * 5;
          const sat = isCity ? 20 : isW2 ? 14 : 22;
          ctx.fillStyle = `hsl(${hue.toFixed(1)}, ${sat}%, ${(lum - 2.2).toFixed(1)}%)`;
          ctx.fillRect(px, py, S, S);

          const rowH = S * 0.5;
          for (let row = 0; row < 2; row++) {
            const ry = py + row * rowH;
            const stagger = ((ty + row) & 1) === 1 ? S * 0.36 : S * 0.62;
            const jitter = (hash2(tx, ty, 311 + row * 17) - 0.5) * S * 0.14;
            const splitX = clamp(stagger + jitter, S * 0.24, S * 0.76);
            const segs: [number, number][] = [
              [px + 1.5, splitX - 2.5],
              [px + splitX + 1, S - splitX - 2.5],
            ];
            for (let sIdx = 0; sIdx < segs.length; sIdx++) {
              const [sx0, sw] = segs[sIdx];
              const sy0 = ry + 1.5;
              const sh = rowH - 3;
              const dL = (hash2(tx, ty, 401 + row * 5 + sIdx) - 0.5) * 4.2;
              const dH = (hash2(tx, ty, 457 + row * 5 + sIdx) - 0.5) * 3.5;
              ctx.fillStyle = `hsl(${(hue + dH).toFixed(1)}, ${sat}%, ${(lum + dL).toFixed(1)}%)`;
              ctx.fillRect(sx0, sy0, Math.max(4, sw), sh);

              // Subtle sunlit top highlight + soft mortar shadow
              ctx.fillStyle = isW2 ? 'rgba(251, 146, 60, 0.04)' : 'rgba(255, 250, 236, 0.1)';
              ctx.fillRect(sx0, sy0, Math.max(4, sw), 2);
              ctx.fillStyle = isW2 ? 'rgba(12, 8, 10, 0.2)' : 'rgba(92, 78, 62, 0.09)';
              ctx.fillRect(sx0, sy0 + sh - 2, Math.max(4, sw), 2);
            }
          }

          // Sparse calm moss/pebble flecks instead of noisy dots
          if (!isW2 && hash2(tx, ty, 733) > 0.68) {
            ctx.fillStyle = 'rgba(72, 118, 72, 0.18)';
            ctx.fillRect(
              px + 8 + hash2(tx, ty, 601) * (S - 20),
              py + rowH - 2,
              6 + hash2(tx, ty, 709) * 5,
              3
            );
          }
        }
      } else {
        // T_ROCK: Stratified faceted cliff/wall stone
        const baseL = isDungeon ? 19 + macro * 6 : isCity ? 38 + macro * 6 : isW2 ? 17 + macro * 5 : 30 + macro * 7;
        const hue = isDungeon ? 245 : isCity ? 215 : isW2 ? 255 : 215;
        const sat = isDungeon ? 16 : isCity ? 14 : isW2 ? 14 : 8;
        ctx.fillStyle = `hsl(${hue}, ${sat}%, ${baseL.toFixed(1)}%)`;
        ctx.fillRect(px, py, S, S);
        ctx.fillStyle = `hsl(${hue}, ${sat}%, ${(baseL + 8).toFixed(1)}%)`;
        ctx.beginPath();
        ctx.moveTo(px + 4, py + 4);
        ctx.lineTo(px + 38 + h0 * 14, py + 4);
        ctx.lineTo(px + 28, py + 28);
        ctx.lineTo(px + 4, py + 36);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(8, 12, 22, 0.48)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px + 6, py + 36);
        ctx.lineTo(px + 30, py + 28);
        ctx.lineTo(px + 56, py + 46);
        ctx.stroke();
        if (isW2) {
          ctx.strokeStyle = 'rgba(249, 115, 22, 0.34)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(px + 12, py + 48);
          ctx.lineTo(px + 34, py + 34);
          ctx.stroke();
        }
      }

      // Pass 2: Organic multi-neighbor curved overlaps & shoreline details (eliminates square grid seams)
      if (t === T_GRASS || t === T_TREE) {
        const edgeCol = isW2 ? 'rgba(72, 42, 38, 0.42)' : isDungeon ? 'rgba(99, 102, 241, 0.2)' : 'rgba(182, 162, 114, 0.32)';
        const drawOrganicEdge = (side: 'top' | 'bot' | 'left' | 'right') => {
          ctx.fillStyle = edgeCol;
          ctx.beginPath();
          if (side === 'top') {
            ctx.moveTo(px, py);
            ctx.lineTo(px + S, py);
            ctx.lineTo(px + S, py + 9);
            ctx.quadraticCurveTo(px + S * 0.72, py + 15, px + S * 0.5, py + 9);
            ctx.quadraticCurveTo(px + S * 0.25, py + 14, px, py + 8);
          } else if (side === 'bot') {
            ctx.moveTo(px, py + S);
            ctx.lineTo(px + S, py + S);
            ctx.lineTo(px + S, py + S - 9);
            ctx.quadraticCurveTo(px + S * 0.72, py + S - 15, px + S * 0.5, py + S - 9);
            ctx.quadraticCurveTo(px + S * 0.25, py + S - 14, px, py + S - 8);
          } else if (side === 'left') {
            ctx.moveTo(px, py);
            ctx.lineTo(px, py + S);
            ctx.lineTo(px + 9, py + S);
            ctx.quadraticCurveTo(px + 15, py + S * 0.72, px + 9, py + S * 0.5);
            ctx.quadraticCurveTo(px + 14, py + S * 0.25, px + 8, py);
          } else {
            ctx.moveTo(px + S, py);
            ctx.lineTo(px + S, py + S);
            ctx.lineTo(px + S - 9, py + S);
            ctx.quadraticCurveTo(px + S - 15, py + S * 0.72, px + S - 9, py + S * 0.5);
            ctx.quadraticCurveTo(px + S - 14, py + S * 0.25, px + S - 8, py);
          }
          ctx.closePath();
          ctx.fill();
        };

        if (nUp === T_SAND || nUp === T_DIRT) drawOrganicEdge('top');
        if (nDn === T_SAND || nDn === T_DIRT) drawOrganicEdge('bot');
        if (nLf === T_SAND || nLf === T_DIRT) drawOrganicEdge('left');
        if (nRt === T_SAND || nRt === T_DIRT) drawOrganicEdge('right');
      } else if (t === T_SAND || t === T_DIRT) {
        // Soft grass/moss creep & rounded stone curbing bordering grass (reduces stair-step look)
        if ((isCity || !isW2) && t === T_SAND && (nUp === T_GRASS || nDn === T_GRASS || nLf === T_GRASS || nRt === T_GRASS)) {
          const mossCol = isCity ? 'rgba(66, 128, 72, 0.42)' : 'rgba(64, 120, 68, 0.44)';
          const bladeCol = isCity ? 'rgba(98, 174, 88, 0.55)' : 'rgba(108, 172, 82, 0.55)';
          const drawGrassCreep = (side: 'top' | 'bot' | 'left' | 'right') => {
            ctx.fillStyle = mossCol;
            ctx.beginPath();
            if (side === 'top') {
              ctx.moveTo(px, py);
              ctx.lineTo(px + S, py);
              ctx.lineTo(px + S, py + 7);
              ctx.quadraticCurveTo(px + S * 0.68, py + 14, px + S * 0.48, py + 6);
              ctx.quadraticCurveTo(px + S * 0.22, py + 13, px, py + 6);
            } else if (side === 'bot') {
              ctx.moveTo(px, py + S);
              ctx.lineTo(px + S, py + S);
              ctx.lineTo(px + S, py + S - 7);
              ctx.quadraticCurveTo(px + S * 0.68, py + S - 14, px + S * 0.48, py + S - 6);
              ctx.quadraticCurveTo(px + S * 0.22, py + S - 13, px, py + S - 6);
            } else if (side === 'left') {
              ctx.moveTo(px, py);
              ctx.lineTo(px, py + S);
              ctx.lineTo(px + 7, py + S);
              ctx.quadraticCurveTo(px + 14, py + S * 0.68, px + 6, py + S * 0.48);
              ctx.quadraticCurveTo(px + 13, py + S * 0.22, px + 6, py);
            } else {
              ctx.moveTo(px + S, py);
              ctx.lineTo(px + S, py + S);
              ctx.lineTo(px + S - 7, py + S);
              ctx.quadraticCurveTo(px + S - 14, py + S * 0.68, px + S - 6, py + S * 0.48);
              ctx.quadraticCurveTo(px + S - 13, py + S * 0.22, px + S - 6, py);
            }
            ctx.closePath();
            ctx.fill();

            // Tiny overlapping grass blades softening the stone plaza curb
            ctx.strokeStyle = bladeCol;
            ctx.lineWidth = 1.6;
            ctx.lineCap = 'round';
            ctx.beginPath();
            for (let b = 0; b < 4; b++) {
              const tOff = 10 + b * 14 + (hash2(tx, ty, 951 + b) - 0.5) * 6;
              if (side === 'top') {
                ctx.moveTo(px + tOff, py + 1);
                ctx.lineTo(px + tOff + (b & 1 ? 2 : -2), py + 9);
              } else if (side === 'bot') {
                ctx.moveTo(px + tOff, py + S - 1);
                ctx.lineTo(px + tOff + (b & 1 ? 2 : -2), py + S - 9);
              } else if (side === 'left') {
                ctx.moveTo(px + 1, py + tOff);
                ctx.lineTo(px + 9, py + tOff + (b & 1 ? 2 : -2));
              } else {
                ctx.moveTo(px + S - 1, py + tOff);
                ctx.lineTo(px + S - 9, py + tOff + (b & 1 ? 2 : -2));
              }
            }
            ctx.stroke();
          };
          if (nUp === T_GRASS) drawGrassCreep('top');
          if (nDn === T_GRASS) drawGrassCreep('bot');
          if (nLf === T_GRASS) drawGrassCreep('left');
          if (nRt === T_GRASS) drawGrassCreep('right');

          if (isCity) {
            ctx.fillStyle = 'rgba(250, 204, 21, 0.18)';
            if (nUp === T_GRASS) ctx.fillRect(px + 4, py + 2, S - 8, 3);
            if (nDn === T_GRASS) ctx.fillRect(px + 4, py + S - 5, S - 8, 3);
            if (nLf === T_GRASS) ctx.fillRect(px + 2, py + 4, 3, S - 8);
            if (nRt === T_GRASS) ctx.fillRect(px + S - 5, py + 4, 3, S - 8);
          }
        }

        // Subtle wet-stone / damp-bank rim hugging water edges (animated sea-foam is handled in the GPU water shader)
        const shoreCol = isW2 ? 'rgba(69, 26, 3, 0.28)' : 'rgba(15, 38, 56, 0.26)';
        const foamCol = isW2 ? 'rgba(251, 146, 60, 0.20)' : 'rgba(125, 211, 252, 0.20)';
        if (nUp === T_WATER) {
          ctx.fillStyle = shoreCol;
          ctx.fillRect(px, py, S, 4);
          ctx.fillStyle = foamCol;
          ctx.fillRect(px, py, S, 1.5);
        }
        if (nDn === T_WATER) {
          ctx.fillStyle = shoreCol;
          ctx.fillRect(px, py + S - 4, S, 4);
          ctx.fillStyle = foamCol;
          ctx.fillRect(px, py + S - 1.5, S, 1.5);
        }
        if (nLf === T_WATER) {
          ctx.fillStyle = shoreCol;
          ctx.fillRect(px, py, 4, S);
          ctx.fillStyle = foamCol;
          ctx.fillRect(px, py, 1.5, S);
        }
        if (nRt === T_WATER) {
          ctx.fillStyle = shoreCol;
          ctx.fillRect(px + S - 4, py, 4, S);
          ctx.fillStyle = foamCol;
          ctx.fillRect(px + S - 1.5, py, 1.5, S);
        }
      }

      // Softly darken unexplored tiles so world exploration feels cohesive in 3D too
      if (fogBitmap) {
        const explored = fogBitmap[ty * world.width + tx] === 1;
        if (!explored) {
          ctx.fillStyle = 'rgba(5, 8, 15, 0.58)';
          ctx.fillRect(px, py, S, S);
        }
      }
    }
  }

  ctx.restore();
  return { hasWater };
}

export function getWorldWaterTint(worldId: WorldId): number {
  if (worldId === 'world2') return 0xd94816;
  if (worldId === 'grand_city') return 0x2a86b8;
  return 0x1d6f96;
}

export interface ChunkWaterQuadData {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
  quadCount: number;
}

/**
 * Builds local-space horizontal water mesh geometry strictly restricted to `T_WATER` tiles
 * inside a 16x16 terrain chunk (row-merged into horizontal strips for fewer vertices and zero
 * water bleeding onto adjacent land, roads, bridges, or buildings).
 * Local coordinates & UVs match `THREE.PlaneGeometry(CHUNK_TILES, CHUNK_TILES)` rotated `-PI/2` on X.
 */
export function buildChunkWaterQuadData(
  world: Pick<WorldData, 'width' | 'height' | 'tiles'>,
  cxIdx: number,
  cyIdx: number,
  chunkTiles: number = CHUNK_TILES
): ChunkWaterQuadData {
  const baseTx = cxIdx * chunkTiles;
  const baseTy = cyIdx * chunkTiles;
  const half = chunkTiles * 0.5;
  const strips: number[] = []; // [ly, xStart, xEnd, ...]

  for (let ly = 0; ly < chunkTiles; ly++) {
    const ty = baseTy + ly;
    if (ty < 0 || ty >= world.height) continue;
    const row = world.tiles[ty];
    if (!row) continue;

    let runStart = -1;
    for (let lx = 0; lx < chunkTiles; lx++) {
      const tx = baseTx + lx;
      const isWater = tx >= 0 && tx < world.width && row[tx] === T_WATER;
      if (isWater) {
        if (runStart < 0) runStart = lx;
      } else if (runStart >= 0) {
        strips.push(ly, runStart, lx);
        runStart = -1;
      }
    }
    if (runStart >= 0) {
      strips.push(ly, runStart, chunkTiles);
    }
  }

  const quadCount = strips.length / 3;
  const positions = new Float32Array(quadCount * 4 * 3);
  const normals = new Float32Array(quadCount * 4 * 3);
  const uvs = new Float32Array(quadCount * 4 * 2);
  const indices = new Uint16Array(quadCount * 6);

  const invTiles = 1 / chunkTiles;
  for (let q = 0; q < quadCount; q++) {
    const ly = strips[q * 3];
    const xStart = strips[q * 3 + 1];
    const xEnd = strips[q * 3 + 2];

    const x0 = xStart - half;
    const x1 = xEnd - half;
    const z0 = ly - half;
    const z1 = ly + 1 - half;

    const u0 = xStart * invTiles;
    const u1 = xEnd * invTiles;
    const v0 = 1 - ly * invTiles;
    const v1 = 1 - (ly + 1) * invTiles;

    const vb = q * 4;
    const pBase = vb * 3;
    // NW
    positions[pBase + 0] = x0;
    positions[pBase + 1] = 0;
    positions[pBase + 2] = z0;
    // SW
    positions[pBase + 3] = x0;
    positions[pBase + 4] = 0;
    positions[pBase + 5] = z1;
    // SE
    positions[pBase + 6] = x1;
    positions[pBase + 7] = 0;
    positions[pBase + 8] = z1;
    // NE
    positions[pBase + 9] = x1;
    positions[pBase + 10] = 0;
    positions[pBase + 11] = z0;

    for (let k = 0; k < 4; k++) {
      normals[pBase + k * 3 + 1] = 1;
    }

    const uvBase = vb * 2;
    uvs[uvBase + 0] = u0;
    uvs[uvBase + 1] = v0;
    uvs[uvBase + 2] = u0;
    uvs[uvBase + 3] = v1;
    uvs[uvBase + 4] = u1;
    uvs[uvBase + 5] = v1;
    uvs[uvBase + 6] = u1;
    uvs[uvBase + 7] = v0;

    // CCW winding viewed from +Y -> normal (0, +1, 0)
    const iBase = q * 6;
    indices[iBase + 0] = vb;
    indices[iBase + 1] = vb + 1;
    indices[iBase + 2] = vb + 2;
    indices[iBase + 3] = vb;
    indices[iBase + 4] = vb + 2;
    indices[iBase + 5] = vb + 3;
  }

  return { positions, normals, uvs, indices, quadCount };
}

export interface ChunkWaterSurfaceData extends ChunkWaterQuadData {
  /** Per-vertex shoreline proximity in [0, 1]: 1 = touching land/bridge/rock, 0.42 = shallow shelf, 0 = deep water. */
  shore: Float32Array;
}

/**
 * Shoreline-aware per-tile water surface geometry strictly restricted to `T_WATER` tiles.
 * Computes smooth corner shoreline factors from neighboring tiles so the water shader can draw
 * shallow turquoise absorption, animated lapping shoreline foam, and deep-water caustics seamlessly
 * without spilling onto bridges, banks, or plazas.
 */
export function buildChunkWaterSurfaceData(
  world: Pick<WorldData, 'width' | 'height' | 'tiles'>,
  cxIdx: number,
  cyIdx: number,
  chunkTiles: number = CHUNK_TILES
): ChunkWaterSurfaceData {
  const baseTx = cxIdx * chunkTiles;
  const baseTy = cyIdx * chunkTiles;
  const half = chunkTiles * 0.5;

  const isWaterAt = (tx: number, ty: number): boolean => {
    if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) return false;
    const row = world.tiles[ty];
    return Boolean(row && row[tx] === T_WATER);
  };

  // Sample shore factor at a tile grid corner (gx, gy) where tiles (gx-1..gx, gy-1..gy) meet
  const cornerShore = (gx: number, gy: number): number => {
    let landImmediate = 0;
    for (let dy = -1; dy <= 0; dy++) {
      for (let dx = -1; dx <= 0; dx++) {
        if (!isWaterAt(gx + dx, gy + dy)) landImmediate++;
      }
    }
    if (landImmediate > 0) return 1.0;

    // Secondary shallow coastal shelf ring
    for (let dy = -2; dy <= 1; dy++) {
      for (let dx = -2; dx <= 1; dx++) {
        if (dx >= -1 && dx <= 0 && dy >= -1 && dy <= 0) continue;
        if (!isWaterAt(gx + dx, gy + dy)) return 0.44;
      }
    }
    return 0.0;
  };

  const coords: number[] = [];
  for (let ly = 0; ly < chunkTiles; ly++) {
    const ty = baseTy + ly;
    if (ty < 0 || ty >= world.height) continue;
    const row = world.tiles[ty];
    if (!row) continue;
    for (let lx = 0; lx < chunkTiles; lx++) {
      const tx = baseTx + lx;
      if (tx >= 0 && tx < world.width && row[tx] === T_WATER) {
        coords.push(lx, ly);
      }
    }
  }

  const quadCount = coords.length / 2;
  const positions = new Float32Array(quadCount * 4 * 3);
  const normals = new Float32Array(quadCount * 4 * 3);
  const uvs = new Float32Array(quadCount * 4 * 2);
  const shore = new Float32Array(quadCount * 4);
  const indices = new Uint16Array(quadCount * 6);
  const invTiles = 1 / chunkTiles;

  for (let q = 0; q < quadCount; q++) {
    const lx = coords[q * 2];
    const ly = coords[q * 2 + 1];
    const tx = baseTx + lx;
    const ty = baseTy + ly;

    const x0 = lx - half;
    const x1 = lx + 1 - half;
    const z0 = ly - half;
    const z1 = ly + 1 - half;

    const u0 = lx * invTiles;
    const u1 = (lx + 1) * invTiles;
    const v0 = 1 - ly * invTiles;
    const v1 = 1 - (ly + 1) * invTiles;

    const vb = q * 4;
    const pBase = vb * 3;
    // NW, SW, SE, NE
    positions[pBase + 0] = x0;
    positions[pBase + 1] = 0;
    positions[pBase + 2] = z0;
    positions[pBase + 3] = x0;
    positions[pBase + 4] = 0;
    positions[pBase + 5] = z1;
    positions[pBase + 6] = x1;
    positions[pBase + 7] = 0;
    positions[pBase + 8] = z1;
    positions[pBase + 9] = x1;
    positions[pBase + 10] = 0;
    positions[pBase + 11] = z0;

    for (let k = 0; k < 4; k++) {
      normals[pBase + k * 3 + 1] = 1;
    }

    const uvBase = vb * 2;
    uvs[uvBase + 0] = u0;
    uvs[uvBase + 1] = v0;
    uvs[uvBase + 2] = u0;
    uvs[uvBase + 3] = v1;
    uvs[uvBase + 4] = u1;
    uvs[uvBase + 5] = v1;
    uvs[uvBase + 6] = u1;
    uvs[uvBase + 7] = v0;

    shore[vb + 0] = cornerShore(tx, ty);
    shore[vb + 1] = cornerShore(tx, ty + 1);
    shore[vb + 2] = cornerShore(tx + 1, ty + 1);
    shore[vb + 3] = cornerShore(tx + 1, ty);

    const iBase = q * 6;
    indices[iBase + 0] = vb;
    indices[iBase + 1] = vb + 1;
    indices[iBase + 2] = vb + 2;
    indices[iBase + 3] = vb;
    indices[iBase + 4] = vb + 2;
    indices[iBase + 5] = vb + 3;
  }

  return { positions, normals, uvs, shore, indices, quadCount };
}

/**
 * Computes a fast deterministic 32-bit FNV-1a signature of the explored fog-of-war bits
 * inside a single chunk so movement only re-bakes chunks whose explored tiles actually changed.
 */
export function computeChunkFogSignature(
  fogBitmap: Uint8Array | null,
  worldWidth: number,
  worldHeight: number,
  cxIdx: number,
  cyIdx: number,
  chunkTiles: number = CHUNK_TILES
): number {
  if (!fogBitmap) return -1;
  const baseTx = cxIdx * chunkTiles;
  const baseTy = cyIdx * chunkTiles;
  let hash = 0x811c9dc5;
  for (let ly = 0; ly < chunkTiles; ly++) {
    const ty = baseTy + ly;
    if (ty < 0 || ty >= worldHeight) continue;
    const rowOff = ty * worldWidth;
    for (let lx = 0; lx < chunkTiles; lx++) {
      const tx = baseTx + lx;
      if (tx < 0 || tx >= worldWidth) continue;
      const bit = fogBitmap[rowOff + tx] === 1 ? 1 : 0;
      hash ^= bit;
      hash = Math.imul(hash, 0x01000193);
    }
  }
  return hash | 0;
}

