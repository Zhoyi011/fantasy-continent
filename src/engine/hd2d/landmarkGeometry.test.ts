import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildAltarGeometries,
  buildPortalArchGeometries,
  buildSocialBoardGeometries,
} from './landmarkGeometry';

function assertFiniteGeometry(geo: THREE.BufferGeometry, name: string): number {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  assert.ok(pos && pos.count > 0, `${name} should have vertices`);
  for (let i = 0; i < pos.count; i++) {
    assert.ok(Number.isFinite(pos.getX(i)), `${name} x finite`);
    assert.ok(Number.isFinite(pos.getY(i)), `${name} y finite`);
    assert.ok(Number.isFinite(pos.getZ(i)), `${name} z finite`);
  }
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  assert.ok(norm && norm.count === pos.count, `${name} should have matching normals`);
  geo.computeBoundingBox();
  return pos.count;
}

test('buildAltarGeometries produces grounded multi-part monument within sane vertex budgets', () => {
  const g = buildAltarGeometries();
  try {
    const stoneV = assertFiniteGeometry(g.stoneGeo, 'altar.stone');
    const darkV = assertFiniteGeometry(g.darkStoneGeo, 'altar.darkStone');
    const metalV = assertFiniteGeometry(g.metalGeo, 'altar.metal');
    const crystalV = assertFiniteGeometry(g.crystalGeo, 'altar.crystal');
    const orbV = assertFiniteGeometry(g.runeOrbGeo, 'altar.runeOrbs');

    assert.ok(g.darkStoneGeo.boundingBox!.min.y >= -0.02, 'altar dais grounded near y=0');
    assert.ok(g.stoneGeo.boundingBox!.max.y >= 1.0, 'altar obelisks rise above plinth');
    assert.ok(stoneV + darkV + metalV + crystalV + orbV < 4000, 'altar vertex budget stays lightweight');
    assert.ok(g.stoneGeo.getAttribute('color'), 'altar stone includes baked AO vertex colors');
  } finally {
    g.stoneGeo.dispose();
    g.darkStoneGeo.dispose();
    g.metalGeo.dispose();
    g.crystalGeo.dispose();
    g.runeOrbGeo.dispose();
  }
});

test('buildSocialBoardGeometries builds grounded timber/roof/lantern bulletin board', () => {
  const g = buildSocialBoardGeometries();
  try {
    assertFiniteGeometry(g.stoneGeo, 'board.stone');
    assertFiniteGeometry(g.timberGeo, 'board.timber');
    assertFiniteGeometry(g.roofGeo, 'board.roof');
    assertFiniteGeometry(g.metalGeo, 'board.metal');
    assertFiniteGeometry(g.panelGeo, 'board.panel');
    assertFiniteGeometry(g.lanternGlassGeo, 'board.lanternGlass');

    assert.ok(g.stoneGeo.boundingBox!.min.y >= -0.02, 'board stone footings grounded at y=0');
    assert.ok(g.roofGeo.boundingBox!.max.y >= 1.85, 'board pitched gable roof tops > 1.85 units');
    assert.ok(g.panelGeo.getAttribute('uv'), 'board notice panel has UVs for dynamic CanvasTexture');
  } finally {
    g.stoneGeo.dispose();
    g.timberGeo.dispose();
    g.roofGeo.dispose();
    g.metalGeo.dispose();
    g.panelGeo.dispose();
    g.lanternGlassGeo.dispose();
  }
});

test('buildPortalArchGeometries builds monumental archway with normalized 0..1 aperture UVs', () => {
  const g = buildPortalArchGeometries();
  try {
    const stoneV = assertFiniteGeometry(g.stoneGeo, 'portal.stone');
    const darkV = assertFiniteGeometry(g.darkStoneGeo, 'portal.darkStone');
    const metalV = assertFiniteGeometry(g.metalGeo, 'portal.metal');
    const runeV = assertFiniteGeometry(g.runeAccentGeo, 'portal.runeAccent');
    assertFiniteGeometry(g.apertureGeo, 'portal.aperture');

    assert.ok(g.darkStoneGeo.boundingBox!.min.y >= -0.02, 'portal dais grounded at y=0');
    assert.ok(g.darkStoneGeo.boundingBox!.max.y >= 3.4, 'grand portal keystone reaches monumental height >= 3.4 units');
    assert.ok(g.innerWidth >= 2.5, 'walk-through portal inner opening >= 2.5 units wide');
    assert.ok(g.innerHeight >= 2.7, 'walk-through portal inner opening >= 2.7 units tall');
    assert.ok(stoneV + darkV + metalV + runeV < 6000, 'portal masonry stays crisp and budget-friendly');

    const uv = g.apertureGeo.getAttribute('uv') as THREE.BufferAttribute;
    assert.ok(uv && uv.count > 0, 'aperture has UVs');
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
      assert.ok(u >= -1e-4 && u <= 1 + 1e-4, `aperture U within [0,1], got ${u}`);
      assert.ok(v >= -1e-4 && v <= 1 + 1e-4, `aperture V within [0,1], got ${v}`);
    }
    assert.ok(minU <= 0.01 && maxU >= 0.99, 'aperture U spans full width');
    assert.ok(minV <= 0.01 && maxV >= 0.99, 'aperture V spans full height');
  } finally {
    g.stoneGeo.dispose();
    g.darkStoneGeo.dispose();
    g.metalGeo.dispose();
    g.runeAccentGeo.dispose();
    g.apertureGeo.dispose();
  }
});
