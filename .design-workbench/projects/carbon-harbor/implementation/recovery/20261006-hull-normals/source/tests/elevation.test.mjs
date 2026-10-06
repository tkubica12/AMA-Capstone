import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createElevationSampler } from '../src/elevation.mjs';
import grid from '../src/elevation-grid.json' with { type: 'json' };
import metadata from '../data/elevation-source.json' with { type: 'json' };
import regionalGrid from '../src/elevation-regional-grid.json' with { type: 'json' };
import regionalMetadata from '../data/elevation-regional-source.json' with { type: 'json' };
import { relief } from '../src/motion.mjs';

const smallGrid = () => ({
  schemaVersion: 1, bounds: [10, 20, 11, 21], width: 2, height: 2,
  stepDegrees: 1, rowOrder: 'south-to-north', units: 'metres', values: [0, 100, 200, 300],
});
test('elevation interpolation preserves corners, orientation, boundaries and owned samples', () => {
  const input = smallGrid(), sample = createElevationSampler(input);
  assert.equal(sample(10, 20), 0);
  assert.equal(sample(11, 20), 100);
  assert.equal(sample(10, 21), 200);
  assert.equal(sample(11, 21), 300);
  assert.equal(sample(10.5, 20.5), 150);
  assert.equal(sample(10.25, 20.75), 175);
  input.values.fill(9000);
  assert.equal(sample(10.5, 20.5), 150);
  for (const [lon, lat] of [[9, 20], [11.01, 21], [10, 19], [10, 21.01], [NaN, 20], [10, Infinity]]) {
    assert.throws(() => sample(lon, lat), /outside retained elevation coverage/);
  }
});
test('malformed or misaligned elevation grids fail explicitly', () => {
  for (const change of [
    { values: [0, 1] }, { values: [0, 1, 2, NaN] }, { values: [0, 1, 2, 10000] },
    { bounds: [10, 20, 12, 21] }, { bounds: [11, 20, 10, 21] }, { width: 1 },
    { rowOrder: 'north-to-south' }, { units: 'feet' }, { stepDegrees: 0 },
  ]) assert.throws(() => createElevationSampler({ ...smallGrid(), ...change }), /elevation grid/i);
});
test('retained regional relief is data-bound, finite and within the unchanged height ceiling', () => {
  assert.deepEqual(grid.bounds, [-30, 0, 60, 72]);
  assert.equal(createHash('sha256').update(JSON.stringify(grid)).digest('hex'), metadata.derivedGridSha256);
  assert.equal(createHash('sha256').update(JSON.stringify(grid.values)).digest('hex'), metadata.derivedValuesSha256);
  assert.equal(metadata.tileManifest.length, 99);
  assert.ok(metadata.tileManifest.every(tile => tile.sourceHeader === 'etopo1/ETOPO1_Bed_g.tif'));
  for (const lon of [-30, -8, 0, 8, 31.3, 60]) for (const lat of [0, 25, 29.9, 42, 45, 72]) {
    const height = relief(lon, lat);
    assert.ok(Number.isFinite(height) && height >= .035 && height <= 2);
  }
});
test('regional detail retains its reviewed samples and actual mixed-source provenance', () => {
  assert.deepEqual(regionalGrid.bounds, [-12, 25, 46, 53]);
  assert.equal(regionalGrid.stepDegrees, .05);
  assert.equal(createHash('sha256').update(JSON.stringify(regionalGrid)).digest('hex'), regionalMetadata.derivedGridSha256);
  assert.equal(createHash('sha256').update(JSON.stringify(regionalGrid.values)).digest('hex'), regionalMetadata.derivedValuesSha256);
  assert.equal(regionalMetadata.base.derivedGridSha256, metadata.derivedGridSha256);
  assert.equal(regionalMetadata.tileManifest.length, 308);
  const sources = regionalMetadata.tileManifest.flatMap(tile => tile.sourceHeader.split(',').map(source => source.trim()));
  assert.ok(sources.every(source => /^(srtm|gmted|etopo1)\//.test(source)));
  assert.ok(sources.some(source => source.startsWith('srtm/')));
});
test('regional boundary blends continuously, preserves outside data and avoids hard peak clipping', () => {
  const base = createElevationSampler(grid), detail = createElevationSampler(regionalGrid);
  const compress = metres => .035 + 1.965 * Math.tanh(Math.max(0, metres) * .00065 / 1.965);
  assert.equal(relief(-20, 40), compress(base(-20, 40)));
  assert.equal(relief(8, 45), compress(detail(8, 45)));
  assert.equal(relief(-11.5, 40), compress((base(-11.5, 40) + detail(-11.5, 40)) / 2));
  for (const [lon, lat, dx, dy] of [[-12, 40, 1, 0], [46, 40, -1, 0], [8, 25, 0, 1], [8, 53, 0, -1]]) {
    assert.equal(relief(lon, lat), compress(base(lon, lat)));
    assert.ok(Math.abs(relief(lon + dx * 1e-6, lat + dy * 1e-6) - relief(lon - dx * 1e-6, lat - dy * 1e-6)) < 1e-5);
  }
  assert.ok(compress(4000) < compress(5000) && compress(5000) < 2);
  for (const [lon, lat] of [[-31, 30], [0, NaN], [Infinity, 30]]) assert.throws(() => relief(lon, lat), /outside retained elevation coverage/);
});
