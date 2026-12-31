import test from 'node:test';
import assert from 'node:assert/strict';
import { T_DIRT, T_GRASS, T_ROCK, T_SAND, T_TREE, T_WATER } from '../world';
import {
  collectVisibleFoliage,
  type FlowerScatterItem,
  type GrassScatterItem,
  sampleMeadowGrassHsl,
  hslToRgb01,
} from './grassScatter';

function createTestWorld(worldId: 'world1' | 'grand_city' | 'world2' | 'dungeon') {
  const width = 12;
  const height = 12;
  const tiles = Array.from({ length: height }, () => {
    const row = new Uint8Array(width);
    row.fill(T_GRASS);
    return row;
  });
  // Carve a central stone plaza, a dirt road, water pool, cliff rock, and a tree border
  for (let y = 4; y <= 7; y++) {
    for (let x = 4; x <= 7; x++) tiles[y][x] = T_SAND;
  }
  tiles[3][5] = T_DIRT;
  tiles[2][2] = T_WATER;
  tiles[1][1] = T_ROCK;
  tiles[9][9] = T_TREE;
  return { worldId, width, height, seed: 42, tiles };
}

test('sampleMeadowGrassHsl and hslToRgb01 produce lush bounded colors per biome', () => {
  const w1 = sampleMeadowGrassHsl('world1', 0.5, 0.5);
  assert.ok(w1.h >= 90 && w1.h <= 125);
  assert.ok(w1.l > 24 && w1.l < 40);

  const city = sampleMeadowGrassHsl('grand_city', 0.6, 0.4);
  assert.ok(city.h >= 105 && city.h <= 130);

  const w2 = sampleMeadowGrassHsl('world2', 0.5, 0.5);
  assert.ok(w2.h >= 340);

  const rgb = hslToRgb01(w1.h, w1.s, w1.l);
  assert.ok(rgb.g > rgb.r && rgb.g > rgb.b);
  assert.ok(rgb.r >= 0 && rgb.r <= 1 && rgb.g >= 0 && rgb.g <= 1 && rgb.b >= 0 && rgb.b <= 1);
});

test('collectVisibleFoliage places grass & flowers strictly on grass/tree tiles and disables them in dungeon', () => {
  const outGrass: GrassScatterItem[] = [];
  const outFlowers: FlowerScatterItem[] = [];

  // Dungeon must yield zero grass and zero flowers
  const dg = collectVisibleFoliage({
    world: createTestWorld('dungeon'),
    centerX: 6,
    centerZ: 6,
    outGrass,
    outFlowers,
  });
  assert.equal(dg.grassCount, 0);
  assert.equal(dg.flowerCount, 0);

  // Dawn Continent populates lush grass and flowers exclusively on valid ground tiles
  const w1 = createTestWorld('world1');
  const res = collectVisibleFoliage({
    world: w1,
    centerX: 6,
    centerZ: 6,
    outGrass,
    outFlowers,
  });
  assert.ok(res.grassCount > 100);
  assert.ok(res.flowerCount > 15);

  for (const g of outGrass) {
    const tx = Math.floor(g.x);
    const ty = Math.floor(g.z);
    const t = w1.tiles[ty][tx];
    assert.ok(t === T_GRASS || t === T_TREE, `grass spawned on invalid tile ${t} at (${g.x}, ${g.z})`);
    assert.ok(g.scaleY > 0.5 && g.scaleXZ > 0.5);
  }

  for (const f of outFlowers) {
    const tx = Math.floor(f.x);
    const ty = Math.floor(f.z);
    assert.equal(w1.tiles[ty][tx], T_GRASS, `flower spawned on invalid tile at (${f.x}, ${f.z})`);
    assert.ok(f.petalR >= 0 && f.petalR <= 1 && f.petalG >= 0 && f.petalG <= 1 && f.petalB >= 0 && f.petalB <= 1);
  }

  // Deterministic output on repeated calls with same seed & center
  const outGrass2: GrassScatterItem[] = [];
  const outFlowers2: FlowerScatterItem[] = [];
  collectVisibleFoliage({ world: w1, centerX: 6, centerZ: 6, outGrass: outGrass2, outFlowers: outFlowers2 });
  assert.deepEqual(outGrass, outGrass2);
  assert.deepEqual(outFlowers, outFlowers2);

  // Respects hard capacity caps
  const capped = collectVisibleFoliage({
    world: w1,
    centerX: 6,
    centerZ: 6,
    outGrass: outGrass2,
    outFlowers: outFlowers2,
    maxGrass: 40,
    maxFlowers: 10,
  });
  assert.equal(capped.grassCount, 40);
  assert.equal(capped.flowerCount, 10);
});
