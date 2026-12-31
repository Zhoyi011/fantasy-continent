import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTOR_SPRITE_CONFIGS,
  buildSpriteFrameCacheKey,
  computeFootAlignedDrawRect,
  computeSpriteFrameRect,
  createActorIdleState,
  getActionTotalDurationSec,
  getActorSpriteConfig,
  resolveActionFrameIndex,
  resolveActorAction,
  resolveFacingDirection,
  resolveSpriteSheetFrame,
  stepActorIdleState,
  type ActorSpriteConfig,
  type SpriteActionConfig,
  type SpriteSheetConfig,
} from './spriteSheetConfig';

test('storm_archmage sprite config declares all four directional sheets and expected grid layouts', () => {
  const cfg = getActorSpriteConfig('storm_archmage');
  assert.ok(cfg);
  assert.equal(cfg.sheets.left?.src, '/jobs/damodao_left.png');
  assert.equal(cfg.sheets.right?.src, '/jobs/damodao_right.png');
  assert.equal(cfg.sheets.up?.src, '/jobs/damodao_up.png');
  assert.equal(cfg.sheets.down?.src, '/jobs/damodao_down.png');

  assert.equal(cfg.sheets.left?.rows, 7);
  assert.equal(cfg.sheets.left?.cols, 7);
  assert.equal(cfg.sheets.right?.rows, 7);
  assert.equal(cfg.sheets.right?.cols, 7);
  assert.equal(cfg.sheets.up?.rows, 4);
  assert.equal(cfg.sheets.up?.cols, 7);
  assert.equal(cfg.sheets.down?.rows, 4);
  assert.equal(cfg.sheets.down?.cols, 7);

  // Unconfigured classes must return null so they keep Canvas2D procedural rendering
  assert.equal(getActorSpriteConfig('knight'), null);
  assert.equal(getActorSpriteConfig('mage'), null);
  assert.equal(getActorSpriteConfig('ranger'), null);
});

test('resolveFacingDirection maps radians accurately to left/right/up/down', () => {
  assert.equal(resolveFacingDirection(0), 'right');
  assert.equal(resolveFacingDirection(Math.PI * 0.2), 'right');
  assert.equal(resolveFacingDirection(Math.PI), 'left');
  assert.equal(resolveFacingDirection(-Math.PI), 'left');
  assert.equal(resolveFacingDirection(Math.PI * 0.5), 'down');
  assert.equal(resolveFacingDirection(-Math.PI * 0.5), 'up');
});

test('resolveActorAction prioritizes dash > hurt > attack > walk > idle cycle', () => {
  const cfg = ACTOR_SPRITE_CONFIGS.storm_archmage!;
  const dash = resolveActorAction(
    { facingAng: 0, moving: true, walkPhase: 1.2, swing: 0.2, swingTotal: 0.3, dashTime: 0.09, hurtFlash: 0.2 },
    0,
    cfg
  );
  assert.equal(dash.action, 'dash');
  assert.ok(dash.progress01 !== null && dash.progress01 > 0.45 && dash.progress01 < 0.55);

  const hurt = resolveActorAction(
    { facingAng: 0, moving: true, walkPhase: 1.2, swing: 0.2, swingTotal: 0.3, dashTime: 0, hurtFlash: 0.175 },
    0,
    cfg
  );
  assert.equal(hurt.action, 'hurt');

  const atk = resolveActorAction(
    { facingAng: 0, moving: true, walkPhase: 1.2, swing: 0.1, swingTotal: 0.4, dashTime: 0, hurtFlash: 0 },
    0,
    cfg
  );
  assert.equal(atk.action, 'attack');
  assert.ok(atk.progress01 !== null && Math.abs(atk.progress01 - 0.75) < 0.01);

  const walk = resolveActorAction(
    { facingAng: 0, moving: true, walkPhase: Math.PI, swing: 0, swingTotal: 0.3, dashTime: 0, hurtFlash: 0 },
    0,
    cfg
  );
  assert.equal(walk.action, 'walk');

  // Idle cycle fallback across idle1 (6.0s) -> idle2 (2.2s) -> idle3 (1.9s)
  const i1 = resolveActorAction(
    { facingAng: 0, moving: false, walkPhase: 0, swing: 0, swingTotal: 0.3, dashTime: 0, hurtFlash: 0 },
    0.5,
    cfg
  );
  const i2 = resolveActorAction(
    { facingAng: 0, moving: false, walkPhase: 0, swing: 0, swingTotal: 0.3, dashTime: 0, hurtFlash: 0 },
    6.5,
    cfg
  );
  const i3 = resolveActorAction(
    { facingAng: 0, moving: false, walkPhase: 0, swing: 0, swingTotal: 0.3, dashTime: 0, hurtFlash: 0 },
    8.8,
    cfg
  );
  assert.equal(i1.action, 'idle1');
  assert.equal(i2.action, 'idle2');
  assert.equal(i3.action, 'idle3');
});

test('resolveSpriteSheetFrame handles up/down missing idle fallback and unloaded sheets cleanly', () => {
  const cfg = ACTOR_SPRITE_CONFIGS.storm_archmage!;
  const idleInfo = { action: 'idle1' as const, progress01: null, cycleTimeSec: 0.5 };

  // When all sheets are ready, up/down idle falls back to lastHorizontalDir idle sheet
  const upIdleLeft = resolveSpriteSheetFrame(cfg, 'up', idleInfo, 'left', () => true);
  assert.ok(upIdleLeft);
  assert.equal(upIdleLeft.usedHorizontalFallback, true);
  assert.equal(upIdleLeft.resolvedDir, 'left');
  assert.equal(upIdleLeft.sheet.src, '/jobs/damodao_left.png');
  assert.equal(upIdleLeft.row, 0);

  const downIdleRight = resolveSpriteSheetFrame(cfg, 'down', idleInfo, 'right', () => true);
  assert.ok(downIdleRight);
  assert.equal(downIdleRight.usedHorizontalFallback, true);
  assert.equal(downIdleRight.resolvedDir, 'right');

  // If left/right sheets are NOT ready yet, must return null to fall back to Canvas2D
  const upNoHorizontal = resolveSpriteSheetFrame(
    cfg,
    'up',
    idleInfo,
    'left',
    (src) => src.includes('_up.png')
  );
  assert.equal(upNoHorizontal, null);

  // If config explicitly requests canvas2d for missing actions, return null even if horizontal is ready
  const canvas2dCfg: ActorSpriteConfig = { ...cfg, missingActionFallback: 'canvas2d' };
  assert.equal(resolveSpriteSheetFrame(canvas2dCfg, 'up', idleInfo, 'right', () => true), null);

  // If requested directional sheet fails/loads, return null
  assert.equal(resolveSpriteSheetFrame(cfg, 'left', idleInfo, 'left', () => false), null);
});

test('computeSpriteFrameRect prevents neighbor row bleed on up sheet and preserves flame height', () => {
  const cfg = ACTOR_SPRITE_CONFIGS.storm_archmage!;
  const upSheet = cfg.sheets.up!;
  const walkCfg = upSheet.actions.walk!;
  const atkCfg = upSheet.actions.attack!;

  const walkRect = computeSpriteFrameRect(upSheet, 1024, 1024, walkCfg, 3);
  const atkRect = computeSpriteFrameRect(upSheet, 1024, 1024, atkCfg, 3);

  // Walk band stops well above attack flame tip (y=246)
  assert.ok(walkRect.sy + walkRect.sh < 200);
  // Attack band starts above flame tip (y=246) and ends past feet (y=441)
  assert.ok(atkRect.sy <= 246);
  assert.ok(atkRect.sy + atkRect.sh >= 441);

  // Adjacent horizontal columns never overlap
  const col0 = computeSpriteFrameRect(upSheet, 1024, 1024, walkCfg, 0);
  const col1 = computeSpriteFrameRect(upSheet, 1024, 1024, walkCfg, 1);
  assert.equal(col0.sx + col0.sw, col1.sx);
});

test('computeFootAlignedDrawRect locks foot baseline across all 4 sheets and stays within 144x144 slot', () => {
  const cfg = ACTOR_SPRITE_CONFIGS.storm_archmage!;
  const slotAnchorX = 72;
  const slotFootY = 98;

  for (const dir of ['left', 'right', 'up', 'down'] as const) {
    const sheet = cfg.sheets[dir]!;
    for (const actionCfg of Object.values(sheet.actions)) {
      if (!actionCfg) continue;
      const source = computeSpriteFrameRect(sheet, 1024, 1024, actionCfg, 3);
      const dest = computeFootAlignedDrawRect({
        source,
        sheet,
        imgH: 1024,
        targetBodyHeightPx: cfg.targetBodyHeightPx,
        slotAnchorX,
        slotFootY,
        texScale: 1,
      });

      // Exact foot baseline alignment
      const scale = dest.dh / source.sh;
      const renderedFootY = dest.dy + (source.footSrcY - source.sy) * scale;
      assert.ok(Math.abs(renderedFootY - slotFootY) < 0.01, `${dir} row ${actionCfg.row} foot drifted`);

      // Aspect ratio strictly preserved
      assert.ok(Math.abs(dest.dw / dest.dh - source.sw / source.sh) < 0.001);

      // Completely fits inside 144x144 logical hero canvas without clipping
      assert.ok(dest.dx >= 0 && dest.dx + dest.dw <= 144, `${dir} row ${actionCfg.row} X clipped`);
      assert.ok(dest.dy >= 0 && dest.dy + dest.dh <= 144, `${dir} row ${actionCfg.row} Y clipped`);
    }
  }
});

test('buildSpriteFrameCacheKey uniquely encodes class, dir, row, frame, and slot dimensions', () => {
  const k1 = buildSpriteFrameCacheKey('storm_archmage', 'left', 3, 2, 144, 144);
  const k2 = buildSpriteFrameCacheKey('storm_archmage', 'right', 3, 2, 144, 144);
  const k3 = buildSpriteFrameCacheKey('storm_archmage', 'left', 4, 2, 144, 144);
  const k4 = buildSpriteFrameCacheKey('storm_archmage', 'left', 3, 5, 144, 144);
  const k5 = buildSpriteFrameCacheKey('storm_archmage', 'left', 3, 2, 288, 288);

  assert.equal(new Set([k1, k2, k3, k4, k5]).size, 5);
  assert.equal(k1, buildSpriteFrameCacheKey('storm_archmage', 'left', 3, 2, 144, 144));
});

test('resolveActionFrameIndex respects loop and one-shot clamping and frameIntervalMs override', () => {
  assert.equal(
    resolveActionFrameIndex(
      { row: 0, frames: 7, loop: true, fps: 4, frameIntervalMs: 250 },
      { action: 'idle1', progress01: null, cycleTimeSec: 0.51 }
    ),
    2
  );
  assert.equal(
    resolveActionFrameIndex(
      { row: 4, frames: 7, loop: false, fps: 14 },
      { action: 'attack', progress01: 1.0, cycleTimeSec: 0 }
    ),
    6
  );
  assert.equal(
    resolveActionFrameIndex(
      { row: 3, frames: 7, loop: true, fps: 9 },
      { action: 'walk', progress01: null, cycleTimeSec: 1.0 }
    ),
    0
  );

  // Per-frame durations (`frameDurations` ms array) hold key poses longer and clamp when loop=false
  const appleCfg = ACTOR_SPRITE_CONFIGS.storm_archmage!.sheets.right!.actions.idle2!;
  assert.equal(appleCfg.loop, false);
  assert.equal(resolveActionFrameIndex(appleCfg, { action: 'idle2', progress01: null, cycleTimeSec: 0.1 }), 0);
  assert.equal(resolveActionFrameIndex(appleCfg, { action: 'idle2', progress01: null, cycleTimeSec: 0.45 }), 1); // 掏苹果停留 340ms
  assert.equal(resolveActionFrameIndex(appleCfg, { action: 'idle2', progress01: null, cycleTimeSec: 1.35 }), 4); // 鼓腮咀嚼停留 400ms
  assert.equal(resolveActionFrameIndex(appleCfg, { action: 'idle2', progress01: null, cycleTimeSec: 1.72 }), 5); // 举果核停留 380ms
  assert.equal(resolveActionFrameIndex(appleCfg, { action: 'idle2', progress01: null, cycleTimeSec: 9.0 }), 6); // 单次播完停末帧
});

test('stepActorIdleState stays in calm idle1 until cooldown, plays one-shot leisure once, and resets on busy actions', () => {
  const cfg = ACTOR_SPRITE_CONFIGS.storm_archmage!;
  const flavor = cfg.idleFlavor!;
  assert.equal(flavor.defaultAction, 'idle1');
  assert.ok(flavor.cooldownMinSec >= 5 && flavor.cooldownMaxSec <= 10);

  // Deterministic rng returning 0 -> min cooldown (5s) and first variant ('idle2' eating apple)
  const rngZero = () => 0;
  const st = createActorIdleState(flavor, rngZero);
  let t = 0;

  // Initial state & throughout cooldown stays strictly on calm idle1 (row 0 col 0, 1 frame)
  const startRes = stepActorIdleState({ idleState: st, gameTime: t, isBusy: false, config: cfg, rng: rngZero });
  assert.equal(startRes?.action, 'idle1');

  for (let i = 0; i < 24; i++) {
    t += 0.2;
    const r = stepActorIdleState({ idleState: st, gameTime: t, isBusy: false, config: cfg, rng: rngZero });
    assert.equal(r?.action, 'idle1');
  }

  // Next step crosses 5.0s -> triggers single-shot idle2 (吃苹果)
  t += 0.25;
  const triggered = stepActorIdleState({ idleState: st, gameTime: t, isBusy: false, config: cfg, rng: rngZero });
  assert.equal(triggered?.action, 'idle2');

  // Mid-bite stays in idle2 advancing elapsed time
  t += 0.25;
  const mid = stepActorIdleState({ idleState: st, gameTime: t, isBusy: false, config: cfg, rng: rngZero });
  assert.equal(mid?.action, 'idle2');
  assert.ok((mid?.elapsedSec ?? 0) > 0.2);

  // Interrupting by moving/attacking immediately cancels idle2 and resets cooldown to [5..10]s
  t += 0.1;
  const interrupted = stepActorIdleState({ idleState: st, gameTime: t, isBusy: true, config: cfg, rng: rngZero });
  assert.equal(interrupted?.action, 'idle1');
  assert.equal(st.cooldownRemainingSec, flavor.cooldownMinSec);

  // Trigger again, then let the full single-shot apple animation finish -> returns cleanly to idle1
  for (let i = 0; i < 26; i++) {
    t += 0.2;
    stepActorIdleState({ idleState: st, gameTime: t, isBusy: false, config: cfg, rng: rngZero });
  }
  assert.equal(st.activeAction, 'idle2');

  const appleTotalSec = getActionTotalDurationSec(cfg.sheets.right!.actions.idle2!);
  const stepsToFinish = Math.ceil((appleTotalSec + 0.1) / 0.2);
  let finishedAction: string = st.activeAction;
  for (let i = 0; i < stepsToFinish; i++) {
    t += 0.2;
    finishedAction =
      stepActorIdleState({ idleState: st, gameTime: t, isBusy: false, config: cfg, rng: rngZero })?.action ??
      'idle1';
  }
  assert.equal(finishedAction, 'idle1');
  assert.equal(st.cooldownRemainingSec, flavor.cooldownMinSec);

  // Action speeds (walk / attack / hurt / dash) remain untouched & crisp
  const lr = cfg.sheets.right!.actions;
  assert.equal(lr.walk?.fps, 9);
  assert.equal(lr.attack?.fps, 14);
  assert.equal(lr.hurt?.fps, 12);
  assert.equal(lr.dash?.fps, 16);
});

test('novice (见习旅者) sprite sheets declare exact dimensions, non-overlapping colXBands, and locked anchors across all 7 columns', () => {
  const cfg = getActorSpriteConfig('novice');
  assert.ok(cfg);
  assert.equal(cfg.sheets.left?.src, '/jobs/jianxi_left.png');
  assert.equal(cfg.sheets.right?.src, '/jobs/jianxi_right.png');
  assert.equal(cfg.sheets.up?.src, '/jobs/jianxi_up.png');
  assert.equal(cfg.sheets.down?.src, '/jobs/jianxi_down.png');
  assert.equal(cfg.sheets.down?.referenceWidth, 1344);
  assert.equal(cfg.sheets.down?.referenceHeight, 756);

  assert.equal(cfg.idleFlavor?.defaultAction, 'idle1');
  assert.deepEqual(cfg.idleFlavor?.variantActions, ['idle2', 'idle3']);

  const slotAnchorX = 72;
  const slotFootY = 98;
  for (const dir of ['left', 'right', 'up', 'down'] as const) {
    const sheet: SpriteSheetConfig = cfg.sheets[dir]!;
    const imgW = sheet.referenceWidth;
    const imgH = sheet.referenceHeight;
    const actionEntries = Object.entries(sheet.actions) as Array<[string, SpriteActionConfig | undefined]>;
    for (const [actionName, actionCfg] of actionEntries) {
      if (!actionCfg) continue;
      assert.equal(actionCfg.colXBands?.length, sheet.cols, `novice ${dir} ${actionName} missing colXBands`);
      assert.equal(actionCfg.colXCenters?.length, sheet.cols, `novice ${dir} ${actionName} missing colXCenters`);

      let prevRight = -1;
      for (let col = 0; col < sheet.cols; col++) {
        const source = computeSpriteFrameRect(sheet, imgW, imgH, actionCfg, col);
        assert.ok(source.sx >= prevRight, `novice ${dir} ${actionName} col ${col} overlaps previous column`);
        prevRight = source.sx + source.sw;

        const dest = computeFootAlignedDrawRect({
          source,
          sheet,
          imgH,
          targetBodyHeightPx: cfg.targetBodyHeightPx,
          slotAnchorX,
          slotFootY,
          texScale: 1,
        });
        const scale = dest.dh / source.sh;
        const renderedAnchorX = dest.dx + (source.anchorSrcX - source.sx) * scale;
        const renderedFootY = dest.dy + (source.footSrcY - source.sy) * scale;
        assert.ok(
          Math.abs(renderedAnchorX - slotAnchorX) < 0.01,
          `novice ${dir} ${actionName} col ${col} anchorX drifted (${renderedAnchorX})`
        );
        assert.ok(
          Math.abs(renderedFootY - slotFootY) < 0.01,
          `novice ${dir} ${actionName} col ${col} footY drifted (${renderedFootY})`
        );
        assert.ok(
          dest.dx >= 0 && dest.dx + dest.dw <= 144,
          `novice ${dir} ${actionName} col ${col} X clipped (${dest.dx}..${dest.dx + dest.dw})`
        );
        assert.ok(
          dest.dy >= 0 && dest.dy + dest.dh <= 144,
          `novice ${dir} ${actionName} col ${col} Y clipped (${dest.dy}..${dest.dy + dest.dh})`
        );
      }
    }
  }

  // Verify colXBands/colXCenters scale cleanly if image is ever exported at 2x resolution
  const leftSheet = cfg.sheets.left!;
  const scaled = computeSpriteFrameRect(leftSheet, 2048, 2048, leftSheet.actions.idle1!, 6);
  assert.equal(scaled.sx, 875 * 2);
  assert.equal(scaled.sw, (982 - 875) * 2);
  assert.equal(scaled.anchorSrcX, 939 * 2);
});
