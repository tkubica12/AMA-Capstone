import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = path.dirname(fileURLToPath(import.meta.url)), root = 'D:\\AMA-Capstone';
const destination = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation', 'recovery', '20261005-receiving-hold');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = async file => JSON.parse(await readFile(path.join(scratch, file)));
const preview = await json('overnight-07-preview-check\\preview-check.json');
const captures = await json('overnight-07-captures\\captures.json'), smoke = await json('overnight-07-smoke\\smoke.json');
const critique = await json('overnight-checkpoint-blind-07-critique.json');
const component = await json('overnight-hold-poc-01\\report.json'), componentCritique = await json('overnight-hold-blind-01-critique.json');
const profile = await json('overnight-hold-profile-01\\report.json');
assert.equal(preview.status, 'PASS'); assert.equal(captures.status, 'CAPTURED'); assert.equal(captures.frames.length, 56);
assert.equal(smoke.result, 'PASS'); assert.equal(smoke.views, 20);
assert.deepEqual(preview.files, captures.artifactFiles); assert.deepEqual(preview.errors, []); assert.deepEqual(captures.errors, []);
assert.equal(critique.preferredVariantOrTie, 'A'); assert.equal(critique.overallDelta, 'tie');
assert.equal(critique.inspectedFiles.filter(file => file.endsWith('.png')).length, 22);
assert.equal(component.status, 'CAPTURED'); assert.equal(componentCritique.retainRecommendation.preferredSource, 'C');
assert.equal(componentCritique.inspectedImages.length, 23);
assert.equal(profile.status, 'MEASURED'); assert.equal(profile.trials.length, 12);
for (const check of preview.checks.actualPortGeometry) {
  assert.equal(check.receivingHoldPresent, check.bulk);
  if (check.bulk) { assert.equal(check.receivingHit, 'receiving-cargo'); assert.equal(check.deckOccludesOpening, false); }
}
for (const key of ['storyHiddenAtlasSuspended', 'storySourceNavigation', 'storyCameraReset', 'storyRawCanvasRepeat', 'storyMotionPauseAndReducedMotion', 'disposal']) assert.equal(preview.checks[key], true);
const unitText = await readFile(path.join(scratch, 'overnight-07-unit.tap'), 'utf8');
assert.match(unitText, /\bpass 9\b/); assert.match(unitText, /\bfail 0\b/);
for (const variant of component.variants) for (const file of [...variant.sources, ...variant.captures]) {
  assert.equal(hash(await readFile(path.join(scratch, 'overnight-hold-poc-01', variant.id, file.file))), file.sha256);
}
for (const time of ['0-0', '12-1', '0-2']) {
  assert.equal(hash(await readFile(path.join(scratch, 'overnight-hold-poc-01', 'control', `vessel-${time}-native.png`))),
    hash(await readFile(path.join(scratch, 'overnight-hold-poc-01', 'receiving-hold', `vessel-${time}-native.png`))));
}
await mkdir(destination, { recursive: false });
for (const [from, to] of [
  ['overnight-07-receiving-hold', 'snapshot'], ['overnight-07-preview-check', 'evidence'],
  ['overnight-07-smoke', 'smoke'], ['overnight-07-captures', 'captures'],
  ['overnight-06-berth-contact-02', 'diagnostics\\base-deployment'],
  ['overnight-hold-poc-01', 'diagnostics\\poc-01'], ['overnight-hold-profile-01', 'performance\\abba'],
]) await cp(path.join(scratch, from), path.join(destination, to), { recursive: true, errorOnExist: true, force: false });
for (const [name, folder] of [['overnight-checkpoint-blind-07', 'critique'], ['overnight-hold-blind-01', 'diagnostics\\critique']]) {
  const target = path.join(destination, folder); await mkdir(target);
  await cp(path.join(scratch, name), path.join(target, 'packet'), { recursive: true, errorOnExist: true, force: false });
  for (const suffix of ['mapping', 'critique']) await cp(path.join(scratch, `${name}-${suffix}.json`), path.join(target, `${suffix}.json`), { errorOnExist: true, force: false });
  for (const file of await json(`${name}-mapping.json`)) assert.equal(hash(await readFile(path.join(target, 'packet', file.file))), file.sha256);
}
await mkdir(path.join(destination, 'adapters'));
for (const file of ['overnight-working-deck.txt', 'overnight-hold-poc.mjs', 'overnight-hold-packet.py',
  'overnight-hold-profile.mjs', 'overnight-checkpoint-packet-07.py', 'overnight-publish-07.mjs', 'overnight-07-unit.tap', 'overnight-07-preview-check.log']) {
  await cp(path.join(scratch, file), path.join(destination, 'adapters', file), { errorOnExist: true, force: false });
}
await mkdir(path.join(destination, 'source'));
for (const folder of ['src', 'scripts', 'tests']) await cp(path.join(root, 'apps', 'carbon-harbor', folder), path.join(destination, 'source', folder), { recursive: true, errorOnExist: true, force: false });
await cp(path.join(root, 'apps', 'carbon-harbor', 'README.md'), path.join(destination, 'source', 'README.md'), { errorOnExist: true, force: false });
for (const file of preview.files) assert.equal(hash(await readFile(path.join(destination, 'snapshot', file.path))), file.sha256);
for (const file of await readdir(path.join(destination, 'source', 'src'))) assert.equal(hash(await readFile(path.join(destination, 'source', 'src', file))), hash(await readFile(path.join(destination, 'snapshot', file))));
for (const frame of captures.frames) assert.equal(hash(await readFile(path.join(destination, 'captures', frame.file))), frame.sha256);
const artifactFileManifestSha256 = hash(await readFile(path.join(destination, 'evidence', 'artifact-files.json')));
const status = {
  scope: 'Supplemental bounded receiving-state repair; integrated visual-quality tie, not canonical acceptance',
  savedAt: new Date().toISOString(), accepted: false, sourceBuild: 'overnight-07-receiving-hold',
  originalCanonicalStatus: 'CAPPED / ELAPSED_LIMIT', machineMeaningfulImprovementEstablished: false,
  decision: 'Retain only the open receiving hold in representative bulk-port models. Fresh23-image component critic prefers C locally and rejects heavier cranes/grid-like covers in B. Fresh22-image integrated critic narrowly prefers A for receiving-state clarity but explicitly rates integrated overallDelta=tie. No whole-scene craft gain or acceptance claimed.',
  changes: [
    'Real aperture through the deck under a shared receiving-hatch coordinate, bordered by coamings and folded cover panels, with recessed cargo geometry.',
    'Only bulk-port illustrative loading configurations use an open hold. Separate vessel models and non-bulk ports retain closed hatches.',
    'Preferred hull, proportions, shipboard cranes, neighboring hatch covers, terminal, UI, cameras, fixtures and water remain unchanged.',
    'Browser rays traverse the actual vessel: spout points to receiving-cargo, deck has no occluding cap, and cargo is below the hatch plane in both detail tiers and map/inset transforms.',
  ],
  evidence: {
    unitTestsPassed: 9, unitTestsFailed: 0, unitScope: 'Model/fixture/context tests; actual geometry tested in browser.',
    totalFrames: 56, frozenFrames: 27, nativeFrames: 29, smokeViews: 20,
    actualPortConfigurations: 20, actualGroundConfigurations: 5,
    componentVariants: 3, componentExactRawRepeats: 9, componentIsolatedVesselUnchangedAtAllThreeTimes: true,
    previewChecks: preview.checks, artifactFileManifest: 'evidence\\artifact-files.json', artifactFileManifestSha256,
    componentCritique: 'diagnostics\\critique\\critique.json', integratedCritique: 'critique\\critique.json',
  },
  rejectedAlternatives: [
    'The working-deck variant added heavier crane pedestals/cabs and repeated hatch ribs. Critic found more toy-like clutter and rejected these changes despite greater part count.',
    'Original exact-base substitutions, source hashes, native/full images and the negative judgment remain preserved; rejected geometry is not in the retained deployment.',
  ],
  performance: {
    method: 'Actual moving1920x1080 CSS nativeDPR2 ABBA, no simultaneous capture/recording. Four normal previews and moving route atlas; one Story harbor with hidden atlas suspended.',
    trials: profile.trials.map(({ variant, scenario, browser, miniature, activeModels }) => ({ variant, scenario, browser, miniature, activeModels })),
    finalPreviewMeasurements: preview.performance.map(({ scenario, deviceDpr, previewRenders, visiblePreviews, p95, max }) => ({ scenario, deviceDpr, previewRenders, visiblePreviews, p95, max })),
    limitation: 'Installation control50/66.6ms browserp95 versus candidate50.2/66.5ms; route83.6/83.2 versus66.9/83; Story33.7/50.1 versus50/49.9. Strong order/host variability remains. No causal performance improvement or human comfort claim; this does not close the earlier berth-versus-Story-checkpoint performance risk.',
  },
  remaining: [
    'The aperture improves meaning, not dominant primary forms: vessel freeboard/mass, superstructure/hull relationship and industrial scale remain weak.',
    'Hold is shallow and folded cover support/identity still simplified; no cargo flow or operational correctness is simulated.',
    'Materials, water contact, large empty terrain and limited wider industrial setting remain below approved intent.',
    'Next bounded primary-form hypothesis: increase apparent ship freeboard while preserving the current outline, draft and waterline, rather than repeating rejected tapered hull geometry or adding more fine parts. Compare before adoption.',
    'Cause-unresolved image differences and motion-cost risk remain open. Canonical caps/calibration/approval unchanged. No git staging, commit or push.',
  ],
};
await writeFile(path.join(destination, 'status.json'), JSON.stringify(status, null, 2) + '\n', { flag: 'wx' });
const inventory = [];
for (const entry of await readdir(destination, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
  const file = path.join(entry.parentPath, entry.name);
  inventory.push({ path: path.relative(destination, file), sha256: hash(await readFile(file)) });
}
inventory.sort((a, b) => a.path.localeCompare(b.path));
const bytes = JSON.stringify(inventory, null, 2) + '\n';
await writeFile(path.join(destination, 'package-files.json'), bytes, { flag: 'wx' });
for (const file of inventory) assert.equal(hash(await readFile(path.join(destination, file.path))), file.sha256);
console.log(JSON.stringify({ destination, files: inventory.length, artifactFileManifest: 'evidence\\artifact-files.json',
  artifactFileManifestSha256, packageFileManifest: 'package-files.json', packageFileManifestSha256: hash(bytes) }));
