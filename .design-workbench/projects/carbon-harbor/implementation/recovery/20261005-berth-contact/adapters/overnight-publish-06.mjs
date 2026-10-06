import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = path.dirname(fileURLToPath(import.meta.url)), root = 'D:\\AMA-Capstone';
const recovery = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation', 'recovery');
const destination = path.join(recovery, '20261005-berth-contact');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = async file => JSON.parse(await readFile(path.join(scratch, file)));
const preview = await json('overnight-06-preview-check-02\\preview-check.json');
const captures = await json('overnight-06-captures-02\\captures.json'), smoke = await json('overnight-06-smoke-02\\smoke.json');
const critique = await json('overnight-checkpoint-blind-06b-critique.json');
const component = await json('overnight-berth-poc-02\\report.json'), componentCritique = await json('overnight-berth-blind-01-critique.json');
const profile = await json('overnight-berth-profile-03\\report.json');
assert.equal(preview.status, 'PASS'); assert.equal(captures.status, 'CAPTURED'); assert.equal(captures.frames.length, 56);
assert.equal(smoke.result, 'PASS'); assert.equal(smoke.views, 20);
assert.deepEqual(preview.files, captures.artifactFiles); assert.deepEqual(preview.errors, []); assert.deepEqual(captures.errors, []);
assert.equal(critique.preferredVariantOrTie, 'B'); assert.equal(critique.inspectedFiles.filter(file => file.endsWith('.png')).length, 22);
assert.equal(component.status, 'CAPTURED'); assert.equal(componentCritique.overallRanking.preferredVariant, 'A');
assert.equal(componentCritique.limitations.inspectedImages.length, 17);
assert.equal(profile.status, 'MEASURED'); assert.equal(profile.trials.length, 12);
for (const key of ['storyHiddenAtlasSuspended', 'storySourceNavigation', 'storyCameraReset', 'storyRawCanvasRepeat', 'storyMotionPauseAndReducedMotion', 'disposal']) assert.equal(preview.checks[key], true);
const unitText = await readFile(path.join(scratch, 'overnight-06-unit.tap'), 'utf8');
assert.match(unitText, /\bpass 19\b/); assert.match(unitText, /\bfail 0\b/);
for (const variant of component.variants) for (const file of [...variant.sources, ...variant.captures]) {
  assert.equal(hash(await readFile(path.join(scratch, 'overnight-berth-poc-02', variant.id, file.file))), file.sha256);
}
await mkdir(destination, { recursive: false });
for (const [from, to] of [
  ['overnight-06-berth-contact-02', 'snapshot'], ['overnight-06-preview-check-02', 'evidence'],
  ['overnight-06-smoke-02', 'smoke'], ['overnight-06-captures-02', 'captures'],
  ['overnight-05-story-harbor-03', 'diagnostics\\base-deployment'],
  ['overnight-berth-poc-01', 'diagnostics\\poc-01-setup-failed'], ['overnight-berth-poc-02', 'diagnostics\\poc-02'],
  ['overnight-06-berth-contact', 'prior-candidate\\snapshot'], ['overnight-06-preview-check', 'prior-candidate\\evidence'],
  ['overnight-06-captures', 'prior-candidate\\captures'], ['overnight-06-smoke', 'prior-candidate\\smoke'],
  ['overnight-berth-profile-01', 'performance\\01-incomplete-paused-story'],
  ['overnight-berth-profile-02', 'performance\\02-unbatched-abba'],
  ['overnight-berth-profile-03', 'performance\\03-batched-abba'],
]) await cp(path.join(scratch, from), path.join(destination, to), { recursive: true, errorOnExist: true, force: false });
for (const [name, folder] of [
  ['overnight-checkpoint-blind-06b', 'critique'],
  ['overnight-checkpoint-blind-06', 'prior-candidate\\critique'],
  ['overnight-berth-blind-01', 'diagnostics\\critique'],
]) {
  const target = path.join(destination, folder); await mkdir(target);
  await cp(path.join(scratch, name), path.join(target, 'packet'), { recursive: true, errorOnExist: true, force: false });
  for (const suffix of ['mapping', 'critique']) await cp(path.join(scratch, `${name}-${suffix}.json`), path.join(target, `${suffix}.json`), { errorOnExist: true, force: false });
  for (const file of await json(`${name}-mapping.json`)) assert.equal(hash(await readFile(path.join(target, 'packet', file.file))), file.sha256);
}
await mkdir(path.join(destination, 'adapters'));
for (const file of ['overnight-berth-detail.mjs', 'overnight-berth-poc.mjs', 'overnight-berth-packet.py',
  'overnight-berth-profile.mjs', 'overnight-checkpoint-packet-06.py', 'overnight-publish-06.mjs',
  'overnight-06-unit.tap', 'overnight-06-preview-check.log', 'overnight-06-preview-check-02.log']) {
  await cp(path.join(scratch, file), path.join(destination, 'adapters', file), { errorOnExist: true, force: false });
}
await mkdir(path.join(destination, 'source'));
for (const folder of ['src', 'scripts', 'tests']) await cp(path.join(root, 'apps', 'carbon-harbor', folder), path.join(destination, 'source', folder), { recursive: true, errorOnExist: true, force: false });
await cp(path.join(root, 'apps', 'carbon-harbor', 'README.md'), path.join(destination, 'source', 'README.md'), { errorOnExist: true, force: false });
for (const file of preview.files) assert.equal(hash(await readFile(path.join(destination, 'snapshot', file.path))), file.sha256);
for (const file of await readdir(path.join(destination, 'source', 'src'))) assert.equal(hash(await readFile(path.join(destination, 'source', 'src', file))), hash(await readFile(path.join(destination, 'snapshot', file))));
for (const frame of captures.frames) assert.equal(hash(await readFile(path.join(destination, 'captures', frame.file))), frame.sha256);
const prior = await json('overnight-06-captures\\captures.json');
for (const file of prior.artifactFiles) assert.equal(hash(await readFile(path.join(destination, 'prior-candidate', 'snapshot', file.path))), file.sha256);
for (const frame of prior.frames) assert.equal(hash(await readFile(path.join(destination, 'prior-candidate', 'captures', frame.file))), frame.sha256);
const priorFrames = new Map(prior.frames.map(frame => [frame.file, frame.sha256]));
const changedFrames = captures.frames.filter(frame => frame.sha256 !== priorFrames.get(frame.file)).map(frame => frame.file);
const artifactFileManifestSha256 = hash(await readFile(path.join(destination, 'evidence', 'artifact-files.json')));
const status = {
  scope: 'Supplemental retained visual improvement with unresolved motion-cost risk; not canonical acceptance',
  savedAt: new Date().toISOString(), accepted: false, sourceBuild: 'overnight-06-berth-contact-02',
  originalCanonicalStatus: 'CAPPED / ELAPSED_LIMIT',
  decision: 'Retain the visually preferred connected berth and slimmer loading drop. Fresh final integrated22-image critic prefers B modestly for installation/Story; overview, finance and shipment tied. No new visible regression established. Reference craft remains unmet, and moving performance is not established as equivalent to the previous checkpoint.',
  changes: [
    'Connect the working quay to the main apron and match its height/depth, replacing a detached low shelf.',
    'Seat smaller mooring fittings on the actual working surface; add seaward rubber fenders, access ladder and real vessel-transform mooring curves.',
    'Shorten/narrow the loading drop and lower the boom end while preserving actual rotated hatch alignment and draft clearance.',
    'Batch repeated berth hardware, retaining names and inspecting actual instance matrices in contact checks.',
    'Extend conservative quay clearance bounds to include the connected apron. Existing hull, vessel proportions, fixtures, water and UI remain unchanged.',
  ],
  evidence: {
    unitTestsPassed: 19, unitTestsFailed: 0, unitScope: 'Geometry/model modules before batching-only revision; final actual browser checks include batched geometry.',
    totalFrames: 56, frozenFrames: 27, nativeFrames: 29, smokeViews: 20,
    actualPortConfigurations: 20, actualGroundConfigurations: 5, componentVariants: 3, componentExactRawRepeats: 6,
    previewChecks: preview.checks, artifactFileManifest: 'evidence\\artifact-files.json', artifactFileManifestSha256,
    componentCritique: 'diagnostics\\critique\\critique.json', integratedCritique: 'critique\\critique.json',
    priorIntegratedCritique: 'prior-candidate\\critique\\critique.json',
    batchedVsPriorImageIdentity: { exactFrames: 56 - changedFrames.length, totalFrames: 56, changedFrames,
      limitation: 'Hash comparison only; changed frames are not declared harmless or attributed to batching without pixel-level diagnosis. Final build has its own complete captures and fresh judgment.' },
  },
  failuresAndRepairs: [
    'PoC01 setup failed before rendering because multiline substitutions used LF against CRLF deployment source. Exact failed adapter retained; PoC02 uses a new directory and verified replacement assertions.',
    'First ABBA profile stopped on the paused Story state after completing two control trials. It did not measure moving Story. Original report and adapter retained; next unique run explicitly resumes the actual Story camera.',
    'First complete ABBA showed installation browser p95 control50/50ms versus candidate67/83ms; route and Story broadly tied. This prompted batching named repeated fittings rather than dismissing the slower result.',
    'Second complete ABBA after batching showed control installation50/83ms versus candidate67/83ms; host/order variation is evident. This does not establish performance equivalence or erase the earlier adverse result.',
    'Initial candidate deployment, complete56captures, preview checks, motion video and original22-image integrated critique retained separately from the final candidate.',
  ],
  performance: {
    method: 'Actual moving1920x1080 CSS nativeDPR2 ABBA, no simultaneous recording/capture. Four active normal previews plus route atlas; one Story harbor and no hidden atlas renders.',
    trials: profile.trials.map(({ variant, scenario, browser, miniature, activeModels }) => ({ variant, scenario, browser, miniature, activeModels })),
    finalPreviewMeasurements: preview.performance.map(({ scenario, deviceDpr, previewRenders, visiblePreviews, p95, max }) => ({ scenario, deviceDpr, previewRenders, visiblePreviews, p95, max })),
    limitation: 'Residual installation slowdown cannot be ruled out. Native route p95~83-100ms and Story~34-50ms are not claims of fluid motion or human comfort. Keep prior checkpoint available; visual preference does not overrule required performance gates.',
  },
  remaining: [
    'Primary vessel proportions, receiving-hold geometry, cargo handling silhouettes and uniform material response remain below reference craft.',
    'Mooring curves and fender fixtures improve relationships, but exact hull/fender compression and real engineering correctness are not simulated.',
    'Next bounded asset hypothesis: a clearly open receiving hold with meaningful deck/cover construction, using existing hull and actual spout transform; do not change all vessel proportions at once.',
    'Wide setting remains sparse and water/contact treatment simplified. Story source card remains a summary rather than detailed document reproduction.',
    'Earlier tiny full-page text-edge repeat differences and candidate14 differences remain cause-unresolved; canonical run, calibration and approval unchanged.',
    'No git staging, commit or push.',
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
console.log(JSON.stringify({ destination, files: inventory.length, changedFrames, artifactFileManifest: 'evidence\\artifact-files.json',
  artifactFileManifestSha256, packageFileManifest: 'package-files.json', packageFileManifestSha256: hash(bytes) }));
