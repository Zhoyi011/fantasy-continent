import * as THREE from 'three';
import type { WorldId } from '../../game/types';

/**
 * High-resolution procedural Canvas2D textures for centerpiece landmarks:
 *  1. Destination world diorama preview shown inside the grand portal's parallax window.
 *  2. Guild notice / party board parchment scrolls, ribbon banner & wax seals.
 *
 * Zero external files; cached cleanly and disposed on ThreeWorld.dispose().
 */

function paintGrandCityPreview(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  // Radiant royal daylight sky
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#1d4ed8');
  sky.addColorStop(0.45, '#60a5fa');
  sky.addColorStop(0.82, '#bae6fd');
  sky.addColorStop(1, '#fef3c7');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.62);

  // Soft sunlit glow orb
  const sunG = ctx.createRadialGradient(w * 0.5, h * 0.34, 6, w * 0.5, h * 0.34, w * 0.36);
  sunG.addColorStop(0, 'rgba(255,251,235,0.96)');
  sunG.addColorStop(0.32, 'rgba(253,224,71,0.45)');
  sunG.addColorStop(1, 'rgba(253,224,71,0)');
  ctx.fillStyle = sunG;
  ctx.fillRect(0, 0, w, h * 0.65);

  // Distant drifting cloud wisps
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  for (const [cx, cy, rx, ry] of [
    [w * 0.22, h * 0.26, 62, 14],
    [w * 0.78, h * 0.22, 58, 12],
    [w * 0.52, h * 0.16, 48, 10],
  ]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Far royal white-gold citadel spires & arches
  const horizonY = h * 0.56;
  ctx.fillStyle = '#c7d2fe';
  const towers: [number, number, number][] = [
    [0.14, 0.08, 0.18],
    [0.28, 0.1, 0.26],
    [0.5, 0.13, 0.34],
    [0.72, 0.1, 0.25],
    [0.86, 0.08, 0.17],
  ];
  for (const [tx, tw, th] of towers) {
    const x = w * tx - (w * tw) / 2;
    const y = horizonY - h * th;
    // Tower body
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(x, y, w * tw, h * th + 12);
    // Sunlit edge
    ctx.fillStyle = '#fffbeb';
    ctx.fillRect(x, y, w * tw * 0.35, h * th + 12);
    // Royal blue pointed roof spire
    ctx.fillStyle = tx === 0.5 ? '#1d4ed8' : '#0284c7';
    ctx.beginPath();
    ctx.moveTo(x - 4, y + 2);
    ctx.lineTo(x + (w * tw) / 2, y - h * (tx === 0.5 ? 0.11 : 0.075));
    ctx.lineTo(x + w * tw + 4, y + 2);
    ctx.closePath();
    ctx.fill();
    // Golden finial tip
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(x + (w * tw) / 2 - 2, y - h * (tx === 0.5 ? 0.125 : 0.09), 4, 14);
    // Warm sunlit arched window
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(x + (w * tw) / 2, y + h * 0.07, Math.max(4, w * tw * 0.15), Math.PI, 0);
    ctx.lineTo(x + (w * tw) / 2 + Math.max(4, w * tw * 0.15), y + h * 0.11);
    ctx.lineTo(x + (w * tw) / 2 - Math.max(4, w * tw * 0.15), y + h * 0.11);
    ctx.closePath();
    ctx.fill();
  }

  // City outer wall
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, horizonY - 26, w, 34);
  ctx.fillStyle = '#e2e8f0';
  for (let i = 0; i < 16; i++) {
    ctx.fillRect((i * w) / 16 + 4, horizonY - 34, w / 28, 10);
  }

  // Plaza golden sandstone floor receding in perspective
  const floor = ctx.createLinearGradient(0, horizonY, 0, h);
  floor.addColorStop(0, '#d6c7a1');
  floor.addColorStop(0.55, '#b8a37b');
  floor.addColorStop(1, '#7c6b4d');
  ctx.fillStyle = floor;
  ctx.fillRect(0, horizonY, w, h - horizonY);

  // Perspective paving grid lines
  ctx.strokeStyle = 'rgba(71,55,34,0.28)';
  ctx.lineWidth = 1.5;
  for (let i = -5; i <= 5; i++) {
    ctx.beginPath();
    ctx.moveTo(w * 0.5 + i * 16, horizonY);
    ctx.lineTo(w * 0.5 + i * 115, h);
    ctx.stroke();
  }
  for (let r = 1; r <= 7; r++) {
    const t = Math.pow(r / 7, 1.55);
    const py = horizonY + t * (h - horizonY);
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(w, py);
    ctx.stroke();
  }

  // Iconic turquoise royal fountain pool right along the central sightline
  const poolG = ctx.createRadialGradient(w * 0.5, h * 0.72, 10, w * 0.5, h * 0.72, w * 0.34);
  poolG.addColorStop(0, '#38bdf8');
  poolG.addColorStop(0.65, '#0e7490');
  poolG.addColorStop(1, '#cbd5e1');
  ctx.fillStyle = poolG;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.73, w * 0.28, h * 0.085, 0, 0, Math.PI * 2);
  ctx.fill();
  // Shimmer ring
  ctx.strokeStyle = 'rgba(224,242,254,0.82)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.73, w * 0.16, h * 0.045, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Lush teal-emerald royal trees flanking left & right edges
  for (const [tx, ty, tr] of [
    [w * 0.08, h * 0.63, 46],
    [w * 0.14, h * 0.66, 38],
    [w * 0.92, h * 0.63, 46],
    [w * 0.86, h * 0.66, 38],
  ]) {
    ctx.fillStyle = '#0f766e';
    ctx.beginPath();
    ctx.arc(tx, ty, tr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2dd4bf';
    ctx.beginPath();
    ctx.arc(tx - tr * 0.18, ty - tr * 0.22, tr * 0.52, 0, Math.PI * 2);
    ctx.fill();
  }

  // Golden sunbeam motes floating across the archway
  ctx.fillStyle = 'rgba(254,240,138,0.82)';
  for (let i = 0; i < 18; i++) {
    const mx = ((i * 73) % 97) / 97 * w;
    const my = ((i * 41) % 83) / 83 * h * 0.85;
    ctx.beginPath();
    ctx.arc(mx, my, 1.5 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintWorld1Preview(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  // Fresh morning meadow sky
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.58);
  sky.addColorStop(0, '#0284c7');
  sky.addColorStop(0.55, '#38bdf8');
  sky.addColorStop(1, '#dcfce7');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.58);

  // Warm sun
  const sunG = ctx.createRadialGradient(w * 0.68, h * 0.28, 6, w * 0.68, h * 0.28, w * 0.28);
  sunG.addColorStop(0, 'rgba(255,255,240,0.95)');
  sunG.addColorStop(0.4, 'rgba(254,240,138,0.4)');
  sunG.addColorStop(1, 'rgba(254,240,138,0)');
  ctx.fillStyle = sunG;
  ctx.fillRect(0, 0, w, h * 0.6);

  // Distant rolling misty peaks
  ctx.fillStyle = '#7dd3fc';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.56);
  ctx.lineTo(w * 0.18, h * 0.36);
  ctx.lineTo(w * 0.36, h * 0.48);
  ctx.lineTo(w * 0.58, h * 0.31);
  ctx.lineTo(w * 0.82, h * 0.46);
  ctx.lineTo(w, h * 0.35);
  ctx.lineTo(w, h * 0.6);
  ctx.lineTo(0, h * 0.6);
  ctx.closePath();
  ctx.fill();

  // Mid emerald forest hills
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.58);
  ctx.quadraticCurveTo(w * 0.24, h * 0.44, w * 0.5, h * 0.55);
  ctx.quadraticCurveTo(w * 0.78, h * 0.42, w, h * 0.56);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Bright meadow foreground
  const meadow = ctx.createLinearGradient(0, h * 0.54, 0, h);
  meadow.addColorStop(0, '#4ade80');
  meadow.addColorStop(0.45, '#22c55e');
  meadow.addColorStop(1, '#166534');
  ctx.fillStyle = meadow;
  ctx.fillRect(0, h * 0.56, w, h * 0.44);

  // Winding golden sandstone adventure path leading forward
  ctx.fillStyle = '#d6c291';
  ctx.beginPath();
  ctx.moveTo(w * 0.45, h * 0.55);
  ctx.quadraticCurveTo(w * 0.36, h * 0.72, w * 0.28, h);
  ctx.lineTo(w * 0.74, h);
  ctx.quadraticCurveTo(w * 0.6, h * 0.72, w * 0.54, h * 0.55);
  ctx.closePath();
  ctx.fill();

  // Sparkling sapphire brook crossing on the right
  ctx.fillStyle = '#0ea5e9';
  ctx.beginPath();
  ctx.moveTo(w * 0.64, h * 0.58);
  ctx.quadraticCurveTo(w * 0.85, h * 0.74, w * 0.96, h);
  ctx.lineTo(w, h);
  ctx.lineTo(w, h * 0.58);
  ctx.closePath();
  ctx.fill();

  // Stylized broadleaf trees lining the forest valley
  for (const [tx, ty, tr, shade] of [
    [w * 0.14, h * 0.56, 48, '#16a34a'],
    [w * 0.24, h * 0.62, 38, '#22c55e'],
    [w * 0.08, h * 0.72, 56, '#15803d'],
    [w * 0.86, h * 0.56, 44, '#16a34a'],
    [w * 0.76, h * 0.63, 34, '#22c55e'],
    [w * 0.94, h * 0.75, 52, '#15803d'],
  ] as [number, number, number, string][]) {
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(tx, ty, tr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#86efac';
    ctx.beginPath();
    ctx.arc(tx - tr * 0.18, ty - tr * 0.22, tr * 0.44, 0, Math.PI * 2);
    ctx.fill();
  }

  // Scattered wildflowers & warm petals
  for (let i = 0; i < 22; i++) {
    const mx = ((i * 59) % 97) / 97 * w;
    const my = h * 0.62 + (((i * 37) % 43) / 43) * h * 0.34;
    ctx.fillStyle = i % 3 === 0 ? '#fef08a' : i % 3 === 1 ? '#fbcfe8' : '#e0f2fe';
    ctx.beginPath();
    ctx.arc(mx, my, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintWorld2Preview(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  // Dramatic molten abyssal twilight sky
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.64);
  sky.addColorStop(0, '#1e0b16');
  sky.addColorStop(0.45, '#7f1d1d');
  sky.addColorStop(0.85, '#ea580c');
  sky.addColorStop(1, '#fdba74');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.64);

  // Blood eclipse glow
  const moonG = ctx.createRadialGradient(w * 0.5, h * 0.32, 12, w * 0.5, h * 0.32, w * 0.34);
  moonG.addColorStop(0, 'rgba(254,202,202,0.95)');
  moonG.addColorStop(0.35, 'rgba(249,115,22,0.52)');
  moonG.addColorStop(1, 'rgba(249,115,22,0)');
  ctx.fillStyle = moonG;
  ctx.fillRect(0, 0, w, h * 0.66);

  // Jagged volcanic crags
  ctx.fillStyle = '#29151c';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.62);
  ctx.lineTo(w * 0.14, h * 0.34);
  ctx.lineTo(w * 0.3, h * 0.52);
  ctx.lineTo(w * 0.5, h * 0.38);
  ctx.lineTo(w * 0.72, h * 0.52);
  ctx.lineTo(w * 0.88, h * 0.28);
  ctx.lineTo(w, h * 0.6);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Obsidian valley ground
  const gnd = ctx.createLinearGradient(0, h * 0.58, 0, h);
  gnd.addColorStop(0, '#3b1d22');
  gnd.addColorStop(1, '#1c0f14');
  ctx.fillStyle = gnd;
  ctx.fillRect(0, h * 0.58, w, h * 0.42);

  // Molten lava river carving straight toward horizon
  const lava = ctx.createLinearGradient(w * 0.3, h * 0.58, w * 0.7, h);
  lava.addColorStop(0, '#fef08a');
  lava.addColorStop(0.45, '#f97316');
  lava.addColorStop(1, '#dc2626');
  ctx.fillStyle = lava;
  ctx.beginPath();
  ctx.moveTo(w * 0.47, h * 0.58);
  ctx.quadraticCurveTo(w * 0.34, h * 0.76, w * 0.22, h);
  ctx.lineTo(w * 0.76, h);
  ctx.quadraticCurveTo(w * 0.62, h * 0.76, w * 0.53, h * 0.58);
  ctx.closePath();
  ctx.fill();

  // Rising glowing ember sparks
  ctx.fillStyle = 'rgba(253,224,71,0.9)';
  for (let i = 0; i < 24; i++) {
    const mx = ((i * 67) % 97) / 97 * w;
    const my = ((i * 53) % 91) / 91 * h;
    ctx.beginPath();
    ctx.arc(mx, my, 1.5 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintDungeonPreview(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(0.5, '#312e81');
  bg.addColorStop(1, '#09090b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Arcane mist core
  const g = ctx.createRadialGradient(w * 0.5, h * 0.46, 12, w * 0.5, h * 0.46, w * 0.42);
  g.addColorStop(0, 'rgba(165,243,252,0.85)');
  g.addColorStop(0.42, 'rgba(168,85,247,0.48)');
  g.addColorStop(1, 'rgba(15,23,42,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Symmetric vaulted stone columns
  ctx.fillStyle = '#1e1b4b';
  for (const cx of [0.16, 0.3, 0.7, 0.84]) {
    const colW = cx === 0.3 || cx === 0.7 ? 24 : 36;
    ctx.fillRect(w * cx - colW / 2, h * 0.14, colW, h * 0.78);
  }

  // Runic floating diamonds
  ctx.fillStyle = '#67e8f9';
  for (const [dx, dy, r] of [
    [w * 0.5, h * 0.42, 22],
    [w * 0.36, h * 0.54, 10],
    [w * 0.64, h * 0.5, 12],
  ]) {
    ctx.beginPath();
    ctx.moveTo(dx, dy - r);
    ctx.lineTo(dx + r * 0.65, dy);
    ctx.lineTo(dx, dy + r);
    ctx.lineTo(dx - r * 0.65, dy);
    ctx.closePath();
    ctx.fill();
  }
}

export function createPortalWorldPreviewTexture(targetWorld: WorldId, size = 512): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = size;
  const h = Math.round(size * 1.18);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (targetWorld === 'grand_city') paintGrandCityPreview(ctx, w, h);
  else if (targetWorld === 'world2') paintWorld2Preview(ctx, w, h);
  else if (targetWorld === 'dungeon') paintDungeonPreview(ctx, w, h);
  else paintWorld1Preview(ctx, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp procedurally painted Guild Notice / Party Board cork surface with pinned scrolls,
 * red/gold wax seals, guild ribbon banner, and sketched quest marks.
 */
export function createSocialBoardTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 512;
  const h = 340;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Warm speckled cork backing
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#925420');
  bg.addColorStop(0.5, '#7c4318');
  bg.addColorStop(1, '#5e3110');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 650; i++) {
    const x = ((i * 97.3) % 1) * w;
    const y = ((i * 61.7) % 1) * h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,228,180,0.09)' : 'rgba(40,18,6,0.16)';
    ctx.fillRect(x, y, 4, 3);
  }

  // Royal top header ribbon banner
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(36, 18, w - 72, 46);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 3;
  ctx.strokeRect(40, 22, w - 80, 38);
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('公 会 · 组 队 榜', w / 2, 42);

  // Four pinned parchment quest notices at varied organic tilts
  const notes = [
    { x: 96, y: 158, rw: 118, rh: 132, rot: -0.06, bg: '#fef3c7', seal: '#dc2626', accent: '#0284c7' },
    { x: 242, y: 170, rw: 128, rh: 146, rot: 0.04, bg: '#fde68a', seal: '#b91c1c', accent: '#7c2d12' },
    { x: 392, y: 154, rw: 118, rh: 128, rot: -0.04, bg: '#fffbeb', seal: '#0f766e', accent: '#4338ca' },
    { x: 404, y: 274, rw: 108, rh: 68, rot: 0.08, bg: '#e0f2fe', seal: '#ca8a04', accent: '#0369a1' },
  ];
  for (const n of notes) {
    ctx.save();
    ctx.translate(n.x, n.y);
    ctx.rotate(n.rot);
    // Drop shadow
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(-n.rw / 2 + 4, -n.rh / 2 + 5, n.rw, n.rh);
    // Parchment sheet
    ctx.fillStyle = n.bg;
    ctx.fillRect(-n.rw / 2, -n.rh / 2, n.rw, n.rh);
    ctx.strokeStyle = 'rgba(120,53,15,0.32)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-n.rw / 2, -n.rh / 2, n.rw, n.rh);
    // Heading bar / text lines
    ctx.fillStyle = n.accent;
    ctx.fillRect(-n.rw / 2 + 12, -n.rh / 2 + 18, n.rw - 24, 10);
    ctx.fillStyle = 'rgba(69,26,3,0.42)';
    for (let li = 0; li < (n.rh > 90 ? 5 : 2); li++) {
      ctx.fillRect(-n.rw / 2 + 12, -n.rh / 2 + 42 + li * 16, n.rw - 28 - ((li * 13) % 24), 5);
    }
    // Red/gold wax seal & brass thumbtack
    ctx.fillStyle = n.seal;
    ctx.beginPath();
    ctx.arc(0, -n.rh / 2 + 8, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(-2, -n.rh / 2 + 6, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Subtle recessed inner vignette
  const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.65);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(30,12,4,0.38)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
