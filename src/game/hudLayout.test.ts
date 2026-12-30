import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMobileControlLayout, type CircleButtonPlacement } from './hudLayout';

function activePlacements(
  buttons: Record<string, CircleButtonPlacement | null>
): CircleButtonPlacement[] {
  return Object.values(buttons).filter((b): b is CircleButtonPlacement => b !== null);
}

function minEdgeGap(buttons: Record<string, CircleButtonPlacement | null>): number {
  const list = activePlacements(buttons);
  let minGap = Infinity;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const ra = a.size / 2;
      const rb = b.size / 2;
      const ax = a.right + ra;
      const ay = a.bottom + ra;
      const bx = b.right + rb;
      const by = b.bottom + rb;
      const gap = Math.hypot(ax - bx, ay - by) - (ra + rb);
      if (gap < minGap) minGap = gap;
    }
  }
  return minGap;
}

function fitsWithinBounds(
  buttons: Record<string, CircleButtonPlacement | null>,
  containerW: number,
  containerH: number
): boolean {
  return activePlacements(buttons).every(
    (b) =>
      b.right >= 0 &&
      b.bottom >= 0 &&
      b.right + b.size <= containerW &&
      b.bottom + b.size <= containerH
  );
}

test('standard phone PWA landscape uses Honor-of-Kings arc without bag in cluster and >=12px gap', () => {
  const layout = computeMobileControlLayout({
    isPortrait: false,
    viewportW: 844,
    viewportH: 390,
  });

  assert.equal(layout.variant, 'landscape');
  assert.equal(layout.isLandscape, true);
  assert.equal(layout.showBagInCluster, false);
  assert.equal(layout.buttons.bag, null);
  assert.ok(layout.buttons.q.size >= 54);
  assert.ok(layout.buttons.e.size >= 54);
  assert.ok(layout.buttons.c.size >= 54);
  assert.ok(layout.buttons.v.size >= 58);
  assert.ok(layout.buttons.attack.size >= 76);
  assert.ok(layout.buttons.dash.size >= 44);
  assert.ok(layout.buttons.potion.size >= 44);
  assert.ok(layout.containerH <= 165);
  assert.ok(fitsWithinBounds(layout.buttons, layout.containerW, layout.containerH));
  assert.ok(minEdgeGap(layout.buttons) >= 12, `expected >=12px gap, got ${minEdgeGap(layout.buttons)}`);
});

test('compact landscape phones (667x375 / 640x360) keep Honor-of-Kings arc non-overlapping >=12px', () => {
  const layout = computeMobileControlLayout({
    isPortrait: false,
    viewportW: 667,
    viewportH: 375,
  });

  assert.equal(layout.variant, 'landscape-compact');
  assert.equal(layout.showBagInCluster, false);
  assert.equal(layout.buttons.bag, null);
  assert.ok(layout.buttons.q.size >= 50);
  assert.ok(layout.buttons.e.size >= 50);
  assert.ok(layout.buttons.c.size >= 50);
  assert.ok(layout.buttons.v.size >= 52);
  assert.ok(layout.buttons.dash.size >= 44);
  assert.ok(layout.buttons.potion.size >= 44);
  assert.ok(layout.containerH <= 150);
  assert.ok(fitsWithinBounds(layout.buttons, layout.containerW, layout.containerH));
  assert.ok(minEdgeGap(layout.buttons) >= 12, `expected >=12px gap, got ${minEdgeGap(layout.buttons)}`);
});

test('tablet landscape and portrait presets keep non-overlapping button bounds', () => {
  const scenarios = [
    { isPortrait: false, viewportW: 1180, viewportH: 820, expectBagInCluster: false },
    { isPortrait: true, viewportW: 320, viewportH: 568, expectBagInCluster: true },
    { isPortrait: true, viewportW: 390, viewportH: 844, expectBagInCluster: true },
    { isPortrait: true, viewportW: 768, viewportH: 1024, expectBagInCluster: true },
  ];

  for (const s of scenarios) {
    const layout = computeMobileControlLayout(s);
    assert.equal(layout.showBagInCluster, s.expectBagInCluster);
    if (s.expectBagInCluster) {
      assert.ok(layout.buttons.bag !== null);
    } else {
      assert.equal(layout.buttons.bag, null);
    }
    assert.ok(
      fitsWithinBounds(layout.buttons, layout.containerW, layout.containerH),
      `${layout.variant} buttons exceed container bounds`
    );
    assert.ok(
      minEdgeGap(layout.buttons) >= 3.5,
      `${layout.variant} min gap too small: ${minEdgeGap(layout.buttons)}`
    );
  }
});
