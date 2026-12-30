import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateSixDigitRoomCode,
  getMapSyncKey,
  getRoomPeerId,
  HostRoomRegistry,
  isValidSixDigitRoomCode,
  resolveMapAuthorityId,
  ROOM_PEER_PREFIX,
  sanitizeRoomPlayerPayload,
  verifyRoomPassword,
  type RoomPlayerPayload,
} from './peerRoom';
import type { RemotePlayerEntity } from '../engine/entities';
import {
  shouldPauseWorldSimulation,
  shouldTriggerRemoteSwing,
  stepAngleTowards,
  stepRemotePlayerState,
  updateRemotePlayerFromPacket,
} from '../engine/remoteInterpolation';

test('room code generation & PeerJS ID formatting', () => {
  for (let i = 0; i < 40; i++) {
    const code = generateSixDigitRoomCode();
    assert.equal(isValidSixDigitRoomCode(code), true);
    assert.equal(getRoomPeerId(code), `${ROOM_PEER_PREFIX}${code}`);
  }
  assert.equal(isValidSixDigitRoomCode('12345'), false);
  assert.equal(isValidSixDigitRoomCode('1234567'), false);
  assert.equal(isValidSixDigitRoomCode('abc123'), false);
});

test('password verification handles open rooms and locked rooms accurately', () => {
  assert.equal(verifyRoomPassword('', ''), true);
  assert.equal(verifyRoomPassword('', 'anything'), true);
  assert.equal(verifyRoomPassword('secret88', 'secret88'), true);
  assert.equal(verifyRoomPassword('secret88', 'wrong'), false);
  assert.equal(verifyRoomPassword('secret88', ''), false);
});

test('HostRoomRegistry enforces password check before admitting guest, syncs state, and removes on leave', () => {
  const host: RoomPlayerPayload = {
    id: 'host_1',
    name: '房主骑士',
    classType: 'knight',
    x: 2560,
    y: 1024,
    facingAng: 0,
    hp: 150,
    maxHp: 150,
    isAttacking: false,
  };
  const registry = new HostRoomRegistry('482910', 'pass123', host);
  assert.equal(registry.getMemberCount(), 1);

  // 1. Unverified state packet must be rejected
  const unauthState = registry.handlePacket('conn_bad', {
    type: 'state',
    player: { ...host, id: 'guest_bad', name: '未认证' },
  });
  assert.equal(unauthState.replyToSender?.type, 'auth_fail');
  assert.equal(unauthState.closeSender, true);
  assert.equal(registry.getMemberCount(), 1);

  // 2. Wrong password rejected with auth_fail + closeSender
  const badAuth = registry.handlePacket('conn_1', {
    type: 'auth',
    password: 'wrong',
    player: { ...host, id: 'guest_1', name: '客机游侠', classType: 'ranger' },
  });
  assert.equal(badAuth.replyToSender?.type, 'auth_fail');
  assert.equal(badAuth.closeSender, true);
  assert.equal(registry.isConnVerified('conn_1'), false);
  assert.equal(registry.getMemberCount(), 1);

  // 3. Correct password admitted with auth_ok and member broadcast
  const goodAuth = registry.handlePacket('conn_2', {
    type: 'auth',
    password: 'pass123',
    player: { ...host, id: 'guest_2', name: '客机法师', classType: 'mage', x: 2600, y: 1050 },
  });
  assert.equal(goodAuth.replyToSender?.type, 'auth_ok');
  assert.equal(goodAuth.joinedName, '客机法师');
  assert.equal(goodAuth.broadcastMembers?.length, 2);
  assert.equal(registry.isConnVerified('conn_2'), true);

  // 4. Bidirectional state sync updates guest coordinates & attack flag
  const stateUpdate = registry.handlePacket('conn_2', {
    type: 'state',
    player: {
      id: 'guest_2',
      name: '客机法师',
      classType: 'mage',
      x: 2710,
      y: 1120,
      facingAng: 1.25,
      hp: 110,
      maxHp: 120,
      isAttacking: true,
    },
  });
  const updatedGuest = stateUpdate.broadcastMembers?.find((m) => m.id === 'guest_2');
  assert.ok(updatedGuest);
  assert.equal(updatedGuest.x, 2710);
  assert.equal(updatedGuest.y, 1120);
  assert.equal(updatedGuest.isAttacking, true);

  // 5. Connection close removes guest immediately and broadcasts remaining member list
  const removed = registry.removeConnection('conn_2');
  assert.equal(removed.removedName, '客机法师');
  assert.equal(removed.broadcastMembers?.length, 1);
  assert.equal(removed.broadcastMembers?.[0].id, 'host_1');
});

test('HostRoomRegistry party creation, 4-member cap, EXP share, Trial Tower relay & captain transfer', () => {
  const host: RoomPlayerPayload = {
    id: 'host_1',
    name: '房主圣骑',
    classType: 'paladin',
    x: 2000,
    y: 1200,
    facingAng: 0,
    hp: 200,
    maxHp: 200,
    isAttacking: false,
  };
  const registry = new HostRoomRegistry('654321', '', host);

  // Admit 4 guests (total 5 players in room)
  for (let i = 1; i <= 4; i++) {
    registry.handlePacket(`conn_${i}`, {
      type: 'auth',
      password: '',
      player: { ...host, id: `guest_${i}`, name: `队友${i}`, classType: 'mage' },
    });
  }
  assert.equal(registry.getMemberCount(), 5);

  // Host creates party
  const created = registry.createOrJoinPartyForMember('host_1', 45);
  assert.ok(created.party);
  assert.equal(created.party.leaderUid, 'host_1');
  assert.equal(created.party.expShareRatio, 45);
  assert.equal(created.party.members.length, 1);

  // Guests 1..3 join (party reaches max 4)
  for (let i = 1; i <= 3; i++) {
    const joined = registry.handlePacket(`conn_${i}`, { type: 'party_join' });
    assert.equal(joined.broadcastParty?.members.length, i + 1);
  }

  // Guest 4 exceeds max 4 cap
  const full = registry.handlePacket('conn_4', { type: 'party_join' });
  assert.equal(full.broadcastParty?.members.length, 4);
  assert.ok(full.noticeText?.includes('4 人'));

  // Non-leader cannot alter EXP share, leader can
  const nonLeaderShare = registry.handlePacket('conn_1', {
    type: 'party_set_share',
    expShareRatio: 75,
  });
  assert.equal(nonLeaderShare.broadcastParty?.expShareRatio, 45);

  const leaderParty = registry.setPartyExpShare('host_1', 60);
  assert.equal(leaderParty?.expShareRatio, 60);

  // Party dungeon enter & heal packets relay from party member; non-party member ignored
  const relayEnter = registry.handlePacket('conn_1', {
    type: 'party_dungeon_enter',
    floor: 5,
    fromId: 'guest_1',
    fromName: '队友1',
  });
  assert.equal(relayEnter.relayToParty?.type, 'party_dungeon_enter');
  assert.equal(relayEnter.relayExcludeConnKey, 'conn_1');

  const nonMemberRelay = registry.handlePacket('conn_4', {
    type: 'party_heal',
    healHp: 50,
    shieldHp: 20,
    fromId: 'guest_4',
    fromName: '队友4',
  });
  assert.equal(nonMemberRelay.relayToParty, undefined);

  // Leader leaving transfers captaincy to next member
  const hostLeft = registry.leavePartyForMember('host_1');
  assert.equal(hostLeft.party?.members.length, 3);
  assert.equal(hostLeft.party?.leaderUid, 'guest_1');
});

test('online room profile enforces single slot1 and remains strictly isolated from singleplayer storage', async () => {
  const { createDefaultAccountData } = await import('../game/rules');
  const {
    getStorageKeyForMode,
    loadOnlineRoomProfile,
    saveOnlineRoomProfile,
  } = await import('./cloudSave');

  const store = new Map<string, string>();
  const origStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };

  try {
    const uid = 'room_user_99';
    const singleKey = getStorageKeyForMode(uid, 'singleplayer');
    const onlineKey = getStorageKeyForMode(uid, 'online');
    assert.notEqual(singleKey, onlineKey);

    // Seed singleplayer save; online profile must NOT see or touch it
    const singleAcc = createDefaultAccountData(uid, '单机剑圣', 'singleplayer');
    store.set(singleKey, JSON.stringify(singleAcc));

    const initialOnline = await loadOnlineRoomProfile(uid, '联机行者');
    assert.equal(initialOnline.hasProfile, false);
    assert.equal(initialOnline.account.mode, 'online');
    assert.equal(initialOnline.account.slots.slot1, null);

    const accToSave = createDefaultAccountData(uid, '联机行者', 'online');
    accToSave.slots.slot1 = {
      slotId: 'slot1',
      seed: 777777,
      worldId: 'world1',
      breakthroughTier: 2,
      classId: 'mage',
      awakened: true,
      level: 24,
      exp: 15,
      gold: 880,
      potions: 4,
      kills: 66,
      skillLevels: [2, 2, 1, 1],
      player: {
        x: 1200,
        y: 1200,
        hp: 210,
        mp: 180,
        baseMaxHp: 210,
        baseMaxMp: 180,
        baseAtk: 38,
        baseDef: 14,
        baseSpeed: 165,
        baseCrit: 16,
      },
      equipped: { weapon: null, armor: null, accessory: null },
      inventory: [],
      materials: {},
      skillBooks: [],
      activeQuest: null,
      completedQuestCount: 3,
      chests: '',
      world2Chests: '',
      grandCityChests: '',
      prices: {},
      highestDungeonFloor: 7,
      time: 120,
      updatedAt: Date.now(),
    };
    // Even if slot2 were populated somehow, saveOnlineRoomProfile strips it to single slot1
    accToSave.slots.slot2 = { ...accToSave.slots.slot1, slotId: 'slot2' };

    await saveOnlineRoomProfile(accToSave);
    assert.ok(store.has(onlineKey));
    assert.equal(store.get(singleKey), JSON.stringify(singleAcc));

    const reloaded = await loadOnlineRoomProfile(uid, '联机行者');
    assert.equal(reloaded.hasProfile, true);
    assert.equal(reloaded.account.slots.slot1?.classId, 'mage');
    assert.equal(reloaded.account.slots.slot1?.level, 24);
    assert.equal(reloaded.account.slots.slot2, null);
    assert.equal(reloaded.account.slots.slot3, null);
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = origStorage;
  }
});

test('resolveMapAuthorityId prefers host on the same map and elects lowest ID when host is elsewhere', () => {
  assert.equal(getMapSyncKey('world1', null), 'world1');
  assert.equal(getMapSyncKey('dungeon', 5), 'dungeon:5');

  const members: RoomPlayerPayload[] = [
    {
      id: 'host_z',
      name: '房主',
      classType: 'knight',
      worldId: 'world1',
      dungeonFloor: null,
      x: 1000,
      y: 1000,
      facingAng: 0,
      hp: 100,
      maxHp: 100,
      isAttacking: false,
    },
    {
      id: 'guest_b',
      name: '客机B',
      classType: 'mage',
      worldId: 'world2',
      dungeonFloor: null,
      x: 1200,
      y: 1200,
      facingAng: 0,
      hp: 100,
      maxHp: 100,
      isAttacking: false,
    },
    {
      id: 'guest_a',
      name: '客机A',
      classType: 'ranger',
      worldId: 'world2',
      dungeonFloor: null,
      x: 1220,
      y: 1210,
      facingAng: 0,
      hp: 100,
      maxHp: 100,
      isAttacking: false,
    },
  ];

  // In world1 where host_z is present, host_z is authority
  assert.equal(resolveMapAuthorityId(members, 'host_z', 'guest_a', 'world1', null), 'host_z');
  // In world2 where host is absent, lowest lexicographical ID (guest_a) becomes deterministic authority
  assert.equal(resolveMapAuthorityId(members, 'host_z', 'guest_b', 'world2', null), 'guest_a');
  assert.equal(resolveMapAuthorityId(members, 'host_z', 'guest_a', 'world2', null), 'guest_a');
  // In an empty dungeon floor where no peer is listed yet, self falls back cleanly
  assert.equal(resolveMapAuthorityId(members, 'host_z', 'guest_b', 'dungeon', 3), 'guest_b');
});

test('HostRoomRegistry relays world entity snapshots/hits/kills across room and restricts party_quest_progress to party members', async () => {
  const { advanceQuestProgress, getBreakthroughQuestForTier } = await import('../game/rules');

  const host: RoomPlayerPayload = {
    id: 'host_1',
    name: '玩家1',
    classType: 'knight',
    worldId: 'world1',
    dungeonFloor: null,
    x: 2000,
    y: 1200,
    facingAng: 0,
    hp: 200,
    maxHp: 200,
    isAttacking: false,
  };
  const registry = new HostRoomRegistry('112233', '', host);

  registry.handlePacket('conn_p2', {
    type: 'auth',
    password: '',
    player: { ...host, id: 'guest_p2', name: '玩家2', classType: 'mage' },
  });
  registry.handlePacket('conn_outsider', {
    type: 'auth',
    password: '',
    player: { ...host, id: 'guest_p3', name: '路人3', classType: 'ranger' },
  });

  // 1. World entities / hit / kill relay across verified room connections
  const hitRelay = registry.handlePacket('conn_p2', {
    type: 'entity_hit',
    mapKey: 'world1',
    targetKind: 'boss',
    targetId: 'b_host_1',
    dmg: 240,
    crit: true,
    fromX: 1980,
    fromY: 1180,
    knockPower: 80,
    fromId: 'guest_p2',
    fromName: '玩家2',
  });
  assert.equal(hitRelay.relayToRoom?.type, 'entity_hit');
  assert.equal(hitRelay.relayExcludeConnKey, 'conn_p2');

  const killRelay = registry.handlePacket('conn_p2', {
    type: 'world_kill',
    eventId: 'kb_1',
    mapKey: 'world1',
    kind: 'boss',
    targetId: 'b_host_1',
    killerId: 'host_1',
    killerName: '玩家1',
    mobName: '深渊炎魔',
    x: 2100,
    y: 1300,
    color: '#f43f5e',
    level: 20,
  });
  assert.equal(killRelay.relayToRoom?.type, 'world_kill');

  // 2. Host + P2 form party; outsider P3 is NOT in party
  registry.createOrJoinPartyForMember('host_1', 50);
  registry.handlePacket('conn_p2', { type: 'party_join' });

  const outsiderQuestPacket = registry.handlePacket('conn_outsider', {
    type: 'party_quest_progress',
    eventId: 'pq_out_1',
    eventType: 'kill_boss',
    amount: 1,
    worldId: 'world1',
    fromId: 'guest_p3',
    fromName: '路人3',
    targetName: '深渊炎魔',
  });
  assert.equal(outsiderQuestPacket.relayToParty, undefined);

  const memberQuestPacket = registry.handlePacket('conn_p2', {
    type: 'party_quest_progress',
    eventId: 'pq_p2_1',
    eventType: 'kill_boss',
    amount: 1,
    worldId: 'world1',
    fromId: 'guest_p2',
    fromName: '玩家2',
    targetName: '深渊炎魔',
  });
  assert.equal(memberQuestPacket.relayToParty?.type, 'party_quest_progress');

  // 3. Breakthrough quest advances for Player 2 only when boss is killed in open worlds (not Trial Tower dungeon)
  const btDef = getBreakthroughQuestForTier(0, 'world1');
  assert.equal(btDef.type, 'kill_boss');
  const p2QuestBefore = {
    questId: btDef.id,
    progress: 0,
    completed: false,
    isBreakthrough: true,
    targetTier: 1,
  };
  const p2AfterDungeonRelay = advanceQuestProgress(
    p2QuestBefore,
    'kill_boss',
    1,
    0,
    'world1',
    { sourceWorldId: 'dungeon' }
  );
  assert.equal(p2AfterDungeonRelay?.progress, 0);
  assert.equal(p2AfterDungeonRelay?.completed, false);

  const p2QuestAfter = advanceQuestProgress(
    p2QuestBefore,
    'kill_boss',
    1,
    0,
    'world1',
    { sourceWorldId: 'world1' }
  );
  assert.equal(p2QuestAfter?.progress, btDef.target);
  assert.equal(p2QuestAfter?.completed, btDef.target <= 1);
});

test('remote player angle smoothing converges across +/-PI wraparound without diverging or shaking', () => {
  // Previously angDiff(facing, target) inverted the delta sign and pushed facingAng away from target
  let angle = Math.PI - 0.12;
  const target = -Math.PI + 0.12; // shortest arc is +0.24 rad across +PI/-PI seam
  for (let i = 0; i < 45; i++) {
    angle = stepAngleTowards(angle, target, 1 - Math.exp(-16 * (1 / 60)));
  }
  const err = Math.abs(Math.atan2(Math.sin(angle - target), Math.cos(angle - target)));
  assert.ok(err < 0.01, `expected angle to converge to target, err=${err}`);

  // Also test standard quarter-turn convergence stays monotonic (never jumps to opposite side)
  let cur = 0;
  for (let i = 0; i < 15; i++) {
    const next = stepAngleTowards(cur, Math.PI / 2, 0.22);
    assert.ok(next >= cur && next <= Math.PI / 2 + 1e-6);
    cur = next;
  }
});

test('shouldTriggerRemoteSwing triggers strictly once per attack event and never loops continuously', () => {
  const sanitized = sanitizeRoomPlayerPayload({ isAttacking: true, attackSeq: 7.9 }, 'p_1');
  assert.equal(sanitized.attackSeq, 7);

  // With monotonic attackSeq: first packet triggers, subsequent hold packets with same seq do NOT re-trigger
  assert.equal(shouldTriggerRemoteSwing(undefined, 1, false, true), true);
  assert.equal(shouldTriggerRemoteSwing(1, 1, true, true), false);
  assert.equal(shouldTriggerRemoteSwing(1, 1, false, true), false);
  assert.equal(shouldTriggerRemoteSwing(1, 2, false, true), true);

  // Legacy fallback (no attackSeq): only rising edge false -> true triggers swing
  assert.equal(shouldTriggerRemoteSwing(undefined, undefined, false, true), true);
  assert.equal(shouldTriggerRemoteSwing(undefined, undefined, true, true), false);
});

test('remote player interpolation maintains smooth walking state between 80ms network ticks without twitching', () => {
  const rp: RemotePlayerEntity = {
    uid: 'p2',
    name: '队友',
    classId: 'knight',
    level: 5,
    worldId: 'world1',
    x: 100,
    y: 100,
    targetX: 100,
    targetY: 100,
    targetVelX: 0,
    targetVelY: 0,
    lastNetAt: 1000,
    moveGraceTimer: 0,
    facingAng: 0,
    targetFacingAng: 0,
    hp: 100,
    maxHp: 100,
    hpRatio: 1,
    isAttacking: false,
    lastAttackSeq: 0,
    wasAttacking: false,
    moving: false,
    walkPhase: 0,
    swing: 0,
    swingTotal: 0.24,
    inParty: true,
    isFriend: false,
  };

  let now = 1000;
  const movingStates: boolean[] = [];
  // Simulate 5 network ticks at 80ms intervals (~160px/s -> 12.8px per tick) with 60fps steps in between
  for (let tick = 1; tick <= 5; tick++) {
    now += 80;
    updateRemotePlayerFromPacket(
      rp,
      {
        x: 100 + tick * 12.8,
        y: 100,
        facingAng: 0,
        hp: 100,
        maxHp: 100,
        isAttacking: false,
        attackSeq: 0,
        inParty: true,
        name: '队友',
        classId: 'knight',
        level: 5,
        worldId: 'world1',
      },
      now
    );
    for (let f = 0; f < 4; f++) {
      stepRemotePlayerState(rp, 0.02, now + f * 20);
      movingStates.push(rp.moving);
    }
  }
  assert.ok(movingStates.every((m) => m === true), 'moving flag must stay steady while walking');
  assert.ok(rp.x > 140 && rp.x < 185);

  // Stop sending movement for 350ms -> player settles smoothly to idle without jitter
  for (let f = 1; f <= 20; f++) {
    now += 20;
    if (f % 4 === 0) {
      updateRemotePlayerFromPacket(
        rp,
        {
          x: 164,
          y: 100,
          facingAng: 0,
          hp: 100,
          maxHp: 100,
          isAttacking: false,
          attackSeq: 0,
          inParty: true,
          name: '队友',
          classId: 'knight',
          level: 5,
          worldId: 'world1',
        },
        now
      );
    }
    stepRemotePlayerState(rp, 0.02, now);
  }
  assert.equal(rp.moving, false);
  assert.ok(Math.abs(rp.x - 164) < 1.0);
});

test('HostRoomRegistry manages P2P trade invite, anti-fraud unlock, two-phase confirm execution & disconnect cancel', () => {
  const host: RoomPlayerPayload = {
    id: 'host_1',
    name: '房主骑士',
    classType: 'knight',
    x: 2000,
    y: 1200,
    facingAng: 0,
    hp: 200,
    maxHp: 200,
    isAttacking: false,
  };
  const registry = new HostRoomRegistry('998877', '', host);
  registry.handlePacket('conn_g1', {
    type: 'auth',
    password: '',
    player: { ...host, id: 'guest_1', name: '旅者小风', classType: 'ranger' },
  });

  // 1. Host requests trade with guest_1 -> invite sent directly to guest_1
  const reqRes = registry.requestTradeForMember('host_1', 'guest_1');
  const inviteMsg = reqRes.directMessages?.find((m) => m.packet.type === 'trade_invite');
  assert.ok(inviteMsg);
  if (inviteMsg.packet.type !== 'trade_invite') throw new Error('expected trade_invite');
  const tradeId = inviteMsg.packet.tradeId;

  // 2. Guest accepts -> both receive active trade_state
  const acceptRes = registry.handlePacket('conn_g1', { type: 'trade_accept', tradeId });
  assert.equal(acceptRes.directMessages?.length, 2);

  // 3. Both update offers & lock
  registry.handleTradeActionForMember('host_1', {
    type: 'trade_update_offer',
    tradeId,
    offer: { gold: 150 },
  });
  registry.handleTradeActionForMember('host_1', { type: 'trade_toggle_lock', tradeId });
  registry.handlePacket('conn_g1', { type: 'trade_toggle_lock', tradeId });

  // 4. Guest modifies offer -> anti-fraud resets BOTH locks
  const tamperRes = registry.handlePacket('conn_g1', {
    type: 'trade_update_offer',
    tradeId,
    offer: { gold: 50 },
  });
  const hostStateAfterTamper = tamperRes.directMessages?.find((m) => m.memberId === 'host_1')?.packet;
  assert.ok(hostStateAfterTamper && hostStateAfterTamper.type === 'trade_state');
  assert.equal(hostStateAfterTamper.trade.offers['host_1'].locked, false);
  assert.equal(hostStateAfterTamper.trade.offers['guest_1'].locked, false);

  // 5. Re-lock both & confirm both -> trade_executed delivered to both parties
  registry.handleTradeActionForMember('host_1', { type: 'trade_toggle_lock', tradeId });
  registry.handlePacket('conn_g1', { type: 'trade_toggle_lock', tradeId });
  registry.handleTradeActionForMember('host_1', { type: 'trade_confirm', tradeId });
  const execRes = registry.handlePacket('conn_g1', { type: 'trade_confirm', tradeId });
  const hostExec = execRes.directMessages?.find(
    (m) => m.memberId === 'host_1' && m.packet.type === 'trade_executed'
  )?.packet;
  const guestExec = execRes.directMessages?.find(
    (m) => m.memberId === 'guest_1' && m.packet.type === 'trade_executed'
  )?.packet;
  assert.ok(hostExec && hostExec.type === 'trade_executed');
  assert.ok(guestExec && guestExec.type === 'trade_executed');
  assert.equal(hostExec.give.gold, 150);
  assert.equal(hostExec.receive.gold, 50);
  assert.equal(guestExec.give.gold, 50);
  assert.equal(guestExec.receive.gold, 150);

  // 6. Disconnect mid-trade cancels active trade cleanly
  const req2 = registry.requestTradeForMember('host_1', 'guest_1');
  const inv2 = req2.directMessages?.find((m) => m.packet.type === 'trade_invite');
  if (!inv2 || inv2.packet.type !== 'trade_invite') throw new Error('expected second invite');
  registry.handlePacket('conn_g1', { type: 'trade_accept', tradeId: inv2.packet.tradeId });
  const dcRes = registry.removeConnection('conn_g1');
  const cancelMsg = dcRes.directMessages?.find((m) => m.memberId === 'host_1')?.packet;
  assert.ok(cancelMsg && cancelMsg.type === 'trade_state');
  assert.equal(cancelMsg.trade.status, 'cancelled');
});

test('shouldPauseWorldSimulation keeps online multiplayer world running while modals or pause menu are open', () => {
  assert.equal(shouldPauseWorldSimulation('singleplayer', false), false);
  assert.equal(shouldPauseWorldSimulation('singleplayer', true), true);
  assert.equal(shouldPauseWorldSimulation('online', false), false);
  assert.equal(shouldPauseWorldSimulation('online', true), false);
});

test('HostRoomRegistry relays player_vfx skill and basic attack packets with verified fromId and excludes sender', () => {
  const host: RoomPlayerPayload = {
    id: 'host_1',
    name: '房主法师',
    classType: 'mage',
    worldId: 'world1',
    x: 2000,
    y: 1200,
    facingAng: 0,
    hp: 200,
    maxHp: 200,
    isAttacking: false,
  };
  const registry = new HostRoomRegistry('556677', '', host);
  registry.handlePacket('conn_g1', {
    type: 'auth',
    password: '',
    player: { ...host, id: 'guest_1', name: '队友1', classType: 'knight' },
  });

  const skillRelay = registry.handlePacket('conn_g1', {
    type: 'player_vfx',
    fromId: 'spoofed_id',
    mapKey: 'world1',
    seq: 1,
    attackSeq: 1,
    x: 2040,
    y: 1220,
    ang: 0.75,
    vfx: {
      kind: 'skill',
      pattern: 'spin_aoe',
      classId: 'knight',
      archetype: 'tank',
      color: '#38bdf8',
      radius: 150,
      swingTotal: 0.42,
    },
  });

  assert.equal(skillRelay.relayExcludeConnKey, 'conn_g1');
  assert.ok(skillRelay.relayToRoom && skillRelay.relayToRoom.type === 'player_vfx');
  assert.equal(skillRelay.relayToRoom.fromId, 'guest_1');
  assert.equal(skillRelay.relayToRoom.vfx.kind, 'skill');
  if (skillRelay.relayToRoom.vfx.kind !== 'skill') throw new Error('expected skill vfx');
  assert.equal(skillRelay.relayToRoom.vfx.pattern, 'spin_aoe');
});

test('consecutive basic attacks re-trigger remote weapon swing every attack and stay still when idle', () => {
  const rp: RemotePlayerEntity = {
    uid: 'p2',
    name: '连击剑士',
    classId: 'knight',
    level: 10,
    worldId: 'world1',
    x: 500,
    y: 500,
    targetX: 500,
    targetY: 500,
    targetVelX: 0,
    targetVelY: 0,
    lastNetAt: 1000,
    moveGraceTimer: 0,
    facingAng: 0,
    targetFacingAng: 0,
    hp: 200,
    maxHp: 200,
    hpRatio: 1,
    isAttacking: false,
    lastAttackSeq: 0,
    wasAttacking: false,
    moving: false,
    walkPhase: 0,
    swing: 0,
    swingTotal: 0.24,
    inParty: true,
    isFriend: false,
  };

  let now = 1000;
  for (let seq = 1; seq <= 4; seq++) {
    now += 280;
    rp.swing = 0; // previous swing finished before next attack
    updateRemotePlayerFromPacket(
      rp,
      {
        x: 500,
        y: 500,
        facingAng: 0.3 * seq,
        hp: 200,
        maxHp: 200,
        isAttacking: true,
        attackSeq: seq,
        inParty: true,
        name: '连击剑士',
        classId: 'knight',
        level: 10,
        worldId: 'world1',
      },
      now
    );
    assert.ok(rp.swing > 0.2, `attack #${seq} should trigger swing animation`);
    assert.equal(rp.lastAttackSeq, seq);
  }

  // Simulate standing idle while remaining packets keep last attackSeq = 4
  for (let f = 0; f < 20; f++) {
    stepRemotePlayerState(rp, 0.02, now + f * 20);
  }
  assert.equal(rp.swing, 0);
  updateRemotePlayerFromPacket(
    rp,
    {
      x: 500,
      y: 500,
      facingAng: 1.2,
      hp: 200,
      maxHp: 200,
      isAttacking: false,
      attackSeq: 4,
      inParty: true,
      name: '连击剑士',
      classId: 'knight',
      level: 10,
      worldId: 'world1',
    },
    now + 500
  );
  assert.equal(rp.swing, 0, 'weapon must not re-swing when idle with unchanged attackSeq');
});

test('delayed room_members snapshot never regresses lastAttackSeq, comboStep, or swingDir', () => {
  const rp: RemotePlayerEntity = {
    uid: 'p3',
    name: '狂战连击',
    classId: 'berserker',
    level: 15,
    worldId: 'world1',
    x: 800,
    y: 900,
    targetX: 800,
    targetY: 900,
    targetVelX: 0,
    targetVelY: 0,
    lastNetAt: 1000,
    moveGraceTimer: 0,
    facingAng: 0,
    targetFacingAng: 0,
    hp: 300,
    maxHp: 300,
    hpRatio: 1,
    shieldHp: 0,
    shieldTimer: 0,
    isAttacking: true,
    lastAttackSeq: 5,
    wasAttacking: true,
    comboStep: 2,
    swingDir: -1,
    swingKind: 'basic',
    moving: false,
    walkPhase: 0,
    swing: 0.18,
    swingTotal: 0.24,
    cloak: 1,
    dashTime: 0,
    hurtFlash: 0,
    invuln: 0,
    inParty: true,
    isFriend: false,
  };

  // Delayed throttled snapshot arrives with older attackSeq = 2 & stale comboStep = 0, swingDir = 1
  updateRemotePlayerFromPacket(
    rp,
    {
      x: 804,
      y: 902,
      facingAng: 0.2,
      hp: 300,
      maxHp: 300,
      shieldHp: 60,
      isAttacking: true,
      attackSeq: 2,
      comboStep: 0,
      swingDir: 1,
      inParty: true,
      name: '狂战连击',
      classId: 'berserker',
      level: 15,
      worldId: 'world1',
    },
    1120
  );

  assert.equal(rp.lastAttackSeq, 5, 'older snapshot must not regress lastAttackSeq');
  assert.equal(rp.comboStep, 2, 'older snapshot must not overwrite newer comboStep');
  assert.equal(rp.swingDir, -1, 'older snapshot must not overwrite newer swingDir');
  assert.equal(rp.shieldHp, 60, 'shieldHp should still sync cleanly');
});

test('sanitizeRoomPlayerPayload preserves comboStep, swingDir, and shieldHp safely', () => {
  const sanitized = sanitizeRoomPlayerPayload(
    {
      id: 'p_sync',
      name: '圣盾守护',
      classType: 'knight',
      x: 400,
      y: 500,
      facingAng: 0.5,
      hp: 180,
      maxHp: 220,
      shieldHp: 95,
      isAttacking: true,
      attackSeq: 7,
      comboStep: 2,
      swingDir: -1,
    },
    'fallback_1'
  );

  assert.equal(sanitized.shieldHp, 95);
  assert.equal(sanitized.comboStep, 2);
  assert.equal(sanitized.swingDir, -1);

  const clamped = sanitizeRoomPlayerPayload(
    {
      id: 'p_clamp',
      name: '异常值',
      classType: 'knight',
      x: 400,
      y: 500,
      facingAng: 0,
      hp: 100,
      maxHp: 100,
      shieldHp: -40,
      isAttacking: false,
      comboStep: 5,
      swingDir: 0 as unknown as 1 | -1,
    },
    'fallback_2'
  );

  assert.equal(clamped.shieldHp, undefined);
  assert.equal(clamped.comboStep, 2);
  assert.equal(clamped.swingDir, undefined);
});

test('HostRoomRegistry relays entity_damage across teammates and verifies entity_hit fromId', () => {
  const host: RoomPlayerPayload = {
    id: 'host_1',
    name: '房主',
    classType: 'knight',
    worldId: 'world1',
    x: 1000,
    y: 1000,
    facingAng: 0,
    hp: 200,
    maxHp: 200,
    isAttacking: false,
  };
  const registry = new HostRoomRegistry('334455', '', host);
  registry.handlePacket('conn_g1', {
    type: 'auth',
    password: '',
    player: { ...host, id: 'guest_1', name: '射手队友', classType: 'ranger' },
  });

  const hitRes = registry.handlePacket('conn_g1', {
    type: 'entity_hit',
    mapKey: 'world1',
    targetKind: 'mob',
    targetId: 'm_42',
    dmg: 85,
    crit: true,
    fromX: 980,
    fromY: 1000,
    knockPower: 160,
    fromId: 'forged_id',
    fromName: '射手队友',
  });

  assert.equal(hitRes.relayExcludeConnKey, 'conn_g1');
  assert.ok(hitRes.relayToRoom && hitRes.relayToRoom.type === 'entity_hit');
  if (hitRes.relayToRoom.type !== 'entity_hit') throw new Error('expected entity_hit');
  assert.equal(hitRes.relayToRoom.fromId, 'guest_1', 'entity_hit fromId must match authenticated sender');

  const dmgRelay = registry.handlePacket('conn_g1', {
    type: 'entity_damage',
    eventId: 'ed_1',
    mapKey: 'world1',
    targetKind: 'boss',
    targetId: 'b_1',
    attackerId: 'guest_1',
    attackerName: '射手队友',
    dmg: 240,
    crit: true,
    shieldBroke: true,
    shieldRemaining: 0,
    x: 1060,
    y: 1020,
    fromX: 1000,
    fromY: 1000,
  });

  assert.equal(dmgRelay.relayExcludeConnKey, 'conn_g1');
  assert.ok(dmgRelay.relayToRoom && dmgRelay.relayToRoom.type === 'entity_damage');
  if (dmgRelay.relayToRoom.type !== 'entity_damage') throw new Error('expected entity_damage');
  assert.equal(dmgRelay.relayToRoom.dmg, 240);
  assert.equal(dmgRelay.relayToRoom.shieldBroke, true);
});

test('remote player hurtFlash, dashTime interpolation, and shieldTimer decay properly', () => {
  const rp: RemotePlayerEntity = {
    uid: 'p4',
    name: '圣殿骑士',
    classId: 'knight',
    level: 20,
    worldId: 'world1',
    x: 100,
    y: 100,
    targetX: 100,
    targetY: 100,
    targetVelX: 0,
    targetVelY: 0,
    lastNetAt: 1000,
    moveGraceTimer: 0,
    facingAng: 0,
    targetFacingAng: 0,
    hp: 300,
    maxHp: 300,
    hpRatio: 1,
    shieldHp: 120,
    shieldTimer: 0.5,
    isAttacking: false,
    wasAttacking: false,
    moving: false,
    walkPhase: 0,
    swing: 0,
    swingTotal: 0.24,
    cloak: 1,
    dashTime: 0.18,
    hurtFlash: 0,
    invuln: 0.28,
    inParty: true,
    isFriend: false,
  };

  updateRemotePlayerFromPacket(
    rp,
    {
      x: 240,
      y: 100,
      facingAng: 0,
      hp: 250,
      maxHp: 300,
      isAttacking: false,
      inParty: true,
      name: '圣殿骑士',
      classId: 'knight',
      level: 20,
      worldId: 'world1',
    },
    1100
  );

  assert.ok((rp.hurtFlash ?? 0) > 0.15, 'HP drop should trigger hurtFlash');

  stepRemotePlayerState(rp, 0.05, 1150);
  assert.ok(rp.x > 180, 'dashTime should accelerate remote dash interpolation toward targetX');

  for (let i = 0; i < 30; i++) {
    stepRemotePlayerState(rp, 0.03, 1180 + i * 30);
  }
  assert.equal(rp.dashTime, 0);
  assert.equal(rp.hurtFlash, 0);
  assert.equal(rp.cloak, 0);
  assert.equal(rp.shieldTimer, 0);
  assert.equal(rp.shieldHp, 0);
});




