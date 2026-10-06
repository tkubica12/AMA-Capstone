import test from 'node:test';
import assert from 'node:assert/strict';
import { packPreviewTiles } from '../src/preview-layout.mjs';

test('preview tiles retain every full-resolution pixel and stable bottom-origin offsets', () => {
  const sizes = [{ id: 'ship', width: 160, height: 156 }, { id: 'port', width: 574, height: 360 }, { id: 'card', width: 160, height: 156 }];
  const packed = packPreviewTiles(sizes, { width: 4096, height: 4096 });
  assert.deepEqual(packed, [{ width: 574, height: 672, tiles: sizes.map((size, index) => ({ ...size, y: [0, 156, 516][index] })) }]);
  assert.deepEqual(sizes.map(size => Object.keys(size)), Array(3).fill(['id', 'width', 'height']));
  assert.deepEqual(packPreviewTiles([], { width: 10, height: 10 }), []);
  assert.deepEqual(packPreviewTiles([sizes[0]], { width: 160, height: 156 }), [{ width: 160, height: 156, tiles: [{ ...sizes[0], y: 0 }] }]);
});

test('oversized combined atlases split into bounded batches without lowering resolution', () => {
  const sizes = Array.from({ length: 5 }, (_, id) => ({ id, width: 200 + id, height: 300 }));
  const packed = packPreviewTiles(sizes, { width: 1024, height: 700 });
  assert.deepEqual(packed.map(batch => batch.height), [600, 600, 300]);
  assert.deepEqual(packed.flatMap(batch => batch.tiles.map(({ y, ...size }) => size)), sizes);
  for (const batch of packed) {
    assert.ok(batch.width <= 1024 && batch.height <= 700);
    batch.tiles.forEach(tile => assert.ok(batch.height - tile.y - tile.height >= 0));
  }
  assert.throws(() => packPreviewTiles([{ width: 1025, height: 100 }], { width: 1024, height: 1024 }), /exceeds renderer limit/);
  assert.throws(() => packPreviewTiles([{ width: 10, height: 0 }], { width: 1024, height: 1024 }), /pixel dimensions/);
  assert.throws(() => packPreviewTiles([], { width: Infinity, height: 1024 }), /renderbuffer limits/);
});
