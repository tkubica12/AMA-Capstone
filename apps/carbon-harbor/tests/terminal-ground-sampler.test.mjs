import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createTerminalGroundSampler } from '../src/terminal-ground-sampler.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const THREE = require('three');

function geometry(points, indices) {
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.BufferAttribute(new Float64Array(points.flat()), 3));
  result.setIndex(indices);
  return result;
}

function close(actual, expected, tolerance = 1e-11) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should equal ${expected}`);
}

function pointInTriangle(mesh, offset, weights) {
  const position = mesh.attributes.position;
  return ['getX', 'getY', 'getZ'].map(method => weights.reduce((sum, weight, i) =>
    sum + weight * position[method](mesh.index.getX(offset + i)), 0));
}

test('API is a callable heightAt using local X/Z, negative elevations and either winding', () => {
  const points = [[-4, -9, -8], [2, 3, -8], [-4, 9, -2]];
  for (const indices of [[0, 1, 2], [2, 1, 0]]) {
    const mesh = geometry(points, indices);
    const heightAt = createTerminalGroundSampler(mesh);
    assert.equal(typeof heightAt, 'function');
    assert.equal(heightAt.name, 'heightAt');
    for (const [x, y, z] of points) assert.equal(heightAt(x, z), y);
    close(heightAt(-2, -6), 1);
    close(heightAt(-4, -5), 0);
    mesh.dispose();
  }
});

test('nonplanar quads follow their actual index diagonal, not bilinear or analytic heights', () => {
  const points = [[0, 0, 0], [2, 0, 0], [0, 0, 2], [2, 8, 2]];
  const first = geometry(points, [0, 1, 3, 0, 3, 2]);
  const second = geometry(points, [0, 1, 2, 1, 3, 2]);
  const a = createTerminalGroundSampler(first), b = createTerminalGroundSampler(second);
  assert.equal(a(1, 1), 4);
  assert.equal(b(1, 1), 0);
  assert.equal(a(1.5, .5), 2);
  assert.equal(b(1.5, .5), 0);
  assert.equal(a(1.5, 1.5), 6);
  assert.equal(b(1.5, 1.5), 4);
  first.dispose(); second.dispose();
});

test('warped X/Z quads interpolate every rendered triangle, including shared edges', () => {
  const mesh = geometry([
    [-2, .1, -3], [.4, 1.7, -3.2], [3, -.5, -2.6],
    [-2.3, 1.2, -.2], [.1, 4, -.7], [2.4, 2, .6],
    [-1.8, -.3, 2], [.7, 1, 2.2], [3.1, 3.8, 2.7],
  ], [0, 3, 1, 3, 4, 1, 1, 4, 2, 4, 5, 2, 3, 6, 4, 6, 7, 4, 4, 7, 5, 7, 8, 5]);
  const heightAt = createTerminalGroundSampler(mesh);
  for (let i = 0; i < mesh.index.count; i += 3) {
    for (const weights of [[.2, .3, .5], [.7, .15, .15], [.5, .5, 0], [0, .25, .75]]) {
      const [x, y, z] = pointInTriangle(mesh, i, weights);
      close(heightAt(x, z), y);
      assert.equal(heightAt(x, z), heightAt(x, z));
    }
  }
  mesh.dispose();
});

test('closed border vertices and edges are covered; outside, concavities and holes throw', () => {
  const points = [];
  for (let z = 0; z <= 3; z++) for (let x = 0; x <= 3; x++) points.push([x, 2 * x - z, z]);
  const indices = [];
  for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++) {
    if ((x === 1 && z === 1) || (x === 2 && z === 2)) continue;
    const a = z * 4 + x;
    indices.push(a, a + 4, a + 1, a + 4, a + 5, a + 1);
  }
  const mesh = geometry(points, indices), heightAt = createTerminalGroundSampler(mesh);
  for (const [x, z] of [[0, 0], [3, 0], [0, 3], [1, 1], [1.5, 1], [2, 1.5], [2, 2]]) {
    close(heightAt(x, z), 2 * x - z);
  }
  for (const [x, z] of [[-1e-12, 1], [3 + 1e-12, 1], [1, -1e-12], [1, 3 + 1e-12],
    [1.5, 1.5], [1 + 1e-10, 1.5], [2.5, 2.5], [2.1, 3], [30, -30]]) {
    assert.throws(() => heightAt(x, z), RangeError, `${x}, ${z} has no rendered triangle`);
  }
  mesh.dispose();
});

test('slanted borders reject uncovered points rather than use nearest vertices or zero', () => {
  const mesh = geometry([[0, 3, 0], [2, 5, 0], [0, 7, 2]], [0, 1, 2]);
  const heightAt = createTerminalGroundSampler(mesh);
  close(heightAt(1, 1), 6);
  assert.throws(() => heightAt(1, 1 + 1e-10), RangeError);
  assert.throws(() => heightAt(1.8, 1.8), RangeError);
  close(heightAt(1, 1 + Number.EPSILON), 6);
  mesh.dispose();
});

test('disconnected surface islands never fill the empty root bounding box between them', () => {
  const mesh = geometry([
    [-5, -2, -1], [-3, 0, -1], [-5, -2, 1],
    [3, 10, -1], [5, 12, -1], [3, 10, 1],
  ], [0, 1, 2, 3, 4, 5]);
  const heightAt = createTerminalGroundSampler(mesh);
  close(heightAt(-4.5, -.5), -1.5);
  close(heightAt(3.5, -.5), 10.5);
  for (const x of [-2, 0, 2]) assert.throws(() => heightAt(x, 0), RangeError);
  mesh.dispose();
});

test('shared-edge results are stable across calls, BVH leaves and mixed winding', () => {
  const mesh = new THREE.PlaneGeometry(12, 2, 24, 2);
  mesh.rotateX(-Math.PI / 2);
  const position = mesh.attributes.position;
  for (let i = 0; i < position.count; i++) position.setY(i, Math.sin(i * .9) * 3);
  for (let i = 0; i < mesh.index.count; i += 6) {
    const a = mesh.index.getX(i);
    mesh.index.setX(i, mesh.index.getX(i + 2)); mesh.index.setX(i + 2, a);
  }
  const heightAt = createTerminalGroundSampler(mesh);
  for (let i = 0; i < mesh.index.count; i += 3) {
    const [x, y, z] = pointInTriangle(mesh, i, [.5, .5, 0]);
    const first = heightAt(x, z);
    close(first, y);
    for (let repeat = 0; repeat < 4; repeat++) assert.equal(heightAt(x, z), first);
  }
  mesh.dispose();
});

test('thin triangles retain their closed edges without subtracting two barycentric weights from one', () => {
  for (const width of [.001, .000001, 1e-9]) {
    const mesh = geometry([[0, 0, 0], [1, 1, 1], [2, 3, 2 + width]], [0, 1, 2]);
    const heightAt = createTerminalGroundSampler(mesh);
    const [x, y, z] = pointInTriangle(mesh, 0, [0, .5, .5]);
    close(heightAt(x, z), y);
    assert.throws(() => heightAt(x, z - width * .1), RangeError);
    mesh.dispose();
  }
});

test('lowest index-buffer triangle wins roundoff-sized shared-edge ambiguity', () => {
  const mesh = geometry([[0, 0, 0], [2, 0, 0], [0, 0, 2], [2, 8, 2]], [0, 1, 2, 1, 3, 2]);
  const first = createTerminalGroundSampler(mesh);
  assert.equal(first(1, 1 + Number.EPSILON * 2), 0);
  mesh.setIndex([1, 3, 2, 0, 1, 2]);
  const reversed = createTerminalGroundSampler(mesh);
  assert.ok(reversed(1, 1 + Number.EPSILON * 2) > 0);
  close(reversed(1, 1 + Number.EPSILON * 2), 0);
  mesh.dispose();
});

test('actual terminal-sized indexed PlaneGeometry remains grounded after Float32 shoreline/height warps', () => {
  const mesh = new THREE.PlaneGeometry(40, 30, 120, 90);
  mesh.rotateX(-Math.PI / 2);
  const position = mesh.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), originalZ = position.getZ(i) - 15.6;
    const shore = -.6 - THREE.MathUtils.smoothstep(Math.abs(x), 3.7, 6) * (.9 + .4 * Math.sin(x * .19));
    const z = originalZ + (shore + .6) * THREE.MathUtils.smoothstep(originalZ, -3.1, -.6);
    const inland = THREE.MathUtils.smoothstep(-z, 4.3, 11);
    const ridge = Math.abs(Math.sin(x * .29) * Math.cos(z * .26)) ** 1.25;
    const rawHeight = .11 + inland * (.24 + ridge * 1.5);
    const lotDistance = Math.max(Math.abs(x + 7.1) - 2.4, Math.abs(z + 6.35) - 1.85);
    const grade = 1 - THREE.MathUtils.smoothstep(lotDistance, .4, 1);
    position.setXYZ(i, x, THREE.MathUtils.lerp(rawHeight, .11, grade), z);
  }
  assert.equal(mesh.index.count / 3, 21600);
  const heightAt = createTerminalGroundSampler(mesh);
  for (let i = 0; i < mesh.index.count; i += 3) {
    const [x, y, z] = pointInTriangle(mesh, i, [.2, .3, .5]);
    close(heightAt(x, z), y, 5e-12);
  }
  for (let i = 0; i < position.count; i += 11) {
    close(heightAt(position.getX(i), position.getZ(i)), position.getY(i), 1e-12);
  }
  mesh.dispose();
});

test('positions use BufferAttribute accessors, including interleaving and normalization', () => {
  const interleaved = new THREE.BufferGeometry();
  interleaved.setAttribute('position', new THREE.InterleavedBufferAttribute(
    new THREE.InterleavedBuffer(new Float32Array([99, 0, 2, 0, 88, 2, 4, 0, 77, 0, 6, 2]), 4), 3, 1));
  interleaved.setIndex([0, 1, 2]);
  close(createTerminalGroundSampler(interleaved)(.5, .5), 3.5);
  const normalized = new THREE.BufferGeometry();
  normalized.setAttribute('position', new THREE.BufferAttribute(new Int16Array([
    0, 0, 0, 32767, 32767, 0, 0, 0, 32767,
  ]), 3, true));
  normalized.setIndex([0, 1, 2]);
  close(createTerminalGroundSampler(normalized)(.25, .25), .25);
  interleaved.dispose(); normalized.dispose();
});

test('drawRange limits the sampled rendered triangles and respects index offsets', () => {
  const mesh = geometry([[0, 0, 0], [2, 2, 0], [0, 0, 2], [2, 4, 2]], [0, 1, 2, 1, 3, 2]);
  mesh.setDrawRange(3, Infinity);
  const heightAt = createTerminalGroundSampler(mesh);
  close(heightAt(1.5, 1.5), 2.5);
  assert.throws(() => heightAt(.25, .25), RangeError);
  close(heightAt(1, 1), 1);
  for (const [start, count] of [[-3, 3], [1, 3], [6, 3], [0, 0], [0, 4], [0, NaN], [NaN, 3], [0, -3]]) {
    mesh.setDrawRange(start, count);
    assert.throws(() => createTerminalGroundSampler(mesh), /drawRange/);
  }
  mesh.dispose();
});

test('invalid structures, counts, positions and queries are rejected explicitly', () => {
  for (const invalid of [null, undefined, {}, [], { attributes: {} }]) {
    assert.throws(() => createTerminalGroundSampler(invalid), TypeError);
  }
  const mesh = geometry([[0, 0, 0], [2, 2, 0], [0, 0, 2]], [0, 1, 2]);
  const noIndex = mesh.clone().toNonIndexed();
  assert.throws(() => createTerminalGroundSampler(noIndex), /index/);
  const position = mesh.attributes.position;
  for (const count of [0, 2, 3.5, Infinity, NaN]) {
    assert.throws(() => createTerminalGroundSampler({
      attributes: { position: { itemSize: 3, count, getX() {}, getY() {}, getZ() {} } }, index: mesh.index,
    }), /position.count/);
  }
  for (const count of [0, 2, 4, Infinity, NaN]) {
    assert.throws(() => createTerminalGroundSampler({
      attributes: { position }, index: { itemSize: 1, count, getX() {} },
    }), /index.count/);
  }
  for (const attribute of [
    { ...position, itemSize: 2 }, { ...position, itemSize: 4 },
    { itemSize: 3, count: 3, getX() {}, getY() {} },
  ]) {
    assert.throws(() => createTerminalGroundSampler({
      attributes: { position: attribute }, index: mesh.index,
    }), TypeError);
  }
  for (const [component, setter] of [['X', 'setX'], ['Y', 'setY'], ['Z', 'setZ']]) {
    const original = position[`get${component}`](0);
    for (const invalid of [NaN, Infinity, -Infinity]) {
      position[setter](0, invalid);
      assert.throws(() => createTerminalGroundSampler(mesh), /finite/);
    }
    position[setter](0, original);
  }
  const heightAt = createTerminalGroundSampler(mesh);
  for (const invalid of [NaN, Infinity, -Infinity, undefined, null, '0', {}, 1n]) {
    assert.throws(() => heightAt(invalid, 0), RangeError);
    assert.throws(() => heightAt(0, invalid), RangeError);
  }
  assert.throws(() => heightAt(), RangeError);
  noIndex.dispose(); mesh.dispose();
});

test('unused positions and inactive index entries are still validated without mutating invalid input', () => {
  const mesh = geometry([[0, 0, 0], [2, 2, 0], [0, 0, 2], [NaN, 0, 0]], [0, 1, 2]);
  const before = mesh.attributes.position.array.slice();
  assert.throws(() => createTerminalGroundSampler(mesh), /Position 3 must be finite/);
  assert.deepEqual(mesh.attributes.position.array, before);
  mesh.attributes.position.setX(3, 10);
  mesh.setIndex([0, 1, 2, 0, 1, 9]); mesh.setDrawRange(0, 3);
  const indices = mesh.index.array.slice();
  assert.throws(() => createTerminalGroundSampler(mesh), /invalid vertex index/);
  assert.deepEqual(mesh.index.array, indices);
  mesh.dispose();
});

test('invalid indices and every degenerate or vertical X/Z triangle fail before sampling', () => {
  const mesh = geometry([[0, 0, 0], [2, 2, 0], [0, 0, 2]], [0, 1, 2]);
  for (const value of [-1, 3, .5, NaN, Infinity, '1']) {
    const index = { itemSize: 1, count: 3, getX(i) { return i === 1 ? value : i; } };
    assert.throws(() => createTerminalGroundSampler({ attributes: mesh.attributes, index }), /invalid vertex index/);
  }
  mesh.index.normalized = true;
  assert.throws(() => createTerminalGroundSampler(mesh), /non-normalized/);
  mesh.dispose();
  for (const points of [
    [[0, 0, 0], [0, 0, 0], [1, 1, 1]],
    [[0, 0, 0], [1, 0, 1], [2, 0, 2]],
    [[0, 0, 0], [0, 2, 0], [0, 0, 2]],
    [[0, 0, 0], [1, 0, 1], [2, 0, 2 + Number.EPSILON * 2]],
    [[0, 0, 0], [1e308, 0, 0], [0, 0, 1e308]],
    [[0, 0, 0], [1e-200, 0, 0], [0, 0, 1e-200]],
  ]) {
    const invalid = geometry(points, [0, 1, 2]);
    assert.throws(() => createTerminalGroundSampler(invalid), /XZ projection/);
    invalid.dispose();
  }
  const inactive = geometry([[0, 0, 0], [2, 2, 0], [0, 0, 2]], [0, 1, 2, 0, 0, 1]);
  inactive.setDrawRange(0, 3);
  assert.throws(() => createTerminalGroundSampler(inactive), /XZ projection/);
  inactive.dispose();
});

test('folds, layered faces and mismatched touching heights are not valid heightfields', () => {
  const invalids = [
    geometry([[0, 0, 0], [2, 0, 0], [0, 0, 2]], [0, 1, 2, 2, 1, 0]),
    geometry([[0, 0, 0], [2, 0, 0], [0, 0, 2], [.5, 1, .5]], [0, 1, 2, 0, 1, 3]),
    geometry([[0, 0, 0], [2, 0, 0], [0, 0, 2], [0, 1, 0], [2, 1, 0], [0, 1, 2]], [0, 1, 2, 3, 4, 5]),
    geometry([[0, 0, 0], [2, 0, 0], [0, 0, 2], [2, 1, 0], [2, 1, 2], [0, 1, 2]], [0, 1, 2, 3, 4, 5]),
  ];
  for (const mesh of invalids) {
    assert.throws(() => createTerminalGroundSampler(mesh), /heightfield|shared boundary/);
    mesh.dispose();
  }
  const tJunction = geometry([[0, 0, 0], [2, 2, 0], [0, 0, 2], [1, 1, 1], [2, 2, 2]], [0, 1, 2, 1, 4, 3]);
  close(createTerminalGroundSampler(tJunction)(1.5, 1.5), 1.5);
  tJunction.dispose();
});

test('construction and sampling never mutate geometry, and the sampler owns a stable snapshot', () => {
  const mesh = geometry([[0, 0, 0], [2, 2, 0], [0, 0, 2]], [0, 1, 2]);
  mesh.addGroup(0, 3, 0);
  const before = mesh.toJSON(), position = mesh.attributes.position, index = mesh.index;
  const versions = [position.version, index.version];
  const heightAt = createTerminalGroundSampler(mesh);
  close(heightAt(.5, .5), .5);
  assert.deepEqual(mesh.toJSON(), before);
  assert.deepEqual([position.version, index.version], versions);
  assert.equal(mesh.boundingBox, null);
  assert.equal(mesh.boundingSphere, null);
  position.setXYZ(0, -200, 500, -200); index.setX(0, 2); mesh.setDrawRange(0, 0);
  position.getX = position.getY = position.getZ = index.getX = () => { throw new Error('unexpected geometry read'); };
  close(heightAt(.5, .5), .5);
  mesh.dispose();
  close(heightAt(.5, .5), .5);
});

test('uniformly scaled and translated triangles preserve barycentric heights', () => {
  for (const scale of [1e-8, .01, 1, 1e8]) {
    const offset = 123 * scale;
    const mesh = geometry([
      [offset, -3, -offset], [offset + 2 * scale, 1, -offset], [offset, 5, -offset + 2 * scale],
    ], [0, 1, 2]);
    close(createTerminalGroundSampler(mesh)(offset + .5 * scale, -offset + .5 * scale), 0, 1e-10);
    mesh.dispose();
  }
});
