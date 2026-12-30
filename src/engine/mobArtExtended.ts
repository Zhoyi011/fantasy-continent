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
  type MonsterArtDrawContext,
  type MonsterArtDrawer,
} from './mobArtHelpers';

const TAU = Math.PI * 2;

export const EXTENDED_MONSTER_ART: Record<string, MonsterArtDrawer> = {
  // 36. 幽魂巫妖 — 首领同款死灵大魔导君主：背后旋转冰青魔环、皇家披风长袍、冰晶王冠颅盔与霜魂权杖
  '幽魂巫妖': (a: MonsterArtDrawContext) => {
    const { c, t, pulse } = a;
    const hover = Math.sin(t * 3.5 + a.phase) * 2.0;
    a.ctx.save();
    a.ctx.translate(0, hover);
    runicHaloBehind(a, -10, 15.0, '#22d3ee', 0.85);
    heroCape(a, { wTop: 7.8, wBot: 11.8, yTop: -6.0, yBot: 14.8, topCol: '#083344', botCol: '#020617', trimCol: '#22d3ee', jagged: true });
    heroArmorTorso(a, {
      wTop: 7.8,
      wWaist: 6.2,
      wBot: 9.8,
      yTop: -6.0,
      yBot: 12.6,
      topCol: '#0891b2',
      botCol: '#083344',
      tabardCol: '#67e8f9',
      coreCol: '#ecfeff',
      robe: true,
    });
    heroPauldrons(a, { xOff: 8.2, y: -4.2, topCol: '#22d3ee', botCol: '#0e7490', trimCol: '#cffafe', winged: true });
    bossVisorHelm(a, {
      topCol: '#f8fafc',
      botCol: '#94a3b8',
      eyeCol: '#67e8f9',
      trimCol: '#67e8f9',
      horns: 'crown',
    });
    drawWeaponStaff(a, 10.6, 3.0, 0.2 + pulse * 0.06, 18.0, c('#475569'), c('#67e8f9'));
    a.ctx.restore();
  },

  // 37. 炼狱火蜥蜴 — 炽炎蜥蜴战将（强壮体格、背鳍焰棘、亮腹鳞甲、火蜥威首与 tail flame）
  '炼狱火蜥蜴': (a: MonsterArtDrawContext) => {
    const { c, flip, pulse, walk } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    gradPoly(a, [[-6, 4], [-19.5, 9.0 + walk], [-16.8, 0], [-20.5, -4.0], [-6, -1.5]], '#dc2626', '#7f1d1d');
    drawFlameWisp(a, -19.5, -3.5, 1.0 + pulse * 0.15, '#f97316', '#fef08a');
    drawLegs(a, 5.6, 5.2, 13.8, 3.0, c('#991b1b'), c('#450a0a'));
    poly(a, [[-7.2, -4], [-4.8, -11.5], [-1.2, -5.8], [1.4, -12.6], [4.2, -5]], c('#fb923c'));
    gradOval(a, -1.0, 2.2, 11.4, 6.8, 0, '#f87171', '#991b1b');
    gradOval(a, 0.8, 4.5, 7.2, 3.2, 0, '#fed7aa', '#fb923c', a.ink, 0.95, false);
    gradPoly(a, [[2.5, -8.8], [14.8, -8.2], [18.8, -2.5], [12.0, 1.8], [3.5, -1.0]], '#ef4444', '#991b1b');
    poly(a, [[4.5, -8.5], [1.2, -15.2], [8.0, -9.2]], c('#fb923c'));
    animeEye(a, 10.6, -5.2, 1.85, 2.0, '#f59e0b', 1, '#fef08a');
    a.ctx.restore();
  },

  // 38. 深渊触手怪 — 浮空深渊魔眼巨妖：紫金魔环、大眼巨冠、耳鳍与六条强韧吸盘触手
  '深渊触手怪': (a: MonsterArtDrawContext) => {
    const { ctx, c, ink, t, pulse } = a;
    runicHaloBehind(a, -6, 15.0, '#c084fc', -0.6);
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1;
      const idx = i % 3;
      const sx = side * (3.5 + idx * 3.0);
      const wave = Math.sin(t * 4.5 + i * 1.2) * 3.6;
      const ex = side * (9.5 + idx * 4.8) + wave;
      const ey = 14.5 - idx * 2.0;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.0;
      ctx.beginPath();
      ctx.moveTo(sx, 2);
      ctx.quadraticCurveTo(sx + side * 4.8 - wave * 0.5, 9, ex, ey);
      ctx.stroke();
      ctx.strokeStyle = c('#9333ea');
      ctx.lineWidth = 2.9;
      ctx.stroke();
      dot(a, ex, ey, 1.6, c('#f0abfc'));
    }
    gradOval(a, 0, -6.2, 10.8, 11.2, 0, '#c084fc', '#581c87');
    gradPoly(a, [[-9.5, -9.0], [-14.2, -16.8], [-6.8, -12.5]], '#a855f7', '#581c87');
    gradPoly(a, [[9.5, -9.0], [14.2, -16.8], [6.8, -12.5]], '#a855f7', '#581c87');
    oval(a, 0, -5.0, 5.6, 4.6, 0, '#fdf4ff');
    if (!a.silhouette && !a.flash) {
      dot(a, 0, -5.0, 2.8 + pulse * 0.45, '#e11d48');
      oval(a, 0, -5.0, 1.0, 2.5, 0, '#0f172a', null, 0);
      dot(a, -1.5, -6.4, 1.1, '#ffffff');
    }
  },

  // 39. 堕落圣骑士 — 首领黑化圣殿骑士：血红披风、黑曜战甲、翼肩甲、羽盔面甲与嗜血巨剑
  '堕落圣骑士': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    runicHaloBehind(a, -10, 14.5, '#fb7185', 0.8);
    heroCape(a, { wTop: 7.8, wBot: 11.4, yTop: -6.0, yBot: 14.2, topCol: '#9f1239', botCol: '#450a0a', trimCol: '#fda4af', jagged: true });
    heroBoots(a, { xOff: 4.4, yTop: 8.2, bootCol: '#1e293b', cuffCol: '#e11d48' });
    heroArmorTorso(a, {
      wTop: 8.6,
      wWaist: 6.4,
      wBot: 9.2,
      yTop: -6.0,
      yBot: 9.4,
      topCol: '#475569',
      botCol: '#0f172a',
      beltCol: '#881337',
      buckleCol: '#fb7185',
      tabardCol: '#e11d48',
      coreCol: '#fb7185',
    });
    heroPauldrons(a, { xOff: 8.6, y: -4.2, topCol: '#e11d48', botCol: '#4c0519', trimCol: '#fda4af', winged: true });
    bossVisorHelm(a, {
      topCol: '#334155',
      botCol: '#0f172a',
      eyeCol: '#fb7185',
      trimCol: '#e11d48',
      horns: 'plume',
    });
    drawWeaponSword(a, 10.8, 2.0, 0.32 + Math.sin(a.phase) * 0.14, 18.0, c('#fda4af'), c('#0f172a'), '#ffffff');
    a.ctx.restore();
  },

  // 40. 末日毁灭卫士 — 泰坦黄金天尊魔卫：双翼金甲、熔日星核、双翼金盔与双刃黄金大巨斧
  '末日毁灭卫士': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    runicHaloBehind(a, -11, 15.5, '#fde047', -0.9);
    heroCape(a, { wTop: 8.2, wBot: 11.6, yTop: -6.5, yBot: 14.5, topCol: '#b45309', botCol: '#451a03', trimCol: '#fef08a' });
    heroBoots(a, { xOff: 5.0, yTop: 8.2, bootCol: '#1c1917', cuffCol: '#fbbf24', wide: true });
    heroArmorTorso(a, {
      wTop: 9.8,
      wWaist: 7.2,
      wBot: 10.0,
      yTop: -6.5,
      yBot: 9.6,
      topCol: '#44403c',
      botCol: '#0c0a09',
      beltCol: '#78350f',
      buckleCol: '#fef08a',
      coreCol: '#fef08a',
    });
    heroPauldrons(a, { xOff: 9.6, y: -4.5, topCol: '#fde047', botCol: '#b45309', trimCol: '#fef08a', winged: true });
    bossVisorHelm(a, {
      topCol: '#fde047',
      botCol: '#ca8a04',
      eyeCol: '#f43f5e',
      trimCol: '#fef08a',
      horns: 'swept',
    });
    drawWeaponAxe(a, 11.8, 1.5, 0.28 + Math.sin(a.phase) * 0.12, 16.5, c('#fef08a'), c('#78350f'), true);
    a.ctx.restore();
  },

  // 41. 下水道鼠妖 — 潜行鼠人游侠（英雄Q版身段+大圆鼠耳+狡黠亮瞳+长尾+银光双匕）
  '下水道鼠妖': (a: MonsterArtDrawContext) => {
    const { ctx, c, ink, flip, t } = a;
    ctx.save();
    ctx.scale(flip, 1);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(-5, 5);
    ctx.quadraticCurveTo(-15.5, 11.5 + Math.sin(t * 7) * 2.5, -18.8, 3);
    ctx.stroke();
    ctx.strokeStyle = c('#fda4af');
    ctx.lineWidth = 2.0;
    ctx.stroke();

    heroBoots(a, { xOff: 3.8, yTop: 8.2, bootCol: '#44403c', cuffCol: '#a8a29e' });
    heroArmorTorso(a, {
      wTop: 7.2,
      wWaist: 5.6,
      wBot: 8.0,
      yTop: -5.5,
      yBot: 9.0,
      topCol: '#a8a29e',
      botCol: '#57534e',
      beltCol: '#44403c',
      buckleCol: '#fbbf24',
    });
    // 大圆鼠耳
    gradOval(a, -6.2, -17.5, 4.2, 4.2, 0, '#e7e5e4', '#78716c');
    gradOval(a, 6.2, -17.5, 4.2, 4.2, 0, '#e7e5e4', '#78716c');
    if (!a.silhouette && !a.flash) {
      dot(a, -6.2, -17.5, 2.0, '#fda4af');
      dot(a, 6.2, -17.5, 2.0, '#fda4af');
    }
    chibiFaceHead(a, {
      skinTop: '#e7e5e4',
      skinBot: '#78716c',
      eyeCol: '#ef4444',
      angry: true,
      fangs: true,
    });
    dot(a, 0, -7.8, 1.5, '#fb7185', ink, 0.7);
    drawWeaponSword(a, 9.8, 2.5, 0.7, 12.2, c('#f1f5f9'), c('#78350f'), '#ffffff');
    ctx.restore();
  },

  // 42. 盗宝地精 — 黄金劫掠大师（英雄Q版身高+背负硕大金矿宝囊+绿皮尖耳+金冠帽）
  '盗宝地精': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    gradOval(a, -8.2, 0, 8.2, 9.4, -0.25, '#fbbf24', '#92400e');
    dot(a, -10.5, -7.8, 2.5, c('#fef08a'), a.ink, 0.9);
    dot(a, -6.2, -9.2, 2.5, c('#fde047'), a.ink, 0.9);
    dot(a, -2.5, -7.0, 2.1, c('#facc15'), a.ink, 0.9);
    heroBoots(a, { xOff: 4.0, yTop: 8.2, bootCol: '#78350f', cuffCol: '#fbbf24' });
    heroArmorTorso(a, {
      wTop: 7.4,
      wWaist: 5.8,
      wBot: 8.4,
      yTop: -5.6,
      yBot: 9.0,
      topCol: '#eab308',
      botCol: '#a16207',
      beltCol: '#451a03',
      buckleCol: '#fef08a',
    });
    chibiFaceHead(a, {
      skinTop: '#bef264',
      skinBot: '#65a30d',
      eyeCol: '#f59e0b',
      ears: 'pointed',
      earCol: '#84cc16',
      fangs: true,
      hoodCol: '#fde047',
      hoodBot: '#ca8a04',
    });
    a.ctx.restore();
  },

  // 43. 石像鬼卫兵 — 圣殿石翼魔像（放大黑曜魔翼+首领式护甲+角翼石盔+琥珀锐瞳）
  '石像鬼卫兵': (a: MonsterArtDrawContext) => {
    const { c, flap } = a;
    batWing(a, -1, -5, -4, 18.5, 13.5, flap * 2.4, c('#334155'), c('#64748b'), '#334155');
    batWing(a, 1, -5, -4, 18.5, 13.5, flap * 2.4, c('#334155'), c('#64748b'), '#334155');
    heroBoots(a, { xOff: 4.6, yTop: 8.0, bootCol: '#334155', cuffCol: '#94a3b8' });
    heroArmorTorso(a, {
      wTop: 8.6,
      wWaist: 6.4,
      wBot: 9.2,
      yTop: -6.0,
      yBot: 9.4,
      topCol: '#94a3b8',
      botCol: '#334155',
      coreCol: '#fbbf24',
    });
    heroPauldrons(a, { xOff: 8.8, y: -4.2, topCol: '#cbd5e1', botCol: '#475569', winged: true });
    bossVisorHelm(a, {
      topCol: '#cbd5e1',
      botCol: '#475569',
      eyeCol: '#fbbf24',
      trimCol: '#334155',
      horns: 'curved',
    });
  },

  // 44. 翡翠巡林灵 — 英雄精灵弓法造型（碧绿披风、森系战甲、双枝鹿角、发光大眼与翡翠法杖）
  '翡翠巡林灵': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    runicHaloBehind(a, -10, 14.0, '#6ee7b7', 0.65);
    heroCape(a, { wTop: 7.4, wBot: 10.6, yTop: -5.8, yBot: 13.8, topCol: '#065f46', botCol: '#022c22', trimCol: '#6ee7b7' });
    heroBoots(a, { xOff: 4.0, yTop: 8.2, bootCol: '#047857', cuffCol: '#a7f3d0' });
    heroArmorTorso(a, {
      wTop: 7.6,
      wWaist: 5.6,
      wBot: 8.4,
      yTop: -5.8,
      yBot: 9.2,
      topCol: '#34d399',
      botCol: '#065f46',
      beltCol: '#78350f',
      buckleCol: '#a7f3d0',
      tabardCol: '#6ee7b7',
    });
    heroPauldrons(a, { xOff: 8.0, y: -4.0, topCol: '#10b981', botCol: '#047857', trimCol: '#a7f3d0' });
    chibiFaceHead(a, {
      skinTop: '#ecfdf5',
      skinBot: '#a7f3d0',
      eyeCol: '#10b981',
      ears: 'pointed',
      earCol: '#6ee7b7',
      hoodCol: '#10b981',
      hoodBot: '#047857',
    });
    curvedHorn(a, -3.2, -16.5, -8.5, -23.5, -5.5, -26.5, 1.8, c('#78350f'));
    curvedHorn(a, 3.2, -16.5, 8.5, -23.5, 5.5, -26.5, 1.8, c('#78350f'));
    drawWeaponStaff(a, 10.2, 2.5, 0.35, 17.5, c('#78350f'), c('#6ee7b7'));
    a.ctx.restore();
  },

  // 45. 暗夜枭兽 — 魔化巨鸮领主：厚实蓝紫羽甲胸膛、巨大鸮兽耳羽面盘、金喙与烈目
  '暗夜枭兽': (a: MonsterArtDrawContext) => {
    const { c, walk } = a;
    heroBoots(a, { xOff: 5.2, yTop: 8.2, bootCol: '#312e81', cuffCol: '#818cf8', wide: true });
    heroArmorTorso(a, {
      wTop: 10.6,
      wWaist: 8.0,
      wBot: 10.2,
      yTop: -6.2,
      yBot: 9.6,
      topCol: '#6366f1',
      botCol: '#312e81',
      tabardCol: '#a5b4fc',
    });
    gradPoly(a, [[-12.2, -3], [-16.8, 8.2 + walk], [-10.2, 10.2], [-8.5, 0]], '#818cf8', '#3730a3');
    gradPoly(a, [[12.2, -3], [16.8, 8.2 - walk], [10.2, 10.2], [8.5, 0]], '#818cf8', '#3730a3');
    gradOval(a, 0, -10.8, 8.4, 6.8, 0, '#a5b4fc', '#4f46e5');
    poly(a, [[-7.2, -14.8], [-11.5, -22.2], [-3.0, -16.8]], c('#4f46e5'));
    poly(a, [[7.2, -14.8], [11.5, -22.2], [3.0, -16.8]], c('#4f46e5'));
    oval(a, -3.2, -11.2, 2.9, 2.6, 0, '#1e1b4b');
    oval(a, 3.2, -11.2, 2.9, 2.6, 0, '#1e1b4b');
    animeEye(a, -3.2, -11.2, 2.0, 2.1, '#f59e0b', -1, '#fef08a');
    animeEye(a, 3.2, -11.2, 2.0, 2.1, '#f59e0b', 1, '#fef08a');
    poly(a, [[-2.0, -9.2], [2.0, -9.2], [0, -5.2]], c('#fbbf24'));
  },

  // 46. 铁甲野猪骑手 — 放大铁甲战猪 + 全装备英雄比例哥布林骑士
  '铁甲野猪骑手': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    drawLegs(a, 6.4, 6.8, 14.5, 3.0, c('#451a03'), c('#334155'));
    gradOval(a, 0, 4.2, 12.2, 6.8, 0, '#b45309', '#451a03');
    gradPoly(a, [[-8.5, 0.5], [9.8, 0.5], [11.5, 6.2], [-7.5, 6.2]], '#cbd5e1', '#475569');
    gradOval(a, 11.4, 2.5, 5.2, 4.4, 0, '#92400e', '#451a03');
    curvedHorn(a, 13.5, 4.2, 18.2, 4.2, 16.8, -1.2, 2.0, c('#fef3c7'));
    animeEye(a, 12.2, 1.0, 1.6, 1.8, '#ef4444', 1);
    // 骑手上半身
    heroArmorTorso(a, {
      wTop: 6.4,
      wWaist: 5.0,
      wBot: 6.4,
      yTop: -6.8,
      yBot: 2.5,
      topCol: '#d97706',
      botCol: '#78350f',
      beltCol: '#1e293b',
      buckleCol: '#fbbf24',
    });
    chibiFaceHead(a, {
      skinTop: '#bef264',
      skinBot: '#65a30d',
      eyeCol: '#f59e0b',
      ears: 'pointed',
      earCol: '#84cc16',
      angry: true,
      hoodCol: '#e2e8f0',
      hoodBot: '#64748b',
      yOff: -1.5,
    });
    drawWeaponSword(a, 8.2, -3.5, 1.25, 19.2, c('#f1f5f9'), c('#78350f'));
    a.ctx.restore();
  },

  // 47. 晶矿甲虫 — 蓝晶重甲圣甲虫王：6足精甲节肢、宝石辉背甲、棱晶背棘与大钳颚
  '晶矿甲虫': (a: MonsterArtDrawContext) => {
    const { ctx, c, ink, t } = a;
    for (const s of [-1, 1] as const) {
      for (let i = 0; i < 3; i++) {
        const sw = Math.sin(t * 7 + i * 1.5) * 1.8;
        ctx.strokeStyle = ink;
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(s * 7.2, -4 + i * 4.2);
        ctx.lineTo(s * 17.5, -5 + i * 5.6 + sw);
        ctx.stroke();
        ctx.strokeStyle = c('#0369a1');
        ctx.lineWidth = 1.9;
        ctx.stroke();
      }
    }
    gradOval(a, 0, 1.0, 11.4, 12.2, 0, '#38bdf8', '#0c4a6e');
    gradPoly(a, [[0, -8.5], [5.8, -1.5], [0, 8.8], [-5.8, -1.5]], '#bae6fd', '#0284c7');
    rimLine(a, [[-5.6, -5.2], [-2.2, -9.2], [2.4, -8.8]], 'rgba(224,242,254,0.68)', 1.15);
    drawCrystalSpike(a, 0, -11.5, 0, 4.0, 8.2, '#e0f2fe', '#0284c7');
    curvedHorn(a, -4.5, 11.2, -8.8, 17.2, -2.5, 19.2, 2.2, c('#075985'));
    curvedHorn(a, 4.5, 11.2, 8.8, 17.2, 2.5, 19.2, 2.2, c('#075985'));
    animeEye(a, -4.0, 9.5, 1.75, 1.9, '#f59e0b', -1, '#fef08a');
    animeEye(a, 4.0, 9.5, 1.75, 1.9, '#f59e0b', 1, '#fef08a');
  },

  // 48. 星纹幽灵侍 — 皇家星辰禁卫骑士（首领同款魔环+幽灵长袍披风+星盔+星辉圣剑）
  '星纹幽灵侍': (a: MonsterArtDrawContext) => {
    const { ctx, c, t, pulse } = a;
    const hover = Math.sin(t * 3.4 + a.phase) * 2.0;
    ctx.save();
    ctx.translate(0, hover);
    runicHaloBehind(a, -10, 15.0, '#e0e7ff', 0.9);
    if (!a.silhouette && !a.flash) ctx.globalAlpha = 0.93;
    heroCape(a, { wTop: 7.8, wBot: 11.4, yTop: -6.0, yBot: 14.5, topCol: '#3730a3', botCol: '#1e1b4b', trimCol: '#e0e7ff', jagged: true });
    heroArmorTorso(a, {
      wTop: 8.2,
      wWaist: 6.0,
      wBot: 9.2,
      yTop: -6.0,
      yBot: 11.2,
      topCol: '#a5b4fc',
      botCol: '#312e81',
      tabardCol: '#e0e7ff',
      coreCol: '#fef08a',
      robe: true,
    });
    heroPauldrons(a, { xOff: 8.4, y: -4.2, topCol: '#e0e7ff', botCol: '#4f46e5', trimCol: '#fef08a', winged: true });
    bossVisorHelm(a, {
      topCol: '#e0e7ff',
      botCol: '#4f46e5',
      eyeCol: '#ffffff',
      trimCol: '#fef08a',
      horns: 'plume',
    });
    dot(a, Math.cos(t * 2.5) * 13.5, -3 + Math.sin(t * 2.5) * 4.5, 2.3 + pulse * 0.4, c('#fde047'));
    drawWeaponSword(a, 10.6, 1.5, 0.2, 18.2, c('#e0e7ff'), c('#6366f1'), '#ffffff');
    ctx.globalAlpha = 1;
    ctx.restore();
  },

  // 49. 秘银构装体 — 圣光机甲骑士（首领级重甲构装+翼肩甲+单眼面甲+公转秘银浮游盾+大剑）
  '秘银构装体': (a: MonsterArtDrawContext) => {
    const { c, t, pulse } = a;
    runicHaloBehind(a, -10, 14.5, '#38bdf8', -0.8);
    heroBoots(a, { xOff: 4.6, yTop: 8.2, bootCol: '#475569', cuffCol: '#e2e8f0' });
    heroArmorTorso(a, {
      wTop: 9.2,
      wWaist: 6.6,
      wBot: 9.4,
      yTop: -6.2,
      yBot: 9.4,
      topCol: '#f8fafc',
      botCol: '#94a3b8',
      beltCol: '#475569',
      buckleCol: '#38bdf8',
      coreCol: '#38bdf8',
    });
    heroPauldrons(a, { xOff: 9.0, y: -4.2, topCol: '#ffffff', botCol: '#64748b', trimCol: '#38bdf8', winged: true });
    bossVisorHelm(a, {
      topCol: '#ffffff',
      botCol: '#94a3b8',
      eyeCol: '#38bdf8',
      trimCol: '#bae6fd',
      horns: 'crown',
    });
    const sx = Math.cos(t * 2.8) * 14.5;
    const sy = Math.sin(t * 2.8) * 4.5;
    gradPoly(a, [[sx - 2.8, sy - 5.4], [sx + 2.8, sy - 5.4], [sx + 3.2, sy + 5.4], [sx - 3.2, sy + 5.4]], '#bae6fd', '#0284c7');
    void pulse;
  },

  // 50. 烈焰术士学徒 — 英雄烈焰大法师同款：流光火法帽、炎纹法袍、Q版魔导脸、长杖与跃动烈焰
  '烈焰术士学徒': (a: MonsterArtDrawContext) => {
    const { c, pulse, t } = a;
    heroCape(a, { wTop: 7.2, wBot: 10.6, yTop: -5.8, yBot: 13.8, topCol: '#9a3412', botCol: '#450a03', trimCol: '#fbbf24' });
    heroBoots(a, { xOff: 4.0, yTop: 8.2, bootCol: '#7c2d12', cuffCol: '#f97316' });
    heroArmorTorso(a, {
      wTop: 7.4,
      wWaist: 6.0,
      wBot: 9.6,
      yTop: -5.8,
      yBot: 11.4,
      topCol: '#f97316',
      botCol: '#9a3412',
      tabardCol: '#fef08a',
      coreCol: '#fb923c',
      robe: true,
    });
    heroPauldrons(a, { xOff: 7.8, y: -4.0, topCol: '#fb923c', botCol: '#9a3412', trimCol: '#fef08a' });
    chibiFaceHead(a, {
      skinTop: '#fed7aa',
      skinBot: '#fb923c',
      eyeCol: '#f97316',
      angry: true,
    });
    // 英雄法师宽檐尖帽
    gradPoly(a, [[-12.5, -16.5], [12.5, -16.5], [8.5, -14.2], [-8.5, -14.2]], '#fbbf24', '#b45309');
    gradPoly(a, [[-8.2, -16.5], [2.5, -28.0], [5.5, -24.5], [8.2, -16.5]], '#ea580c', '#9a3412');
    drawWeaponStaff(a, -10.2, 3.0, -0.2, 16.8, c('#78350f'), c('#f97316'));
    drawFlameWisp(a, 10.8, -1 + Math.sin(t * 6) * 1.6, 1.2 + pulse * 0.15, '#f97316', '#fef08a');
  },

  // 51. 寒冰元素灵 — 高阶极北冰晶星灵：冰环星阵 + 钻石核心甲 + 6片绕体冰棱剑阵
  '寒冰元素灵': (a: MonsterArtDrawContext) => {
    const { t } = a;
    runicHaloBehind(a, 0, 15.5, '#67e8f9', 1.2);
    for (let i = 0; i < 6; i++) {
      const ang = t * 2.2 + (i * TAU) / 6;
      const ox = Math.cos(ang) * 14.5;
      const oy = Math.sin(ang) * 10.5;
      drawCrystalSpike(a, ox, oy, ang + Math.PI * 0.5, 2.6, 5.6, '#e0f2fe', '#0284c7');
    }
    gradPoly(a, [[0, -15.5], [10.2, -3.5], [7.2, 10.0], [0, 14.5], [-7.2, 10.0], [-10.2, -3.5]], '#67e8f9', '#0891b2');
    gradPoly(a, [[0, -10.2], [5.5, -1.5], [0, 9.5], [-5.5, -1.5]], '#ffffff', '#a5f3fc');
    animeEye(a, -3.0, -2.5, 1.85, 2.1, '#0284c7', -1, '#ffffff');
    animeEye(a, 3.0, -2.5, 1.85, 2.1, '#0284c7', 1, '#ffffff');
  },

  // 52. 血棘妖姬 — 魅惑玫瑰花神（Q版仙女脸+玫瑰花冠+层叠艳粉舞裙+双舞毒玫瑰荆棘鞭）
  '血棘妖姬': (a: MonsterArtDrawContext) => {
    const { ctx, c, ink, t } = a;
    runicHaloBehind(a, -9, 14.2, '#f472b6', -0.7);
    for (const s of [-1, 1] as const) {
      const wave = Math.sin(t * 4.2 + s) * 3.4;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(s * 6, -2);
      ctx.quadraticCurveTo(s * 13.5, -7 + wave, s * 18.2, 5 - wave);
      ctx.stroke();
      ctx.strokeStyle = c('#15803d');
      ctx.lineWidth = 2.2;
      ctx.stroke();
      dot(a, s * 18.2, 5 - wave, 2.8, c('#f43f5e'), ink, 0.9);
    }
    heroArmorTorso(a, {
      wTop: 7.0,
      wWaist: 5.0,
      wBot: 10.2,
      yTop: -5.8,
      yBot: 12.8,
      topCol: '#ec4899',
      botCol: '#9d174d',
      tabardCol: '#fbcfe8',
      coreCol: '#f43f5e',
      robe: true,
    });
    chibiFaceHead(a, {
      skinTop: '#fdf2f8',
      skinBot: '#fbcfe8',
      eyeCol: '#e11d48',
      ears: 'pointed',
      earCol: '#fbcfe8',
      hairCol: '#f43f5e',
    });
    // 玫瑰王冠
    gradOval(a, -4.2, -18.5, 4.0, 2.8, -0.4, '#f43f5e', '#9f1239');
    gradOval(a, 4.2, -18.5, 4.0, 2.8, 0.4, '#f43f5e', '#9f1239');
    gradOval(a, 0, -20.0, 4.4, 3.0, 0, '#fb7185', '#be123c');
  },

  // 53. 深渊暗影豹 — 异界影豹战将（直立豹妖战士身姿+背后双幻光触须+豹耳+亮紫猎瞳+短匕）
  '深渊暗影豹': (a: MonsterArtDrawContext) => {
    const { c, flip, t } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    gradPoly(a, [[-5, 3], [-18.5, -7.2 + Math.sin(t * 6) * 2.2], [-16.2, -1], [-5, 6]], '#818cf8', '#1e1b4b');
    // 双幻影肩须
    gradPoly(a, [[-2, -4], [-13.5, -18.5], [-8.5, -16.5], [1, -4]], '#c084fc', '#4f46e5');
    dot(a, -12.8, -18.0, 1.8, c('#f0abfc'));
    gradPoly(a, [[2, -4], [13.5, -18.5], [8.5, -16.5], [-1, -4]], '#a5b4fc', '#4338ca');
    dot(a, 12.8, -18.0, 1.8, c('#e879f9'));

    heroBoots(a, { xOff: 4.2, yTop: 8.2, bootCol: '#1e1b4b', cuffCol: '#818cf8' });
    heroArmorTorso(a, {
      wTop: 7.6,
      wWaist: 5.6,
      wBot: 8.2,
      yTop: -5.8,
      yBot: 9.2,
      topCol: '#818cf8',
      botCol: '#312e81',
      beltCol: '#1e1b4b',
      buckleCol: '#e879f9',
    });
    chibiFaceHead(a, {
      skinTop: '#a5b4fc',
      skinBot: '#3730a3',
      eyeCol: '#e879f9',
      ears: 'cat',
      earCol: '#4f46e5',
      angry: true,
      fangs: true,
    });
    a.ctx.restore();
  },

  // 54. 虚空魔导师 — 高阶星环大魔导师（大魔环+高翅华领+紫金法袍+魔导典+星辰法杖）
  '虚空魔导师': (a: MonsterArtDrawContext) => {
    const { c, t, pulse } = a;
    runicHaloBehind(a, -9, 15.5, '#e879f9', 1.1);
    heroCape(a, { wTop: 8.0, wBot: 11.8, yTop: -6.0, yBot: 14.6, topCol: '#3b0764', botCol: '#1e1b4b', trimCol: '#e879f9', jagged: true });
    heroArmorTorso(a, {
      wTop: 7.8,
      wWaist: 6.2,
      wBot: 9.8,
      yTop: -6.0,
      yBot: 12.6,
      topCol: '#9333ea',
      botCol: '#3b0764',
      tabardCol: '#e879f9',
      coreCol: '#f0abfc',
      robe: true,
    });
    heroPauldrons(a, { xOff: 8.4, y: -4.2, topCol: '#c084fc', botCol: '#6b21a8', trimCol: '#f0abfc', winged: true });
    bossVisorHelm(a, {
      topCol: '#7e22ce',
      botCol: '#2e1065',
      eyeCol: '#f0abfc',
      trimCol: '#e879f9',
      horns: 'crown',
    });
    gradPoly(a, [[-15.2, -1], [-11.0, -3.8], [-7.5, -1], [-8.8, 5.2], [-14.0, 5.2]], '#fef08a', '#f59e0b');
    drawWeaponStaff(a, 11.0, 3.0, 0.15 + pulse * 0.05, 18.2, c('#581c87'), c('#e879f9'));
    void t;
  },

  // 55. 古墓棺椁卫 — 黄金法老木乃伊巨像：背后宏伟黄金石棺、绷带重甲、法老金面具与重拳
  '古墓棺椁卫': (a: MonsterArtDrawContext) => {
    const { c, walk } = a;
    gradPoly(a, [[-10.0, -18.5], [10.0, -18.5], [12.5, -10.5], [10.0, 11.2], [-10.0, 11.2], [-12.5, -10.5]], '#78716c', '#292524');
    gradPoly(a, [[-6.8, -15.2], [6.8, -15.2], [8.8, -10], [6.8, 8.2], [-6.8, 8.2], [-8.8, -10]], '#fde047', '#92400e');
    heroBoots(a, { xOff: 5.0, yTop: 8.2, bootCol: '#a8a29e', cuffCol: '#fbbf24', wide: true });
    heroArmorTorso(a, {
      wTop: 9.4,
      wWaist: 7.2,
      wBot: 9.6,
      yTop: -6.2,
      yBot: 9.4,
      topCol: '#f5f5f4',
      botCol: '#a8a29e',
      beltCol: '#b45309',
      buckleCol: '#38bdf8',
      coreCol: '#38bdf8',
    });
    gradPoly(a, [[-15.2, -2 + walk], [-9.5, -3], [-9.5, 7.2 + walk], [-15.2, 7.2]], '#d6d3d1', '#78716c');
    gradPoly(a, [[15.2, -2 - walk], [9.5, -3], [9.5, 7.2 - walk], [15.2, 7.2]], '#d6d3d1', '#78716c');
    bossVisorHelm(a, {
      topCol: '#fef08a',
      botCol: '#ca8a04',
      eyeCol: '#fbbf24',
      trimCol: '#38bdf8',
      horns: 'crown',
    });
  },

  // 56. 黑曜石翼龙 — 黑曜苍穹魔龙霸主：炫紫魔龙双翼、玄甲龙胸紫核、龙角巨首
  '黑曜石翼龙': (a: MonsterArtDrawContext) => {
    const { c, flip, flap, pulse } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    batWing(a, -1, -2, -5, 19.2, 14.0, flap * 2.8, c('#334155'), c('#64748b'), '#a855f7');
    batWing(a, 1, 1, -6, 15.6, 12.0, -flap * 2.2, c('#334155'), c('#475569'), '#9333ea');
    gradPoly(a, [[-7, 5], [-18.5, 10.0], [-20.0, 4.0], [-15.0, 6.2], [-6, 1.8]], '#475569', '#0f172a');
    heroBoots(a, { xOff: 4.2, yTop: 8.2, bootCol: '#1e293b', cuffCol: '#a855f7' });
    gradOval(a, -1.0, 2.5, 9.6, 7.6, -0.15, '#64748b', '#1e293b');
    dot(a, 0.8, 3.0, 2.6 + pulse * 0.45, c('#c084fc'));
    gradPoly(a, [[-2.5, -15.0], [12.5, -13.8], [17.8, -7.2], [9.2, -4.0], [-2.5, -7.2]], '#475569', '#0f172a');
    curvedHorn(a, 1.0, -14.2, -5.5, -22.2, -9.2, -23.6, 2.5, c('#cbd5e1'), '#ffffff');
    curvedHorn(a, 5.8, -13.6, 1.5, -20.8, -1.5, -22.2, 2.0, c('#94a3b8'), '#e2e8f0');
    animeEye(a, 8.8, -9.6, 2.0, 2.2, '#f43f5e', 1, '#fef08a');
    a.ctx.restore();
  },

  // 57. 苍穹雷灵 — 雷霆元素大君（魔环+菱形圣铠能量核+4道高速旋舞金色等离子雷剑）
  '苍穹雷灵': (a: MonsterArtDrawContext) => {
    const { ctx, t } = a;
    runicHaloBehind(a, 0, 15.8, '#fde047', -1.4);
    for (let i = 0; i < 4; i++) {
      const ang = t * 3.8 + (i * TAU) / 4;
      ctx.save();
      ctx.rotate(ang);
      gradPoly(a, [[6, -1.8], [14.5, -4.5], [11.5, 0], [19.2, 2.6], [11.0, 3.8], [6, 1.8]], '#fef08a', '#eab308');
      ctx.restore();
    }
    gradPoly(a, [[0, -14.5], [12.2, 0], [0, 14.5], [-12.2, 0]], '#fde047', '#ca8a04');
    gradPoly(a, [[0, -8.8], [7.5, 0], [0, 8.8], [-7.5, 0]], '#ffffff', '#fef08a');
    animeEye(a, -3.0, -1.0, 1.9, 2.1, '#0284c7', -1, '#ffffff');
    animeEye(a, 3.0, -1.0, 1.9, 2.1, '#0284c7', 1, '#ffffff');
  },

  // 58. 剧毒蝎王 — 深林巨蝎领主：前伸双锯齿重甲大螯 + 倒悬紫毒钩尾 + 翠甲与亮眸
  '剧毒蝎王': (a: MonsterArtDrawContext) => {
    const { ctx, c, ink, flip, pulse } = a;
    ctx.save();
    ctx.scale(flip, 1);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(-8, 2);
    ctx.bezierCurveTo(-19.5, -3, -19.5, -20.5, -1, -20.5);
    ctx.stroke();
    ctx.strokeStyle = c('#65a30d');
    ctx.lineWidth = 3.0;
    ctx.stroke();
    poly(a, [[-1.5, -22.5], [5.2, -19.8], [-1.5, -16.8]], c('#a855f7'));
    dot(a, 5.5, -19.8, 1.8 + pulse * 0.45, c('#bef264'));
    drawLegs(a, 4.8, 5.2, 13.8, 2.8, c('#3f6212'));
    gradOval(a, 0, 2.5, 11.2, 7.0, 0, '#a3e635', '#3f6212');
    gradOval(a, 0, 1.2, 6.5, 4.0, 0, '#65a30d', '#365314', a.ink, 1.0, false);
    gradPoly(a, [[7, -1], [16.5, -8.5], [20.2, -3.5], [14.0, -3.0], [19.2, 0.8], [9.5, 2.5]], '#84cc16', '#3f6212');
    gradPoly(a, [[6, 5], [15.5, 10.0], [19.5, 5.5], [13.5, 5.5], [18.0, 1.8], [8.5, 2.5]], '#a3e635', '#4d7c0f');
    animeEye(a, 7.2, 0.2, 1.6, 1.8, '#f59e0b', 1, '#fef08a');
    animeEye(a, 7.2, 4.2, 1.6, 1.8, '#f59e0b', 1, '#fef08a');
    ctx.restore();
  },

  // 59. 熔核巨人 — 火山炎帝巨像：首领级红金熔核战甲、火冠皇盔、炙热胸核与熔岩重拳
  '熔核巨人': (a: MonsterArtDrawContext) => {
    const { c, walk } = a;
    runicHaloBehind(a, -10, 15.2, '#fb923c', -0.7);
    heroBoots(a, { xOff: 5.4, yTop: 8.2, bootCol: '#450a0a', cuffCol: '#fb923c', wide: true });
    heroArmorTorso(a, {
      wTop: 11.2,
      wWaist: 8.0,
      wBot: 10.4,
      yTop: -6.8,
      yBot: 9.8,
      topCol: '#9a3412',
      botCol: '#450a0a',
      beltCol: '#1c1917',
      buckleCol: '#fde047',
      coreCol: '#fde047',
    });
    heroPauldrons(a, { xOff: 10.4, y: -4.5, topCol: '#7c2d12', botCol: '#450a0a', trimCol: '#fb923c', winged: true });
    gradPoly(a, [[-17.2, -1 + walk], [-10.8, -1], [-10.8, 9.6 + walk], [-17.2, 8.6]], '#fb923c', '#c2410c');
    gradPoly(a, [[17.2, -1 - walk], [10.8, -1], [10.8, 9.6 - walk], [17.2, 8.6]], '#fb923c', '#c2410c');
    bossVisorHelm(a, {
      topCol: '#ea580c',
      botCol: '#7c2d12',
      eyeCol: '#fef08a',
      trimCol: '#fde047',
      horns: 'crown',
    });
    drawFlameWisp(a, 0, -23.0, 0.9, '#fb923c', '#ffffff');
    void c;
  },

  // 60. 深渊收割灵 — 血月死神大君：魔环+猩红幽冥斗篷+死神头巾战甲+巨型弯月血镰
  '深渊收割灵': (a: MonsterArtDrawContext) => {
    const { ctx, c, ink, flip, t } = a;
    ctx.save();
    ctx.scale(flip, 1);
    runicHaloBehind(a, -10, 15.0, '#fb7185', 0.95);
    heroCape(a, { wTop: 7.4, wBot: 11.4, yTop: -6.0, yBot: 14.6, topCol: '#881337', botCol: '#1e1b4b', trimCol: '#fda4af', jagged: true });
    heroArmorTorso(a, {
      wTop: 7.8,
      wWaist: 5.8,
      wBot: 9.4,
      yTop: -6.0,
      yBot: 12.2,
      topCol: '#e11d48',
      botCol: '#4c0519',
      tabardCol: '#fda4af',
      coreCol: '#fb7185',
      robe: true,
    });
    heroPauldrons(a, { xOff: 8.2, y: -4.2, topCol: '#f43f5e', botCol: '#881337', trimCol: '#fda4af', winged: true });
    chibiFaceHead(a, {
      skinTop: '#312e81',
      skinBot: '#090d16',
      eyeCol: '#fb7185',
      angry: true,
      hoodCol: '#f43f5e',
      hoodBot: '#9f1239',
    });
    ctx.save();
    ctx.translate(10.2, 2);
    ctx.rotate(0.25 + Math.sin(a.phase) * 0.14);
    poly(a, [[-1.2, 8], [1.2, 8], [1.2, -18.5], [-1.2, -18.5]], c('#475569'));
    ctx.fillStyle = c('#fda4af');
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, -18.5);
    ctx.quadraticCurveTo(-15.0, -19.5, -17.2, -7);
    ctx.quadraticCurveTo(-8.8, -13.8, 0, -13.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!a.silhouette && !a.flash) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-1.2, -17.0);
      ctx.quadraticCurveTo(-13.2, -17.6, -15.5, -8.5);
      ctx.stroke();
    }
    ctx.restore();
    void t;
    ctx.restore();
  },

  // 61. 星界游魂射手 — 天蓝星灵弓神：背光星环+星云披风+星皇盔+巨型光能反曲长弓
  '星界游魂射手': (a: MonsterArtDrawContext) => {
    const { ctx, c, flip, t } = a;
    ctx.save();
    ctx.scale(flip, 1);
    runicHaloBehind(a, -10, 14.5, '#7dd3fc', -0.9);
    if (!a.silhouette && !a.flash) ctx.globalAlpha = 0.92;
    heroCape(a, { wTop: 7.4, wBot: 11.0, yTop: -6.0, yBot: 14.4, topCol: '#0369a1', botCol: '#0c4a6e', trimCol: '#e0f2fe', jagged: true });
    heroArmorTorso(a, {
      wTop: 7.6,
      wWaist: 5.6,
      wBot: 8.8,
      yTop: -6.0,
      yBot: 11.4,
      topCol: '#38bdf8',
      botCol: '#0369a1',
      tabardCol: '#e0f2fe',
      coreCol: '#fef08a',
      robe: true,
    });
    heroPauldrons(a, { xOff: 8.0, y: -4.2, topCol: '#7dd3fc', botCol: '#0284c7', trimCol: '#e0f2fe', winged: true });
    bossVisorHelm(a, {
      topCol: '#e0f2fe',
      botCol: '#38bdf8',
      eyeCol: '#fef08a',
      trimCol: '#bae6fd',
      horns: 'crown',
    });
    drawWeaponBow(a, 6.5, 0, 12.2, c('#bae6fd'), c('#fef08a'), true);
    ctx.globalAlpha = 1;
    void t;
    ctx.restore();
  },

  // 62. 泰坦青铜守卫 — 黄金斯巴达圣神卫：黄金胸甲、朱红羽冠战盔、太阳圣盾与天金圣剑
  '泰坦青铜守卫': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    heroCape(a, { wTop: 8.0, wBot: 11.2, yTop: -6.0, yBot: 14.2, topCol: '#b91c1c', botCol: '#450a0a', trimCol: '#fde047' });
    heroBoots(a, { xOff: 4.8, yTop: 8.2, bootCol: '#92400e', cuffCol: '#fbbf24' });
    heroArmorTorso(a, {
      wTop: 9.0,
      wWaist: 6.6,
      wBot: 9.4,
      yTop: -6.2,
      yBot: 9.4,
      topCol: '#fbbf24',
      botCol: '#92400e',
      beltCol: '#451a03',
      buckleCol: '#fef08a',
      coreCol: '#38bdf8',
    });
    heroPauldrons(a, { xOff: 9.0, y: -4.2, topCol: '#fde047', botCol: '#b45309', trimCol: '#fef08a', winged: true });
    bossVisorHelm(a, {
      topCol: '#f59e0b',
      botCol: '#78350f',
      eyeCol: '#fef08a',
      trimCol: '#f87171',
      horns: 'plume',
    });
    drawShield(a, -9.8, 1.2, 6.8, 6.8, c('#fde047'), c('#b45309'), false);
    drawWeaponSword(a, 10.8, 2.0, 0.25, 18.2, c('#fef08a'), c('#78350f'), '#ffffff');
    a.ctx.restore();
  },

  // 63. 混沌裂隙蝶 — 星云妖精蝶皇：巨大霓虹紫四翼+Q版精灵少女身姿+眼斑蝶翼+卷须触角
  '混沌裂隙蝶': (a: MonsterArtDrawContext) => {
    const { ctx, c, ink, t, flap } = a;
    const hover = Math.sin(t * 4.5 + a.phase) * 2.2;
    const wf = 0.8 + flap * 0.2;
    ctx.save();
    ctx.translate(0, hover);
    ctx.save();
    ctx.scale(wf, 1);
    for (const s of [-1, 1] as const) {
      gradPoly(a, [[s * 2.5, -3], [s * 20.5, -16.8], [s * 22.8, -3], [s * 11, 2]], '#f0abfc', '#a21caf');
      gradPoly(a, [[s * 2.5, 1], [s * 16.5, 4], [s * 12.8, 15.2], [s * 2.5, 8.5]], '#c084fc', '#701a75');
      if (!a.silhouette && !a.flash) {
        dot(a, s * 13.5, -7.2, 3.6, '#fde047', ink, 0.9);
        dot(a, s * 13.5, -7.2, 1.6, '#3b0764');
        dot(a, s * 12.8, -7.8, 0.7, '#ffffff');
      }
    }
    ctx.restore();
    heroArmorTorso(a, {
      wTop: 6.0,
      wWaist: 4.5,
      wBot: 7.4,
      yTop: -5.5,
      yBot: 9.8,
      topCol: '#c084fc',
      botCol: '#581c87',
      coreCol: '#fde047',
      robe: true,
    });
    chibiFaceHead(a, {
      skinTop: '#fdf4ff',
      skinBot: '#f5d0fe',
      eyeCol: '#a21caf',
      hairCol: '#c084fc',
    });
    ctx.strokeStyle = c('#f0abfc');
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(-2, -16.5);
    ctx.quadraticCurveTo(-7.2, -25.0, -9.8, -22.2);
    ctx.moveTo(2, -16.5);
    ctx.quadraticCurveTo(7.2, -25.0, 9.8, -22.2);
    ctx.stroke();
    ctx.restore();
  },

  // 64. 冥火狼骑 — 地狱狼与冥皇重骑双体造型（与首领比肩气势）
  '冥火狼骑': (a: MonsterArtDrawContext) => {
    const { c, flip } = a;
    a.ctx.save();
    a.ctx.scale(flip, 1);
    gradPoly(a, [[-10, 2], [-20.0, -4.5], [-15.5, 4.8], [-8, 7.2]], '#fb923c', '#b91c1c');
    drawLegs(a, 6.4, 6.8, 14.5, 2.8, c('#7f1d1d'));
    gradOval(a, -0.5, 4.2, 12.2, 6.4, 0, '#ef4444', '#7f1d1d');
    gradPoly(a, [[7.2, -1], [17.8, 0], [20.0, 4.2], [12.0, 6.0]], '#dc2626', '#7f1d1d');
    animeEye(a, 13.8, 1.5, 1.65, 1.8, '#f59e0b', 1, '#fef08a');
    heroArmorTorso(a, {
      wTop: 6.4,
      wWaist: 5.0,
      wBot: 6.4,
      yTop: -6.8,
      yBot: 2.5,
      topCol: '#475569',
      botCol: '#1e293b',
      coreCol: '#fb7185',
    });
    bossVisorHelm(a, {
      topCol: '#dc2626',
      botCol: '#7f1d1d',
      eyeCol: '#fde047',
      trimCol: '#fb923c',
      horns: 'curved',
      yOff: -1.5,
    });
    drawWeaponSword(a, 8.2, -3.5, 1.2, 19.2, c('#fb7185'), c('#1e293b'), '#ffffff');
    a.ctx.restore();
  },

  // 65. 终末暗星使 — 黑洞炽天使大领主：旋转虚空日食环、六翼星剑芒、日食无面星核冠
  '终末暗星使': (a: MonsterArtDrawContext) => {
    const { ctx, c, t, pulse } = a;
    runicHaloBehind(a, -9, 17.5, '#e879f9', -1.2);
    for (const s of [-1, 1] as const) {
      gradPoly(a, [[s * 4.5, -8], [s * 20.5, -17.5], [s * 13.5, -4]], '#c084fc', '#581c87');
      gradPoly(a, [[s * 4.5, -2], [s * 21.5, 1], [s * 12.5, 6.5]], '#e879f9', '#7e22ce');
      gradPoly(a, [[s * 4.5, 4], [s * 17.5, 11], [s * 10.5, 10]], '#a855f7', '#3b0764');
    }
    heroArmorTorso(a, {
      wTop: 8.4,
      wWaist: 6.2,
      wBot: 9.2,
      yTop: -6.0,
      yBot: 14.5,
      topCol: '#7e22ce',
      botCol: '#2e1065',
      tabardCol: '#e879f9',
      coreCol: '#fef08a',
      robe: true,
    });
    heroPauldrons(a, { xOff: 8.6, y: -4.2, topCol: '#e879f9', botCol: '#4c1d95', trimCol: '#fef08a', winged: true });
    dot(a, 0, -12.5, 6.2, '#090d16', c('#e879f9'), 1.8);
    dot(a, 0, -12.5, 2.5 + pulse * 0.6, c('#fef08a'));
    dot(a, -13.2, 3.5, 2.9, c('#c084fc'), a.ink, 1.0);
    dot(a, 13.2, 3.5, 2.9, c('#c084fc'), a.ink, 1.0);
    void ctx;
    void t;
  },

  // 66. 野外首领 — 1:1 复刻野外霸主造型（旋转魔环+蝠翼+金核紫黑红战甲+翼肩甲+皇冠战盔+烈光巨剑）
  '野外首领': (a: MonsterArtDrawContext) => {
    const { c, flap } = a;
    runicHaloBehind(a, -11, 16.0, '#fbbf24', 0.9);
    batWing(a, -1, -5, -4, 18.5, 13.5, flap * 2.2, c('#7f1d1d'), c('#f43f5e'), '#fbbf24');
    batWing(a, 1, -5, -4, 18.5, 13.5, flap * 2.2, c('#7f1d1d'), c('#f43f5e'), '#fbbf24');
    heroBoots(a, { xOff: 4.8, yTop: 8.2, bootCol: '#450a0a', cuffCol: '#fbbf24' });
    heroArmorTorso(a, {
      wTop: 9.2,
      wWaist: 6.6,
      wBot: 9.6,
      yTop: -6.2,
      yBot: 9.6,
      topCol: '#e11d48',
      botCol: '#4c0519',
      beltCol: '#1e293b',
      buckleCol: '#fde047',
      coreCol: '#fef08a',
    });
    heroPauldrons(a, { xOff: 9.0, y: -4.4, topCol: '#fda4af', botCol: '#9f1239', trimCol: '#fde047', winged: true });
    bossVisorHelm(a, {
      topCol: '#fb7185',
      botCol: '#9f1239',
      eyeCol: '#fef08a',
      trimCol: '#fde047',
      horns: 'crown',
    });
    drawWeaponSword(a, 11.2, 2.0, 0.3, 18.5, c('#fda4af'), c('#fbbf24'), '#ffffff');
  },

  // 67. 试炼塔领主 — 1:1 复刻黄金圣翼天尊大领主（黄金星环+圣光羽翼+蓝金神甲+翼肩甲+圣皇盔+天界巨剑）
  '试炼塔领主': (a: MonsterArtDrawContext) => {
    const { c, flap } = a;
    runicHaloBehind(a, -11, 16.5, '#fde047', -0.9);
    featherWing(a, -1, -5, -4, 19.2, flap * 2.6, c('#eab308'), c('#fef9c3'));
    featherWing(a, 1, -5, -4, 19.2, flap * 2.6, c('#eab308'), c('#fef9c3'));
    heroBoots(a, { xOff: 4.8, yTop: 8.2, bootCol: '#1e3a8a', cuffCol: '#fbbf24' });
    heroArmorTorso(a, {
      wTop: 9.2,
      wWaist: 6.6,
      wBot: 9.6,
      yTop: -6.2,
      yBot: 9.6,
      topCol: '#3b82f6',
      botCol: '#1e3a8a',
      beltCol: '#1e293b',
      buckleCol: '#fde047',
      coreCol: '#fef08a',
    });
    heroPauldrons(a, { xOff: 9.0, y: -4.4, topCol: '#fef08a', botCol: '#b45309', trimCol: '#38bdf8', winged: true });
    bossVisorHelm(a, {
      topCol: '#60a5fa',
      botCol: '#1d4ed8',
      eyeCol: '#67e8f9',
      trimCol: '#fde047',
      horns: 'crown',
    });
    drawWeaponSword(a, 11.2, 2.0, 0.3, 18.5, c('#fef08a'), c('#1d4ed8'), '#ffffff');
  },
};
