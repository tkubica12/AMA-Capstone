import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { classifyGraphics, intervalSummary, summarizeObservation } from '../scripts/graphics-metrics.mjs';
import { verifyObservationArtifact } from '../scripts/artifact-identity.mjs';
import { getArtifactIdentity, projectPath } from '../../../.agents/skills/ui-framework-loop/scripts/run.mjs';
const toolsRoot = fileURLToPath(new URL('../', import.meta.url));

test('default graphics reports software fallback/unknown honestly', () => {
  for (const renderer of ['ANGLE (Google, SwiftShader Device)', 'llvmpipe', 'Mesa lavapipe', 'ANGLE (Intel, WARP)', 'Microsoft Basic Render Driver']) {
    assert.equal(classifyGraphics({ unmaskedVendor: 'Google Inc.', unmaskedRenderer: renderer }).classification, 'SOFTWARE_FALLBACK');
  }
  assert.equal(classifyGraphics({ unmaskedVendor: 'Google Inc. (Intel)', unmaskedRenderer: 'ANGLE (Intel, Intel Iris Xe, Direct3D11)' }).classification, 'HARDWARE_REPORTED');
  assert.equal(classifyGraphics({ unmaskedVendor: 'NVIDIA', unmaskedRenderer: 'NVIDIA GeForce RTX 4060' }).classification, 'HARDWARE_REPORTED');
  assert.equal(classifyGraphics({ renderer: 'WebKit WebGL', vendor: 'WebKit' }).classification, 'UNKNOWN');
  assert.equal(classifyGraphics({ unmaskedVendor: 'unknown', unmaskedRenderer: 'unrecognized' }).classification, 'UNKNOWN');
});

test('pacing retains long stalls, uses nearest-rank p95, and rejects missing/invalid samples', () => {
  assert.deepEqual(intervalSummary([10, 20, 30, 940]), { count: 4, totalMs: 1000, meanMs: 250, p95Ms: 940, maxMs: 940, minMs: 10 });
  assert.equal(intervalSummary(Array.from({ length: 100 }, (_, index) => index + 1)).p95Ms, 95);
  for (const samples of [[], [NaN], [-1], [Infinity]]) assert.throws(() => intervalSummary(samples));
});

function raw() {
  return {
    startedAtMs: 100, endedAtMs: 1100, rafTimestampsMs: [110, 130, 150, 1080],
    before: { frameCount: 20, time: 0, render: { labelLayoutPasses: 4, boundsProjectionPasses: 4, animationFrameCount: 10 }, markers: [{ id: 'one', x: 100, y: 100, world: [0, 0, 0], visible: true }] },
    after: { frameCount: 23, time: .2, render: { labelLayoutPasses: 4, boundsProjectionPasses: 4, animationFrameCount: 13 }, markers: [{ id: 'one', x: 110, y: 100, world: [1, 0, 0], visible: true }] },
    applicationSamples: [{ atMs: 130, intervalMs: 20, renderMs: 2 }, { atMs: 1080, intervalMs: 930, renderMs: 8 }],
  };
}

test('actual rendering and simulation movement are distinguished from RAF and video rates', () => {
  const summary = summarizeObservation(raw());
  assert.equal(summary.applicationFps, 3);
  assert.equal(summary.raf.maxMs, 930);
  assert.equal(summary.applicationHistoryTruncated, true);
  assert.equal(summary.simulationElapsedMs, 200);
  assert.equal(summary.labelLayoutDelta, 0);
  const extraStaticRender = raw(); extraStaticRender.after.render.animationFrameCount = 12;
  assert.equal(summarizeObservation(extraStaticRender).nonAnimationRenders, 1);
  assert.equal(summarizeObservation(extraStaticRender).applicationHistoryTruncated, false, 'A non-animation render is not truncated timing history');
  const noRendering = raw(); noRendering.after.frameCount = noRendering.before.frameCount;
  assert.throws(() => summarizeObservation(noRendering), /without actual application rendering/);
  const noMotion = raw(); noMotion.after.markers = noMotion.before.markers;
  assert.throws(() => summarizeObservation(noMotion), /No visible marker movement/);
  const noSamples = raw(); noSamples.applicationSamples = [];
  assert.throws(() => summarizeObservation(noSamples), /instrumentation/);
});

test('supplementary observer rejects stale artifact identity before browser launch', t => {
  const options = { workspaceRoot: path.join(toolsRoot, 'output', 'identity-test', randomUUID()), projectId: 'identity-test' };
  t.after(() => fs.rmSync(options.workspaceRoot, { recursive: true, force: true }));
  const artifact = path.join(projectPath(options.workspaceRoot, options.projectId), 'implementation', 'artifact');
  fs.mkdirSync(artifact, { recursive: true });
  const file = path.join(artifact, 'index.html');
  try {
    fs.writeFileSync(file, 'original test artifact');
    const binding = { artifactHash: getArtifactIdentity(options).artifactHash };
    assert.equal(verifyObservationArtifact(options, binding).artifactHash, binding.artifactHash);
    fs.writeFileSync(file, 'changed test artifact');
    assert.throws(() => verifyObservationArtifact(options, binding), /no longer matches/);
  } finally { fs.unlinkSync(file); }
});
