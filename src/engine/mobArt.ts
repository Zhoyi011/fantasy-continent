import {
  createArtContext,
  poly,
  type MonsterArtDrawer,
} from './mobArtHelpers';
import { WORLD_MONSTER_ART } from './mobArtWorld';
import { EXTENDED_MONSTER_ART } from './mobArtExtended';

export const MONSTER_ART_REGISTRY: Record<string, MonsterArtDrawer> = {
  ...WORLD_MONSTER_ART,
  ...EXTENDED_MONSTER_ART,
};

export const MONSTER_ART_NAMES = Object.keys(MONSTER_ART_REGISTRY);

export function hasMonsterArt(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(MONSTER_ART_REGISTRY, name);
}

export interface MonsterSpriteParams {
  name: string;
  r: number;
  color: string;
  phase: number;
  gameTime: number;
  facingAng: number;
  flash?: boolean;
  frozen?: boolean;
  silhouette?: boolean;
  scaleOverride?: number;
}

export function getMonsterSpriteScale(r: number): number {
  return Math.max(0.96, Math.pow(Math.max(8, r) / 13, 0.85) * 1.08);
}

export function formatHpCompact(val: number): string {
  const n = Math.max(0, Math.ceil(Number.isFinite(val) ? val : 0));
  if (n < 10000) return String(n);
  if (n < 100000000) {
    const w = n / 10000;
    return `${w >= 100 ? Math.round(w) : Number(w.toFixed(1))}万`;
  }
  const y = n / 100000000;
  return `${y >= 100 ? Math.round(y) : Number(y.toFixed(1))}亿`;
}

export interface MobNameplateMetrics {
  visSc: number;
  safeHp: number;
  safeMaxHp: number;
  hpRatio: number;
  hpText: string;
  barW: number;
  barH: number;
  topOffset: number;
}

export function getMobNameplateMetrics(params: {
  r: number;
  hp: number;
  maxHp: number;
  isElite: boolean;
}): MobNameplateMetrics {
  const visSc = getMonsterSpriteScale(params.r);
  const safeMaxHp = Math.max(1, Math.round(Number.isFinite(params.maxHp) ? params.maxHp : 1));
  const rawHp = Number.isFinite(params.hp) ? params.hp : 0;
  const safeHp = Math.max(0, Math.min(safeMaxHp, Math.ceil(rawHp)));
  const hpRatio = safeMaxHp > 0 ? Math.max(0, Math.min(1, safeHp / safeMaxHp)) : 0;
  const hpText = `${formatHpCompact(safeHp)}/${formatHpCompact(safeMaxHp)}`;
  const barW = Math.max(
    50,
    Math.round(40 * visSc),
    params.isElite ? 62 : 52,
    hpText.length * 6 + 10
  );
  const barH = params.isElite ? 10 : 9;
  const topOffset = Math.max(30, 27.5 * visSc) + (params.isElite ? 19 : 12);
  return {
    visSc,
    safeHp,
    safeMaxHp,
    hpRatio,
    hpText,
    barW,
    barH,
    topOffset,
  };
}

export function drawMonsterSprite(
  ctx: CanvasRenderingContext2D,
  params: MonsterSpriteParams
): void {
  const sc = params.scaleOverride ?? getMonsterSpriteScale(params.r);
  const art = createArtContext(ctx, {
    baseColor: params.color,
    phase: params.phase,
    gameTime: params.gameTime,
    facingAng: params.facingAng,
    flash: Boolean(params.flash),
    frozen: Boolean(params.frozen),
    silhouette: Boolean(params.silhouette),
  });

  ctx.save();
  ctx.scale(sc, sc);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const drawer = MONSTER_ART_REGISTRY[params.name];
  if (drawer) {
    drawer(art);
  } else {
    // 兜底棱晶兽形（正常情况 67 种怪物均已全量专属绘制）
    poly(
      art,
      [
        [0, -13],
        [10, -4],
        [8, 9],
        [0, 12],
        [-8, 9],
        [-10, -4],
      ],
      art.c(params.color)
    );
  }

  ctx.restore();
}
