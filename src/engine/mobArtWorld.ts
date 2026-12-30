import {
  animeEye,
  batWing,
  bossVisorHelm,
  chibiFaceHead,
  curvedHorn,
  dot,
  drawCrystalSpike,
  drawFlameWisp,
  drawLegs,
  drawShield,
  drawWeaponAxe,
  drawWeaponBow,
  drawWeaponStaff,
  drawWeaponSword,
  featherWing,
  glowEye,
  gradOval,
  gradPoly,
  heroArmorTorso,
  heroBoots,
  heroCape,
  heroPauldrons,
  oval,
  poly,
  rimLine,
  runicHaloBehind,
  tatteredCape,
  type MonsterArtDrawContext,
  type MonsterArtDrawer,
} from './mobArtHelpers';

const TAU = Math.PI * 2;

export const WORLD_MONSTER_ART: Record<string, MonsterArtDrawer> = {
  // 1. 史莱姆 — 王冠果冻精灵王风格：饱满高挑半透明凝胶体、宝石核心、英雄同款灵动大眼与小金冠芽
  '史莱姆': (a: MonsterArtDrawContext) => {
    const { ctx, c, ink, pulse, lx, ly, silhouette, flash } = a;
    const sq = 1 + Math.sin(a.t * 4.5 + a.phase) * 0.06;
    ctx.save();
    ctx.scale(sq, 2 - sq);

    if (!silhouette && !flash) {
      const g = ctx.createLinearGradient(0, -19, 0, 14);
      g.addColorStop(0, c('#bbf7d0', '#e0f2fe'));
      g.addColorStop(0.42, c('#22c55e', '#38bdf8'));
      g.addColorStop(1, c('#15803d', '#0369a1'));
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = c('#22c55e', '#38bdf8');
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(-14.8, 7.5);
    ctx.bezierCurveTo(-16.2, -7.2, -7.5, -15.5, 0, -16.8);
    ctx.bezierCurveTo(7.5, -15.5, 16.2, -7.2, 14.8, 7.5);
    ctx.bezierCurveTo(13.2, 13.8, 6.2, 14.2, 0, 14.2);
    ctx.bezierCurveTo(-6.2, 14.2, -13.2, 13.8, -14.8, 7.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 顶部水滴芽冠
    gradPoly(a, [[-3.2, -15.2], [0, -21.8], [3.2, -15.2], [1.4, -13.8], [-1.4, -13.8]], '#86efac', '#16a34a');

    if (!silhouette && !flash) {
      oval(a, 0.2, 4.5, 9.4, 5.4, 0, c('#4ade80', '#7dd3fc'), null, 0);
      // 菱形果冻星核
      poly(a, [[0, 1.2], [2.8, 4.5], [0, 7.8], [-2.8, 4.5]], c('#166534', '#0284c7'), ink, 0.85);
      dot(a, 6.2, -4.5 + pulse * 1.2, 2.0, c('#dcfce7', '#e0f2fe'));
      dot(a, -7.2, 2.5 - pulse * 1.0, 1.5, c('#bbf7d0', '#bae6fd'));
      oval(a, -5.8, -8.5, 4.6, 2.0, -0.45, c('#f0fdf4', '#f0f9ff'), null, 0);
      dot(a, -2.4, -11.4, 1.15, '#ffffff');
      rimLine(a, [[-11.8, -2.0], [-7.5, -10.8], [-1.5, -13.6]], 'rgba(255,255,255,0.52)', 1.25);
    }

    const ex = lx * 2.0;
    const ey = -1.5 + ly * 1.0;
    animeEye(a, ex - 4.0, ey, 2.35, 2.75, c('#16a34a', '#0284c7'));
    animeEye(a, ex + 4.0, ey, 2.35, 2.75, c('#16a34a', '#0284c7'));
    if (!silhouette && !flash) {
      oval(a, ex - 7.2, ey + 3.0, 1.8, 1.0, 0, 'rgba(251, 113, 133, 0.55)', null, 0);
      oval(a, ex + 7.2, ey + 3.0, 1.8, 1.0, 0, 'rgba(251, 113, 133, 0.55)', null, 0);
      ctx.strokeStyle = '#052e16';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(ex, ey + 3.8, 2.1, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }
    ctx.restore();
  },

  // 2. 野狼 — 疾风苍影战狼人（半直立英雄体格狼妖：大狼首、动漫金瞳、银紫肩鬃、利爪战姿）
  '野狼': (a: MonsterArtDrawContext) => {
    const { c, flip, walk } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);

    // 蓬松巨型狼尾
    gradPoly(
      a,
      [[-5, 3], [-16.5, -6.5 - walk * 1.8], [-15.2, 0.8 - walk], [-16.8, 5.2 - walk], [-5, 8]],
      '#a78bfa',
      '#4c1d95'
    );
    heroBoots(a, { xOff: 4.5, yTop: 8.0, bootCol: '#3b0764', cuffCol: '#a78bfa' });
    heroArmorTorso(a, {
      wTop: 7.5,
      wWaist: 5.8,
      wBot: 8.0,
      yTop: -5.5,
      yBot: 9.2,
      topCol: '#7c3aed',
      botCol: '#3b0764',
      beltCol: '#1e1b4b',
      buckleCol: '#c4b5fd',
    });
    // 厚实肩颈狼鬃
    gradPoly(
      a,
      [[-10.5, -5.5], [-6.5, -9.2], [6.5, -9.2], [10.5, -5.5], [7.8, 0.5], [0, 3.2], [-7.8, 0.5]],
      '#ddd6fe',
      '#6d28d9'
    );
    // 尖狼耳
    poly(a, [[-6.5, -14.5], [-9.2, -23.0], [-2.0, -16.8]], c('#6d28d9'));
    poly(a, [[6.5, -14.5], [9.2, -23.0], [2.0, -16.8]], c('#7c3aed'));
    if (!a.silhouette && !a.flash) {
      poly(a, [[-5.8, -15.5], [-7.8, -20.5], [-3.2, -16.8]], '#f5d0fe', a.ink, 0);
      poly(a, [[5.8, -15.5], [7.8, -20.5], [3.2, -16.8]], '#f5d0fe', a.ink, 0);
    }
    // 狼首主体 + 立体吻部 + 锐利金眸
    gradOval(a, 0, -11.6, 7.6, 6.2, 0, '#a78bfa', '#5b21b6');
    gradPoly(a, [[1.5, -11.5], [12.5, -10.8], [15.4, -7.2], [11.5, -4.5], [1.5, -5.5]], '#ddd6fe', '#7c3aed');
    dot(a, 14.6, -7.8, 1.45, a.ink);
    if (!a.silhouette && !a.flash) {
      poly(a, [[8.2, -5.0], [9.4, -2.5], [10.6, -5.0]], '#ffffff', a.ink, 0.7);
      poly(a, [[11.0, -5.2], [12.0, -3.0], [13.0, -5.2]], '#ffffff', a.ink, 0.65);
    }
    animeEye(a, -1.8, -12.6, 1.9, 2.2, '#facc15', -1);
    animeEye(a, 5.2, -12.6, 1.9, 2.2, '#facc15', 1);
    // 狼爪挥击
    gradPoly(a, [[7.5, -2], [14.5, 1.5 + walk], [12.5, 5.2 + walk], [7.0, 2.8]], '#c4b5fd', '#5b21b6');
    a.ctx.restore();
  },

  // 3. 哥布林 — 英雄同款饱满Q版掠夺者：尖长绿耳、猩红盗巾、皮革护胸、战靴与厚刃弯刀
  '哥布林': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    heroCape(a, { wTop: 6.5, wBot: 9.2, yTop: -5.5, yBot: 12.2, topCol: '#991b1b', botCol: '#450a0a', jagged: true });
    heroBoots(a, { xOff: 4.0, yTop: 8.2, bootCol: '#78350f', cuffCol: '#fbbf24' });
    heroArmorTorso(a, {
      wTop: 7.4,
      wWaist: 5.8,
      wBot: 8.4,
      yTop: -5.5,
      yBot: 9.4,
      topCol: '#d97706',
      botCol: '#78350f',
      beltCol: '#1e293b',
      buckleCol: '#fbbf24',
    });
    heroPauldrons(a, { xOff: 7.8, y: -3.5, topCol: '#a3e635', botCol: '#4d7c0f' });
    chibiFaceHead(a, {
      skinTop: '#bef264',
      skinBot: '#65a30d',
      eyeCol: '#f59e0b',
      ears: 'pointed',
      earCol: '#84cc16',
      angry: true,
      fangs: true,
      hoodCol: '#ef4444',
      hoodBot: '#991b1b',
    });
    if (!a.silhouette && !a.flash) {
      dot(a, -10.8, -11.5, 1.5, '#fbbf24', a.ink, 0.8);
    }
    drawWeaponSword(a, 10.6, 2.0, 0.45 + Math.sin(a.phase) * 0.16, 15.5, c('#f1f5f9'), c('#f59e0b'));
    a.ctx.restore();
  },

  // 4. 骷髅战士 — 英雄比例骨甲剑士：红披风、骨甲胸铠、双角骷髅头盔、风筝盾与大剑
  '骷髅战士': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    heroCape(a, { wTop: 7.2, wBot: 10.2, yTop: -5.8, yBot: 13.2, topCol: '#b91c1c', botCol: '#450a0a', trimCol: '#fca5a5', jagged: true });
    heroBoots(a, { xOff: 4.1, yTop: 8.0, bootCol: '#475569', cuffCol: '#cbd5e1' });
    heroArmorTorso(a, {
      wTop: 7.6,
      wWaist: 5.8,
      wBot: 8.6,
      yTop: -5.8,
      yBot: 9.2,
      topCol: '#f1f5f9',
      botCol: '#64748b',
      beltCol: '#1e293b',
      buckleCol: '#94a3b8',
      tabardCol: '#991b1b',
    });
    heroPauldrons(a, { xOff: 8.0, y: -3.8, topCol: '#e2e8f0', botCol: '#475569', trimCol: '#94a3b8' });
    bossVisorHelm(a, {
      topCol: '#f8fafc',
      botCol: '#94a3b8',
      eyeCol: '#38bdf8',
      trimCol: '#cbd5e1',
      horns: 'curved',
    });
    drawShield(a, -9.8, 1.5, 4.4, 6.4, c('#334155'), c('#cbd5e1'), true);
    drawWeaponSword(a, 10.2, 2.0, 0.35 + Math.sin(a.phase) * 0.14, 16.5, c('#f8fafc'), c('#92400e'), '#38bdf8');
    a.ctx.restore();
  },

  // 5. 暗影法师 — 首领同款浮空奥术魔导：背后魔纹光环、流光尖顶巫帽、长袍与秘法魔杖
  '暗影法师': (a: MonsterArtDrawContext) => {
    const { c, pulse, t } = a;
    const hover = Math.sin(t * 3.4 + a.phase) * 1.6;
    a.ctx.save();
    a.ctx.translate(0, hover);
    runicHaloBehind(a, -10, 14.5, '#e879f9', 0.8);
    heroCape(a, { wTop: 7.6, wBot: 11.4, yTop: -6.0, yBot: 14.5, topCol: '#581c87', botCol: '#1e1b4b', trimCol: '#e879f9', jagged: true });
    heroArmorTorso(a, {
      wTop: 7.4,
      wWaist: 6.2,
      wBot: 9.8,
      yTop: -5.8,
      yBot: 12.2,
      topCol: '#7e22ce',
      botCol: '#3b0764',
      tabardCol: '#e879f9',
      coreCol: '#f0abfc',
      robe: true,
    });
    heroPauldrons(a, { xOff: 8.0, y: -4.2, topCol: '#a855f7', botCol: '#4c1d95', trimCol: '#f0abfc', winged: true });
    chibiFaceHead(a, {
      skinTop: '#312e81',
      skinBot: '#090d16',
      eyeCol: '#f0abfc',
      angry: true,
      hoodCol: '#9333ea',
      hoodBot: '#3b0764',
    });
    // 玩家法师同款宽檐大尖帽
    gradPoly(a, [[-12.2, -16.5], [12.2, -16.5], [8.5, -14.2], [-8.5, -14.2]], '#a855f7', '#4c1d95');
    gradPoly(a, [[-8.0, -16.5], [2.5, -28.0], [5.5, -24.5], [8.0, -16.5]], '#9333ea', '#3b0764');

    const oa = t * 2.6 + a.phase;
    dot(a, Math.cos(oa) * 13.5, -3 + Math.sin(oa) * 5.2, 2.7, c('#f0abfc'), a.ink, 1.0);
    drawWeaponStaff(a, 10.6, 3.2, 0.22 + pulse * 0.08, 17.5, c('#3b0764'), c('#e879f9'));
    a.ctx.restore();
  },

  // 6. 石巨人 — 首领比例花岗岩重甲巨像：翼型岩肩、发光星核胸膛、岩石面甲与巨拳
  '石巨人': (a: MonsterArtDrawContext) => {
    const { c, walk } = a;
    heroBoots(a, { xOff: 5.4, yTop: 8.0, bootCol: '#475569', cuffCol: '#94a3b8', wide: true });
    heroArmorTorso(a, {
      wTop: 10.8,
      wWaist: 7.8,
      wBot: 10.2,
      yTop: -6.8,
      yBot: 9.8,
      topCol: '#cbd5e1',
      botCol: '#475569',
      beltCol: '#334155',
      buckleCol: '#38bdf8',
      coreCol: '#7dd3fc',
    });
    heroPauldrons(a, { xOff: 10.2, y: -4.5, topCol: '#94a3b8', botCol: '#334155', trimCol: '#22c55e', winged: true });
    // 双巨拳
    gradPoly(a, [[-16.8, -1 + walk], [-10.8, -2], [-10.8, 9.2 + walk], [-16.8, 8.2]], '#94a3b8', '#334155');
    gradPoly(a, [[16.8, -1 - walk], [10.8, -2], [10.8, 9.2 - walk], [16.8, 8.2]], '#94a3b8', '#334155');
    bossVisorHelm(a, {
      topCol: '#e2e8f0',
      botCol: '#475569',
      eyeCol: '#38bdf8',
      trimCol: '#22c55e',
      horns: 'none',
    });
  },

  // 7. 炎魔 — 首领同款炽焰魔王：火焰魔翼、熔岩金核胸甲、弯角面盔与烈焰重剑
  '炎魔': (a: MonsterArtDrawContext) => {
    const { c, flap } = a;
    runicHaloBehind(a, -11, 15.0, '#fb923c', -0.9);
    batWing(a, -1, -5, -4, 18.0, 13.0, flap * 2.5, c('#7f1d1d'), c('#e11d48'), '#fb923c');
    batWing(a, 1, -5, -4, 18.0, 13.0, flap * 2.5, c('#7f1d1d'), c('#e11d48'), '#fb923c');
    heroBoots(a, { xOff: 4.6, yTop: 8.0, bootCol: '#450a0a', cuffCol: '#fb923c' });
    heroArmorTorso(a, {
      wTop: 8.8,
      wWaist: 6.4,
      wBot: 9.2,
      yTop: -6.2,
      yBot: 9.4,
      topCol: '#e11d48',
      botCol: '#4c0519',
      beltCol: '#1c1917',
      buckleCol: '#fbbf24',
      coreCol: '#fef08a',
    });
    heroPauldrons(a, { xOff: 8.6, y: -4.2, topCol: '#fb7185', botCol: '#881337', trimCol: '#f97316', winged: true });
    drawFlameWisp(a, -11.5, -9.5, 0.9, '#f97316', '#fef08a');
    drawFlameWisp(a, 11.5, -9.5, 0.9, '#f97316', '#fef08a');
    bossVisorHelm(a, {
      topCol: '#be123c',
      botCol: '#4c0519',
      eyeCol: '#fef08a',
      trimCol: '#fb923c',
      horns: 'curved',
    });
    drawWeaponSword(a, 11.2, 2.0, 0.35, 17.5, c('#fb923c'), c('#450a0a'), '#fef08a');
  },

  // 8. 熔岩幼龙 — 霸气幼龙领主：展开双火翼、强壮龙躯、金腹鳞、大龙头角与尾焰
  '熔岩幼龙': (a: MonsterArtDrawContext) => {
    const { c, flip, flap, pulse } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    batWing(a, -1, -2, -5, 18.5, 13.5, flap * 2.8, c('#9a3412'), c('#fb923c'), '#fde047');
    batWing(a, 1, 1, -6, 15.0, 11.5, -flap * 2.2, c('#9a3412'), c('#f97316'), '#fbbf24');
    gradPoly(a, [[-6, 6], [-17.5, 10.5], [-19.5, 2.5], [-13, 5.5], [-5, 2]], '#ea580c', '#7c2d12');
    drawFlameWisp(a, -19.2, 2.0, 1.0 + pulse * 0.15, '#f97316', '#fef08a');
    heroBoots(a, { xOff: 4.2, yTop: 8.2, bootCol: '#7c2d12', cuffCol: '#fbbf24' });
    gradOval(a, -1.0, 2.5, 9.6, 8.0, -0.15, '#fb923c', '#9a3412');
    gradOval(a, 1.8, 4.2, 5.8, 5.0, -0.15, '#fed7aa', '#fdba74', a.ink, 1.0, false);
    // 昂扬大龙头
    gradPoly(a, [[-3.5, -14.8], [11.5, -14.0], [16.5, -7.8], [8.8, -4.5], [-3.5, -7.2]], '#fb923c', '#c2410c');
    curvedHorn(a, -1.0, -14.2, -6.5, -21.5, -9.8, -23.2, 2.4, c('#7c2d12'), '#fbbf24');
    curvedHorn(a, 4.5, -14.0, 1.0, -21.0, -2.0, -22.6, 2.2, c('#7c2d12'), '#fbbf24');
    animeEye(a, 7.2, -9.8, 2.1, 2.3, '#f59e0b', 1, '#fef08a');
    a.ctx.restore();
  },

  // 9. 灰烬骑士 — 皇室重装铁骑（与玩家圣骑/首领同级颜值：大红披风、银白战甲、羽盔、鸢盾大剑）
  '灰烬骑士': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    heroCape(a, { wTop: 7.8, wBot: 11.0, yTop: -6.0, yBot: 14.0, topCol: '#b91c1c', botCol: '#450a0a', trimCol: '#fde047' });
    heroBoots(a, { xOff: 4.4, yTop: 8.2, bootCol: '#334155', cuffCol: '#cbd5e1' });
    heroArmorTorso(a, {
      wTop: 8.4,
      wWaist: 6.4,
      wBot: 9.2,
      yTop: -6.0,
      yBot: 9.4,
      topCol: '#e2e8f0',
      botCol: '#475569',
      beltCol: '#1e293b',
      buckleCol: '#fbbf24',
      tabardCol: '#b91c1c',
    });
    heroPauldrons(a, { xOff: 8.6, y: -4.0, topCol: '#f1f5f9', botCol: '#64748b', trimCol: '#fbbf24', winged: true });
    bossVisorHelm(a, {
      topCol: '#f1f5f9',
      botCol: '#64748b',
      eyeCol: '#fb7185',
      trimCol: '#cbd5e1',
      horns: 'swept',
    });
    drawShield(a, -10.2, 1.8, 4.4, 6.8, c('#334155'), c('#e2e8f0'), true);
    drawWeaponSword(a, 10.8, 2.2, 0.35 + Math.sin(a.phase) * 0.14, 17.8, c('#f8fafc'), c('#fbbf24'), '#fb7185');
    a.ctx.restore();
  },

  // 10. 炼狱魔眼 — 霸主级浮空邪眼魔神：后置紫金魔环、8根挥舞眼柄、巨型竖瞳虹膜与利齿下颌
  '炼狱魔眼': (a: MonsterArtDrawContext) => {
    const { ctx, c, ink, t, lx, ly, silhouette, flash } = a;
    runicHaloBehind(a, -2, 15.5, '#e879f9', 0.7);
    for (let i = 0; i < 6; i++) {
      const ang = -Math.PI * 0.85 + (i / 5) * Math.PI * 0.85 + Math.sin(t * 3 + i) * 0.14;
      const sx = Math.cos(ang - Math.PI * 0.5) * 9;
      const sy = Math.sin(ang - Math.PI * 0.5) * 8 - 3;
      const ex = Math.cos(ang - Math.PI * 0.5) * 18.0 + Math.sin(t * 4 + i * 1.7) * 2.0;
      const ey = Math.sin(ang - Math.PI * 0.5) * 16.5 - 3;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo((sx + ex) * 0.5, (sy + ey) * 0.5 - 2, ex, ey);
      ctx.stroke();
      ctx.strokeStyle = c('#a855f7');
      ctx.lineWidth = 2.2;
      ctx.stroke();
      dot(a, ex, ey, 2.8, c('#f0abfc'), ink, 1.0);
      if (!silhouette && !flash) {
        dot(a, ex, ey, 1.2, '#fde047');
        dot(a, ex - 0.5, ey - 0.5, 0.5, '#ffffff');
      }
    }
    gradOval(a, 0, -1.5, 12.2, 11.4, 0, '#e879f9', '#701a75');
    poly(a, [[-8.2, -9.5], [-11.5, -16.5], [-4.5, -11.5]], c('#86198f'));
    poly(a, [[8.2, -9.5], [11.5, -16.5], [4.5, -11.5]], c('#86198f'));
    oval(a, lx * 1.4, -2.0 + ly * 0.8, 7.8, 6.6, 0, c('#fdf4ff'));
    if (!silhouette) {
      oval(a, lx * 2.4, -2.0 + ly * 1.2, 4.0, 4.6, 0, flash ? '#0f172a' : '#7e22ce', null, 0);
      oval(a, lx * 2.8, -2.0 + ly * 1.3, 1.3, 3.6, 0, flash ? '#fff' : '#fde047', null, 0);
      if (!flash) {
        dot(a, lx * 1.4 - 2.0, -4.0 + ly * 0.8, 1.4, '#ffffff');
        rimLine(a, [[-8.6, -7.8], [-3.8, -10.8], [2.5, -11.4]], 'rgba(255,255,255,0.38)', 1.15);
      }
    }
    poly(a, [[-6.5, 7.5], [-4.2, 13.0], [-2.0, 8.0]], c('#f8fafc'));
    poly(a, [[-1.6, 8.2], [0, 12.5], [1.6, 8.2]], c('#f8fafc'));
    poly(a, [[2.0, 8.0], [4.2, 13.0], [6.5, 7.5]], c('#f8fafc'));
  },

  // 11. 剧毒蜘蛛 — 放大重装毒蛛母皇：8根带甲棘肢、宝石毒纹背壳、四枚晶体亮瞳与滴毒镰牙
  '剧毒蜘蛛': (a: MonsterArtDrawContext) => {
    const { ctx, c, ink, t, pulse } = a;
    for (const s of [-1, 1] as const) {
      for (let i = 0; i < 4; i++) {
        const sw = Math.sin(t * 7.5 + i * 1.4 + (s > 0 ? 0 : Math.PI)) * 2.0;
        const y0 = -3 + i * 2.8;
        const kx = s * (12.8 + (i === 1 || i === 2 ? 3.2 : 0));
        const ky = y0 - 6.2 + sw * 0.45;
        const fx = s * (18.8 - Math.abs(i - 1.5) * 1.6);
        const fy = y0 + 5.0 + sw;
        ctx.strokeStyle = ink;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(s * 4.5, y0);
        ctx.lineTo(kx, ky);
        ctx.lineTo(fx, fy);
        ctx.stroke();
        ctx.strokeStyle = c('#65a30d');
        ctx.lineWidth = 1.8;
        ctx.stroke();
        dot(a, kx, ky, 1.4, c('#a3e635'), ink, 0.8);
      }
    }
    gradOval(a, 0, -7.2, 10.2, 8.6, 0, '#84cc16', '#365314');
    if (!a.silhouette && !a.flash) {
      poly(a, [[0, -12.5], [4.6, -7.2], [0, -2], [-4.6, -7.2]], '#bef264', ink, 0.9);
      dot(a, -4.5, -4.8, 1.6, '#1a2e05');
      dot(a, 4.5, -4.8, 1.6, '#1a2e05');
    }
    gradOval(a, 0, 3.8, 6.8, 5.4, 0, '#65a30d', '#365314');
    poly(a, [[-4.5, 7.5], [-2.8, 14.0], [-1.0, 8.2]], c('#d9f99d'));
    poly(a, [[1.0, 8.2], [2.8, 14.0], [4.5, 7.5]], c('#d9f99d'));
    if (!a.silhouette && !a.flash) {
      dot(a, -2.8, 14.4 + pulse * 0.5, 1.25, '#4ade80');
      dot(a, 2.8, 14.4 + pulse * 0.5, 1.25, '#4ade80');
    }
    animeEye(a, -2.8, 4.0, 1.5, 1.7, '#f59e0b', -1);
    animeEye(a, 2.8, 4.0, 1.5, 1.7, '#f59e0b', 1);
    glowEye(a, -1.2, 6.2, 1.05, '#bef264');
    glowEye(a, 1.2, 6.2, 1.05, '#bef264');
  },

  // 12. 森林野猪 — 巨硕兽王战猪（放大体格+重鬃棘脊+黄金双獠牙+凶萌亮眼）
  '森林野猪': (a: MonsterArtDrawContext) => {
    const { c, flip, walk } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    drawLegs(a, 6.2, 5.2, 13.8, 3.2, c('#713f12'), c('#1c1917'));
    gradPoly(a, [[-11.5, -5], [-8.0, -14.2], [-3.0, -10.5], [1.5, -14.8], [5.5, -9.5], [-8, -1]], '#713f12', '#292524');
    gradOval(a, -1.5, 1.8, 12.2, 8.4, 0, '#ca8a04', '#713f12');
    gradOval(a, 8.8, -0.5, 6.8, 5.8, 0.1, '#a16207', '#713f12');
    gradOval(a, 14.8, 1.2, 3.0, 3.5, 0, '#fda4af', '#e11d48', a.ink, 1.15, false);
    if (!a.silhouette && !a.flash) {
      dot(a, 14.2, 0.4, 0.85, '#881337');
      dot(a, 15.6, 1.8, 0.85, '#881337');
    }
    curvedHorn(a, 12.2, 3.2, 18.2, 3.5, 16.8, -4.2 + walk * 0.25, 2.3, c('#fef9c3'), '#ffffff');
    poly(a, [[4.5, -5.0], [3.0, -11.8], [8.5, -6.2]], c('#713f12'));
    animeEye(a, 9.4, -2.5, 1.9, 2.1, '#f59e0b', 1);
    a.ctx.restore();
  },

  // 13. 树精幼苗 — 森林小花神造型（英雄Q版树灵体态+丰茂花叶巨冠+绿宝胸核+精灵大眼）
  '树精幼苗': (a: MonsterArtDrawContext) => {
    const { c } = a;
    heroBoots(a, { xOff: 4.0, yTop: 8.2, bootCol: '#78350f', cuffCol: '#22c55e' });
    heroArmorTorso(a, {
      wTop: 7.4,
      wWaist: 5.8,
      wBot: 8.2,
      yTop: -5.8,
      yBot: 9.2,
      topCol: '#b45309',
      botCol: '#78350f',
      coreCol: '#4ade80',
    });
    heroPauldrons(a, { xOff: 8.2, y: -4.0, topCol: '#4ade80', botCol: '#15803d', trimCol: '#bbf7d0' });
    // 茂密树冠头部背景
    gradOval(a, -6.8, -14.5, 6.2, 5.0, -0.3, '#4ade80', '#15803d');
    gradOval(a, 6.8, -14.5, 6.2, 5.0, 0.3, '#4ade80', '#15803d');
    gradOval(a, 0, -17.2, 8.2, 5.8, 0, '#86efac', '#16a34a');
    poly(a, [[0, -21.0], [-4.2, -25.2], [0, -22.5], [4.2, -25.2]], c('#bbf7d0'));
    chibiFaceHead(a, {
      skinTop: '#d97706',
      skinBot: '#92400e',
      eyeCol: '#4ade80',
      ears: 'none',
    });
  },

  // 14. 食人花 — 魅艳魔花女王（英雄法袍底座+巨型多瓣食人花冠+尖牙巨口+挥舞荆棘蔓）
  '食人花': (a: MonsterArtDrawContext) => {
    const { ctx, c, ink, pulse, t } = a;
    const sway = Math.sin(t * 3.4 + a.phase) * 2.2;
    gradOval(a, -6.8, 11.2, 6.8, 3.2, -0.3, '#22c55e', '#14532d');
    gradOval(a, 6.8, 11.2, 6.8, 3.2, 0.3, '#22c55e', '#14532d');
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(0, 12.5);
    ctx.quadraticCurveTo(sway * 0.6, 4, sway, -4.5);
    ctx.stroke();
    ctx.strokeStyle = c('#22c55e');
    ctx.lineWidth = 3.2;
    ctx.stroke();

    ctx.save();
    ctx.translate(sway, -6.8);
    for (let i = 0; i < 6; i++) {
      const ang = (i * TAU) / 6 + Math.sin(t * 2.5) * 0.06;
      const px = Math.cos(ang) * 9.2;
      const py = Math.sin(ang) * 8.0;
      gradOval(a, px, py, 6.6, 4.5, ang, '#f472b6', '#be185d');
      if (!a.silhouette && !a.flash) dot(a, px * 1.05, py * 1.05, 1.15, '#fdf2f8');
    }
    oval(a, 0, 0, 7.8, 6.6, 0, '#3b0764');
    if (!a.silhouette && !a.flash) {
      for (let i = -2; i <= 2; i++) {
        poly(a, [[i * 2.5 - 0.9, -5.4], [i * 2.5, -2.0], [i * 2.5 + 0.9, -5.4]], '#fff', ink, 0.7);
        poly(a, [[i * 2.4 - 0.8, 5.4], [i * 2.4, 2.5], [i * 2.4 + 0.8, 5.4]], '#fff', ink, 0.65);
      }
    }
    dot(a, 0, 0.8, 2.8 + pulse * 0.7, c('#a3e635'), ink, 0.95);
    ctx.restore();
  },

  // 15. 风灵鸟 — 苍穹天鹏（圣翼羽展、英雄级高光羽冠与金喙）
  '风灵鸟': (a: MonsterArtDrawContext) => {
    const { c, flap, t, lx, ly } = a;
    const hover = Math.sin(t * 5 + a.phase) * 2.4;
    a.ctx.save();
    a.ctx.translate(0, hover);
    gradPoly(a, [[-4, 4], [-13.5, 14.5], [-5, 10.5], [0, 16.5], [5, 10.5], [13.5, 14.5], [4, 4]], '#bae6fd', '#0284c7');
    featherWing(a, -1, -3, -3, 19.0, flap * 4.5, c('#0ea5e9'), c('#e0f2fe'));
    featherWing(a, 1, -3, -3, 19.0, flap * 4.5, c('#0ea5e9'), c('#e0f2fe'));
    gradOval(a, 0, -1, 6.6, 8.8, 0, '#7dd3fc', '#0369a1');
    gradOval(a, 0, 1.2, 4.0, 5.4, 0, '#f0f9ff', '#bae6fd', null, 0, false);
    poly(a, [[-3.4, -8.5], [0, -18.5], [3.4, -8.5]], c('#e0f2fe'));
    poly(a, [[-2.5, -3.5], [2.5, -3.5], [lx * 2.2, 2.6 + ly]], c('#fbbf24'));
    animeEye(a, -3.2, -6.2, 1.8, 2.0, '#f59e0b', -1);
    animeEye(a, 3.2, -6.2, 1.8, 2.0, '#f59e0b', 1);
    a.ctx.restore();
  },

  // 16. 盗贼斥候 — 英雄刺客同款造型：橙棕斗篷、蒙面巾、动漫敏锐眼与双反手钢刃
  '盗贼斥候': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    heroCape(a, { wTop: 6.8, wBot: 9.8, yTop: -5.8, yBot: 12.8, topCol: '#9a3412', botCol: '#451a03', trimCol: '#fb923c', jagged: true });
    heroBoots(a, { xOff: 4.0, yTop: 8.2, bootCol: '#1e293b', cuffCol: '#fb923c' });
    heroArmorTorso(a, {
      wTop: 7.4,
      wWaist: 5.8,
      wBot: 8.2,
      yTop: -5.8,
      yBot: 9.2,
      topCol: '#ea580c',
      botCol: '#7c2d12',
      beltCol: '#451a03',
      buckleCol: '#fbbf24',
    });
    heroPauldrons(a, { xOff: 7.8, y: -3.8, topCol: '#fb923c', botCol: '#9a3412' });
    chibiFaceHead(a, {
      skinTop: '#fde68a',
      skinBot: '#f59e0b',
      eyeCol: '#f97316',
      angry: true,
      maskCol: '#ea580c',
      hoodCol: '#fb923c',
      hoodBot: '#9a3412',
    });
    drawWeaponSword(a, -9.8, 3.2, -0.75, 11.5, c('#f1f5f9'), c('#78350f'));
    drawWeaponSword(a, 9.8, 3.2, 0.75, 11.5, c('#f1f5f9'), c('#78350f'));
    a.ctx.restore();
  },

  // 17. 沼泽蛙妖 — 饱满Q版蛙王武士（大鼓鸣囊、蹼足、动漫金大眼、俏皮吐舌）
  '沼泽蛙妖': (a: MonsterArtDrawContext) => {
    const { c, pulse, walk } = a;
    gradPoly(a, [[-8, 5], [-16.5, 11.2 + walk], [-10.5, 14.5], [-4.5, 9.5]], '#10b981', '#065f46');
    gradPoly(a, [[8, 5], [16.5, 11.2 - walk], [10.5, 14.5], [4.5, 9.5]], '#10b981', '#065f46');
    gradOval(a, 0, 1.5, 12.2, 9.8, 0, '#34d399', '#047857');
    gradOval(a, 0, 5.5, 8.0 + pulse * 1.2, 5.0 + pulse * 0.7, 0, '#fef08a', '#f59e0b');
    dot(a, -5.6, -9.5, 4.4, c('#059669'), a.ink, 1.35);
    dot(a, 5.6, -9.5, 4.4, c('#059669'), a.ink, 1.35);
    animeEye(a, -5.6, -9.5, 2.5, 2.6, '#f59e0b');
    animeEye(a, 5.6, -9.5, 2.5, 2.6, '#f59e0b');
    if (!a.silhouette && !a.flash) {
      a.ctx.strokeStyle = '#064e3b';
      a.ctx.lineWidth = 1.45;
      a.ctx.beginPath();
      a.ctx.moveTo(-7.2, -0.5);
      a.ctx.quadraticCurveTo(0, 2.4, 7.2, -0.5);
      a.ctx.stroke();
      dot(a, -7.2, -2.5, 1.6, '#047857');
      dot(a, 7.5, -1.8, 1.8, '#047857');
      rimLine(a, [[-8.4, -3.4], [-3.0, -5.8], [3.2, -5.6]], 'rgba(255,255,255,0.42)', 1.1);
      if (pulse > 0.65) {
        poly(a, [[1.8, 1.2], [5.2, 5.8], [3.5, 6.8], [0.6, 1.5]], '#fb7185', a.ink, 0.7);
      }
    }
  },

  // 18. 腐尸矿工 — 英雄同款体格暗矿工匠：金矿袋、背带工装、探照金矿盔与巨型精钢十字镐
  '腐尸矿工': (a: MonsterArtDrawContext) => {
    const { c, flip, pulse } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    gradOval(a, -8.2, 0, 5.2, 6.4, -0.2, '#b45309', '#451a03');
    dot(a, -9.0, -5.8, 2.0, c('#fde047'), a.ink, 0.8);
    dot(a, -6.4, -6.5, 1.8, c('#facc15'), a.ink, 0.8);
    heroBoots(a, { xOff: 4.2, yTop: 8.2, bootCol: '#292524', cuffCol: '#78716c' });
    heroArmorTorso(a, {
      wTop: 7.8,
      wWaist: 6.4,
      wBot: 8.8,
      yTop: -5.8,
      yBot: 9.2,
      topCol: '#a8a29e',
      botCol: '#57534e',
      beltCol: '#44403c',
      buckleCol: '#fbbf24',
    });
    chibiFaceHead(a, {
      skinTop: '#a3b18a',
      skinBot: '#588157',
      eyeCol: '#ef4444',
      angry: true,
    });
    // 探照金矿盔
    gradPoly(a, [[-8.6, -13.6], [8.6, -13.6], [6.4, -20.6], [-6.4, -20.6]], '#fbbf24', '#92400e');
    rimLine(a, [[-7.6, -14.2], [7.6, -14.2]], '#fef08a', 1.0);
    if (!a.silhouette && !a.flash) {
      a.ctx.save();
      a.ctx.globalAlpha = 0.25 + pulse * 0.2;
      poly(a, [[2.5, -17.2], [15.5, -21.5], [15.5, -12.8]], '#fef08a', '#fef08a', 0);
      a.ctx.restore();
    }
    dot(a, 1.8, -17.2, 2.4 + pulse * 0.35, c('#fef08a'), a.ink, 1.0);
    // 精钢矿镐
    a.ctx.save();
    a.ctx.translate(10.0, 1.2);
    a.ctx.rotate(0.45 + Math.sin(a.phase) * 0.16);
    poly(a, [[-1.2, 6], [1.2, 6], [1.2, -12.5], [-1.2, -12.5]], c('#78350f'));
    gradPoly(a, [[-8.2, -8.8], [0, -14.5], [8.2, -8.8], [5.5, -12.0], [-5.5, -12.0]], '#f1f5f9', '#64748b');
    a.ctx.restore();
    a.ctx.restore();
  },

  // 19. 银背魔猿 — 巨肩战猿领主：阔肩银白背鬃、铁岩战拳与凶猛猿首
  '银背魔猿': (a: MonsterArtDrawContext) => {
    const { c, walk } = a;
    heroBoots(a, { xOff: 5.2, yTop: 8.0, bootCol: '#1e293b', cuffCol: '#64748b', wide: true });
    heroArmorTorso(a, {
      wTop: 11.2,
      wWaist: 7.4,
      wBot: 9.8,
      yTop: -6.5,
      yBot: 9.2,
      topCol: '#64748b',
      botCol: '#1e293b',
    });
    gradOval(a, 0, -6.2, 12.2, 5.2, 0, '#cbd5e1', '#64748b');
    gradPoly(a, [[-12.2, -4], [-16.8, 10.5 + walk], [-10.5, 11.5 + walk], [-8.8, 1]], '#475569', '#1e293b');
    gradPoly(a, [[12.2, -4], [16.8, 10.5 - walk], [10.5, 11.5 - walk], [8.8, 1]], '#475569', '#1e293b');
    chibiFaceHead(a, {
      skinTop: '#94a3b8',
      skinBot: '#334155',
      eyeCol: '#f59e0b',
      ears: 'round',
      earCol: '#475569',
      angry: true,
      fangs: true,
      hairCol: '#cbd5e1',
    });
  },

  // 20. 重锤食人魔 — 霸主级独角狂战巨魔：巨身皮革战腰带、护肩、凶萌独角颜与碎石巨战锤
  '重锤食人魔': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    heroBoots(a, { xOff: 5.2, yTop: 8.2, bootCol: '#451a03', cuffCol: '#d97706', wide: true });
    heroArmorTorso(a, {
      wTop: 10.4,
      wWaist: 8.2,
      wBot: 10.4,
      yTop: -6.5,
      yBot: 9.6,
      topCol: '#fb923c',
      botCol: '#9a3412',
      beltCol: '#451a03',
      buckleCol: '#e2e8f0',
    });
    heroPauldrons(a, { xOff: 10.0, y: -4.2, topCol: '#cbd5e1', botCol: '#475569', winged: true });
    chibiFaceHead(a, {
      skinTop: '#fdba74',
      skinBot: '#c2410c',
      eyeCol: '#f59e0b',
      ears: 'pointed',
      earCol: '#fb923c',
      angry: true,
      fangs: true,
    });
    curvedHorn(a, 0, -17.5, -3.2, -23.5, 0.8, -25.2, 2.5, c('#fef3c7'));
    a.ctx.save();
    a.ctx.translate(12.2, 0.5);
    a.ctx.rotate(0.32 + Math.sin(a.phase) * 0.12);
    poly(a, [[-1.5, 7], [1.5, 7], [1.5, -12.5], [-1.5, -12.5]], c('#78350f'));
    gradPoly(a, [[-8.2, -17.5], [-5.4, -19.8], [5.4, -19.8], [8.2, -17.5], [7.2, -9.2], [-7.2, -9.2]], '#cbd5e1', '#475569');
    rimLine(a, [[-5.4, -18.4], [5.4, -18.4]], '#ffffff', 1.1);
    a.ctx.restore();
    a.ctx.restore();
  },

  // 21. 雷霆鹰身女妖 — 首领风神女武神风格：金色圣羽巨翼、Q版女妖金冠面容与雷电法环
  '雷霆鹰身女妖': (a: MonsterArtDrawContext) => {
    const { ctx, c, flap, pulse, t } = a;
    const hover = Math.sin(t * 4.8 + a.phase) * 2.0;
    ctx.save();
    ctx.translate(0, hover);
    runicHaloBehind(a, -9, 14.5, '#fde047', 1.1);
    featherWing(a, -1, -5, -4, 19.5, flap * 4.2, c('#eab308'), c('#fef9c3'));
    featherWing(a, 1, -5, -4, 19.5, flap * 4.2, c('#eab308'), c('#fef9c3'));
    heroBoots(a, { xOff: 3.8, yTop: 8.0, bootCol: '#ca8a04', cuffCol: '#fef08a' });
    heroArmorTorso(a, {
      wTop: 7.4,
      wWaist: 5.4,
      wBot: 8.2,
      yTop: -5.8,
      yBot: 9.0,
      topCol: '#fef08a',
      botCol: '#ca8a04',
      coreCol: '#38bdf8',
    });
    chibiFaceHead(a, {
      skinTop: '#fefce8',
      skinBot: '#fde68a',
      eyeCol: '#0284c7',
      angry: true,
      hairCol: '#eab308',
    });
    gradPoly(a, [[-6.8, -16.2], [-10.2, -22.2], [-2.5, -17.5], [0, -23.8], [2.5, -17.5], [10.2, -22.2], [6.8, -16.2]], '#fde047', '#ca8a04');
    if (!a.silhouette && !a.flash && pulse > 0.3) {
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.moveTo(-16.5, -5 + flap * 3);
      ctx.lineTo(-11.2, -11.5);
      ctx.lineTo(-8.2, -7.8);
      ctx.moveTo(16.5, -5 + flap * 3);
      ctx.lineTo(11.2, -11.5);
      ctx.lineTo(8.2, -7.8);
      ctx.stroke();
    }
    ctx.restore();
  },

  // 22. 幽灵女妖 — 寒霜灵姫（飘逸长裙+冰晶长发+Q版清冷女妖大眼+浮游寒焰）
  '幽灵女妖': (a: MonsterArtDrawContext) => {
    const { ctx, t } = a;
    const hover = Math.sin(t * 3.8 + a.phase) * 2.4;
    ctx.save();
    ctx.translate(0, hover);
    runicHaloBehind(a, -9, 14.0, '#67e8f9', -0.7);
    if (!a.silhouette && !a.flash) ctx.globalAlpha = 0.9;
    heroCape(a, { wTop: 7.4, wBot: 11.8, yTop: -6.0, yBot: 15.2, topCol: '#a5f3fc', botCol: '#0891b2', trimCol: '#ffffff', jagged: true });
    heroArmorTorso(a, {
      wTop: 7.0,
      wWaist: 5.5,
      wBot: 9.8,
      yTop: -5.8,
      yBot: 13.0,
      topCol: '#67e8f9',
      botCol: '#0e7490',
      tabardCol: '#ecfeff',
      coreCol: '#ffffff',
      robe: true,
    });
    // 飘浮长发
    gradPoly(a, [[-8.2, -16.5], [-12.5, -3], [-6.5, 1], [6.5, 1], [12.5, -3], [8.2, -16.5], [0, -21.0]], '#cffafe', '#22d3ee');
    chibiFaceHead(a, {
      skinTop: '#ffffff',
      skinBot: '#cffafe',
      eyeCol: '#0891b2',
      hairCol: '#67e8f9',
    });
    if (!a.silhouette && !a.flash) {
      dot(a, -12.5, 3 + Math.sin(t * 3) * 2.2, 1.8, '#a5f3fc');
      dot(a, 12.5, 1 - Math.sin(t * 3) * 2.2, 1.8, '#a5f3fc');
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  },

  // 23. 寒霜狼魂 — 冰魄晶狼王（与野狼同款强壮直立狼妖体格，全冰晶盔甲+背后冰棱翼刺）
  '寒霜狼魂': (a: MonsterArtDrawContext) => {
    const { ctx, c, flip, walk } = a;
    ctx.save();
    ctx.scale(flip, 1);
    if (!a.silhouette && !a.flash) ctx.globalAlpha = 0.93;
    gradPoly(a, [[-5, 3], [-18.5, -6.5 - walk * 1.5], [-15.2, 2.5], [-5, 7.5]], '#bae6fd', '#0284c7');
    heroBoots(a, { xOff: 4.4, yTop: 8.0, bootCol: '#0369a1', cuffCol: '#e0f2fe' });
    heroArmorTorso(a, {
      wTop: 7.8,
      wWaist: 5.8,
      wBot: 8.4,
      yTop: -5.8,
      yBot: 9.2,
      topCol: '#bae6fd',
      botCol: '#0284c7',
      coreCol: '#ffffff',
    });
    drawCrystalSpike(a, -7.8, -6.5, -0.5, 2.6, 8.2, '#ffffff', '#0ea5e9');
    drawCrystalSpike(a, 7.8, -6.5, 0.5, 2.6, 8.2, '#ffffff', '#0ea5e9');
    poly(a, [[-6.5, -14.5], [-9.2, -23.0], [-2.0, -16.5]], c('#bae6fd'));
    poly(a, [[6.5, -14.5], [9.2, -23.0], [2.0, -16.5]], c('#bae6fd'));
    gradOval(a, 0, -11.5, 7.6, 6.2, 0, '#e0f2fe', '#38bdf8');
    gradPoly(a, [[1.5, -11.5], [12.5, -10.8], [15.6, -7.2], [11.5, -4.5], [1.5, -5.5]], '#f0f9ff', '#38bdf8');
    animeEye(a, -1.8, -12.6, 1.9, 2.2, '#0284c7', -1, '#ffffff');
    animeEye(a, 5.2, -12.6, 1.9, 2.2, '#0284c7', 1, '#ffffff');
    ctx.globalAlpha = 1;
    ctx.restore();
  },

  // 24. 狂暴半人马 — 部落重装战神骑：马身铁甲、人身上半身英雄胸甲+红羽战盔+长骑枪
  '狂暴半人马': (a: MonsterArtDrawContext) => {
    const { c, flip, walk } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    gradPoly(a, [[-12.5, 3], [-19.5, 6.5 - walk], [-15.8, 11.2], [-10, 6]], '#92400e', '#451a03');
    drawLegs(a, 6.6, 6.5, 14.5, 2.6, c('#92400e'), c('#1c1917'));
    gradOval(a, -2.5, 4.8, 11.6, 6.2, 0, '#d97706', '#78350f');
    heroArmorTorso(a, {
      wTop: 7.4,
      wWaist: 5.6,
      wBot: 7.4,
      yTop: -6.5,
      yBot: 4.2,
      topCol: '#f59e0b',
      botCol: '#b45309',
      beltCol: '#451a03',
      buckleCol: '#fde047',
    });
    heroPauldrons(a, { xOff: 7.6, y: -4.5, topCol: '#fde047', botCol: '#b45309' });
    bossVisorHelm(a, {
      topCol: '#fbbf24',
      botCol: '#92400e',
      eyeCol: '#fef08a',
      trimCol: '#f87171',
      horns: 'plume',
      yOff: -1.5,
    });
    drawWeaponSword(a, 11.2, -1.5, 1.12, 19.5, c('#f1f5f9'), c('#78350f'));
    a.ctx.restore();
  },

  // 25. 圣殿叛徒 — 首领堕落审判官：邪能紫魔环、金紫披风、翼肩甲、雕刻圣盔与裂光魔剑
  '圣殿叛徒': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    runicHaloBehind(a, -10, 14.5, '#c084fc', 0.75);
    heroCape(a, { wTop: 7.8, wBot: 11.2, yTop: -6.0, yBot: 14.0, topCol: '#312e81', botCol: '#0f172a', trimCol: '#c084fc' });
    heroBoots(a, { xOff: 4.4, yTop: 8.2, bootCol: '#1e1b4b', cuffCol: '#a5b4fc' });
    heroArmorTorso(a, {
      wTop: 8.4,
      wWaist: 6.2,
      wBot: 9.2,
      yTop: -6.0,
      yBot: 9.4,
      topCol: '#818cf8',
      botCol: '#312e81',
      beltCol: '#1e1b4b',
      buckleCol: '#fde047',
      tabardCol: '#eab308',
      coreCol: '#e879f9',
    });
    heroPauldrons(a, { xOff: 8.6, y: -4.0, topCol: '#a78bfa', botCol: '#3730a3', trimCol: '#fde047', winged: true });
    bossVisorHelm(a, {
      topCol: '#e0e7ff',
      botCol: '#4f46e5',
      eyeCol: '#f0abfc',
      trimCol: '#fde047',
      horns: 'crown',
    });
    drawWeaponSword(a, 11.0, 2.0, 0.35 + Math.sin(a.phase) * 0.14, 17.5, c('#e9d5ff'), c('#fbbf24'), '#f0abfc');
    a.ctx.restore();
  },

  // 26. 熔岩史莱姆 — 高挑炎核史莱姆王：火山黑曜石肩冠、炽热星核与英雄大眼
  '熔岩史莱姆': (a: MonsterArtDrawContext) => {
    const { ctx, c, ink, pulse, lx, ly, silhouette, flash } = a;
    const sq = 1 + Math.sin(a.t * 4.5 + a.phase) * 0.06;
    ctx.save();
    ctx.scale(sq, 2 - sq);
    if (!silhouette && !flash) {
      const g = ctx.createLinearGradient(0, -18, 0, 14);
      g.addColorStop(0, '#fde047');
      g.addColorStop(0.45, c('#f97316', '#38bdf8'));
      g.addColorStop(1, c('#9a3412', '#0369a1'));
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = c('#f97316', '#38bdf8');
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(-14.8, 7.5);
    ctx.bezierCurveTo(-16.0, -7.2, -7.5, -15.5, 0, -16.8);
    ctx.bezierCurveTo(7.5, -15.5, 16.0, -7.2, 14.8, 7.5);
    ctx.bezierCurveTo(13.2, 13.8, 6.2, 14.2, 0, 14.2);
    ctx.bezierCurveTo(-6.2, 14.2, -13.2, 13.8, -14.8, 7.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    gradPoly(a, [[-12.2, -6.5], [-6.0, -12.0], [-2.5, -6.5], [-8.5, -2.0]], '#44403c', '#1c1917');
    gradPoly(a, [[4.5, -11.5], [12.8, -6.0], [9.2, -0.5], [3.5, -4.5]], '#44403c', '#1c1917');
    if (!silhouette && !flash) {
      oval(a, 0, 3.8, 7.2, 4.8, 0, '#fef08a', null, 0);
      dot(a, -2.5, -17.5 - pulse * 2.5, 2.0, '#fb923c');
      dot(a, 3.8, -16.0 - pulse * 2.0, 1.5, '#fef08a');
      rimLine(a, [[-11.0, -2.0], [-6.8, -10.6], [-1.0, -13.4]], 'rgba(254,240,138,0.65)', 1.25);
    }
    const ex = lx * 1.8;
    const ey = -1.2 + ly;
    animeEye(a, ex - 4.0, ey, 2.2, 2.5, '#ea580c', -1, '#fef08a');
    animeEye(a, ex + 4.0, ey, 2.2, 2.5, '#ea580c', 1, '#fef08a');
    ctx.restore();
  },

  // 27. 焦土蝎狮 — 魔翼狮王霸主：宏伟蝎狮展翼、头顶毒蝎弯尾、雄狮金鬃与锐目
  '焦土蝎狮': (a: MonsterArtDrawContext) => {
    const { ctx, c, ink, flip, flap, pulse } = a;
    ctx.save();
    ctx.scale(flip, 1);
    batWing(a, -1, -2, -5, 17.5, 13.0, flap * 2.6, c('#78350f'), c('#b45309'), '#f59e0b');
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(-8, 2);
    ctx.bezierCurveTo(-19.5, -3, -19.5, -20.5, -3, -20.5);
    ctx.stroke();
    ctx.strokeStyle = c('#92400e');
    ctx.lineWidth = 3.0;
    ctx.stroke();
    poly(a, [[-3.5, -22.5], [3.2, -19.8], [-3.5, -17.0]], c('#a3e635'));
    dot(a, 3.6, -19.8, 1.8 + pulse * 0.45, c('#bef264'));
    drawLegs(a, 6.0, 5.2, 13.8, 3.0, c('#92400e'), c('#451a03'));
    gradOval(a, -1.5, 2.5, 11.4, 6.8, 0, '#d97706', '#78350f');
    gradOval(a, 8.2, -3.5, 7.8, 7.4, 0, '#92400e', '#451a03');
    gradOval(a, 9.4, -3.2, 5.0, 4.8, 0, '#f59e0b', '#b45309', a.ink, 1.0, false);
    animeEye(a, 11.2, -4.4, 1.8, 2.0, '#f59e0b', 1, '#fef08a');
    ctx.restore();
  },

  // 28. 暗影刺客怪 — 英雄同款紫衣影忍者：迎风紫巾、面罩兜帽、酷炫刺客眼与双幻光苦无
  '暗影刺客怪': (a: MonsterArtDrawContext) => {
    const { c, flip, t } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    gradPoly(a, [[-2, -6], [-18.5, -11.5 + Math.sin(t * 7) * 2.8], [-15.2, -4.5 + Math.sin(t * 7) * 2.2], [-2, -2]], '#e879f9', '#7e22ce');
    heroBoots(a, { xOff: 4.0, yTop: 8.2, bootCol: '#0f172a', cuffCol: '#a855f7' });
    heroArmorTorso(a, {
      wTop: 7.4,
      wWaist: 5.5,
      wBot: 8.0,
      yTop: -5.8,
      yBot: 9.2,
      topCol: '#818cf8',
      botCol: '#312e81',
      beltCol: '#1e1b4b',
      buckleCol: '#e879f9',
      tabardCol: '#c084fc',
    });
    heroPauldrons(a, { xOff: 7.8, y: -3.8, topCol: '#a855f7', botCol: '#312e81' });
    chibiFaceHead(a, {
      skinTop: '#c7d2fe',
      skinBot: '#6366f1',
      eyeCol: '#e879f9',
      angry: true,
      maskCol: '#312e81',
      hoodCol: '#6366f1',
      hoodBot: '#1e1b4b',
    });
    drawWeaponSword(a, -10.2, 2.2, -0.95, 13.0, c('#f5d0fe'), c('#312e81'), '#ffffff');
    drawWeaponSword(a, 10.2, 2.2, 0.95, 13.0, c('#f5d0fe'), c('#312e81'), '#ffffff');
    a.ctx.restore();
  },

  // 29. 深渊双头犬 — 地狱三头犬气魄（巨硕火毛兽身、铁刺项圈、上下怒吼双恶首）
  '深渊双头犬': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    gradPoly(a, [[-9, 1], [-19.5, -7.2], [-15.2, 2.5], [-8, 6.2]], '#fb923c', '#b91c1c');
    drawLegs(a, 5.8, 5.0, 14.0, 3.0, c('#7f1d1d'), c('#1c1917'));
    gradOval(a, -2.0, 2.5, 11.4, 7.0, 0, '#dc2626', '#7f1d1d');
    poly(a, [[4.5, -5.0], [8.8, -5.0], [8.8, 3.8], [4.5, 3.8]], c('#475569'));
    dot(a, 6.6, -4.4, 1.15, '#e2e8f0');
    dot(a, 6.6, 3.2, 1.15, '#e2e8f0');
    gradPoly(a, [[4.5, -13.2], [14.2, -16.5], [18.8, -10.5], [11.2, -6.8]], '#ef4444', '#991b1b');
    gradPoly(a, [[4.0, -5.5], [15.2, -6.2], [19.8, -0.8], [11.2, 3.0]], '#dc2626', '#7f1d1d');
    poly(a, [[5.0, -13.2], [4.5, -20.0], [8.8, -14.5]], c('#7f1d1d'));
    poly(a, [[5.5, -5.5], [7.0, -12.2], [10.0, -6.2]], c('#7f1d1d'));
    animeEye(a, 12.2, -12.0, 1.75, 1.9, '#f59e0b', 1, '#fef08a');
    animeEye(a, 13.0, -3.2, 1.75, 1.9, '#f59e0b', 1, '#fef08a');
    a.ctx.restore();
  },

  // 30. 骸骨弓手 — 英雄游侠同款骨弓大师：披风、箭袋、深帽骷髅颜、绿魂眼与大长弓
  '骸骨弓手': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    poly(a, [[-10.2, -9.5], [-5.2, -10.5], [-4.0, 2.5], [-9.2, 2.5]], c('#78350f'));
    poly(a, [[-9.2, -10.0], [-11.2, -15.5], [-7.2, -14.0]], '#f8fafc');
    poly(a, [[-6.8, -10.5], [-8.2, -16.0], [-5.0, -14.2]], '#fde047');
    heroCape(a, { wTop: 6.5, wBot: 9.2, yTop: -5.8, yBot: 12.8, topCol: '#334155', botCol: '#0f172a', trimCol: '#4ade80', jagged: true });
    heroBoots(a, { xOff: 4.0, yTop: 8.0, bootCol: '#cbd5e1', cuffCol: '#475569' });
    heroArmorTorso(a, {
      wTop: 7.4,
      wWaist: 5.6,
      wBot: 8.2,
      yTop: -5.8,
      yBot: 9.0,
      topCol: '#f1f5f9',
      botCol: '#94a3b8',
      beltCol: '#1e293b',
      buckleCol: '#4ade80',
    });
    bossVisorHelm(a, {
      topCol: '#f8fafc',
      botCol: '#94a3b8',
      eyeCol: '#4ade80',
      trimCol: '#475569',
      horns: 'none',
    });
    // 游侠尖帽檐
    gradPoly(a, [[-8.2, -15.5], [0, -24.2], [8.2, -15.5], [5.8, -17.5], [-5.8, -17.5]], '#475569', '#1e293b');
    drawWeaponBow(a, 6.2, 0, 12.0, c('#e2e8f0'), c('#fde047'), true);
    a.ctx.restore();
  },

  // 31. 炼金傀儡 — 黄金圣械巨兵：双齿轮肩甲、发光翡翠胸核、蒸汽重拳与威严面甲
  '炼金傀儡': (a: MonsterArtDrawContext) => {
    const { c, walk, silhouette, flash } = a;
    heroBoots(a, { xOff: 5.2, yTop: 8.0, bootCol: '#78350f', cuffCol: '#fbbf24', wide: true });
    heroArmorTorso(a, {
      wTop: 10.2,
      wWaist: 7.6,
      wBot: 9.8,
      yTop: -6.5,
      yBot: 9.6,
      topCol: '#fde047',
      botCol: '#a16207',
      beltCol: '#78350f',
      buckleCol: '#4ade80',
      coreCol: '#4ade80',
    });
    dot(a, -11.8, -5.8, 5.0, c('#ca8a04'), a.ink, 1.35);
    dot(a, 11.8, -5.8, 5.0, c('#ca8a04'), a.ink, 1.35);
    if (!silhouette && !flash) {
      dot(a, -11.8, -5.8, 2.2, '#fef08a', a.ink, 0.85);
      dot(a, 11.8, -5.8, 2.2, '#fef08a', a.ink, 0.85);
    }
    gradPoly(a, [[-16.8, -1 + walk], [-10.5, -1], [-10.5, 9.2 + walk], [-16.8, 9.2 + walk]], '#d97706', '#78350f');
    gradPoly(a, [[16.8, -1 - walk], [10.5, -1], [10.5, 9.2 - walk], [16.8, 9.2 - walk]], '#d97706', '#78350f');
    bossVisorHelm(a, {
      topCol: '#fef08a',
      botCol: '#ca8a04',
      eyeCol: '#4ade80',
      trimCol: '#fbbf24',
      horns: 'plume',
    });
  },

  // 32. 血月吸血鬼 — 优雅猩红贵公子（英雄级银发贵气脸、高领蝠翼斗篷、礼服战甲与血魔晶剑）
  '血月吸血鬼': (a: MonsterArtDrawContext) => {
    const { c, pulse } = a;
    runicHaloBehind(a, -10, 14.2, '#f43f5e', -0.7);
    heroCape(a, { wTop: 12.2, wBot: 12.6, yTop: -12.5, yBot: 14.2, topCol: '#be123c', botCol: '#4c0519', trimCol: '#fda4af' });
    heroBoots(a, { xOff: 4.0, yTop: 8.2, bootCol: '#0f172a', cuffCol: '#e11d48' });
    heroArmorTorso(a, {
      wTop: 7.8,
      wWaist: 5.8,
      wBot: 8.6,
      yTop: -5.8,
      yBot: 9.2,
      topCol: '#312e81',
      botCol: '#0f172a',
      beltCol: '#881337',
      buckleCol: '#fbbf24',
      tabardCol: '#e11d48',
      coreCol: '#fda4af',
    });
    heroPauldrons(a, { xOff: 8.0, y: -4.0, topCol: '#e11d48', botCol: '#4c0519', winged: true });
    chibiFaceHead(a, {
      skinTop: '#ffffff',
      skinBot: '#e2e8f0',
      eyeCol: '#f43f5e',
      ears: 'pointed',
      earCol: '#f8fafc',
      angry: true,
      fangs: true,
      hairCol: '#cbd5e1',
    });
    dot(a, 11.2, -1 + Math.sin(a.t * 4) * 1.8, 3.0 + pulse * 0.5, c('#f43f5e'), a.ink, 1.1);
    if (!a.silhouette && !a.flash) dot(a, 10.2, -1.8 + Math.sin(a.t * 4) * 1.8, 1.0, '#ffffff');
  },

  // 33. 混沌恶魔 — 首领同款紫狱大魔尊：螺旋弯角战盔、炫紫魔翼、翼肩甲与暗紫符文重剑
  '混沌恶魔': (a: MonsterArtDrawContext) => {
    const { c, flap } = a;
    runicHaloBehind(a, -11, 15.0, '#e879f9', 0.85);
    batWing(a, -1, -5, -4, 18.2, 13.2, flap * 2.4, c('#3b0764'), c('#7e22ce'), '#e879f9');
    batWing(a, 1, -5, -4, 18.2, 13.2, flap * 2.4, c('#3b0764'), c('#7e22ce'), '#e879f9');
    heroBoots(a, { xOff: 4.5, yTop: 8.2, bootCol: '#2e1065', cuffCol: '#c084fc' });
    heroArmorTorso(a, {
      wTop: 8.6,
      wWaist: 6.4,
      wBot: 9.2,
      yTop: -6.2,
      yBot: 9.4,
      topCol: '#7e22ce',
      botCol: '#3b0764',
      beltCol: '#1e1b4b',
      buckleCol: '#e879f9',
      coreCol: '#f0abfc',
    });
    heroPauldrons(a, { xOff: 8.6, y: -4.2, topCol: '#a855f7', botCol: '#4c1d95', trimCol: '#e879f9', winged: true });
    bossVisorHelm(a, {
      topCol: '#9333ea',
      botCol: '#3b0764',
      eyeCol: '#f0abfc',
      trimCol: '#e879f9',
      horns: 'curved',
    });
    drawWeaponSword(a, 11.0, 2.0, 0.35, 17.8, c('#c084fc'), c('#1e1b4b'), '#ffffff');
  },

  // 34. 虚空行者 — 星灵魔君（背后虚空星环+翼甲肩铠+无足能量长尾+尊贵星盔）
  '虚空行者': (a: MonsterArtDrawContext) => {
    const { c, t, pulse } = a;
    const hover = Math.sin(t * 4.2 + a.phase) * 2.4;
    a.ctx.save();
    a.ctx.translate(0, hover);
    runicHaloBehind(a, -9, 15.2, '#e879f9', -1.0);
    gradPoly(
      a,
      [[-8.5, -5], [8.5, -5], [5.8, 5.5], [0, 16.5 + Math.sin(t * 6) * 1.5], [-5.8, 5.5]],
      '#7c3aed',
      '#2e1065'
    );
    gradPoly(a, [[-4.5, -4], [4.5, -4], [0, 11.8]], '#c084fc', '#6d28d9');
    heroPauldrons(a, { xOff: 8.6, y: -4.5, topCol: '#a78bfa', botCol: '#4c1d95', trimCol: '#f0abfc', winged: true });
    bossVisorHelm(a, {
      topCol: '#8b5cf6',
      botCol: '#2e1065',
      eyeCol: '#e879f9',
      trimCol: '#f0abfc',
      horns: 'swept',
    });
    dot(a, -12.6, 2.5, 2.9 + pulse * 0.5, c('#e879f9'), a.ink, 1.0);
    dot(a, 12.6, 2.5, 2.9 + pulse * 0.5, c('#e879f9'), a.ink, 1.0);
    a.ctx.restore();
  },

  // 35. 陨星石魔 — 灼热陨星重装魔神像：双肩陨晶棱刺、玄岩战甲、炽焰胸核与岩浆巨拳
  '陨星石魔': (a: MonsterArtDrawContext) => {
    const { c, walk, silhouette, flash } = a;
    heroBoots(a, { xOff: 5.4, yTop: 8.2, bootCol: '#1c1917', cuffCol: '#fb923c', wide: true });
    heroArmorTorso(a, {
      wTop: 11.0,
      wWaist: 8.0,
      wBot: 10.4,
      yTop: -6.8,
      yBot: 9.8,
      topCol: '#a8a29e',
      botCol: '#292524',
      beltCol: '#1c1917',
      buckleCol: '#fb923c',
      coreCol: '#fb923c',
    });
    drawCrystalSpike(a, -12.5, -8.5, -0.45, 3.6, 9.6, '#fdba74', '#9a3412');
    drawCrystalSpike(a, 12.5, -8.5, 0.45, 3.6, 9.6, '#fdba74', '#9a3412');
    gradPoly(a, [[-17.2, -1 + walk], [-11.0, -1], [-11.0, 9.5 + walk], [-17.2, 8.5]], '#57534e', '#1c1917');
    gradPoly(a, [[17.2, -1 - walk], [11.0, -1], [11.0, 9.5 - walk], [17.2, 8.5]], '#57534e', '#1c1917');
    bossVisorHelm(a, {
      topCol: '#d6d3d1',
      botCol: '#44403c',
      eyeCol: '#fb923c',
      trimCol: '#f97316',
      horns: 'crown',
    });
    if (!silhouette && !flash) {
      rimLine(a, [[-8.0, -3.5], [-3.5, -0.5]], '#fb923c', 1.3);
      rimLine(a, [[8.0, -3.5], [3.5, -0.5]], '#fb923c', 1.3);
    }
  },
};
