import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createElevationSampler, createGeneralizedElevationSampler, createReliefNormalData, elevationHeight } from '../src/elevation.mjs';
import grid from '../src/elevation-grid.json' with { type: 'json' };
import metadata from '../data/elevation-source.json' with { type: 'json' };
import regionalGrid from '../src/elevation-regional-grid.json' with { type: 'json' };
import regionalMetadata from '../data/elevation-regional-source.json' with { type: 'json' };
import { relief } from '../src/motion.mjs';

const smallGrid = () => ({
  schemaVersion: 1, bounds: [10, 20, 11, 21], width: 2, height: 2,
  stepDegrees: 1, rowOrder: 'south-to-north', units: 'metres', values: [0, 100, 200, 300],
});
test('measured normal raster preserves world orientation, owned bytes and real elevation derivatives', () => {
  const grid = smallGrid(), before = structuredClone(grid), result = createReliefNormalData(grid);
  assert.deepEqual(grid, before);
  assert.deepEqual(result.bounds, grid.bounds);
  assert.equal(result.width, 2); assert.equal(result.height, 2);
  assert.equal(result.data.byteLength, 16);
  const decoded = Array.from(result.data.slice(0, 3), value => value / 255 * 2 - 1);
  const dx = (elevationHeight(100) - elevationHeight(0)) / 2;
  const dz = (elevationHeight(200) - elevationHeight(0)) / 2;
  const length = Math.hypot(dx, 1, dz);
  [-dx / length, 1 / length, dz / length].forEach((value, axis) =>
    assert.ok(Math.abs(decoded[axis] - value) <= 1 / 255));
  assert.ok(decoded[0] < 0 && decoded[1] > 0 && decoded[2] > 0);
  assert.equal(result.data[3], 255);
  grid.values.fill(9000); grid.bounds[0] = 999;
  assert.deepEqual(result, createReliefNormalData(before));
  const flat = createReliefNormalData({ ...smallGrid(), values: [50, 50, 50, 50] });
  for (let index = 0; index < flat.data.length; index += 4)
    assert.deepEqual([...flat.data.slice(index, index + 4)], [128, 255, 128, 255]);
  assert.throws(() => createReliefNormalData({ ...smallGrid(), values: [NaN, 0, 0, 0] }), /grid/);
  assert.throws(() => elevationHeight(Infinity), /finite/);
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
  const base = createElevationSampler(grid), detail = createGeneralizedElevationSampler(regionalGrid);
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

test('scale-space relief preserves constant terrain, owns samples and cannot invent extrema', () => {
  const input = { ...smallGrid(), values: [125, 125, 125, 125] };
  const sample = createGeneralizedElevationSampler(input);
  input.values.fill(9000);
  for (let lon = 10; lon <= 11; lon += .025) for (let lat = 20; lat <= 21; lat += .025) {
    assert.ok(Math.abs(sample(lon, lat) - 125) < 1e-10);
  }
  const monotone = createGeneralizedElevationSampler(smallGrid());
  for (let lon = 10; lon <= 11; lon += .025) {
    let previous = -Infinity;
    for (let lat = 20; lat <= 21; lat += .025) {
      const value = monotone(lon, lat);
      assert.ok(value >= 0 && value <= 300 && value >= previous);
      previous = value;
    }
  }
  for (const point of [[9, 20], [10, NaN], [Infinity, 21]]) {
    assert.throws(() => sample(...point), /outside retained elevation coverage/);
  }
});

test('retained ridges survive while grid-cell seams and isolated sample spikes are suppressed', () => {
  const width = 21, height = 21;
  const ridge = { ...smallGrid(), width, height, bounds: [0, 0, 2, 2], stepDegrees: .1,
    values: Array.from({ length: width * height }, (_, index) => {
      const x = index % width, y = Math.floor(index / width);
      return 100 + 1000 * Math.exp(-(((x - 10) / 3) ** 2)) + (x === 5 && y === 5 ? 700 : 0);
    }) };
  const original = createElevationSampler(ridge), sample = createGeneralizedElevationSampler(ridge);
  assert.ok(sample(.5, .5) < original(.5, .5) * .6);
  for (const y of [.3, .7, 1, 1.3, 1.7]) {
    assert.ok(sample(1, y) > 900, 'A connected measured ridge remains a connected ridge.');
    assert.ok(sample(.3, y) < 160, 'No invented foothills outside the source range.');
  }
  const epsilon = 1e-5;
  for (const x of [.7, .8, 1, 1.1, 1.2]) {
    const left = (sample(x, 1) - sample(x - epsilon, 1)) / epsilon;
    const right = (sample(x + epsilon, 1) - sample(x, 1)) / epsilon;
    assert.ok(Math.abs(left - right) < 1, 'Hermite tangents agree across retained grid cells.');
  }
});

test('regional generalization retains geographic mountain, valley and plain hierarchy', () => {
  const sample = createGeneralizedElevationSampler(regionalGrid);
  const comparisons = [
    ['Alps / Po valley', [8, 46.5], [9, 45]],
    ['Pyrenees / Ebro basin', [1, 42.7], [0, 41.6]],
    ['High Atlas / Atlantic plain', [-7.5, 31.1], [-8.6, 33.2]],
    ['Taurus / coastal plain', [33, 37], [35.2, 36.8]],
  ];
  for (const [name, ridge, valley] of comparisons) {
    assert.ok(sample(...ridge) > sample(...valley) + 400, name);
  }
  assert.ok(sample(30.7, 46.5) < 150, 'Odesa remains low terrain, not a filled mountain backdrop.');
  assert.ok(sample(31.3, 30.2) < 150, 'The Nile delta remains low terrain.');
});

test('branching valley floors and the intervening ridge survive scale-space reconstruction', () => {
  const branches = [[[1, 0], [1, 1]], [[1, 1], [.45, 2]], [[1, 1], [1.55, 2]]];
  const distance = (x, y, [[ax, ay], [bx, by]]) => {
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy);
  };
  const width = 41, height = 41, stepDegrees = .05;
  const input = { ...smallGrid(), width, height, bounds: [0, 0, 2, 2], stepDegrees,
    values: Array.from({ length: width * height }, (_, index) => {
      const x = index % width * stepDegrees, y = Math.floor(index / width) * stepDegrees;
      const nearest = Math.min(...branches.map(branch => distance(x, y, branch)));
      return 1300 - 600 * Math.exp(-((nearest / .085) ** 2));
    }) };
  const sample = createGeneralizedElevationSampler(input);
  for (const [[ax, ay], [bx, by]] of branches) {
    for (let t = .1; t <= .9; t += .1) {
      const valley = sample(ax + t * (bx - ax), ay + t * (by - ay));
      assert.ok(valley >= 700 - 1e-9 && valley <= 870,
        'A tributary retains at least 430m of the measured 600m incision, without new depth.');
    }
  }
  assert.ok(sample(1, 1.7) > 1260, 'The actual dividing ridge is not smeared into its two valleys.');
  assert.ok(sample(.2, 1) > 1299, 'Unrelated ground is not decorated with new terrain.');
});
