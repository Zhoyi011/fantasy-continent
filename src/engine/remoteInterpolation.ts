import type { PlayMode } from '../game/types';
import type { RemotePlayerEntity } from './entities';
import { angDiff, clamp, TAU } from './world';

const MAX_REMOTE_EXTRAPOLATE_SPEED = 480;
const MAX_EXTRAPOLATION_WINDOW_SEC = 0.11;
const TELEPORT_SNAP_DIST = 420;
const MOVE_GRACE_DURATION = 0.16;

export function shouldPauseWorldSimulation(
  playMode: PlayMode,
  anyUiOpen: boolean
): boolean {
  return Boolean(anyUiOpen) && playMode !== 'online';
}

export function normalizeAngle(ang: number): number {
  if (!Number.isFinite(ang)) return 0;
  let a = ang % TAU;
  if (a > Math.PI) a -= TAU;
  if (a < -Math.PI) a += TAU;
  return a;
}

/**
 * Smoothly rotates `current` towards `target` along the shortest angular arc.
 * Note: `angDiff(a, b)` returns `a - b`, so the signed shortest delta from
 * `current` to `target` is `angDiff(target, current)`.
 */
export function stepAngleTowards(
  current: number,
  target: number,
  alpha: number
): number {
  const safeAlpha = clamp(alpha, 0, 1);
  const delta = angDiff(target, current);
  if (Math.abs(delta) < 0.004 || safeAlpha >= 1) {
    return normalizeAngle(target);
  }
  return normalizeAngle(current + delta * safeAlpha);
}

/**
 * Triggers remote swing animations strictly on new attack events (monotonic
 * `attackSeq` when available, or rising edge of `isAttacking` for legacy peers),
 * preventing continuous weapon oscillation while attack state remains true.
 */
export function shouldTriggerRemoteSwing(
  prevSeq: number | undefined,
  nextSeq: number | undefined,
  wasAttacking: boolean,
  nextAttacking: boolean
): boolean {
  if (typeof nextSeq === 'number' && Number.isFinite(nextSeq)) {
    if (prevSeq === undefined) {
      return nextAttacking;
    }
    return nextSeq > prevSeq;
  }
  return nextAttacking && !wasAttacking;
}

export interface RemotePacketUpdateInput {
  x: number;
  y: number;
  facingAng: number;
  hp: number;
  maxHp: number;
  shieldHp?: number;
  isAttacking: boolean;
  attackSeq?: number;
  comboStep?: number;
  swingDir?: 1 | -1;
  inParty: boolean;
  name: string;
  classId: RemotePlayerEntity['classId'];
  level: number;
  worldId: RemotePlayerEntity['worldId'];
}

export function updateRemotePlayerFromPacket(
  prev: RemotePlayerEntity,
  pkt: RemotePacketUpdateInput,
  nowMs: number
): void {
  const hpRatio = pkt.maxHp > 0 ? clamp(pkt.hp / pkt.maxHp, 0, 1) : 1;
  const pktDx = pkt.x - prev.targetX;
  const pktDy = pkt.y - prev.targetY;
  const pktMove = Math.hypot(pktDx, pktDy);

  if (pktMove > 0.35) {
    const dtSec = clamp((nowMs - prev.lastNetAt) / 1000, 0.04, 0.25);
    let estVx = pktDx / dtSec;
    let estVy = pktDy / dtSec;
    const speed = Math.hypot(estVx, estVy);
    if (speed > MAX_REMOTE_EXTRAPOLATE_SPEED) {
      const scale = MAX_REMOTE_EXTRAPOLATE_SPEED / speed;
      estVx *= scale;
      estVy *= scale;
    }
    prev.targetVelX = prev.targetVelX * 0.45 + estVx * 0.55;
    prev.targetVelY = prev.targetVelY * 0.45 + estVy * 0.55;
    prev.lastNetAt = nowMs;
    prev.moveGraceTimer = MOVE_GRACE_DURATION;
  } else if (nowMs - prev.lastNetAt > 170) {
    prev.targetVelX *= 0.2;
    prev.targetVelY *= 0.2;
    if (Math.hypot(prev.targetVelX, prev.targetVelY) < 4) {
      prev.targetVelX = 0;
      prev.targetVelY = 0;
    }
  }

  if (pkt.hp < prev.hp - 1) {
    prev.hurtFlash = 0.22;
  }

  prev.name = pkt.name;
  prev.classId = pkt.classId;
  prev.level = pkt.level;
  prev.worldId = pkt.worldId;
  prev.targetX = pkt.x;
  prev.targetY = pkt.y;
  prev.targetFacingAng = normalizeAngle(pkt.facingAng);
  prev.hp = pkt.hp;
  prev.maxHp = pkt.maxHp;
  prev.hpRatio = hpRatio;
  if (typeof pkt.shieldHp === 'number' && Number.isFinite(pkt.shieldHp)) {
    prev.shieldHp = Math.max(0, pkt.shieldHp);
    prev.shieldTimer = prev.shieldHp > 0 ? Math.max(prev.shieldTimer ?? 0, 1.0) : 0;
  }
  prev.inParty = pkt.inParty;

  const isStaleAttackSeq =
    typeof pkt.attackSeq === 'number' &&
    Number.isFinite(pkt.attackSeq) &&
    prev.lastAttackSeq !== undefined &&
    pkt.attackSeq < prev.lastAttackSeq;

  const triggerSwing = shouldTriggerRemoteSwing(
    prev.lastAttackSeq,
    pkt.attackSeq,
    prev.wasAttacking,
    pkt.isAttacking
  );

  if (!isStaleAttackSeq) {
    if (typeof pkt.comboStep === 'number' && Number.isFinite(pkt.comboStep)) {
      prev.comboStep = pkt.comboStep;
    }
    if (pkt.swingDir === 1 || pkt.swingDir === -1) {
      prev.swingDir = pkt.swingDir;
    } else if (triggerSwing) {
      prev.swingDir = prev.swingDir === -1 ? 1 : -1;
    }
  }

  if (triggerSwing) {
    prev.swingTotal = 0.24;
    prev.swing = 0.24;
    prev.cloak = 1;
  }
  prev.isAttacking = pkt.isAttacking;
  prev.wasAttacking = pkt.isAttacking;

  // Monotonically advance lastAttackSeq so throttled room_members snapshots never regress player_vfx state
  if (typeof pkt.attackSeq === 'number' && Number.isFinite(pkt.attackSeq)) {
    if (prev.lastAttackSeq === undefined || pkt.attackSeq > prev.lastAttackSeq) {
      prev.lastAttackSeq = pkt.attackSeq;
    }
  }
}

export function stepRemotePlayerState(
  rp: RemotePlayerEntity,
  dt: number,
  nowMs: number
): void {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const rawJump = Math.hypot(rp.targetX - rp.x, rp.targetY - rp.y);

  if (rawJump > TELEPORT_SNAP_DIST) {
    rp.x = rp.targetX;
    rp.y = rp.targetY;
    rp.targetVelX = 0;
    rp.targetVelY = 0;
    rp.moveGraceTimer = 0;
  } else {
    const staleSec = Math.max(0, (nowMs - rp.lastNetAt) / 1000);
    const leadSec = staleSec <= 0.18 ? Math.min(staleSec, MAX_EXTRAPOLATION_WINDOW_SEC) : 0;
    const aimX = rp.targetX + rp.targetVelX * leadSec;
    const aimY = rp.targetY + rp.targetVelY * leadSec;
    const d = Math.hypot(aimX - rp.x, aimY - rp.y);

    if (d > 0.35) {
      const rate = (rp.dashTime ?? 0) > 0 ? 26 : 12;
      const posAlpha = 1 - Math.exp(-rate * safeDt);
      rp.x += (aimX - rp.x) * posAlpha;
      rp.y += (aimY - rp.y) * posAlpha;
    } else if (rp.moveGraceTimer <= 0) {
      rp.x = rp.targetX;
      rp.y = rp.targetY;
    }
  }

  rp.moveGraceTimer = Math.max(0, rp.moveGraceTimer - safeDt);
  const remainingDist = Math.hypot(rp.targetX - rp.x, rp.targetY - rp.y);
  rp.moving = remainingDist > 2.0 || rp.moveGraceTimer > 0;
  if (rp.moving) {
    rp.walkPhase += safeDt * 10.5;
  }

  const angAlpha = 1 - Math.exp(-16 * safeDt);
  rp.facingAng = stepAngleTowards(rp.facingAng, rp.targetFacingAng, angAlpha);

  if (rp.swing > 0) {
    rp.swing = Math.max(0, rp.swing - safeDt);
  }
  if ((rp.cloak ?? 0) > 0) {
    rp.cloak = Math.max(0, (rp.cloak ?? 0) - safeDt * 3.2);
  }
  if ((rp.dashTime ?? 0) > 0) {
    rp.dashTime = Math.max(0, (rp.dashTime ?? 0) - safeDt);
  }
  if ((rp.hurtFlash ?? 0) > 0) {
    rp.hurtFlash = Math.max(0, (rp.hurtFlash ?? 0) - safeDt);
  }
  if ((rp.invuln ?? 0) > 0) {
    rp.invuln = Math.max(0, (rp.invuln ?? 0) - safeDt);
  }
  if ((rp.shieldTimer ?? 0) > 0) {
    rp.shieldTimer = Math.max(0, (rp.shieldTimer ?? 0) - safeDt);
    if (rp.shieldTimer <= 0) {
      rp.shieldHp = 0;
    }
  }
}
