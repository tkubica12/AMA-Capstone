import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = path.dirname(fileURLToPath(import.meta.url)), root = 'D:\\AMA-Capstone';
const recovery = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation', 'recovery');
const destination = path.join(recovery, '20261005-story-harbor');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = async file => JSON.parse(await readFile(path.join(scratch, file)));
const preview = await json('overnight-05-preview-check-04\\preview-check.json');
const captures = await json('overnight-05-captures\\captures.json'), smoke = await json('overnight-05-smoke\\smoke.json');
const critique = await json('overnight-checkpoint-blind-05-critique.json');
const component = await json('overnight-story-harbor-poc-02\\report.json'), componentCritique = await json('overnight-story-harbor-blind-01-critique.json');
assert.equal(preview.status, 'PASS'); assert.equal(captures.status, 'CAPTURED'); assert.equal(captures.frames.length, 56);
assert.equal(smoke.result, 'PASS'); assert.equal(smoke.views, 20);
assert.deepEqual(preview.files, captures.artifactFiles); assert.deepEqual(preview.errors, []); assert.deepEqual(captures.errors, []);
assert.equal(critique.preferredVariantOrTie, 'A');
assert.equal(critique.inspectedFiles.filter(file => file.endsWith('.png')).length, 21);
assert.equal(component.status, 'CAPTURED'); assert.equal(componentCritique.preferredVariant, 'A');
assert.equal(componentCritique.inspectedImages.length, 13);
for (const key of ['storyHiddenAtlasSuspended', 'storySourceNavigation', 'storyCameraReset', 'storyRawCanvasRepeat', 'storyMotionPauseAndReducedMotion', 'disposal']) assert.equal(preview.checks[key], true);
const unitText = await readFile(path.join(scratch, 'overnight-05-unit.tap'), 'utf8');
assert.match(unitText, /\bpass 11\b/); assert.match(unitText, /\bfail 0\b/);
for (const variant of component.variants) for (const file of [...variant.sources, ...variant.captures]) {
  assert.equal(hash(await readFile(path.join(scratch, 'overnight-story-harbor-poc-02', variant.id, file.file))), file.sha256);
  if (file.rawCanvasFile) assert.equal(hash(await readFile(path.join(scratch, 'overnight-story-harbor-poc-02', variant.id, file.rawCanvasFile))), file.rawCanvasSha256);
}
await mkdir(destination, { recursive: false });
for (const [from, to] of [
  ['overnight-05-story-harbor-03', 'snapshot'], ['overnight-05-preview-check-04', 'evidence'],
  ['overnight-05-smoke', 'smoke'], ['overnight-05-captures', 'captures'],
  ['overnight-04-terminal-context', 'diagnostics\\base-deployment'],
  ['overnight-story-harbor-poc-01', 'diagnostics\\poc-01-failed-repeat'],
  ['overnight-story-harbor-poc-02', 'diagnostics\\poc-02'],
  ['overnight-05-story-harbor', 'failed-attempts\\build-01'],
  ['overnight-05-story-harbor-02', 'failed-attempts\\build-02'],
  ['overnight-05-preview-check', 'failed-attempts\\checks-01-browser-timeout'],
  ['overnight-05-preview-check-02', 'failed-attempts\\checks-02-short-layout'],
  ['overnight-05-preview-check-03', 'failed-attempts\\checks-03-narrow-suspension'],
]) await cp(path.join(scratch, from), path.join(destination, to), { recursive: true, errorOnExist: true, force: false });
for (const [name, folder] of [['overnight-checkpoint-blind-05', 'critique'], ['overnight-story-harbor-blind-01', 'diagnostics\\critique']]) {
  const target = path.join(destination, folder); await mkdir(target);
  await cp(path.join(scratch, name), path.join(target, 'packet'), { recursive: true, errorOnExist: true, force: false });
  for (const suffix of ['mapping', 'critique']) await cp(path.join(scratch, `${name}-${suffix}.json`), path.join(target, `${suffix}.json`), { errorOnExist: true, force: false });
  for (const file of await json(`${name}-mapping.json`)) assert.equal(hash(await readFile(path.join(target, 'packet', file.file))), file.sha256);
}
await mkdir(path.join(destination, 'adapters'));
for (const file of ['overnight-story-harbor-poc.mjs', 'overnight-story-harbor-packet.py', 'overnight-checkpoint-packet-05.py', 'overnight-publish-05.mjs']) {
  await cp(path.join(scratch, file), path.join(destination, 'adapters', file), { errorOnExist: true, force: false });
}
for (const file of ['overnight-05-unit.tap', 'overnight-05-preview-check-03.log', 'overnight-05-preview-check-04.log']) {
  await cp(path.join(scratch, file), path.join(destination, 'adapters', file), { errorOnExist: true, force: false });
}
await mkdir(path.join(destination, 'source'));
for (const folder of ['src', 'scripts', 'tests']) await cp(path.join(root, 'apps', 'carbon-harbor', folder), path.join(destination, 'source', folder), { recursive: true, errorOnExist: true, force: false });
await cp(path.join(root, 'apps', 'carbon-harbor', 'README.md'), path.join(destination, 'source', 'README.md'), { errorOnExist: true, force: false });
for (const file of preview.files) assert.equal(hash(await readFile(path.join(destination, 'snapshot', file.path))), file.sha256);
for (const file of await readdir(path.join(destination, 'source', 'src'))) assert.equal(hash(await readFile(path.join(destination, 'source', 'src', file))), hash(await readFile(path.join(destination, 'snapshot', file))));
for (const frame of captures.frames) assert.equal(hash(await readFile(path.join(destination, 'captures', frame.file))), frame.sha256);
for (const [reportPath, buildPath] of [
  ['failed-attempts\\checks-01-browser-timeout', 'failed-attempts\\build-01'],
  ['failed-attempts\\checks-02-short-layout', 'failed-attempts\\build-01'],
  ['failed-attempts\\checks-03-narrow-suspension', 'failed-attempts\\build-02'],
]) {
  const report = JSON.parse(await readFile(path.join(destination, reportPath, 'preview-check.json')));
  assert.equal(report.status, 'FAIL');
  for (const file of report.files) assert.equal(hash(await readFile(path.join(destination, buildPath, file.path))), file.sha256);
}
const artifactFileManifestSha256 = hash(await readFile(path.join(destination, 'evidence', 'artifact-files.json')));
const status = {
  scope: 'Supplemental retained checkpoint; original canonical run remains terminal',
  savedAt: new Date().toISOString(), accepted: false, sourceBuild: 'overnight-05-story-harbor-03',
  originalCanonicalStatus: 'CAPPED / ELAPSED_LIMIT',
  decision: 'Retain modest integrated improvement: anonymous A is this candidate, B is terminal-context-02. Story composition improves clearly; four other paired main surfaces are visually tied. No reference craft or human acceptance.',
  changes: [
    'One genuine linked harbor scene replaces regional atlas plus inset duplication in desktop Evidence Story.',
    'Lower bounded camera with asymmetric framing leaves source content on the left; hidden atlas stops rendering.',
    'Camera offsets reset for cached ordinary previews; actual camera poses and offsets now accompany capture metadata.',
    'Compact medium/short desktop evidence layouts keep source action, owner, request-not-sent and authority boundaries visible. Supplier label moves above the vessel.',
    'Narrow screens explicitly suspend the illustration and restore atlas/text context. Breakpoint changes, source inspection/return, pause and reduced motion remain wired.',
    'Existing underlying terminal, vessel, water materials and business fixtures are unchanged. Composition improvement is not claimed as asset-realism improvement.',
  ],
  humanFeedback: {
    statement: 'Images are improving, but still far from the reference 4K detail and realism; keep driving improvement.',
    source: 'User message during this experiment', objectiveScore: null, approval: false,
  },
  evidence: {
    unitTestsPassed: 11, unitTestsFailed: 0,
    totalFrames: 56, frozenFrames: 27, nativeFrames: 29, smokeViews: 20,
    actualPortConfigurations: 20, actualGroundConfigurations: 5,
    componentVariants: 3, componentCaptureFrames: 18, componentNativeRawCanvasRepeats: 6,
    previewChecks: preview.checks,
    artifactFileManifest: 'evidence\\artifact-files.json', artifactFileManifestSha256,
    componentCritique: 'diagnostics\\critique\\critique.json', integratedCritique: 'critique\\critique.json',
  },
  failuresAndRepairs: [
    'PoC01 stopped on exact full-page repeat mismatch: 219 changed headline-edge pixels, maximum channel delta2. Actual original images/report/adapter retained.',
    'PoC02 separates raw 3D canvas identity from composited screenshot identity. All six 0-12-0 raw canvas repeats exact; full-frame 1920 repeats still differ by19/104/143 tiny text-edge pixels. Cause not proven; no claim of exact full-page determinism. Both screenshots and original reports retained.',
    'Integrated first browser check timed out waiting for preview renders; its diagnostic screenshot also timed out. Original failure report retained. A lingering verified test GPU process exited before attempted cleanup. Same build retry reached responsive assertions; no renderer flags or security controls changed.',
    'Build01 exposed source-action clipping at1280x720. Build02 compact two-column evidence layout repaired it, then revealed a pre-existing narrow CSS specificity issue showing a supposedly hidden miniature.',
    'Build03 explicitly hides the miniature below1200px; complete checks pass. All three deployment identities and failed reports are preserved separately, never recaptured or retrofitted.',
  ],
  performance: {
    method: 'Actual animated 1920x1080 CSS workloads, DPR1/2, installed Edge hardware path. One Story background or four normal insets. Separate from video recording. Not an ABBA comparison.',
    observations: preview.performance.map(({ scenario, deviceDpr, previewRenders, visiblePreviews, p95, max }) => ({ scenario, deviceDpr, previewRenders, visiblePreviews, p95, max })),
    limitation: 'Story native DPR2 browser p95 about33.6ms, max50.2ms. Installation DPR1 contained an1183ms stall; all observations retained. No human comfort, causal improvement or general stable-FPS claim.',
  },
  remaining: [
    'Reference-quality asset realism remains unmet: vessel/loader scale impression, material identity, berth/mooring contact, water shadows and barren hinterland are visible deficits.',
    'Story loses its regional locator backdrop; supplier caption remains, while explicit port/country context could improve orientation.',
    'Source excerpt remains a sparse summary; original source/authority semantics unchanged.',
    'Next bounded hypothesis: improve one coherent ship-loader-quay junction, measuring visible relationships before adding microdetail. Do not re-adopt the previously rejected tapered-hull integration without new evidence.',
    'Canonical caps, calibration and approval remain unchanged; no git staging, commit or push.',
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
