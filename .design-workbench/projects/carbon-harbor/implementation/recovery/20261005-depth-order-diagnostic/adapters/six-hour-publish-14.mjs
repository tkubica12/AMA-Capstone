import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = path.dirname(fileURLToPath(import.meta.url));
const recovery = 'D:\\AMA-Capstone\\.design-workbench\\projects\\carbon-harbor\\implementation\\recovery';
const destination = path.join(recovery, '20261005-depth-order-diagnostic');
const readJson = async file => JSON.parse(await readFile(path.join(scratch, file)));
const preview = await readJson('six-hour-14-preview-check\\preview-check.json');
const captures = await readJson('six-hour-14-captures\\captures.json');
const pixels = await readJson('six-hour-14-pixel-comparison.json');
const gpu = await readJson('six-hour-gpu-timer-poc-01\\report.json');
const unit = await readFile(path.join(scratch, 'six-hour-14-unit.log'), 'utf8');
assert.equal(preview.status, 'PASS'); assert.equal(captures.status, 'CAPTURED');
assert.equal(captures.frames.length, 56); assert.equal(pixels.status, 'FAIL');
assert.equal(pixels.frames.length, 56);
const differences = pixels.frames.filter(frame => !frame.decodedRgbIdentical);
assert.equal(differences.length, 3);
assert.match(unit, /(?:# |\u2139 )pass 28\b/); assert.match(unit, /(?:# |\u2139 )fail 0\b/);
assert.equal(gpu.status, 'MEASURED'); assert.ok(gpu.trials.every(trial => trial.results.invalidated === 0));
assert.deepEqual(preview.files, captures.artifactFiles);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const oldFiles = await readJson('six-hour-13-preview-check\\artifact-files.json');
const changed = preview.files.filter(file => file.sha256 !== oldFiles.find(old => old.path === file.path)?.sha256).map(file => file.path);
assert.deepEqual(changed.sort(), ['build.json', 'world.mjs']);
await mkdir(destination, { recursive: false });
for (const [from, to] of [
  ['six-hour-14-depth-order', 'candidate'], ['six-hour-14-preview-check', 'evidence'],
  ['six-hour-14-smoke', 'smoke'], ['six-hour-14-captures', 'captures'],
  ['six-hour-depth-order-poc-01', 'experiments\\01-invalid-timing'],
  ['six-hour-depth-order-poc-02', 'experiments\\02-shoreline-regression'],
  ['six-hour-depth-order-poc-03', 'experiments\\03-strict-depth'],
  ['six-hour-depth-order-pixels', 'experiments\\02-pixel-localization'],
  ['six-hour-gpu-timer-poc-01', 'experiments\\04-gpu-queries'],
]) await cp(path.join(scratch, from), path.join(destination, to), { recursive: true, errorOnExist: true, force: false });
await mkdir(path.join(destination, 'adapters'));
for (const file of ['six-hour-depth-order-poc.mjs', 'six-hour-depth-order-diff.py',
  'six-hour-gpu-timer-poc.mjs', 'six-hour-depth-order-all-frames.py', 'six-hour-publish-14.mjs']) {
  await cp(path.join(scratch, file), path.join(destination, 'adapters', file), { errorOnExist: true, force: false });
}
for (const file of ['six-hour-14-pixel-comparison.json', 'six-hour-14-unit.log']) {
  await cp(path.join(scratch, file), path.join(destination, 'evidence', file), { errorOnExist: true, force: false });
}
for (const file of preview.files) assert.equal(hash(await readFile(path.join(destination, 'candidate', file.path))), file.sha256);
for (const frame of captures.frames) assert.equal(hash(await readFile(path.join(destination, 'captures', frame.file))), frame.sha256);
const observations = gpu.trials.map(({ variant, summary }) => ({ variant, atlas: summary.atlas, inset: summary.inset }));
const status = {
  scope: 'Rejected supplemental diagnostic candidate; production remains checkpoint13', savedAt: new Date().toISOString(),
  accepted: false, sourceBuild: 'six-hour-14-depth-order', originalCanonicalStatus: 'CAPPED / ELAPSED_LIMIT',
  changes: ['Opaque terrain before water; strict atlas-water depth comparison preserves equal-depth shorelines',
    'No geometry, material-lighting, resolution, camera, inset-rendering or route-depth changes'],
  evidence: { unitTestsPassed: 28, totalFrames: 56, frozenFrames: 27, smokeViews: 20,
    all56DecodedRgbFramesIdenticalToCheckpoint13: false, identicalFrames: 53, differences, changedDeployableFiles: changed,
    preview: preview.checks, gpuObservations: observations,
    performance: preview.performance.map(({ scenario, rendererDpr, p95, max }) => ({ scenario, rendererDpr, p95, max })) },
  retainedDiagnostics: [
    'First timing trial invalid: deterministic capture froze miniature animation before measurement. The adapter was repaired; production animation was not broken.',
    'Terrain-first with default inclusive water depth changed coastline pixels. Original captures and red pixel overlays retained.',
    'Strict water depth restored exact RGB pixels in three initial native-DPR2 comparison views; ordinary ABBA frame intervals showed no clear improvement.',
    'Separate ABBA GPU queries measured approximately28.5ms control versus22.4ms candidate per atlas render, with120 samples per trial and no disjoint queries. Inset queries are per tile, not per complete frame.',
    'Integrated56-frame comparison has53 exact RGB matches and3 differences. One difference is a single pixel; others include inset or scene areas. Cause is unresolved, not assumed to be harmless or caused by draw order.',
    'Production changes were reverted before the deadline. Candidate source, measurements, images and all failed attempts remain retained without becoming the latest gallery snapshot.',
  ],
  limitations: ['GPU query instrumentation is not an ordinary pacing or human-comfort measurement',
    'No claim of improved end-to-end frame pacing; shared-host observations vary',
    'All checkpoint13 craft limitations remain: weak foothill hierarchy, repetitive knobs, dark cavities, Story framing and vessel shading',
    'No canonical PASS, new visual score or human hands-on acceptance'],
};
await writeFile(path.join(destination, 'status.json'), JSON.stringify(status, null, 2) + '\n', { flag: 'wx' });
const inventory = [];
for (const entry of await readdir(destination, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
  const file = path.join(entry.parentPath, entry.name);
  inventory.push({ path: path.relative(destination, file), sha256: hash(await readFile(file)) });
}
await writeFile(path.join(destination, 'package-files.json'), JSON.stringify(inventory, null, 2) + '\n', { flag: 'wx' });
const progressPath = path.join(recovery, '20261005-six-hour', 'progress.json');
const progress = JSON.parse(await readFile(progressPath));
progress.updatedAt = new Date().toISOString();
progress.experiments.push({ id: '21-depth-order', status: 'NOT_ADOPTED_DIAGNOSTIC_RETAINED',
  build: 'six-hour-14-depth-order', decision: 'Do not adopt before resolving3 differences in the integrated56-frame comparison',
  invalidFirstTimingAttemptRetained: true, rejectedShorelineRegressionRetained: true,
  unitTestsPassed: 28, smokeViewsPassed: 20, frozenAndNativeFrames: 56,
  ordinaryFramePacingImprovementEstablished: false });
progress.retainedDiagnostics.push({ path: '20261005-depth-order-diagnostic', candidate: 'six-hour-14-depth-order',
  status: 'NOT_ADOPTED', identicalFrames: 53, unresolvedFrames: 3, gpuCostReduced: true,
  ordinaryFramePacingImprovementEstablished: false });
progress.status = 'STOPPED_AT_USER_DEADLINE';
progress.stoppedAt = new Date().toISOString();
progress.stopReason = 'No further implementation or diagnostic iteration; final evidence retention and handoff only';
await writeFile(progressPath, JSON.stringify(progress, null, 2) + '\n');
console.log(destination);
