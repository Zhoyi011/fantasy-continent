import { ELITE_AFFIX_DEFS, WORLD_META } from '../../game/rules';
import type { ActiveQuestState } from '../../game/types';
import type {
  BossEntity,
  FloaterEntity,
  MobEntity,
  NpcEntity,
  PlayerEntity,
  RemotePlayerEntity,
} from '../entities';
import { formatHpCompact, getMobNameplateMetrics, getMonsterSpriteScale } from '../mobArt';
import { drawCompactGateBadge } from '../renderer';
import { clamp, type WorldData } from '../world';

export interface Hd2dOverlayParams {
  vw: number;
  vh: number;
  gameTime: number;
  world: WorldData;
  player: PlayerEntity;
  remotePlayers: RemotePlayerEntity[];
  mobs: MobEntity[];
  boss: BossEntity | null;
  floaters: FloaterEntity[];
  activeQuest: ActiveQuestState | null;
  atLevelCap: boolean;
  bossRespawns?: Record<string, number>;
  dungeonCleared: boolean;
  lightningFlash: number;
  comboCount: number;
  comboVignettePulse: number;
  portalTransitionVeilAlpha?: number;
  portalTransitionTintHex?: string;
  projectToScreen: (wx: number, wy: number, heightPx?: number) => { sx: number; sy: number; visible: boolean };
}

const textWidthCache = new Map<string, number>();

function cachedTextWidth(ctx: CanvasRenderingContext2D, key: string, text: string): number {
  const cached = textWidthCache.get(key);
  if (cached !== undefined) return cached;
  const w = ctx.measureText(text).width;
  if (textWidthCache.size > 256) textWidthCache.clear();
  textWidthCache.set(key, w);
  return w;
}

export function renderHd2dOverlay2d(ctx: CanvasRenderingContext2D, params: Hd2dOverlayParams): void {
  const {
    vw,
    vh,
    gameTime,
    world,
    player,
    remotePlayers,
    mobs,
    boss,
    floaters,
    activeQuest,
    atLevelCap,
    bossRespawns,
    dungeonCleared,
    lightningFlash,
    comboCount,
    comboVignettePulse,
    portalTransitionVeilAlpha = 0,
    portalTransitionTintHex = '#38bdf8',
    projectToScreen,
  } = params;

  ctx.clearRect(0, 0, vw, vh);

  const onScreen = (sx: number, sy: number, pad = 120) =>
    sx >= -pad && sy >= -pad && sx <= vw + pad && sy <= vh + pad;

  // 1. Landmark Badges & Signpost Labels
  if (world.altar.x > -500) {
    const p = projectToScreen(world.altar.x, world.altar.y, 84);
    if (p.visible && onScreen(p.sx, p.sy)) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '700 10.5px system-ui,sans-serif';
      const label = world.altar.label || '上古祭坛';
      const tw = cachedTextWidth(ctx, `altar:${label}`, label) + 10;
      ctx.fillStyle = 'rgba(15,23,42,0.72)';
      ctx.beginPath();
      ctx.roundRect(p.sx - tw / 2, p.sy - 10, tw, 14, 5);
      ctx.fill();
      ctx.fillStyle = '#bae6fd';
      ctx.fillText(label, p.sx, p.sy + 1);
      ctx.restore();
    }
  }

  if (world.socialBoard && world.socialBoard.x > -500) {
    const p = projectToScreen(world.socialBoard.x, world.socialBoard.y, 82);
    if (p.visible && onScreen(p.sx, p.sy)) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '700 10.5px system-ui,sans-serif';
      const label = world.socialBoard.label || '公会公告榜';
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillText(label, p.sx + 1, p.sy + 1);
      ctx.fillStyle = '#fde68a';
      ctx.fillText(label, p.sx, p.sy);
      ctx.restore();
    }
  }

  if (world.portal.x > -500) {
    const p = projectToScreen(world.portal.x, world.portal.y, 146);
    if (p.visible && onScreen(p.sx, p.sy)) {
      const isDungeonNext = world.portal.targetWorld === 'dungeon';
      const locked = isDungeonNext && !dungeonCleared;
      const col = locked
        ? '#94a3b8'
        : isDungeonNext
        ? '#22d3ee'
        : world.portal.targetWorld === 'world2'
        ? '#fb7185'
        : world.portal.targetWorld === 'grand_city'
        ? '#fbbf24'
        : '#38bdf8';
      const badge = locked
        ? '清剿后解锁下层'
        : isDungeonNext
        ? `传送：试炼第 ${(world.dungeonFloor ?? 1) + 1} 层`
        : world.portal.label || WORLD_META[world.portal.targetWorld].portalLabel;
      ctx.save();
      ctx.translate(p.sx, p.sy);
      drawCompactGateBadge(ctx, badge, 0, col, `${col}aa`);
      ctx.restore();
    }
  }

  if (world.dungeonGate && world.dungeonGate.x > -500) {
    const p = projectToScreen(world.dungeonGate.x, world.dungeonGate.y, 56);
    if (p.visible && onScreen(p.sx, p.sy)) {
      ctx.save();
      ctx.translate(p.sx, p.sy);
      drawCompactGateBadge(ctx, world.dungeonGate.label || '试炼之塔', 0, '#e9d5ff', 'rgba(168,85,247,0.75)');
      ctx.restore();
    }
  }

  for (let i = 0; i < world.signposts.length; i++) {
    const sp = world.signposts[i];
    const p = projectToScreen(sp.x, sp.y, 34);
    if (!p.visible || !onScreen(p.sx, p.sy)) continue;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 10px system-ui,sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillText(sp.title, p.sx + 1, p.sy + 1);
    ctx.fillStyle = '#fde68a';
    ctx.fillText(sp.title, p.sx, p.sy);
    ctx.restore();
  }

  // Boss Arena countdown labels
  for (let i = 0; i < world.bossArenas.length; i++) {
    const arena = world.bossArenas[i];
    const cd = bossRespawns?.[arena.id] ?? 0;
    const isActive = boss?.fixedBossId === arena.id;
    if (isActive && cd <= 0) continue;
    const p = projectToScreen(arena.x, arena.y, 26);
    if (!p.visible || !onScreen(p.sx, p.sy)) continue;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 10.5px system-ui,sans-serif';
    const text = cd > 0 ? `${arena.name} (${Math.ceil(cd)}s)` : `${arena.name} 祭坛`;
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillText(text, p.sx + 1, p.sy + 1);
    ctx.fillStyle = cd > 0 ? '#cbd5e1' : arena.color;
    ctx.fillText(text, p.sx, p.sy);
    ctx.restore();
  }

  // 2. NPC Overhead Titles & Quest Indicators
  if (world.worldId !== 'dungeon') {
    const npcInfos: { npc: NpcEntity; label: string; color: string; badge?: string; badgeCol?: string }[] = [
      { npc: world.merchant, label: world.merchant.label || '行商旅人', color: '#ddd6fe' },
      {
        npc: world.elder,
        label: world.elder.label || '村长',
        color: '#99f6e4',
        badge: atLevelCap ? '突破!' : activeQuest?.completed ? '?' : !activeQuest ? '!' : undefined,
        badgeCol: atLevelCap ? '#38bdf8' : activeQuest?.completed ? '#4ade80' : '#fbbf24',
      },
      {
        npc: world.awakening,
        label: world.awakening.label || '觉醒导师',
        color: '#bae6fd',
        badge: !player.awakened ? '觉醒!' : undefined,
        badgeCol: '#fde047',
      },
      { npc: world.blacksmith, label: world.blacksmith.label || '锻造铁匠', color: '#fed7aa' },
      { npc: world.armorer, label: world.armorer.label || '重甲教官', color: '#93c5fd' },
      { npc: world.upgrader, label: world.upgrader.label || '星辉强化师', color: '#f5d0fe' },
    ];

    for (const info of npcInfos) {
      if (info.npc.x < -500 || info.npc.y < -500) continue;
      const p = projectToScreen(info.npc.x, info.npc.y, 44);
      if (!p.visible || !onScreen(p.sx, p.sy)) continue;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.font = '700 10.5px system-ui,sans-serif';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = 'rgba(2,6,23,0.9)';
      ctx.strokeText(info.label, p.sx, p.sy);
      ctx.fillStyle = info.color;
      ctx.fillText(info.label, p.sx, p.sy);

      if (info.badge) {
        const bounce = Math.sin(gameTime * 5) * 3;
        ctx.font = '900 13px system-ui,sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeText(info.badge, p.sx, p.sy - 14 + bounce);
        ctx.fillStyle = info.badgeCol ?? '#fbbf24';
        ctx.fillText(info.badge, p.sx, p.sy - 14 + bounce);
      }
      ctx.restore();
    }
  }

  // 3. Remote Players Tags & HP Bars
  for (let i = 0; i < remotePlayers.length; i++) {
    const rp = remotePlayers[i];
    const p = projectToScreen(rp.x, rp.y, 44);
    if (!p.visible || !onScreen(p.sx, p.sy)) continue;
    ctx.save();
    const tag = rp.inParty ? `[队伍] ${rp.name}` : rp.isFriend ? `[好友] ${rp.name}` : rp.name;
    const tagCol = rp.inParty ? '#4ade80' : rp.isFriend ? '#fbbf24' : '#e0f2fe';
    ctx.font = '700 10px system-ui,sans-serif';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(2,6,23,0.9)';
    ctx.strokeText(`${tag} Lv.${rp.level}`, p.sx, p.sy - 8);
    ctx.fillStyle = tagCol;
    ctx.fillText(`${tag} Lv.${rp.level}`, p.sx, p.sy - 8);

    const w = 38;
    const h = 4.5;
    const hx = p.sx - w / 2;
    const hy = p.sy - 3;
    ctx.fillStyle = 'rgba(2,6,23,0.88)';
    ctx.fillRect(hx - 1, hy - 1, w + 2, h + 2);
    ctx.fillStyle = rp.inParty ? '#22c55e' : '#38bdf8';
    ctx.fillRect(hx, hy, w * clamp(rp.hpRatio, 0, 1), h);
    ctx.restore();
  }

  // 4. All Monsters Unified Name, Level, HP Bar & Exact HP Text
  for (let i = 0; i < mobs.length; i++) {
    const m = mobs[i];
    if (m.hp <= 0) continue;
    const eliteDef = m.isElite && m.eliteAffix ? ELITE_AFFIX_DEFS[m.eliteAffix] : null;
    const visSc = getMonsterSpriteScale(m.r);
    const heightPx = Math.max(36, 30 * visSc) + (eliteDef ? 10 : 4);
    const p = projectToScreen(m.x, m.y, heightPx);
    if (!p.visible || !onScreen(p.sx, p.sy)) continue;
    if (p.sy < 68 || p.sy > vh - 68) continue;

    const np = getMobNameplateMetrics({
      r: m.r,
      hp: m.hp,
      maxHp: m.maxHp,
      isElite: Boolean(eliteDef),
    });

    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 8.5px system-ui,sans-serif';
    const measuredHpW = cachedTextWidth(ctx, `mhp:${np.hpText}`, np.hpText) + 12;
    const w = Math.max(np.barW, measuredHpW);
    const barH = np.barH;
    const hx = p.sx - w / 2;
    const hy = p.sy - barH;

    ctx.font = eliteDef ? '900 11px system-ui,sans-serif' : '700 10px system-ui,sans-serif';
    ctx.lineJoin = 'round';
    ctx.textBaseline = 'alphabetic';
    const label = `${m.name} Lv.${m.level}`;
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = 'rgba(2,6,23,0.92)';
    ctx.strokeText(label, p.sx, hy - 4);
    ctx.fillStyle = eliteDef ? eliteDef.glowColor : '#f1f5f9';
    ctx.fillText(label, p.sx, hy - 4);

    ctx.fillStyle = 'rgba(2,6,23,0.92)';
    ctx.fillRect(hx - 1.5, hy - 1.5, w + 3, barH + 3);
    ctx.fillStyle = 'rgba(30,41,59,0.92)';
    ctx.fillRect(hx, hy, w, barH);
    const fillW = w * np.hpRatio;
    ctx.fillStyle = eliteDef ? eliteDef.color : '#ef4444';
    ctx.fillRect(hx, hy, fillW, barH);
    if (fillW > 1) {
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      ctx.fillRect(hx, hy, fillW, 2);
    }

    ctx.font = '700 8.5px system-ui,sans-serif';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(2,6,23,0.95)';
    ctx.strokeText(np.hpText, p.sx, hy + barH / 2 + 0.5);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(np.hpText, p.sx, hy + barH / 2 + 0.5);
    ctx.restore();
  }

  // 5. Boss Overhead Nameplate & HP Bar
  if (boss && boss.hp > 0) {
    const sc = clamp(boss.r / 22, 1.38, 1.88);
    const p = projectToScreen(boss.x, boss.y, 48 * sc);
    if (p.visible && onScreen(p.sx, p.sy, 180)) {
      ctx.save();
      const safeMax = Math.max(1, Math.round(boss.maxHp || 1));
      const safeHp = clamp(Math.ceil(boss.hp || 0), 0, safeMax);
      const hpText = `${formatHpCompact(safeHp)}/${formatHpCompact(safeMax)}`;
      ctx.font = '700 9.5px system-ui,sans-serif';
      const barW = Math.max(88, cachedTextWidth(ctx, `bhp:${hpText}`, hpText) + 18);
      const barH = 10;
      const barX = p.sx - barW / 2;
      const barY = p.sy - barH;

      ctx.font = '900 13px system-ui,sans-serif';
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = 'rgba(2,6,23,0.94)';
      const titleText = `${boss.name} Lv.${boss.level}`;
      ctx.strokeText(titleText, p.sx, barY - 6);
      ctx.fillStyle = boss.rage >= 0.5 ? '#fda4af' : '#fef08a';
      ctx.fillText(titleText, p.sx, barY - 6);

      ctx.fillStyle = 'rgba(2,6,23,0.92)';
      ctx.fillRect(barX - 1.5, barY - 1.5, barW + 3, barH + 3);
      ctx.fillStyle = 'rgba(30,41,59,0.92)';
      ctx.fillRect(barX, barY, barW, barH);
      const fillW = barW * clamp(safeHp / safeMax, 0, 1);
      ctx.fillStyle = boss.rage >= 0.5 ? '#f43f5e' : '#ef4444';
      ctx.fillRect(barX, barY, fillW, barH);
      if (fillW > 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(barX, barY, fillW, 2);
      }

      ctx.font = '700 9px system-ui,sans-serif';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = 'rgba(2,6,23,0.95)';
      ctx.strokeText(hpText, p.sx, barY + barH / 2 + 0.5);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(hpText, p.sx, barY + barH / 2 + 0.5);
      ctx.restore();
    }
  }

  // 6. Floating Damage / Loot Text
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let lastFont = '';
  for (let i = 0; i < floaters.length; i++) {
    const f = floaters[i];
    const p = projectToScreen(f.x, f.y, 26);
    if (!p.visible || !onScreen(p.sx, p.sy, 80)) continue;
    ctx.globalAlpha = clamp(f.life, 0, 1);
    const pxSize = Math.round(f.size * f.scale);
    const fontStr = `900 ${pxSize}px system-ui,sans-serif`;
    if (fontStr !== lastFont) {
      ctx.font = fontStr;
      lastFont = fontStr;
    }
    ctx.fillStyle = '#000';
    ctx.fillText(f.text, p.sx + 2, p.sy + 2);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, p.sx, p.sy);
  }
  ctx.restore();

  // 7. Thunderstorm Bolt Flash Arc (pure flash silhouette, no ambient wash)
  if (lightningFlash > 0.08) {
    ctx.save();
    ctx.strokeStyle = `rgba(224,242,254,${clamp(lightningFlash * 0.9, 0, 0.88).toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    let bx = vw * (0.28 + Math.sin(gameTime * 3.1) * 0.2);
    ctx.moveTo(bx, 0);
    for (let step = 1; step <= 6; step++) {
      bx += Math.sin(gameTime * 37 + step * 4.3) * 28;
      ctx.lineTo(bx, (vh * 0.65 * step) / 6);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 8. Gameplay Feedback Vignettes Only (Low HP / High Combo)
  const hasLowHp = player.hp / Math.max(1, player.maxHp) < 0.3;
  const hasCombo = comboCount >= 25 || comboVignettePulse > 0.01;
  if (hasLowHp) {
    const g = ctx.createRadialGradient(
      vw / 2,
      vh / 2,
      Math.min(vw, vh) * 0.34,
      vw / 2,
      vh / 2,
      Math.max(vw, vh) * 0.72
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(220,38,38,${(0.26 + Math.sin(gameTime * 6) * 0.09).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vw, vh);
  } else if (hasCombo) {
    const pulseAlpha = clamp((comboCount >= 25 ? 0.16 : 0) + comboVignettePulse * 0.2, 0, 0.36);
    const g = ctx.createRadialGradient(
      vw / 2,
      vh / 2,
      Math.min(vw, vh) * 0.38,
      vw / 2,
      vh / 2,
      Math.max(vw, vh) * 0.75
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(251,146,60,${pulseAlpha.toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vw, vh);
  }

  // 9. Smooth Luminous Portal World-Transition Cross-Dissolve Veil
  if (portalTransitionVeilAlpha > 0.005) {
    const a = clamp(portalTransitionVeilAlpha, 0, 1);
    ctx.save();
    const rad = Math.max(vw, vh) * 0.78;
    const g = ctx.createRadialGradient(vw * 0.5, vh * 0.5, rad * 0.08, vw * 0.5, vh * 0.5, rad);
    g.addColorStop(0, `rgba(248, 250, 252, ${a.toFixed(3)})`);
    g.addColorStop(0.55, portalTransitionTintHex);
    g.addColorStop(1, 'rgba(15, 23, 42, 0.96)');
    ctx.globalAlpha = a;
    ctx.fillStyle = portalTransitionTintHex;
    ctx.fillRect(0, 0, vw, vh);
    ctx.globalAlpha = Math.min(1, a * 0.92);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vw, vh);
    ctx.restore();
  }
}
