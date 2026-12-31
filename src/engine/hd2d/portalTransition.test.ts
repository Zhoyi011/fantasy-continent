import test from 'node:test';
import assert from 'node:assert/strict';
import {
  beginPortalTransition,
  createIdlePortalTransition,
  getPortalTintHex,
  PORTAL_COOLDOWN_SEC,
  PORTAL_TRIGGER_HALF_DEPTH_PX,
  PORTAL_TRIGGER_HALF_WIDTH_PX,
  shouldTriggerPortalWalkThrough,
  stepPortalTransition,
} from './portalTransition';

test('shouldTriggerPortalWalkThrough triggers only when moving unobstructed inside arch without cooldown', () => {
  const base = {
    playerX: 1000,
    playerY: 1200,
    portalX: 1000,
    portalY: 1200,
    targetWorld: 'grand_city' as const,
    dungeonCleared: false,
    portalCooldown: 0,
    transitionPhase: 'idle' as const,
    uiBlockingInput: false,
    playerMoving: true,
  };

  assert.equal(shouldTriggerPortalWalkThrough(base), true);
  assert.equal(
    shouldTriggerPortalWalkThrough({
      ...base,
      playerX: 1000 + PORTAL_TRIGGER_HALF_WIDTH_PX,
      playerY: 1200 + PORTAL_TRIGGER_HALF_DEPTH_PX,
    }),
    true
  );

  // Outside arch bounds
  assert.equal(
    shouldTriggerPortalWalkThrough({
      ...base,
      playerX: 1000 + PORTAL_TRIGGER_HALF_WIDTH_PX + 2,
    }),
    false
  );
  assert.equal(
    shouldTriggerPortalWalkThrough({
      ...base,
      playerY: 1200 + PORTAL_TRIGGER_HALF_DEPTH_PX + 2,
    }),
    false
  );

  // Cooldown prevents bounce-back right after arriving
  assert.equal(
    shouldTriggerPortalWalkThrough({ ...base, portalCooldown: PORTAL_COOLDOWN_SEC }),
    false
  );

  // Standing still or UI open does not unexpectedly teleport
  assert.equal(shouldTriggerPortalWalkThrough({ ...base, playerMoving: false }), false);
  assert.equal(shouldTriggerPortalWalkThrough({ ...base, uiBlockingInput: true }), false);
  assert.equal(shouldTriggerPortalWalkThrough({ ...base, transitionPhase: 'out' }), false);

  // Locked dungeon portal does not walk-through until cleared
  assert.equal(
    shouldTriggerPortalWalkThrough({
      ...base,
      targetWorld: 'dungeon',
      dungeonCleared: false,
    }),
    false
  );
  assert.equal(
    shouldTriggerPortalWalkThrough({
      ...base,
      targetWorld: 'dungeon',
      dungeonCleared: true,
    }),
    true
  );
});

test('stepPortalTransition ramps out -> fires switchWorld once at peak veil -> fades in smoothly', () => {
  assert.equal(getPortalTintHex('grand_city'), '#fbbf24');
  assert.equal(getPortalTintHex('world2'), '#fb7185');
  assert.equal(getPortalTintHex('dungeon'), '#22d3ee');
  assert.equal(getPortalTintHex('world1'), '#38bdf8');

  let state = createIdlePortalTransition();
  const idleRes = stepPortalTransition(state, 0.016);
  assert.equal(idleRes.shouldSwitchWorld, false);
  assert.equal(idleRes.veilAlpha, 0);
  assert.equal(idleRes.cameraZoomBoost, 0);

  state = beginPortalTransition('grand_city');
  assert.equal(state.phase, 'out');
  assert.equal(state.targetWorld, 'grand_city');

  let switchCount = 0;
  let maxVeil = 0;
  let maxZoom = 0;
  let completed = false;
  let steps = 0;

  while (!completed && steps < 120) {
    steps++;
    const res = stepPortalTransition(state, 0.02);
    state = res.next;
    if (res.shouldSwitchWorld) {
      switchCount++;
      assert.equal(res.veilAlpha, 1, 'world swap must occur at peak 100% luminous veil');
      assert.equal(state.phase, 'in');
    }
    maxVeil = Math.max(maxVeil, res.veilAlpha);
    maxZoom = Math.max(maxZoom, res.cameraZoomBoost);
    completed = res.completed;
  }

  assert.equal(switchCount, 1, 'world swap fires strictly once per transition');
  assert.equal(completed, true);
  assert.equal(maxVeil, 1);
  assert.ok(maxZoom > 0.1);
  assert.equal(state.phase, 'idle');
  assert.equal(state.targetWorld, null);
});
