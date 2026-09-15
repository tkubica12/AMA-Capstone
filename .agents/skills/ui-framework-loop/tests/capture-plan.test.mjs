import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scenarioCapturePlan } from '../scripts/capture-plan.mjs';

const baseline = { width: 1920, height: 1080 };
const overview = { id: 'overview', camera: { position: [26, 24, 30], target: [0, 0, 0] }, time: 0, viewport: [1920, 1080], captureViewport: [3840, 2160] };
test('canonical CSS viewport and actual capture resolution remain distinct immutable requirements', () => {
  const before = JSON.stringify(overview);
  const frames = scenarioCapturePlan([overview, { ...overview, id: 'detail', viewport: [1280, 720], captureViewport: undefined }], baseline);
  assert.deepEqual(frames[0].viewport, baseline);
  assert.deepEqual(frames[0].captureViewport, { width: 3840, height: 2160 });
  assert.deepEqual(frames[0].camera, { ...overview.camera, zoom: 1 });
  assert.deepEqual(frames[1].captureViewport, { width: 1280, height: 720 });
  assert.equal(JSON.stringify(overview), before);
});
test('unsupported per-scenario output shapes fail explicitly rather than fall back to 1080p', () => {
  for (const captureViewport of [[3840, 1080], [100000, 100000], [-1, 2160], [960, 540]]) {
    assert.throws(() => scenarioCapturePlan([{ ...overview, captureViewport }], baseline), { code: 'CAPTURE_SCENARIO_CONFLICT' });
  }
  assert.throws(() => scenarioCapturePlan([overview, overview], baseline), /unique/);
});
