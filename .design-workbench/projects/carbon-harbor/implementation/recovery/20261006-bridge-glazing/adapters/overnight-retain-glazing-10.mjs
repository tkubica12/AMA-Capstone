import { cp, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const recovery = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation', 'recovery');
const destination = path.join(scratch, 'overnight-10-sealed-stage');
const published = path.join(recovery, '20261006-bridge-glazing');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = async file => JSON.parse(await readFile(path.join(scratch, file)));
const verify = async (base, files) => {
  for (const file of files) assert.equal(hash(await readFile(path.join(base, file.path ?? file.file))), file.sha256, file.path ?? file.file);
};
const inventory = async base => {
  const result = [];
  for (const entry of await readdir(base, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
    const file = path.join(entry.parentPath, entry.name);
    result.push({ path: path.relative(base, file), sha256: hash(await readFile(file)) });
  }
  return result.sort((a, b) => a.path.localeCompare(b.path));
};
const preview = await json('overnight-10-preview\\preview-check.json');
const captures = await json('overnight-10-captures\\captures.json');
const smoke = await json('overnight-10-smoke\\smoke.json');
const proof = await json('overnight-10-source-proof.json');
const component = await json('overnight-bridge-glazing-01\\report.json');
const componentCritic = await json('overnight-bridge-glazing-blind-01-critique.json');
const critic = await json('overnight-checkpoint-blind-10-critique.json');
const profile = await json('overnight-glazing-profile-01\\report.json');
const stage = await json('overnight-glazing-stage-profile-01\\report.json');
const observer = await json('overnight-glazing-stage-pixels-01\\report.json');
assert.equal(preview.status, 'PASS'); assert.deepEqual(preview.errors, []);
assert.equal(captures.status, 'CAPTURED'); assert.equal(captures.frames.length, 56);
assert.equal(captures.frames.filter(frame => frame.devicePixelRatio === 1).length, 27);
assert.equal(smoke.result, 'PASS'); assert.equal(smoke.views, 20);
assert.deepEqual(preview.files, captures.artifactFiles); assert.equal(preview.files.length, 43);
for (const key of ['hullNormalContinuity', 'bridgeGlazing']) assert.equal(preview.checks[key].length, 4);
assert.equal(preview.checks.actualPortGeometry.length, 20);
assert.equal(preview.checks.actualTerminalGround.length, 5);
assert.equal(preview.checks.instanceGPUResources.after, 0);
assert.equal(preview.checks.instanceGPUResources.contextLost, false);
assert.equal(componentCritic.preferredVariantOrTie, 'A'); assert.equal(componentCritic.inspectedFiles.length, 25);
assert.equal(critic.preferredVariantOrTie, 'B'); assert.equal(critic.inspectedFiles.length, 26);
for (const judgment of [componentCritic, critic]) {
  assert.equal(judgment.overallDelta, 'small'); assert.equal(judgment.conceptIntentReached, false);
}
assert.match(await readFile(path.join(scratch, 'overnight-10-unit.tap'), 'utf8'), /\bpass 13\b/);
assert.match(await readFile(path.join(scratch, 'overnight-10-unit.tap'), 'utf8'), /\bfail 0\b/);
await verify(path.join(scratch, 'overnight-10-bridge-glazing-03'), preview.files);
await verify(path.join(scratch, 'overnight-10-captures'), captures.frames);
await verify(path.join(root, 'apps', 'carbon-harbor', 'src'), proof.files);
assert.equal(proof.files.length, 22);
const rebuilt = await inventory(path.join(scratch, 'overnight-10-source-build'));
assert.equal(rebuilt.length, 43);
const differences = rebuilt.filter(file => file.sha256 !== preview.files.find(expected => expected.path === file.path)?.sha256);
assert.deepEqual(differences.map(file => file.path), ['build.json']);
assert.equal(component.status, 'CAPTURED'); assert.deepEqual(component.errors, []);
assert.equal(component.controlNativeFramesMatchPrior, 9);
await verify(path.join(scratch, 'overnight-09-hull-normals'), component.files);
for (const variant of component.variants) {
  assert.equal(variant.captures.length, 12); assert.equal(variant.geometryChecks.length, 4);
  assert.equal(variant.instrumentation.before, variant.instrumentation.after);
  const base = path.join(scratch, 'overnight-bridge-glazing-01', variant.id);
  await verify(base, variant.captures);
  const effective = JSON.parse(await readFile(path.join(base, 'effective-artifact-files.json')));
  for (const file of effective) {
    const actual = file.path === 'world.mjs' ? path.join(base, file.path) : path.join(scratch, 'overnight-09-hull-normals', file.path);
    assert.equal(hash(await readFile(actual)), file.sha256, actual);
  }
}
for (const measurement of [profile, stage]) {
  assert.equal(measurement.status, 'MEASURED'); assert.deepEqual(measurement.errors, []);
}
assert.equal(profile.trials.length, 12); assert.equal(stage.trials.length, 8);
assert.equal(stage.gpuQueriesRequested, false);
for (const [name, variant] of Object.entries(stage.variants)) {
  for (const file of variant.files) {
    const base = variant.sources.some(source => source.file === file.path) ?
      path.join(scratch, 'overnight-glazing-stage-profile-01', name) : path.join(scratch, 'overnight-09-hull-normals');
    await verify(base, [file]);
  }
}
assert.equal(observer.status, 'CAPTURED_EXACT'); assert.deepEqual(observer.errors, []);
assert.equal(observer.comparisons.length, 36);
for (const comparison of observer.comparisons) {
  assert.equal(comparison.sameAsUninstrumented, true); assert.equal(comparison.sameAsHistorical, true);
}
for (const variant of observer.variants) {
  assert.equal(variant.captures.length, 12);
  await verify(path.join(scratch, 'overnight-glazing-stage-pixels-01', variant.id), variant.captures);
}
for (const [mapping, labelled, unlabelled] of [
  ['overnight-bridge-glazing-blind-01-mapping.json', 'overnight-bridge-glazing-blind-01', 'overnight-bridge-glazing-unlabelled-01'],
  ['overnight-checkpoint-blind-10-mapping.json', 'overnight-checkpoint-blind-10', 'overnight-checkpoint-unlabelled-10'],
]) {
  for (const file of await json(mapping)) {
    assert.equal(hash(await readFile(file.source)), file.sourceSha256);
    assert.equal(hash(await readFile(path.join(scratch, labelled, file.file))), file.sha256);
    assert.equal(hash(await readFile(path.join(scratch, unlabelled, file.file))), file.unlabelledSha256);
  }
}
const prior = path.join(recovery, '20261006-hull-normals');
const priorManifest = await readFile(path.join(prior, 'package-files.json'));
assert.equal(hash(priorManifest), '61edc2a2609237e6c8edd3ec908ada0c103b31dcdc030dc47de3bd299c63ab06');
await verify(prior, JSON.parse(priorManifest));
await mkdir(destination, { recursive: false });
for (const [from, to] of [
  ['overnight-10-bridge-glazing-03', 'snapshot'], ['overnight-10-preview', 'evidence'],
  ['overnight-10-captures', 'captures'], ['overnight-10-smoke', 'smoke'], ['overnight-10-package-03', 'assembly'],
  ['overnight-09-hull-normals', 'component\\base-snapshot'], ['overnight-bridge-glazing-01', 'component\\probe'],
  ['overnight-bridge-glazing-blind-01', 'component\\labelled-packet'],
  ['overnight-bridge-glazing-unlabelled-01', 'component\\unlabelled-packet'],
  ['overnight-checkpoint-blind-10', 'critique\\packet'], ['overnight-checkpoint-unlabelled-10', 'critique\\unlabelled-packet'],
  ['overnight-glazing-profile-01', 'profile\\moving-abba'], ['overnight-glazing-stage-profile-01', 'profile\\cpu-stages'],
  ['overnight-glazing-stage-pixels-01', 'profile\\observer-pixels'],
  ['overnight-10-package-failure', 'failures\\package'], ['overnight-10-retry-generation-failure', 'failures\\retry-generation'],
  ['overnight-10-source-proof-failure', 'failures\\source-proof'],
]) await cp(path.join(scratch, from), path.join(destination, to), { recursive: true, errorOnExist: true, force: false });
await mkdir(path.join(destination, 'adapters'));
for (const file of [
  'overnight-bridge-glazing.mjs', 'overnight-bridge-glazing-generated-01.mjs',
  'overnight-bridge-glazing-packet.mjs', 'overnight-bridge-glazing-packet-generated-01.py',
  'overnight-bridge-glazing-blind-01-mapping.json', 'overnight-checkpoint-blind-10-mapping.json',
  'overnight-glazing-profile.mjs', 'overnight-glazing-profile-generated-01.mjs',
  'overnight-glazing-stage.mjs', 'overnight-glazing-stage-generated-01.mjs',
  'overnight-glazing-stage-pixels.mjs', 'overnight-glazing-stage-pixels-generated-01.mjs',
  'overnight-stage-probe.mjs', 'overnight-stage-probe.test.mjs', 'overnight-stage-probe-test-results.tap',
  'overnight-integrate-10.mjs', 'overnight-integrate-10-retry.mjs', 'overnight-integrate-10-retry-03.mjs',
  'overnight-integrate-10-generated-03.mjs', 'overnight-preview-check-10.mjs',
  'overnight-checkpoint-packet-10.mjs', 'overnight-checkpoint-packet-10-generated.py',
  'overnight-source-proof-10.mjs', 'overnight-verify-source-10.mjs', 'overnight-verify-source-10-retry.mjs',
  'overnight-verify-source-10-generated-02.mjs', 'overnight-10-source-proof.json', 'overnight-10-unit.tap',
  'overnight-retain-glazing-10.mjs',
]) await cp(path.join(scratch, file), path.join(destination, 'adapters', file), { errorOnExist: true, force: false });
await cp(path.join(scratch, 'overnight-bridge-glazing-blind-01-critique.json'), path.join(destination, 'component', 'original-critique.json'));
await cp(path.join(scratch, 'overnight-checkpoint-blind-10-critique.json'), path.join(destination, 'critique', 'original.json'));
await mkdir(path.join(destination, 'reference-originals'));
const references = new Map();
for (const mapping of ['overnight-bridge-glazing-blind-01-mapping.json', 'overnight-checkpoint-blind-10-mapping.json']) {
  for (const file of (await json(mapping)).filter(file => file.file.startsWith('intent-'))) references.set(file.sourceSha256, file);
}
for (const [sha, file] of references) await cp(file.source, path.join(destination, 'reference-originals', `${sha}.png`));
await mkdir(path.join(destination, 'source'));
for (const folder of ['src', 'scripts', 'tests']) {
  await cp(path.join(root, 'apps', 'carbon-harbor', folder), path.join(destination, 'source', folder), { recursive: true, errorOnExist: true, force: false });
}
await cp(path.join(root, 'apps', 'carbon-harbor', 'README.md'), path.join(destination, 'source', 'README.md'));
await cp(path.join(scratch, 'overnight-10-source-build', 'build.json'), path.join(destination, 'assembly', 'source-rebuild-metadata.json'));
await writeFile(path.join(destination, 'assembly', 'source-build-verification.json'), JSON.stringify({
  checkedAt: new Date().toISOString(), files: rebuilt, metadataOnlyDifferences: differences,
  statement: 'Fresh normal source build exactly reproduces all42non-metadata deployment files. Rebuild metadata retained separately.',
}, null, 2) + '\n', { flag: 'wx' });
const artifactFileManifestSha256 = hash(await readFile(path.join(destination, 'evidence', 'artifact-files.json')));
await writeFile(path.join(destination, 'status.json'), JSON.stringify({
  savedAt: new Date().toISOString(), accepted: false, scope: 'Supplemental development checkpoint, not a canonical acceptance cycle',
  originalCanonicalStatus: 'CAPPED / ELAPSED_LIMIT', previousCheckpoint: '20261006-hull-normals',
  sourceBuild: 'overnight-10-bridge-glazing-03', status: 'SMALL_BRIDGE_GLAZING_GAIN_NOT_PREMIUM4K',
  change: 'Replace detached applied bridge panes with extruded aperture frames, gasket rings and inset opaque glass. Existing materials, cabin body/roof, hull, receiving geometry, light and cameras unchanged. Cabin is not cut into a transparent interior.',
  component: {
    variants: ['control', 'flush-placement', 'recessed-frames'], mapping: { A: 'recessed-frames', B: 'control', C: 'flush-placement' },
    imagesIncludingObserverPairs: 42, exactRawRepeats: 9, observerPixelIdentityPairs: 3, controlNativeFramesMatchingSource09: 9,
    glazingConfigurationsPerVariant: 4, panes: { coarse: 7, detailed: 15 }, frameAssemblyInstanceBatches: 3,
    geometryBoundary: 'All actual geometry/materials/instances/transforms/shadow flags outside the identified glazing assembly verified unchanged. Roof camera/projection/occluders unchanged. Detailed scenes add one mesh; coarse scenes add two.',
    originalCritique: 'component\\original-critique.json', verdict: 'A / small / conceptIntentReached false / medium confidence',
    limitation: 'Dark outlined panes can stipple at small scale. Placement-only variant does not establish the same constructed-window benefit.',
    reconstruction: 'Copy component/base-snapshot to a new directory; overlay component/probe/<variant>/world.mjs. Verify complete effective-artifact-files.json before use.',
  },
  integrated: {
    frozenFrames: 27, nativeFrames: 29, totalFrames: 56, smokeViews: 20, unitTestsPassed: 13,
    actualPortConfigurations: 20, terminalGroundConfigurations: 5, hullNormalConfigurations: 4, glazingConfigurations: 4,
    lifecycle: preview.checks, sourceFilesMatchingSnapshot: 22, rebuiltNonmetadataFilesMatchingSnapshot: 42,
    originalCritique: 'critique\\original.json', mapping: { A: 'source09', B: 'candidate10' },
    verdict: 'B / small / conceptIntentReached false / medium confidence',
    decision: 'Qualified narrow development adoption after integration and follow-up diagnosis. Whole-screen views largely tied; no premium4K, canonical improvement threshold, human approval or performance parity claimed.',
    packetDefect: 'Two dedicated bridge crops miss the window row and mostly show lower stern/water. Reviewer explicitly noticed and relied on larger native Story crops. Original packet, mappings and critique retained unedited; those two crops do not prove glazing quality.',
    regressions: critic.regressions,
  },
  imageIdentity: 'Both original/unlabelled and visibly labelled packets retained. Neutral filenames occupy36pixels outside unchanged source content. Reference originals retained by actual SHA256. All captures remain bound to their own artifact, camera, time and renderer.',
  artifactFileManifest: 'evidence\\artifact-files.json', artifactFileManifestSha256,
  performance: {
    movingTrials: 12, cpuStageFollowupTrials: 8, observerImages: 48, exactNativeObserverComparisons: 36,
    browser: profile.browserVersion, gpuElapsedQueriesEnabledInFollowup: false,
    initial: 'Adverse installation browserp50 baseline33.3/33.4ms versus candidate49.9/49.9; p95 also adverse in part. Route/Story mixed. Installation draws1277->1282, route324->329, sampledStory577-578->579; triangles also increase.',
    followup: 'Balanced uninstrumented/CPU-stage installation observations. Timed frame means control44.05-48.34ms and candidate46.04-47.63 overlap; later uninstrumented ordering reverses part of initial disadvantage. Main/reflection submission dominates; per-tile2Dcopy~.054-.059ms is small.',
    qualification: 'Shared-host/order/observer effects remain. CPU-stage durations include scheduling/GPU waits, not pure compute. No isolated causal penalty, stable parity, comfort or optimization established; initial adverse data retained.',
  },
  retainedFailures: [
    'Exclusive artifact copy rejected pre-created empty destination; original packaging adapter and failure retained.',
    'First retry generator failed CRLF/LF exact anchor; original retained and new exclusive03paths used.',
    'Source checker equality first failed on missing separator blank line; next attempt had one excess blank line. Both original outputs and original adapters retained; exact whole-body proof eventually passes without weakening equality.',
  ],
  previousArchiveVerifiedUnchanged: { entries: JSON.parse(priorManifest).length, manifestSha256: hash(priorManifest) },
  remaining: [
    'Scene-level4K craft/material differentiation/water/environmental hierarchy remain below reference intent.',
    'Roof shadow-grid boundaries and short Story overlay crowding remain.',
    'Sustained all-inset performance and human comfort remain unresolved; atlas instance-buffer disposal still unmeasured.',
    'Historical candidate14pixel cause unresolved, canonical cap unchanged, no human software acceptance.',
  ],
  next: 'Diagnose main/reflection draw submission without changing rendered geometry, local-space weathering or lifecycle ownership. Avoid further unproductive scalar paint/filter tuning.',
}, null, 2) + '\n', { flag: 'wx' });
const files = await inventory(destination);
await writeFile(path.join(destination, 'package-files.json'), JSON.stringify(files, null, 2) + '\n', { flag: 'wx' });
await verify(destination, files);
const packageFileManifestSha256 = hash(await readFile(path.join(destination, 'package-files.json')));
await rename(destination, published);
console.log(JSON.stringify({ destination: published, entries: files.length, artifactFileManifestSha256, packageFileManifestSha256 }));
