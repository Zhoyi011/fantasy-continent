import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRockClusterGeometry,
  buildTreeGeometries,
} from './environmentGeometry';

function assertValidGeometry(geo: {
  attributes: Record<string, { array: Float32Array; count: number; itemSize: number }>;
  boundingBox: { min: { y: number }; max: { y: number } } | null;
}) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const col = geo.attributes.color;
  assert.ok(pos && pos.count > 0 && pos.count % 3 === 0);
  assert.ok(norm && norm.count === pos.count);
  assert.ok(col && col.count === pos.count);

  for (let i = 0; i < pos.array.length; i++) {
    assert.ok(Number.isFinite(pos.array[i]), `non-finite position at ${i}`);
  }
  for (let i = 0; i < norm.array.length; i++) {
    assert.ok(Number.isFinite(norm.array[i]), `non-finite normal at ${i}`);
  }
  for (let i = 0; i < col.array.length; i++) {
    assert.ok(Number.isFinite(col.array[i]), `non-finite color at ${i}`);
    assert.ok(col.array[i] >= 0, `negative color at ${i}`);
  }
  assert.ok(geo.boundingBox !== null);
}

test('buildTreeGeometries produces grounded composite wood + sunlit AO canopy within tight triangle budget', () => {
  const { woodGeo, canopyGeo } = buildTreeGeometries();
  try {
    assertValidGeometry(woodGeo as never);
    assertValidGeometry(canopyGeo as never);

    // Grounded flush near y = 0 (slight -0.02 sink prevents gaps on edges)
    assert.ok(woodGeo.boundingBox!.min.y <= 0.01 && woodGeo.boundingBox!.min.y >= -0.1);
    assert.ok(woodGeo.boundingBox!.max.y >= 1.15);

    // Canopy rises above trunk with lush vertical volume
    assert.ok(canopyGeo.boundingBox!.min.y >= 0.7);
    assert.ok(canopyGeo.boundingBox!.max.y >= 2.3);

    // Verify upward-biased crown normals & sunlit top > shaded bottom AO
    const cPos = canopyGeo.attributes.position;
    const cNorm = canopyGeo.attributes.normal;
    const cCol = canopyGeo.attributes.color;
    let avgUpNy = 0;
    let lowSum = 0;
    let lowN = 0;
    let highSum = 0;
    let highN = 0;
    for (let i = 0; i < cPos.count; i++) {
      avgUpNy += cNorm.getY(i);
      const y = cPos.getY(i);
      const luma = (cCol.getX(i) + cCol.getY(i) + cCol.getZ(i)) / 3;
      if (y < 1.35) {
        lowSum += luma;
        lowN++;
      } else if (y > 2.0) {
        highSum += luma;
        highN++;
      }
    }
    assert.ok(avgUpNy / cPos.count > 0.25, 'canopy normals should wrap skyward');
    assert.ok(highSum / highN > lowSum / lowN + 0.2, 'crown top should be brighter than shaded underside');

    // Keep combined per-tree triangle count lean for instanced rendering
    const totalTris = (woodGeo.attributes.position.count + canopyGeo.attributes.position.count) / 3;
    assert.ok(totalTris <= 700, `tree triangle count too high: ${totalTris}`);
  } finally {
    woodGeo.dispose();
    canopyGeo.dispose();
  }
});

test('buildRockClusterGeometry produces grounded hard-faceted outcrop with crevice AO and lean tri count', () => {
  const rockGeo = buildRockClusterGeometry();
  try {
    assertValidGeometry(rockGeo as never);
    assert.ok(rockGeo.boundingBox!.min.y <= 0.0 && rockGeo.boundingBox!.min.y >= -0.08);
    assert.ok(rockGeo.boundingBox!.max.y >= 0.85);

    const pos = rockGeo.attributes.position;
    const col = rockGeo.attributes.color;
    let baseSum = 0;
    let baseN = 0;
    let topSum = 0;
    let topN = 0;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const luma = (col.getX(i) + col.getY(i) + col.getZ(i)) / 3;
      if (y < 0.12) {
        baseSum += luma;
        baseN++;
      } else if (y > 0.55) {
        topSum += luma;
        topN++;
      }
    }
    assert.ok(baseN > 0 && topN > 0);
    assert.ok(topSum / topN > baseSum / baseN + 0.18, 'rock top ridges should be brighter than base AO');

    const totalTris = pos.count / 3;
    assert.ok(totalTris <= 400, `rock triangle count too high: ${totalTris}`);
  } finally {
    rockGeo.dispose();
  }
});
