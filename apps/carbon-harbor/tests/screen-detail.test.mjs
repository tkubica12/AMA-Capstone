import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { screenDetailTier, projectedBoundsPixels } from '../src/screen-detail.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
test('detail selection uses device pixels and a bounded hysteresis band', () => {
  assert.equal(screenDetailTier(255.999), 'coarse');
  assert.equal(screenDetailTier(256), 'detail');
  assert.equal(screenDetailTier(192, 'detail'), 'detail');
  assert.equal(screenDetailTier(191.999, 'detail'), 'coarse');
  assert.equal(screenDetailTier(220, 'coarse'), 'coarse');
  assert.equal(screenDetailTier(220, 'detail'), 'detail');
  assert.equal(screenDetailTier(0, 'detail'), 'coarse');
  for (const size of [NaN, Infinity, -1]) assert.throws(() => screenDetailTier(size), /finite/);
  assert.throws(() => screenDetailTier(100, 'unknown'), /Unknown/);
});
test('bounds projection responds to zoom and actual buffer resolution, not just distance', () => {
  const camera = new THREE.PerspectiveCamera(90, 1, 1, 100);
  camera.position.z = 10; camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const bounds = new THREE.Box3(new THREE.Vector3(-1, -1, 0), new THREE.Vector3(1, 1, 0));
  const pixels = projectedBoundsPixels(THREE, bounds, camera, 1000, 1000);
  assert.ok(Math.abs(pixels - 100) < 1e-10);
  assert.equal(projectedBoundsPixels(THREE, bounds, camera, 2000, 2000), pixels * 2);
  camera.zoom = 2; camera.updateProjectionMatrix();
  assert.equal(projectedBoundsPixels(THREE, bounds, camera, 1000, 1000), pixels * 2);
});
test('offscreen, far and behind-camera boxes leave the detailed tier safely', () => {
  const camera = new THREE.PerspectiveCamera(60, 1, 1, 100); camera.updateMatrixWorld();
  const box = (a, b) => new THREE.Box3(new THREE.Vector3(...a), new THREE.Vector3(...b));
  for (const bounds of [
    box([100, 0, -10], [101, 1, -9]), box([-1, -1, 1], [1, 1, 2]),
    box([-1, -1, -101], [1, 1, -100]), box([-1, -1, -2], [1, 1, 0]),
  ]) assert.equal(projectedBoundsPixels(THREE, bounds, camera, 1000, 1000), 0);
  assert.throws(() => projectedBoundsPixels(THREE, new THREE.Box3(), camera, 1000, 1000), /bounds/);
  assert.throws(() => projectedBoundsPixels(THREE, box([0, 0, -5], [1, 1, -4]), camera, 0, 1000), /dimensions/);
});
