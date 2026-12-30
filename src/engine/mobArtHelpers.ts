const TAU = Math.PI * 2;

export interface MonsterArtDrawContext {
  ctx: CanvasRenderingContext2D;
  t: number;
  phase: number;
  walk: number;
  flap: number;
  pulse: number;
  lx: number;
  ly: number;
  flip: 1 | -1;
  flash: boolean;
  frozen: boolean;
  silhouette: boolean;
  baseColor: string;
  c: (normalHex: string, frostHex?: string) => string;
  ink: string;
}

export type MonsterArtDrawer = (art: MonsterArtDrawContext) => void;

export function createArtContext(
  ctx: CanvasRenderingContext2D,
  opts: {
    baseColor: string;
    phase: number;
    gameTime: number;
    facingAng: number;
    flash: boolean;
    frozen: boolean;
    silhouette?: boolean;
  }
): MonsterArtDrawContext {
  const silhouette = Boolean(opts.silhouette);
  const flash = !silhouette && opts.flash;
  const frozen = !silhouette && !flash && opts.frozen;
  const ink = silhouette ? '#0f172a' : flash ? '#ffffff' : '#0f172a';

  const c = (normalHex: string, frostHex?: string): string => {
    if (silhouette) return '#1e293b';
    if (flash) return '#ffffff';
    if (frozen) return frostHex ?? '#67e8f9';
    return normalHex;
  };

  const lx = Math.cos(opts.facingAng);
  const ly = Math.sin(opts.facingAng);

  return {
    ctx,
    t: opts.gameTime,
    phase: opts.phase,
    walk: Math.sin(opts.phase * 1.4),
    flap: Math.sin(opts.phase * 2.8 + opts.gameTime * 2.2),
    pulse: 0.5 + 0.5 * Math.sin(opts.gameTime * 4.5 + opts.phase),
    lx,
    ly,
    flip: lx < -0.2 ? -1 : 1,
    flash,
    frozen,
    silhouette,
    baseColor: opts.baseColor,
    c,
    ink,
  };
}

function getBounds(pts: readonly [number, number][]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = pts[0][0];
  let minY = pts[0][1];
  let maxX = pts[0][0];
  let maxY = pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const x = pts[i][0];
    const y = pts[i][1];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

export function poly(
  art: MonsterArtDrawContext,
  pts: readonly [number, number][],
  fill: string,
  stroke = art.ink,
  lw = 1.35
): void {
  const { ctx } = art;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
  ctx.fill();
  if (lw > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

export function gradPoly(
  art: MonsterArtDrawContext,
  pts: readonly [number, number][],
  topHex: string,
  botHex: string,
  stroke = art.ink,
  lw = 1.35,
  frostTop = '#bae6fd',
  frostBot = '#0284c7'
): void {
  const { ctx, silhouette, flash } = art;
  if (silhouette || flash) {
    poly(art, pts, art.c(topHex, frostTop), stroke, lw);
    return;
  }
  const { minX, minY, maxX, maxY } = getBounds(pts);
  const grad = ctx.createLinearGradient(
    minX * 0.6,
    minY,
    maxX * 0.6,
    maxY === minY ? minY + 1 : maxY
  );
  grad.addColorStop(0, art.c(topHex, frostTop));
  grad.addColorStop(1, art.c(botHex, frostBot));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
  ctx.fill();
  if (lw > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

export function oval(
  art: MonsterArtDrawContext,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rot: number,
  fill: string,
  stroke: string | null = art.ink,
  lw = 1.35
): void {
  const { ctx } = art;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  ctx.fill();
  if (stroke && lw > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

export function gradOval(
  art: MonsterArtDrawContext,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rot: number,
  topHex: string,
  botHex: string,
  stroke: string | null = art.ink,
  lw = 1.35,
  rimHighlight = true,
  frostTop = '#bae6fd',
  frostBot = '#0284c7'
): void {
  const { ctx, silhouette, flash } = art;
  if (silhouette || flash) {
    oval(art, x, y, rx, ry, rot, art.c(topHex, frostTop), stroke, lw);
    return;
  }
  const grad = ctx.createLinearGradient(x - rx * 0.4, y - ry, x + rx * 0.4, y + ry);
  grad.addColorStop(0, art.c(topHex, frostTop));
  grad.addColorStop(1, art.c(botHex, frostBot));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  ctx.fill();
  if (rimHighlight && rx >= 3.2 && ry >= 2.8) {
    ctx.save();
    ctx.globalAlpha *= 0.34;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(
      x - rx * 0.24,
      y - ry * 0.34,
      rx * 0.45,
      ry * 0.24,
      rot - 0.25,
      0,
      TAU
    );
    ctx.fill();
    ctx.restore();
  }
  if (stroke && lw > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

export function dot(
  art: MonsterArtDrawContext,
  x: number,
  y: number,
  r: number,
  fill: string,
  stroke: string | null = null,
  lw = 1.1
): void {
  const { ctx } = art;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  if (stroke && lw > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

export function rimLine(
  art: MonsterArtDrawContext,
  pts: readonly [number, number][],
  col = 'rgba(255,255,255,0.48)',
  lw = 1.1
): void {
  if (art.silhouette || art.flash) return;
  const { ctx } = art;
  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.stroke();
  ctx.restore();
}

export function glowEye(
  art: MonsterArtDrawContext,
  x: number,
  y: number,
  r: number,
  color: string,
  slant = 0
): void {
  const { ctx, silhouette, flash } = art;
  if (silhouette) return;
  const col = flash ? '#0f172a' : color;

  if (!flash && r >= 1.0) {
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.beginPath();
    ctx.ellipse(x, y + 0.15, r * 1.4, r * 1.2, slant * 0.28, 0, TAU);
    ctx.fill();
  }

  ctx.fillStyle = col;
  ctx.beginPath();
  if (slant === 0) {
    ctx.arc(x, y, r, 0, TAU);
  } else {
    ctx.moveTo(x - r * 1.35, y - slant * r * 0.68);
    ctx.lineTo(x + r * 1.35, y + slant * r * 0.68);
    ctx.lineTo(x + r * 0.52, y + r * 0.98);
    ctx.lineTo(x - r * 0.75, y + r * 0.82);
    ctx.closePath();
  }
  ctx.fill();

  if (!flash && r >= 1.15) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.36, 0, TAU);
    ctx.fill();
    if (slant !== 0) {
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.moveTo(x - r * 1.4, y - slant * r * 0.75);
      ctx.lineTo(x + r * 1.4, y + slant * r * 0.68);
      ctx.stroke();
    }
  }
}

/** 英雄同款动漫/奇幻立体眼睛（眼白+虹膜色+瞳孔+双高光+锐利上眼睑） */
export function animeEye(
  art: MonsterArtDrawContext,
  x: number,
  y: number,
  rx: number,
  ry: number,
  irisCol: string,
  angrySide = 0, // -1 left eye inner slant, +1 right eye inner slant, 0 neutral
  scleraCol = '#f8fafc'
): void {
  const { ctx, silhouette, flash } = art;
  if (silhouette) return;
  if (flash) {
    oval(art, x, y, rx * 0.9, ry * 0.8, 0, '#0f172a', null, 0);
    return;
  }
  // 眼白
  ctx.fillStyle = scleraCol;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
  // 虹膜
  ctx.fillStyle = irisCol;
  ctx.beginPath();
  ctx.ellipse(x + art.lx * 0.35, y + 0.25 + art.ly * 0.2, rx * 0.72, ry * 0.78, 0, 0, TAU);
  ctx.fill();
  // 瞳孔
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(x + art.lx * 0.4, y + 0.35 + art.ly * 0.2, rx * 0.38, ry * 0.44, 0, 0, TAU);
  ctx.fill();
  // 高光点
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x - rx * 0.28, y - ry * 0.32, Math.max(0.65, rx * 0.26), 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + rx * 0.25, y + ry * 0.28, Math.max(0.4, rx * 0.14), 0, TAU);
  ctx.fill();
  // 锐利上眼线/眉线
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  if (angrySide === 0) {
    ctx.arc(x, y + 0.1, rx * 1.05, Math.PI * 1.08, Math.PI * 1.92);
  } else {
    ctx.moveTo(x - rx * 1.1, y - ry * (0.65 - angrySide * 0.32));
    ctx.lineTo(x + rx * 1.1, y - ry * (0.65 + angrySide * 0.32));
  }
  ctx.stroke();
}

export function curvedHorn(
  art: MonsterArtDrawContext,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  wBase: number,
  fill: string,
  highlight?: string
): void {
  const { ctx, ink } = art;
  ctx.fillStyle = fill;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(x0 - wBase * 0.52, y0);
  ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.quadraticCurveTo(
    cx + wBase * 0.34,
    cy + wBase * 0.38,
    x0 + wBase * 0.52,
    y0
  );
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (!art.silhouette && !art.flash) {
    ctx.strokeStyle = highlight ?? 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(x0 - wBase * 0.12, y0 - 0.5);
    ctx.quadraticCurveTo(cx + 0.3, cy + 0.5, x1, y1);
    ctx.stroke();
  }
}

export function batWing(
  art: MonsterArtDrawContext,
  side: -1 | 1,
  x0: number,
  y0: number,
  span: number,
  h: number,
  flapAmt: number,
  boneCol: string,
  memCol: string,
  memTipCol?: string
): void {
  const { ctx, ink, silhouette, flash } = art;
  const tx = x0 + side * span;
  const ty = y0 - h + flapAmt;
  const mx1 = x0 + side * span * 0.82;
  const my1 = y0 + h * 0.24 + flapAmt * 0.45;
  const mx2 = x0 + side * span * 0.48;
  const my2 = y0 + h * 0.48 + flapAmt * 0.22;

  if (!silhouette && !flash && memTipCol) {
    const grad = ctx.createLinearGradient(x0, y0, tx, ty);
    grad.addColorStop(0, memCol);
    grad.addColorStop(1, art.c(memTipCol));
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = memCol;
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(x0 + side * span * 0.55, y0 - h * 0.88 + flapAmt * 0.5, tx, ty);
  ctx.quadraticCurveTo(x0 + side * span * 0.86, y0 - h * 0.18 + flapAmt * 0.4, mx1, my1);
  ctx.quadraticCurveTo(x0 + side * span * 0.62, y0 + h * 0.08, mx2, my2);
  ctx.quadraticCurveTo(x0 + side * span * 0.24, y0 + h * 0.16, x0, y0 + h * 0.34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = boneCol;
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  if (!silhouette && !flash) {
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x0 + side * span * 0.38, y0 - h * 0.35 + flapAmt * 0.36);
    ctx.lineTo(mx1, my1);
    ctx.moveTo(x0 + side * span * 0.26, y0 - h * 0.2 + flapAmt * 0.25);
    ctx.lineTo(mx2, my2);
    ctx.stroke();
    dot(art, x0 + side * span * 0.46, y0 - h * 0.54 + flapAmt * 0.42, 1.25, '#f8fafc', ink, 0.8);
  }
}

export function featherWing(
  art: MonsterArtDrawContext,
  side: -1 | 1,
  x0: number,
  y0: number,
  span: number,
  flapAmt: number,
  outerCol: string,
  innerCol: string
): void {
  const { ctx, ink, silhouette, flash } = art;
  ctx.fillStyle = outerCol;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(
    x0 + side * span * 0.6,
    y0 - 11 + flapAmt * 0.85,
    x0 + side * span,
    y0 - 5 + flapAmt
  );
  ctx.lineTo(x0 + side * span * 0.84, y0 - 0.5 + flapAmt * 0.72);
  ctx.lineTo(x0 + side * span * 0.92, y0 + 1.8 + flapAmt * 0.62);
  ctx.lineTo(x0 + side * span * 0.7, y0 + 3.6 + flapAmt * 0.45);
  ctx.lineTo(x0 + side * span * 0.52, y0 + 6.4 + flapAmt * 0.3);
  ctx.lineTo(x0, y0 + 4.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (!silhouette && !flash) {
    ctx.fillStyle = innerCol;
    ctx.beginPath();
    ctx.moveTo(x0 + side * 1.5, y0 + 0.4);
    ctx.quadraticCurveTo(
      x0 + side * span * 0.45,
      y0 - 4.8 + flapAmt * 0.55,
      x0 + side * span * 0.72,
      y0 - 1.5 + flapAmt * 0.55
    );
    ctx.lineTo(x0 + side * span * 0.46, y0 + 3.8 + flapAmt * 0.25);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.48)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(x0 + side * 2, y0 - 0.5);
    ctx.quadraticCurveTo(
      x0 + side * span * 0.55,
      y0 - 7 + flapAmt * 0.65,
      x0 + side * span * 0.88,
      y0 - 3.5 + flapAmt * 0.85
    );
    ctx.stroke();
  }
}

export function tatteredCape(
  art: MonsterArtDrawContext,
  wTop: number,
  wBot: number,
  yTop: number,
  yBot: number,
  flutter: number,
  fill: string,
  trimCol?: string,
  shadowFill?: string
): void {
  const { ctx, ink, silhouette, flash } = art;
  if (!silhouette && !flash && shadowFill) {
    const g = ctx.createLinearGradient(0, yTop, 0, yBot);
    g.addColorStop(0, fill);
    g.addColorStop(1, shadowFill);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = fill;
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  ctx.moveTo(-wTop, yTop);
  ctx.lineTo(wTop, yTop);
  ctx.quadraticCurveTo(
    wBot * 0.95 + flutter * 0.22,
    (yTop + yBot) * 0.55,
    wBot + flutter * 0.35,
    yBot
  );
  ctx.lineTo(wBot * 0.55 + flutter * 0.15, yBot - 2.6);
  ctx.lineTo(wBot * 0.2, yBot + 1.5);
  ctx.lineTo(0, yBot - 2.0);
  ctx.lineTo(-wBot * 0.22, yBot + 1.6);
  ctx.lineTo(-wBot * 0.58 + flutter * 0.15, yBot - 2.6);
  ctx.lineTo(-wBot + flutter * 0.35, yBot);
  ctx.quadraticCurveTo(
    -wBot * 0.95 + flutter * 0.22,
    (yTop + yBot) * 0.55,
    -wTop,
    yTop
  );
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (trimCol && !silhouette && !flash) {
    ctx.strokeStyle = trimCol;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-wTop + 1.3, yTop + 1);
    ctx.lineTo(-wBot + 2.4 + flutter * 0.26, yBot - 1.8);
    ctx.moveTo(wTop - 1.3, yTop + 1);
    ctx.lineTo(wBot - 2.4 + flutter * 0.26, yBot - 1.8);
    ctx.stroke();
  }
}

export function drawLegs(
  art: MonsterArtDrawContext,
  xOff: number,
  yTop: number,
  yBot: number,
  w: number,
  fill: string,
  bootCol?: string
): void {
  const { walk, silhouette, flash } = art;
  for (const s of [-1, 1] as const) {
    const dy = (s < 0 ? walk : -walk) * 1.5;
    const kneeShift = (s < 0 ? walk : -walk) * 0.55;
    const midY = (yTop + yBot) * 0.52;
    poly(
      art,
      [
        [s * (xOff - w * 0.52), yTop],
        [s * (xOff + w * 0.52), yTop],
        [s * (xOff + w * 0.48) + kneeShift, midY],
        [s * (xOff + w * 0.44), yBot + dy],
        [s * (xOff - w * 0.44), yBot + dy],
        [s * (xOff - w * 0.48) + kneeShift, midY],
      ],
      fill,
      art.ink,
      1.3
    );
    if (!silhouette && !flash && w >= 2.6) {
      rimLine(
        art,
        [
          [s * (xOff - w * 0.22), yTop + 1],
          [s * (xOff - w * 0.18) + kneeShift, midY],
        ],
        'rgba(255,255,255,0.28)',
        0.95
      );
    }
    if (bootCol) {
      oval(
        art,
        s * xOff + s * 0.35,
        yBot + dy,
        w * 0.72,
        2.3,
        0,
        bootCol,
        art.ink,
        1.15
      );
    }
  }
}

export function drawWeaponSword(
  art: MonsterArtDrawContext,
  x: number,
  y: number,
  ang: number,
  len: number,
  bladeCol: string,
  hiltCol: string,
  runeCol?: string
): void {
  const { ctx, ink, silhouette, flash } = art;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  poly(
    art,
    [
      [-1.7, -2],
      [1.7, -2],
      [1.5, -len + 3.5],
      [0, -len - 2.8],
      [-1.5, -len + 3.5],
    ],
    bladeCol,
    ink,
    1.25
  );
  if (!silhouette && !flash) {
    poly(
      art,
      [
        [0, -2],
        [1.7, -2],
        [1.5, -len + 3.5],
        [0, -len - 2.8],
      ],
      'rgba(15, 23, 42, 0.22)',
      'rgba(15, 23, 42, 0.22)',
      0
    );
    ctx.strokeStyle = runeCol ?? 'rgba(255,255,255,0.82)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, -3.5);
    ctx.lineTo(0, -len + 1.5);
    ctx.stroke();
  }
  poly(
    art,
    [
      [-4.4, -2.4],
      [4.4, -2.4],
      [3.7, 0.4],
      [-3.7, 0.4],
    ],
    hiltCol,
    ink,
    1.15
  );
  poly(
    art,
    [
      [-1.25, 0.4],
      [1.25, 0.4],
      [1.25, 4.0],
      [-1.25, 4.0],
    ],
    hiltCol,
    ink,
    1.0
  );
  dot(art, 0, 4.6, 1.5, hiltCol, ink, 0.95);
  ctx.restore();
}

export function drawWeaponStaff(
  art: MonsterArtDrawContext,
  x: number,
  y: number,
  ang: number,
  len: number,
  shaftCol: string,
  orbCol: string
): void {
  const { ctx, ink, pulse, silhouette, flash } = art;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.8;
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.lineTo(0, -len);
  ctx.stroke();
  ctx.strokeStyle = shaftCol;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.lineTo(0, -len);
  ctx.stroke();

  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, -len - 2.8, 4.3, 0.18, Math.PI - 0.18);
  ctx.stroke();
  ctx.strokeStyle = shaftCol;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (!silhouette && !flash) {
    ctx.save();
    ctx.globalAlpha = 0.3 + pulse * 0.22;
    dot(art, 0, -len - 3.5, 5.2 + pulse * 1.1, orbCol);
    ctx.restore();
  }
  dot(art, 0, -len - 3.5, 2.9 + pulse * 0.45, orbCol, ink, 1.15);
  if (!silhouette && !flash) {
    dot(art, -0.9, -len - 4.3, 1.0, '#ffffff');
  }
  ctx.restore();
}

export function drawWeaponAxe(
  art: MonsterArtDrawContext,
  x: number,
  y: number,
  ang: number,
  len: number,
  bladeCol: string,
  haftCol: string,
  doubleEdge = true
): void {
  const { ctx, ink, silhouette, flash } = art;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  poly(
    art,
    [
      [-1.25, 6],
      [1.25, 6],
      [1.25, -len],
      [-1.25, -len],
    ],
    haftCol,
    ink,
    1.15
  );
  poly(
    art,
    doubleEdge
      ? [
          [-7.4, -len - 1],
          [0, -len + 2.8],
          [7.4, -len - 1],
          [7.4, -len + 7.8],
          [0, -len + 4.8],
          [-7.4, -len + 7.8],
        ]
      : [
          [0, -len + 1.5],
          [7.8, -len - 1],
          [7.0, -len + 7.6],
          [0, -len + 5.2],
        ],
    bladeCol,
    ink,
    1.25
  );
  if (!silhouette && !flash) {
    rimLine(
      art,
      [
        [6.3, -len],
        [6.3, -len + 6.6],
      ],
      '#ffffff',
      1.0
    );
  }
  ctx.restore();
}

export function drawWeaponBow(
  art: MonsterArtDrawContext,
  x: number,
  y: number,
  radius: number,
  bowCol: string,
  arrowCol: string,
  glowStr = false
): void {
  const { ctx, ink, silhouette, flash } = art;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.8;
  ctx.beginPath();
  ctx.arc(0, 0, radius, -1.16, 1.16);
  ctx.stroke();
  ctx.strokeStyle = bowCol;
  ctx.lineWidth = 2.0;
  ctx.stroke();

  const tipX = Math.cos(1.16) * radius;
  const tipY = Math.sin(1.16) * radius;
  ctx.strokeStyle = glowStr && !silhouette && !flash ? arrowCol : '#cbd5e1';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(tipX, -tipY);
  ctx.lineTo(-0.5, 0);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  poly(
    art,
    [
      [-0.5, -0.75],
      [radius + 3.6, -0.75],
      [radius + 6.2, 0],
      [radius + 3.6, 0.75],
      [-0.5, 0.75],
    ],
    arrowCol,
    ink,
    0.9
  );
  ctx.restore();
}

export function drawCrystalSpike(
  art: MonsterArtDrawContext,
  x: number,
  y: number,
  ang: number,
  w: number,
  h: number,
  lightCol: string,
  darkCol: string
): void {
  const { ctx, silhouette, flash } = art;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  poly(
    art,
    [
      [0, -h],
      [w, -h * 0.2],
      [w * 0.72, h * 0.35],
      [-w * 0.72, h * 0.35],
      [-w, -h * 0.2],
    ],
    lightCol,
    art.ink,
    1.2
  );
  if (!silhouette && !flash) {
    poly(
      art,
      [
        [0, -h + 0.6],
        [w - 0.5, -h * 0.2],
        [w * 0.65, h * 0.3],
        [0, h * 0.3],
      ],
      darkCol,
      darkCol,
      0
    );
    rimLine(
      art,
      [
        [-w * 0.5, -h * 0.2],
        [0, -h + 0.8],
      ],
      '#ffffff',
      0.95
    );
  }
  ctx.restore();
}

export function drawFlameWisp(
  art: MonsterArtDrawContext,
  x: number,
  y: number,
  scale: number,
  outerCol: string,
  innerCol: string
): void {
  if (art.silhouette) return;
  const sway = Math.sin(art.t * 9 + x * 0.5 + art.phase) * 1.1 * scale;
  art.ctx.save();
  art.ctx.translate(x, y);
  art.ctx.scale(scale, scale);
  poly(
    art,
    [
      [-3.0, 0.8],
      [-2.3, -3.6],
      [sway, -8.6],
      [2.5, -3.4],
      [3.0, 0.8],
      [0, 2.3],
    ],
    outerCol,
    art.ink,
    1.0
  );
  if (!art.flash) {
    poly(
      art,
      [
        [-1.4, 0.5],
        [-0.95, -2.6],
        [sway * 0.6, -5.4],
        [1.15, -2.3],
        [1.4, 0.5],
      ],
      innerCol,
      innerCol,
      0
    );
  }
  art.ctx.restore();
}

export function drawShield(
  art: MonsterArtDrawContext,
  x: number,
  y: number,
  w: number,
  h: number,
  bodyCol: string,
  rimCol: string,
  kite = true
): void {
  const { ctx, silhouette, flash } = art;
  if (kite) {
    poly(
      art,
      [
        [x - w, y - h * 0.6],
        [x + w, y - h * 0.6],
        [x + w * 0.9, y + h * 0.25],
        [x, y + h],
        [x - w * 0.9, y + h * 0.25],
      ],
      rimCol,
      art.ink,
      1.3
    );
    if (!silhouette && !flash) {
      poly(
        art,
        [
          [x - w * 0.72, y - h * 0.42],
          [x + w * 0.72, y - h * 0.42],
          [x + w * 0.64, y + h * 0.2],
          [x, y + h * 0.76],
          [x - w * 0.64, y + h * 0.2],
        ],
        bodyCol,
        art.ink,
        0.8
      );
      dot(art, x, y - h * 0.05, Math.max(1.3, w * 0.26), rimCol, art.ink, 0.8);
    }
  } else {
    dot(art, x, y, w, rimCol, art.ink, 1.35);
    if (!silhouette && !flash) {
      dot(art, x, y, w * 0.72, bodyCol, art.ink, 0.85);
      dot(art, x, y, w * 0.28, rimCol, art.ink, 0.8);
    }
  }
  void ctx;
}

/* ============================================================================
 * 英雄 / 首领同款体态原语（Hero & Sovereign Boss Cel-Shaded Proportions）
 * 统一绘制在 y: -22 .. +16 的标准英雄比例坐标系下，确保所有魔物饱满大气、绝不“小小只”
 * ============================================================================ */

/** 背后旋转魔纹光环（首领同款） */
export function runicHaloBehind(
  art: MonsterArtDrawContext,
  y: number,
  radius: number,
  col: string,
  speed = 0.75
): void {
  if (art.silhouette || art.flash) return;
  const { ctx, t } = art;
  ctx.save();
  ctx.translate(0, y);
  ctx.rotate(t * speed + art.phase * 0.5);
  ctx.strokeStyle = art.c(col);
  ctx.globalAlpha = 0.62;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (radius - 2.4), Math.sin(a) * (radius - 2.4));
    ctx.lineTo(Math.cos(a) * (radius + 2.8), Math.sin(a) * (radius + 2.8));
    ctx.stroke();
  }
  ctx.restore();
}

/** 英雄/首领同款飘逸弧形披风 */
export function heroCape(
  art: MonsterArtDrawContext,
  opts: {
    wTop?: number;
    wBot?: number;
    yTop?: number;
    yBot?: number;
    topCol: string;
    botCol: string;
    trimCol?: string;
    jagged?: boolean;
  }
): void {
  const { ctx, ink, silhouette, flash, t, phase } = art;
  const wTop = opts.wTop ?? 8.0;
  const wBot = opts.wBot ?? 10.8;
  const yTop = opts.yTop ?? -6.0;
  const yBot = opts.yBot ?? 13.8;
  const flutter = Math.sin(t * 4.0 + phase) * 2.1;

  if (!silhouette && !flash) {
    const g = ctx.createLinearGradient(0, yTop, 0, yBot);
    g.addColorStop(0, art.c(opts.topCol));
    g.addColorStop(1, art.c(opts.botCol));
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = art.c(opts.topCol);
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-wTop, yTop);
  ctx.quadraticCurveTo(-wBot * 1.15 + flutter * 0.45, (yTop + yBot) * 0.55, -wBot + flutter * 0.35, yBot);
  if (opts.jagged) {
    ctx.lineTo(-wBot * 0.52, yBot - 2.5);
    ctx.lineTo(0, yBot + 1.8);
    ctx.lineTo(wBot * 0.52, yBot - 2.5);
  } else {
    ctx.quadraticCurveTo(0, yBot + 2.2, wBot - flutter * 0.35, yBot);
  }
  if (opts.jagged) {
    ctx.lineTo(wBot - flutter * 0.35, yBot);
  }
  ctx.quadraticCurveTo(wBot * 1.15 - flutter * 0.45, (yTop + yBot) * 0.55, wTop, yTop);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (opts.trimCol && !silhouette && !flash) {
    ctx.strokeStyle = art.c(opts.trimCol);
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(-wTop + 1.2, yTop + 1.2);
    ctx.quadraticCurveTo(-wBot * 1.0 + flutter * 0.4, (yTop + yBot) * 0.55, -wBot + 2.0 + flutter * 0.3, yBot - 1.5);
    ctx.moveTo(wTop - 1.2, yTop + 1.2);
    ctx.quadraticCurveTo(wBot * 1.0 - flutter * 0.4, (yTop + yBot) * 0.55, wBot - 2.0 - flutter * 0.3, yBot - 1.5);
    ctx.stroke();
  }
}

/** 英雄同款双脚战靴（带靴口翻边与行走错位） */
export function heroBoots(
  art: MonsterArtDrawContext,
  opts: {
    xOff?: number;
    yTop?: number;
    bootCol: string;
    cuffCol?: string;
    wide?: boolean;
  }
): void {
  const { ctx, ink, walk, silhouette, flash } = art;
  const xOff = opts.xOff ?? 4.2;
  const yTop = opts.yTop ?? 7.8;
  const bw = opts.wide ? 5.6 : 4.8;
  const bh = opts.wide ? 6.2 : 5.6;

  for (const s of [-1, 1] as const) {
    const dy = (s < 0 ? walk : -walk) * 1.65;
    const bx = s * xOff;
    const by = yTop + dy * 0.55;
    ctx.fillStyle = art.c(opts.bootCol);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.roundRect(bx - bw * 0.5, by, bw, bh, 2.0);
    ctx.fill();
    if (!silhouette && !flash) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bx - bw * 0.42, by + bh - 1.5, bw * 0.84, 1.35);
    }
    ctx.stroke();
    if (opts.cuffCol && !silhouette && !flash) {
      ctx.fillStyle = art.c(opts.cuffCol);
      ctx.fillRect(bx - bw * 0.38, by + 0.6, bw * 0.76, 1.7);
    }
  }
}

/** 英雄/首领同款 V 形收腰战甲/长袍躯干（含胸口高光三角、腰带扣、可选星芒胸核） */
export function heroArmorTorso(
  art: MonsterArtDrawContext,
  opts: {
    wTop?: number;
    wWaist?: number;
    wBot?: number;
    yTop?: number;
    yBot?: number;
    topCol: string;
    botCol: string;
    beltCol?: string;
    buckleCol?: string;
    coreCol?: string;
    tabardCol?: string;
    robe?: boolean;
  }
): void {
  const { ctx, ink, silhouette, flash } = art;
  const wTop = opts.wTop ?? 7.8;
  const wWaist = opts.wWaist ?? 6.4;
  const wBot = opts.wBot ?? 9.2;
  const yTop = opts.yTop ?? -6.2;
  const yBot = opts.yBot ?? 9.6;

  if (!silhouette && !flash) {
    const g = ctx.createLinearGradient(0, yTop, 0, yBot);
    g.addColorStop(0, art.c(opts.topCol));
    g.addColorStop(1, art.c(opts.botCol));
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = art.c(opts.topCol);
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.moveTo(-wTop, yTop);
  ctx.lineTo(wTop, yTop);
  if (opts.robe) {
    ctx.quadraticCurveTo(wBot * 0.96, (yTop + yBot) * 0.5, wBot, yBot);
    ctx.quadraticCurveTo(0, yBot + 2.2, -wBot, yBot);
    ctx.quadraticCurveTo(-wBot * 0.96, (yTop + yBot) * 0.5, -wTop, yTop);
  } else {
    ctx.quadraticCurveTo(wTop * 1.02, (yTop + yBot) * 0.38, wWaist, (yTop + yBot) * 0.52);
    ctx.lineTo(wBot, yBot);
    ctx.quadraticCurveTo(0, yBot + 2.0, -wBot, yBot);
    ctx.lineTo(-wWaist, (yTop + yBot) * 0.52);
    ctx.quadraticCurveTo(-wTop * 1.02, (yTop + yBot) * 0.38, -wTop, yTop);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (!silhouette && !flash) {
    // 下摆深色 cel 阴影折层
    const waistY = yTop + (yBot - yTop) * 0.56;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.24)';
    ctx.beginPath();
    ctx.moveTo(-wWaist * 0.96, waistY);
    ctx.lineTo(wWaist * 0.96, waistY);
    ctx.lineTo(wBot * 0.96, yBot - 0.3);
    ctx.quadraticCurveTo(0, yBot + 1.8, -wBot * 0.96, yBot - 0.3);
    ctx.closePath();
    ctx.fill();

    // 胸口立体亮面 V 型折面
    ctx.fillStyle = 'rgba(255,255,255,0.24)';
    ctx.beginPath();
    ctx.moveTo(-wTop * 0.65, yTop + 0.8);
    ctx.lineTo(0, yTop + (yBot - yTop) * 0.44);
    ctx.lineTo(wTop * 0.65, yTop + 0.8);
    ctx.closePath();
    ctx.fill();

    if (opts.tabardCol) {
      ctx.fillStyle = art.c(opts.tabardCol);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-2.6, yTop + 1.2);
      ctx.lineTo(2.6, yTop + 1.2);
      ctx.lineTo(3.4, yBot + 0.4);
      ctx.lineTo(-3.4, yBot + 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 腰带与金属带扣
    if (opts.beltCol) {
      const beltY = yTop + (yBot - yTop) * 0.52;
      ctx.fillStyle = art.c(opts.beltCol);
      ctx.fillRect(-wWaist - 0.3, beltY, (wWaist + 0.3) * 2, 2.3);
      if (opts.buckleCol) {
        ctx.fillStyle = art.c(opts.buckleCol);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 0.95;
        ctx.beginPath();
        ctx.roundRect(-2.1, beltY - 0.45, 4.2, 3.2, 0.8);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 首领同款菱形胸核宝石
    if (opts.coreCol) {
      const cy = yTop + (yBot - yTop) * 0.28;
      ctx.fillStyle = art.c(opts.coreCol);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(0, cy - 3.0);
      ctx.lineTo(2.6, cy);
      ctx.lineTo(0, cy + 3.0);
      ctx.lineTo(-2.6, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
}

/** 英雄/首领同款翼形肩甲 / 圆肩甲 */
export function heroPauldrons(
  art: MonsterArtDrawContext,
  opts: {
    xOff?: number;
    y?: number;
    topCol: string;
    botCol: string;
    trimCol?: string;
    winged?: boolean;
  }
): void {
  const { ctx, ink, silhouette, flash } = art;
  const xOff = opts.xOff ?? 7.8;
  const y = opts.y ?? -4.0;
  for (const s of [-1, 1] as const) {
    if (opts.winged) {
      gradPoly(
        art,
        [
          [s * (xOff - 1.5), y - 2.6],
          [s * (xOff + 6.5), y - 6.0],
          [s * (xOff + 4.4), y + 2.2],
          [s * (xOff - 0.8), y + 2.8],
        ],
        opts.topCol,
        opts.botCol,
        ink,
        1.35
      );
      if (opts.trimCol && !silhouette && !flash) {
        poly(
          art,
          [
            [s * (xOff + 2.4), y - 4.4],
            [s * (xOff + 8.6), y - 8.0],
            [s * (xOff + 5.2), y - 1.8],
          ],
          art.c(opts.trimCol),
          ink,
          1.1
        );
      }
    } else {
      gradOval(art, s * xOff, y, 3.8, 3.2, s * -0.22, opts.topCol, opts.botCol, ink, 1.35);
      if (opts.trimCol && !silhouette && !flash) {
        rimLine(
          art,
          [
            [s * (xOff - 1.5), y - 1.8],
            [s * (xOff + 1.8), y - 1.5],
          ],
          art.c(opts.trimCol),
          1.05
        );
      }
    }
  }
}

/** 首领同款雕刻战盔（V 棱颌线 + 深暗面甲槽 + 锐利发光目瞳 + 可选王冠/侧翼角） */
export function bossVisorHelm(
  art: MonsterArtDrawContext,
  opts: {
    topCol: string;
    botCol: string;
    eyeCol: string;
    trimCol?: string;
    horns?: 'swept' | 'curved' | 'crown' | 'plume' | 'none';
    yOff?: number;
  }
): void {
  const { ctx, ink, silhouette, flash, lx, ly } = art;
  const y = opts.yOff ?? 0;

  // 颈领护环
  ctx.fillStyle = art.c(opts.botCol);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.15;
  ctx.fillRect(-3.6, -8.5 + y, 7.2, 2.8);

  // V 棱颌线战盔主体
  if (!silhouette && !flash) {
    const g = ctx.createLinearGradient(-7, -21 + y, 7, -6 + y);
    g.addColorStop(0, art.c(opts.topCol));
    g.addColorStop(1, art.c(opts.botCol));
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = art.c(opts.topCol);
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-6.6, -15.6 + y);
  ctx.quadraticCurveTo(0, -21.0 + y, 6.6, -15.6 + y);
  ctx.lineTo(5.6, -8.8 + y);
  ctx.lineTo(0, -6.0 + y);
  ctx.lineTo(-5.6, -8.8 + y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  if (!silhouette && !flash) {
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(0, -14.8 + y, 4.4, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }

  // 深暗护目槽
  ctx.fillStyle = '#090d16';
  ctx.beginPath();
  ctx.moveTo(-5.0, -13.6 + y);
  ctx.lineTo(5.0, -13.6 + y);
  ctx.lineTo(3.8, -9.8 + y);
  ctx.lineTo(0, -8.8 + y);
  ctx.lineTo(-3.8, -9.8 + y);
  ctx.closePath();
  ctx.fill();

  // 锐利发光面甲瞳光
  if (!silhouette) {
    const ex = lx * 1.15;
    const ey = ly * 0.7;
    ctx.fillStyle = flash ? '#0f172a' : opts.eyeCol;
    for (const s of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(ex + s * 1.0, -11.4 + y + ey);
      ctx.lineTo(ex + s * 3.8, -12.6 + y + ey);
      ctx.lineTo(ex + s * 3.1, -10.6 + y + ey);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 头盔角饰 / 羽冠 / 王冠
  const trim = art.c(opts.trimCol ?? opts.topCol);
  if (opts.horns === 'swept') {
    for (const s of [-1, 1] as const) {
      ctx.fillStyle = trim;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(s * 4.5, -15.8 + y);
      ctx.quadraticCurveTo(s * 11.4, -20.5 + y, s * 10.2, -25.4 + y);
      ctx.quadraticCurveTo(s * 7.6, -19.8 + y, s * 3.2, -17.6 + y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (opts.horns === 'curved') {
    curvedHorn(art, -4.4, -16 + y, -10.5, -19 + y, -9.2, -24.2 + y, 2.2, trim, '#ffffff');
    curvedHorn(art, 4.4, -16 + y, 10.5, -19 + y, 9.2, -24.2 + y, 2.2, trim, '#ffffff');
  } else if (opts.horns === 'crown') {
    poly(
      art,
      [
        [-5.4, -17.4 + y],
        [-7.2, -23.0 + y],
        [-2.4, -19.0 + y],
        [0, -24.6 + y],
        [2.4, -19.0 + y],
        [7.2, -23.0 + y],
        [5.4, -17.4 + y],
      ],
      trim,
      ink,
      1.25
    );
    if (!silhouette && !flash) dot(art, 0, -19.5 + y, 1.4, opts.eyeCol);
  } else if (opts.horns === 'plume') {
    gradPoly(
      art,
      [
        [-4.2, -18.5 + y],
        [0, -24.8 + y],
        [4.2, -18.5 + y],
        [2.2, -16.8 + y],
        [-2.2, -16.8 + y],
      ],
      opts.trimCol ?? '#f87171',
      '#991b1b',
      ink,
      1.25
    );
  }
}

/** 英雄同款饱满大头奇幻魔物头部（圆润下颌 + 大动漫眼 + 尖耳/兽耳 + 碎发/兜帽） */
export function chibiFaceHead(
  art: MonsterArtDrawContext,
  opts: {
    skinTop: string;
    skinBot: string;
    eyeCol: string;
    ears?: 'pointed' | 'round' | 'cat' | 'none';
    earCol?: string;
    angry?: boolean;
    fangs?: boolean;
    maskCol?: string;
    hairCol?: string;
    hoodCol?: string;
    hoodBot?: string;
    yOff?: number;
  }
): void {
  const { ctx, ink, silhouette, flash, lx, ly } = art;
  const y = opts.yOff ?? 0;

  // 耳朵
  if (opts.ears === 'pointed') {
    for (const s of [-1, 1] as const) {
      poly(
        art,
        [
          [s * 6.8, -12.5 + y],
          [s * 13.6, -15.6 + y],
          [s * 7.2, -8.8 + y],
        ],
        art.c(opts.earCol ?? opts.skinTop),
        ink,
        1.25
      );
    }
  } else if (opts.ears === 'round') {
    for (const s of [-1, 1] as const) {
      oval(art, s * 7.6, -11.2 + y, 2.0, 2.4, 0, art.c(opts.earCol ?? opts.skinBot), ink, 1.2);
    }
  } else if (opts.ears === 'cat') {
    for (const s of [-1, 1] as const) {
      poly(
        art,
        [
          [s * 3.8, -16.2 + y],
          [s * 7.6, -22.0 + y],
          [s * 7.6, -13.5 + y],
        ],
        art.c(opts.earCol ?? opts.skinTop),
        ink,
        1.25
      );
    }
  }

  // 饱满下颌头型（与玩家同款大头萌感比例）
  if (!silhouette && !flash) {
    const hg = ctx.createLinearGradient(0, -19.2 + y, 0, -4.5 + y);
    hg.addColorStop(0, art.c(opts.skinTop));
    hg.addColorStop(1, art.c(opts.skinBot));
    ctx.fillStyle = hg;
  } else {
    ctx.fillStyle = art.c(opts.skinTop);
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.moveTo(-7.8, -12.6 + y);
  ctx.bezierCurveTo(-8.0, -19.4 + y, 8.0, -19.4 + y, 7.8, -12.6 + y);
  ctx.bezierCurveTo(7.7, -6.2 + y, 4.0, -4.2 + y, 0, -4.2 + y);
  ctx.bezierCurveTo(-4.0, -4.2 + y, -7.7, -6.2 + y, -7.8, -12.6 + y);
  ctx.closePath();
  ctx.fill();
  if (!silhouette && !flash) {
    // 下颌暖/冷影新月与刘海额影
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.beginPath();
    ctx.moveTo(-7.3, -9.2 + y);
    ctx.quadraticCurveTo(0, -5.2 + y, 7.3, -9.2 + y);
    ctx.bezierCurveTo(6.6, -5.6 + y, 3.4, -4.4 + y, 0, -4.4 + y);
    ctx.bezierCurveTo(-3.4, -4.4 + y, -6.6, -5.6 + y, -7.3, -9.2 + y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(15, 23, 42, 0.13)';
    ctx.beginPath();
    ctx.ellipse(0, -14.4 + y, 6.2, 2.0, 0, 0, Math.PI);
    ctx.fill();
  }
  ctx.stroke();

  // 面部遮罩 / 面巾
  if (opts.maskCol) {
    poly(
      art,
      [
        [-6.6, -9.2 + y],
        [6.6, -9.2 + y],
        [4.8, -4.6 + y],
        [0, -4.1 + y],
        [-4.8, -4.6 + y],
      ],
      art.c(opts.maskCol),
      ink,
      1.15
    );
  }

  // 动漫灵动大眼
  const ex = lx * 1.3;
  const ey = -11.0 + y + ly * 0.7;
  animeEye(art, ex - 3.1, ey, 1.95, 2.25, opts.eyeCol, opts.angry ? -1 : 0);
  animeEye(art, ex + 3.1, ey, 1.95, 2.25, opts.eyeCol, opts.angry ? 1 : 0);

  // 嘴部 / 俏皮小獠牙
  if (!opts.maskCol && !silhouette && !flash) {
    if (opts.fangs) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(ex - 2.6, ey + 3.6);
      ctx.quadraticCurveTo(ex, ey + 4.3, ex + 2.6, ey + 3.6);
      ctx.stroke();
      poly(art, [[ex - 2.2, ey + 3.7], [ex - 1.5, ey + 2.0], [ex - 0.8, ey + 3.8]], '#ffffff', ink, 0.7);
      poly(art, [[ex + 0.8, ey + 3.8], [ex + 1.5, ey + 2.0], [ex + 2.2, ey + 3.7]], '#ffffff', ink, 0.7);
    } else {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.arc(ex, ey + 3.0, 1.1, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }
  }

  // 刘海/发冠 或 兜帽
  if (opts.hoodCol) {
    gradPoly(
      art,
      [
        [-8.6, -12.5 + y],
        [-5.0, -19.8 + y],
        [0, -23.4 + y],
        [5.0, -19.8 + y],
        [8.6, -12.5 + y],
        [6.4, -14.8 + y],
        [0, -16.8 + y],
        [-6.4, -14.8 + y],
      ],
      opts.hoodCol,
      opts.hoodBot ?? opts.hoodCol,
      ink,
      1.35
    );
  } else if (opts.hairCol) {
    poly(
      art,
      [
        [-8.0, -13.2 + y],
        [-6.8, -18.5 + y],
        [-3.0, -17.0 + y],
        [0, -20.5 + y],
        [3.0, -17.0 + y],
        [6.8, -18.5 + y],
        [8.0, -13.2 + y],
        [5.2, -13.8 + y],
        [2.6, -15.6 + y],
        [0, -13.2 + y],
        [-2.6, -15.6 + y],
        [-5.2, -13.8 + y],
      ],
      art.c(opts.hairCol),
      ink,
      1.2
    );
    if (!silhouette && !flash) {
      ctx.strokeStyle = 'rgba(255,255,255,0.52)';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.arc(-2.6, -16.2 + y, 3.0, Math.PI * 1.18, Math.PI * 1.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(2.6, -16.2 + y, 3.0, Math.PI * 1.35, Math.PI * 1.82);
      ctx.stroke();
    }
  }
}
