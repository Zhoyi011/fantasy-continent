import type { WorldId } from '../../game/types';

/**
 * Pure state machine and trigger math for smooth walk-through world portals.
 * Guarantees:
 *  - Walking straight through the grand archway triggers transition automatically.
 *  - Cooldown guard prevents accidental immediate bounce-back upon arrival.
 *  - Smooth luminous cross-dissolve hides world generation & chunk warm-up so there is no pop or hitch.
 */

export type PortalTransitionPhase = 'idle' | 'out' | 'in';

export interface PortalTransitionState {
  phase: PortalTransitionPhase;
  targetWorld: WorldId | null;
  elapsed: number;
  outDuration: number;
  inDuration: number;
  switched: boolean;
  tintHex: string;
}

export const PORTAL_COOLDOWN_SEC = 1.6;
export const PORTAL_TRIGGER_HALF_WIDTH_PX = 42;
export const PORTAL_TRIGGER_HALF_DEPTH_PX = 34;

export function createIdlePortalTransition(): PortalTransitionState {
  return {
    phase: 'idle',
    targetWorld: null,
    elapsed: 0,
    outDuration: 0.26,
    inDuration: 0.36,
    switched: false,
    tintHex: '#38bdf8',
  };
}

export function getPortalTintHex(targetWorld: WorldId): string {
  if (targetWorld === 'world2') return '#fb7185';
  if (targetWorld === 'grand_city') return '#fbbf24';
  if (targetWorld === 'dungeon') return '#22d3ee';
  return '#38bdf8';
}

export function beginPortalTransition(targetWorld: WorldId): PortalTransitionState {
  return {
    phase: 'out',
    targetWorld,
    elapsed: 0,
    outDuration: 0.26,
    inDuration: 0.36,
    switched: false,
    tintHex: getPortalTintHex(targetWorld),
  };
}

export interface PortalWalkThroughCheckParams {
  playerX: number;
  playerY: number;
  portalX: number;
  portalY: number;
  targetWorld: WorldId;
  dungeonCleared: boolean;
  portalCooldown: number;
  transitionPhase: PortalTransitionPhase;
  uiBlockingInput: boolean;
  playerMoving: boolean;
}

export function shouldTriggerPortalWalkThrough(p: PortalWalkThroughCheckParams): boolean {
  if (p.portalX <= -500 || p.portalY <= -500) return false;
  if (p.uiBlockingInput) return false;
  if (p.transitionPhase !== 'idle') return false;
  if (p.portalCooldown > 0) return false;
  if (!p.playerMoving) return false;
  if (p.targetWorld === 'dungeon' && !p.dungeonCleared) return false;
  const dx = Math.abs(p.playerX - p.portalX);
  const dy = Math.abs(p.playerY - p.portalY);
  return dx <= PORTAL_TRIGGER_HALF_WIDTH_PX && dy <= PORTAL_TRIGGER_HALF_DEPTH_PX;
}

export interface PortalTransitionStepResult {
  next: PortalTransitionState;
  shouldSwitchWorld: boolean;
  veilAlpha: number;
  cameraZoomBoost: number;
  completed: boolean;
}

function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function stepPortalTransition(
  state: PortalTransitionState,
  dt: number
): PortalTransitionStepResult {
  if (state.phase === 'idle') {
    return { next: state, shouldSwitchWorld: false, veilAlpha: 0, cameraZoomBoost: 0, completed: false };
  }

  const safeDt = Math.max(0, Math.min(0.08, Number.isFinite(dt) ? dt : 0));
  const elapsed = state.elapsed + safeDt;

  if (state.phase === 'out') {
    const p = Math.min(1, elapsed / state.outDuration);
    const eased = easeInOutCubic(p);
    if (p >= 1) {
      return {
        next: { ...state, phase: 'in', elapsed: 0, switched: true },
        shouldSwitchWorld: !state.switched,
        veilAlpha: 1,
        cameraZoomBoost: 0.14,
        completed: false,
      };
    }
    return {
      next: { ...state, elapsed },
      shouldSwitchWorld: false,
      veilAlpha: eased,
      cameraZoomBoost: eased * 0.14,
      completed: false,
    };
  }

  // phase === 'in'
  const p = Math.min(1, elapsed / state.inDuration);
  const eased = easeInOutCubic(p);
  if (p >= 1) {
    return {
      next: createIdlePortalTransition(),
      shouldSwitchWorld: false,
      veilAlpha: 0,
      cameraZoomBoost: 0,
      completed: true,
    };
  }
  return {
    next: { ...state, elapsed },
    shouldSwitchWorld: false,
    veilAlpha: 1 - eased,
    cameraZoomBoost: (1 - eased) * 0.14,
    completed: false,
  };
}
