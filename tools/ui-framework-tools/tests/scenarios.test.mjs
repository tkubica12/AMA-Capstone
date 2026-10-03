import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeScenarios } from '../src/scenarios.mjs';

const paths = () => [
  { id: 'pointer-picking', kind: 'picking', entityIds: ['entity-a', 'entity-b', 'entity-c'] },
  { id: 'alternate-path', kind: 'held-out', steps: [{ action: 'orbit', dx: 90, dy: 20 }, { action: 'pick', entityId: 'entity-c' }] },
];

test('scenario normalization preserves canonical views and explicit interaction paths', () => {
  const view = { id: 'overview', camera: { position: [20, 20, 20], target: [0, 0, 0] }, time: 0 };
  const input = [view, ...paths()], before = structuredClone(input);
  const result = normalizeScenarios(input);
  assert.deepEqual(result.frames, [view]);
  assert.deepEqual(result.pickEntityIds, ['entity-a', 'entity-b', 'entity-c']);
  assert.equal(result.heldOut[0].steps.length, 2);
  assert.deepEqual(normalizeScenarios(result), result);
  assert.deepEqual(input, before);
});

test('camera-only or executable-command scenarios cannot fabricate interaction evidence', () => {
  assert.throws(() => normalizeScenarios([{ id: 'overview', camera: {} }]), /camera-only/);
  const input = paths();
  input[1].steps.push({ action: 'shell', command: 'untrusted' });
  assert.throws(() => normalizeScenarios(input), /fixed declarative/);
});
