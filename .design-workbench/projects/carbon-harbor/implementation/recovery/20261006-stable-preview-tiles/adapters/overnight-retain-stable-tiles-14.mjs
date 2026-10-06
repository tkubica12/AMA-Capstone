import { cp, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const recovery = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation', 'recovery');
const stage = path.join(recovery, 'staging-stable-preview-tiles-14');
const published = path.join(recovery, '20261006-stable-preview-tiles');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = async name => JSON.parse(await readFile(path.join(scratch, name)));
const verify = async (base, files) => {
  for (const file of files) assert.equal(hash(await readFile(path.join(base, file.path ?? file.file))), file.sha256, file.path ?? file.file);
};
const inventory = async base => {
  const files = [];
  for (const item of await readdir(base, { recursive: true, withFileTypes: true })) if (item.isFile()) {
    const full = path.join(item.parentPath, item.name);
    files.push({ path: path.relative(base, full), sha256: hash(await readFile(full)) });
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
};
const preview = await json('overnight-14-preview\\preview-check.json');
const captures = await json('overnight-14-captures\\captures.json');
const smoke = await json('overnight-14-smoke\\smoke.json');
const critic = await json('overnight-checkpoint-blind-14-critique.json');
const profile = await json('overnight-stable-tiles-profile-14\\report.json');
const proof = await json('overnight-14-source-proof.json');
const counts = await json('overnight-stable-count-proof.json');
assert.equal(counts.status, 'MEASURED'); assert.equal(counts.sameRawPixels, true);
assert.equal(preview.status, 'PASS'); assert.deepEqual(preview.errors, []);
assert.equal(captures.status, 'CAPTURED'); assert.equal(captures.frames.length, 56);
assert.equal(captures.frames.filter(frame => frame.devicePixelRatio === 1).length, 27);
assert.equal(smoke.result, 'PASS'); assert.equal(smoke.views, 20);
assert.equal(preview.files.length, 43); assert.deepEqual(preview.files, captures.artifactFiles);
assert.equal(preview.checks.atlasGPUResources.after.buffers, 0);
assert.equal(preview.checks.atlasGPUResources.after.shadowTexture, false);
assert.equal(preview.checks.atlasGPUResources.contextLost, false);
assert.equal(preview.checks.stablePreviewTiles.length, 4);
for (const group of preview.checks.stablePreviewTiles) for (const frame of group.frames)
  assert.equal(frame.reportedCount, frame.calls.filter(call => !call.target).length);
assert.equal(critic.status, 'REVIEWED');
assert.equal(critic.inspectedFiles.filter(file => file.endsWith('.png')).length, 26);
assert.equal(critic.conceptIntentReached, false);
assert.equal(profile.status, 'MEASURED'); assert.equal(profile.trials.length, 12); assert.deepEqual(profile.errors, []);
assert.equal(proof.files.length, 22); assert.equal(proof.rebuiltNonmetadataFilesExact, 42); assert.equal(proof.testsPassed, 13);
await verify(path.join(scratch, 'overnight-14-stable-tiles-01'), preview.files);
await verify(path.join(scratch, 'overnight-14-captures'), captures.frames);
await verify(path.join(root, 'apps', 'carbon-harbor', 'src'), proof.files);
for (const artifact of Object.values(profile.artifacts)) await verify(artifact.root, artifact.files);
const prior = path.join(recovery, '20261006-atlas-and-tile-diagnostic');
const priorBytes = await readFile(path.join(prior, 'package-files.json'));
assert.equal(hash(priorBytes), '405c19fa14b783a063a743e3695b423ef809d42e0438873d2a9b0e4fa7b0adc2');
await verify(prior, JSON.parse(priorBytes));
const mapping = await json('overnight-checkpoint-blind-14-mapping.json');
for (const file of mapping) {
  assert.equal(hash(await readFile(file.source)), file.sourceSha256);
  assert.equal(hash(await readFile(path.join(scratch, 'overnight-checkpoint-blind-14', file.file))), file.sha256);
  assert.equal(hash(await readFile(path.join(scratch, 'overnight-checkpoint-unlabelled-14', file.file))), file.unlabelledSha256);
}
await mkdir(stage);
for (const [from, to] of [
  ['overnight-14-stable-tiles-01', 'snapshot'], ['overnight-14-preview', 'evidence'],
  ['overnight-14-captures', 'captures'], ['overnight-14-smoke', 'smoke'], ['overnight-14-package-01', 'assembly'],
  ['overnight-stable-tiles-profile-14', 'profile'], ['overnight-checkpoint-blind-14', 'critique\\packet'],
  ['overnight-checkpoint-unlabelled-14', 'critique\\unlabelled-packet'],
  ['overnight-13-stable-tiles-01', 'prior-candidate13\\snapshot'], ['overnight-13-package-01', 'prior-candidate13\\assembly'],
  ['overnight-13-preview', 'prior-candidate13\\original-preview'], ['overnight-13-preview-02', 'prior-candidate13\\corrected-metadata-preview'],
  ['overnight-13-captures', 'prior-candidate13\\captures'], ['overnight-13-smoke', 'prior-candidate13\\smoke'],
  ['overnight-checkpoint-blind-13', 'prior-candidate13\\critique-packet'],
  ['overnight-checkpoint-unlabelled-13', 'prior-candidate13\\unlabelled-packet'],
  ['overnight-stable-count-13', 'frame-count\\negative-control'],
  ['overnight-stable-count-14', 'frame-count\\positive-control'],
]) await cp(path.join(scratch, from), path.join(stage, to), { recursive: true, errorOnExist: true, force: false });
await mkdir(path.join(stage, 'adapters'));
for (const file of [
  'overnight-integrate-stable-tiles-13.mjs', 'overnight-preview-check-13.mjs', 'overnight-preview-check-13-02.mjs',
  'overnight-preview-13-metadata-retry.mjs', 'overnight-preview-13-metadata-correction.json',
  'overnight-stable-tiles-evidence-13.mjs', 'overnight-checkpoint-packet-13-generated.py',
  'overnight-checkpoint-blind-13-mapping.json', 'overnight-checkpoint-blind-13-critique.json',
  'overnight-stable-tiles-pixels-13.py', 'overnight-stable-tiles-pixels-13.json',
  'overnight-assemble-stable-tiles-14.mjs', 'overnight-stable-tiles-count-correction.json',
  'overnight-stable-count-proof.mjs', 'overnight-stable-count-proof.json',
  'overnight-stable-count-13-generated.mjs', 'overnight-stable-count-14-generated.mjs',
  'overnight-integrate-stable-tiles-14.mjs', 'overnight-preview-check-14.mjs', 'overnight-prepare-stable-tiles-14.mjs',
  'overnight-stable-tiles-evidence-14.mjs', 'overnight-checkpoint-packet-14-generated.py',
  'overnight-checkpoint-blind-14-mapping.json', 'overnight-checkpoint-blind-14-critique.json',
  'overnight-stable-tiles-pixels-14.py', 'overnight-stable-tiles-pixels-14.json',
  'overnight-stable-tiles-profile-14.mjs', 'overnight-stable-tiles-profile-14-generated.mjs',
  'overnight-verify-source-14.mjs', 'overnight-14-source-proof.json', 'overnight-14-unit.tap',
  'overnight-retain-stable-tiles-14.mjs',
]) await cp(path.join(scratch, file), path.join(stage, 'adapters', file), { errorOnExist: true, force: false });
await cp(path.join(scratch, 'overnight-checkpoint-blind-14-critique.json'), path.join(stage, 'critique', 'original.json'));
await mkdir(path.join(stage, 'reference-originals'));
for (const file of mapping.filter(file => file.file.startsWith('intent-')))
  await cp(file.source, path.join(stage, 'reference-originals', `${file.sourceSha256}.png`), { errorOnExist: true, force: false });
await mkdir(path.join(stage, 'source'));
for (const name of ['src', 'scripts', 'tests', 'README.md'])
  await cp(path.join(root, 'apps', 'carbon-harbor', name), path.join(stage, 'source', name), { recursive: true, errorOnExist: true, force: false });
await cp(path.join(scratch, 'overnight-14-source-build', 'build.json'), path.join(stage, 'assembly', 'source-rebuild-metadata.json'));
const artifactManifestSha256 = hash(await readFile(path.join(stage, 'evidence', 'artifact-files.json')));
await writeFile(path.join(stage, 'status.json'), JSON.stringify({
  savedAt: new Date().toISOString(), accepted: false, status: 'RESOURCE_AND_REPRODUCIBILITY_FIX_NOT_VISUAL_ADVANCE',
  scope: 'Supplemental development checkpoint; canonical run remains CAPPED / ELAPSED_LIMIT; no human approval.',
  previousCheckpoint: '20261006-bridge-glazing', sourceBuild: 'overnight-14-stable-tiles-01',
  changes: ['Explicit atlas instance-buffer and directional-shadow disposal.',
    'All-visible stable preview tile packing with dirty-only rendering/copy when paused.',
    'Per-frame rendered-entry count uses actual cumulative-render delta rather than layout size.'],
  integration: { frozenFrames: 27, nativeFrames: 29, totalFrames: 56, smokeViews: 20, sourceFilesExact: 22,
    rebuiltNonmetadataFilesExact: 42, focusedTestsPassed: 13, lifecycle: preview.checks },
  visual: { original: 'critique\\original.json', mapping: { A: 'candidate14', B: 'source10' },
    preferred: critic.preferred, improvement: critic.improvement, conceptIntentReached: critic.conceptIntentReached,
    pixels: await json('overnight-stable-tiles-pixels-14.json'),
    limitation: 'Stills do not establish motion comfort; correction is reproducibility/resource ownership, not added visual craft.' },
  performance: { original: 'profile\\report.json', trials: profile.trials.map(({ variant, scenario, browser, miniature, activeModels }) =>
    ({ variant, scenario, browser, miniature, activeModels })),
    measured: 'All four runs show1282installation/329route/579Storydraws and248058/28838/105698triangles. Installation miniaturep50 control33.4/50ms versus candidate66.3/50.1ms; candidate first sample adverse. Route83.3/83.2control versus83.3/66.8candidate; Story33.4both. Original outliers retained.',
    qualification: 'Independent moving nativeDPR2 ABBA; shared-host/order variance retained. Equal sampled draw counts do not establish equal timing or rule out a regression. No isolated causal timing attribution, stable parity, speedup or comfort claim; adoption is for proven resource/repaint correctness.' },
  provenance: { priorDiagnostic: '20261006-atlas-and-tile-diagnostic', priorDiagnosticManifestSha256: hash(priorBytes),
    priorDiagnosticEntriesVerified: JSON.parse(priorBytes).length, artifactManifest: 'evidence\\artifact-files.json', artifactManifestSha256,
    corrections: ['Original13DPR1canvasRect metadata defect preserved alongside full corrected rerun.',
      'Candidate13frame count overcount retained; candidate14adds actual main-render count assertions atDPR1/2, normal/split batches.'],
    causality: 'Prior diagnostic establishes exact signedRGBA correspondence for7933historicalroute changes with dirty-subset tile phase. Does not resolve older candidate14 or remaining Story text differences.' },
  remaining: ['Premium4K material/geometry/environment craft and short-Story crowding remain below intent.',
    'Frozen partial-repaint stability is proven within fixed visible layout/batch limits, not across arbitrary layouts or hardware.',
    'Historical failures and rejected batching/performance observations remain retained and are not reclassified as success.'],
}, null, 2) + '\n', { flag: 'wx' });
const files = await inventory(stage);
await writeFile(path.join(stage, 'package-files.json'), JSON.stringify(files, null, 2) + '\n', { flag: 'wx' });
await verify(stage, files);
const packageManifestSha256 = hash(await readFile(path.join(stage, 'package-files.json')));
await rename(stage, published); await verify(published, files);
console.log(JSON.stringify({ published, entries: files.length, packageManifestSha256, artifactManifestSha256 }));
