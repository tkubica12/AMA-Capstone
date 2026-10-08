import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { portPreviewEnvelope } from '../src/preview-envelope.mjs';
import { portSpatialProfile } from '../src/port-profiles.mjs';
const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const THREE = require('three');
const width = 1.7999999523162842, front = 2.3575211840868;
const fixtures = [
  ['port-sines', -2.0100000463426113, 2.0829999813064934, -2, 2.0829999813064934],
  ['port-barcelona', -2.0100000463426113, 1.7725000477582216, -2, 1.7724999639391898],
  ['port-tangier', -1.135000005364418, 1.7725000477582216, -1.135000005364418, 1.7724999639391898],
  ['port-odesa', -1.1300000071525573, 2.0829999813064934, -1.1299999952316284, 2.0829999813064934],
  ['port-ain-sokhna', -.925000011920929, 2.0829999813064934, -.925000011920929, 2.0829999813064934],
];
const bounds = (rear, top) => new THREE.Box3(new THREE.Vector3(-width, -.18, rear), new THREE.Vector3(width, top, front));

test('all measured pre-expansion and expanded ports produce exactly the retained camera inputs', () => {
  for (const [id, rear, top, newRear, newTop] of fixtures) {
    const expected = bounds(rear, top), actual = bounds(newRear, newTop), untouched = actual.clone();
    const retained = portPreviewEnvelope(THREE, id, actual);
    assert.deepEqual(retained, expected);
    assert.deepEqual(retained.getBoundingSphere(new THREE.Sphere()), expected.getBoundingSphere(new THREE.Sphere()));
    assert.deepEqual(actual, untouched);
    assert.deepEqual(portPreviewEnvelope(THREE, id, expected), expected);
  }
});
test('small construction error is contained but geometry outside the declared safety bound is rejected on all axes', () => {
  const base = bounds(fixtures[2][1], fixtures[2][2]);
  for (let axis = 0; axis < 3; axis++) for (const side of ['min', 'max']) {
    const sign = side === 'min' ? -1 : 1, small = base.clone(), outside = base.clone();
    small[side].setComponent(axis, small[side].getComponent(axis) + sign * 5e-7);
    assert.deepEqual(portPreviewEnvelope(THREE, 'port-tangier', small), base);
    outside[side].setComponent(axis, outside[side].getComponent(axis) + sign * 2e-6);
    assert.throws(() => portPreviewEnvelope(THREE, 'port-tangier', outside), /exceeds/);
  }
});
test('returned bounds are independent and invalid IDs/bounds fail explicitly', () => {
  const base = bounds(fixtures[2][1], fixtures[2][2]);
  const first = portPreviewEnvelope(THREE, 'port-tangier', base);
  first.max.y = 100;
  assert.deepEqual(portPreviewEnvelope(THREE, 'port-tangier', base), base);
  for (const id of ['unknown', 'toString', '__proto__']) assert.throws(() => portPreviewEnvelope(THREE, id, base), /Unknown/);
  for (const invalid of [null, new THREE.Box3(), bounds(-1, NaN), bounds(-1, -.18)])
    assert.throws(() => portPreviewEnvelope(THREE, 'port-tangier', invalid), /finite/);
});
test('compact port scales fit the same retained envelopes instead of normalizing every site to the same apparent size', () => {
  for (const [id, rear, top] of fixtures) {
    const envelope = bounds(rear, top), scale = portSpatialProfile(id).localScale;
    const scaled = envelope.clone().applyMatrix4(new THREE.Matrix4().makeScale(scale, scale, scale));
    // Model origin Y .055 stays fixed; only local geometry scales. The existing
    // quay builder retains its submerged bottom independently of this transform.
    scaled.translate(new THREE.Vector3(0, .055 * (1 - scale), 0));
    scaled.min.y = -.18;
    assert.deepEqual(portPreviewEnvelope(THREE, id, scaled), envelope);
    close(scaled.max.x - scaled.min.x, (envelope.max.x - envelope.min.x) * scale);
  }
});
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12);
