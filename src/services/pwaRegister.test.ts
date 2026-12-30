import assert from 'node:assert/strict';
import test from 'node:test';
import {
  configurePwaUpdateHandlers,
  getPwaUpdateState,
  hasNewerRemoteVersion,
  isPwaSupportedEnv,
  shouldAutoReloadForUpdate,
  shouldThrottlePwaCheck,
} from './pwaRegister';

test('hasNewerRemoteVersion compares semver strings safely with optional v prefix', () => {
  assert.equal(hasNewerRemoteVersion('1.0.1', '1.0.0'), true);
  assert.equal(hasNewerRemoteVersion('v1.2.0', '1.1.9'), true);
  assert.equal(hasNewerRemoteVersion('1.0.0', '1.0.0'), false);
  assert.equal(hasNewerRemoteVersion('0.9.9', '1.0.0'), false);
  assert.equal(hasNewerRemoteVersion(null, '1.0.0'), false);
  assert.equal(hasNewerRemoteVersion(undefined, '1.0.0'), false);
  assert.equal(hasNewerRemoteVersion('', '1.0.0'), false);
});

test('shouldThrottlePwaCheck prevents rapid duplicate background checks', () => {
  assert.equal(shouldThrottlePwaCheck(null, 50_000, 20_000), false);
  assert.equal(shouldThrottlePwaCheck(40_000, 50_000, 20_000), true);
  assert.equal(shouldThrottlePwaCheck(30_000, 50_000, 20_000), false);
  assert.equal(shouldThrottlePwaCheck(10_000, 50_000, 20_000), false);
});

test('shouldAutoReloadForUpdate reloads immediately on manual pull or menu idle, never mid-combat auto check', () => {
  assert.equal(shouldAutoReloadForUpdate({ manual: true, canAutoReloadNow: false }), true);
  assert.equal(shouldAutoReloadForUpdate({ manual: false, canAutoReloadNow: true }), true);
  assert.equal(shouldAutoReloadForUpdate({ manual: false, canAutoReloadNow: false }), false);
});

test('pwaRegister safe guards work cleanly in Node non-browser test environments', () => {
  assert.equal(isPwaSupportedEnv(), false);
  const state = getPwaUpdateState();
  assert.equal(state.supported, false);
  assert.equal(state.needReload, false);

  const cleanup = configurePwaUpdateHandlers({
    onBeforeReload: () => {},
    canAutoReload: () => true,
  });
  assert.equal(typeof cleanup, 'function');
  cleanup();
});
