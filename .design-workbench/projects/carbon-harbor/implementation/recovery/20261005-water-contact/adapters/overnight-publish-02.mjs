import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = path.dirname(fileURLToPath(import.meta.url)), root = 'D:\\AMA-Capstone';
const recovery = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation', 'recovery');
const destination = path.join(recovery, '20261005-water-contact');
const json = async file => JSON.parse(await readFile(path.join(scratch, file)));
const preview = await json('overnight-02-preview-check\\preview-check.json'), captures = await json('overnight-02-captures\\captures.json');
const smoke = await json('overnight-02-smoke\\smoke.json'), critique = await json('overnight-checkpoint-blind-02-critique.json'), unit = await json('overnight-02-unit.json');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
assert.equal(preview.status, 'PASS'); assert.equal(captures.status, 'CAPTURED');
assert.equal(captures.frames.length, 56); assert.deepEqual(preview.files, captures.artifactFiles);
assert.equal(preview.checks.actualPortGeometry.length, 20); assert.equal(unit.passed, 12);
assert.equal(preview.checks.actualWaterReflection.submergedGreenPixels, 0);
assert.equal(preview.checks.actualWaterReflection.targetDisposed, true);
assert.ok(critique.preferredVariantOrTie.startsWith('B,')); assert.equal(critique.inspectedFiles.length, 15);
assert.deepEqual(preview.errors, []); assert.deepEqual(captures.errors, []);
await mkdir(destination, { recursive: false });
for (const [from, to] of [
  ['overnight-02-contact', 'snapshot'], ['overnight-02-preview-check', 'evidence'],
  ['overnight-02-smoke', 'smoke'], ['overnight-02-captures', 'captures'],
]) await cp(path.join(scratch, from), path.join(destination, to), { recursive: true, errorOnExist: true, force: false });
await mkdir(path.join(destination, 'adapters'));
for (const file of ['overnight-checkpoint-packet-02.py', 'overnight-publish-02.mjs']) {
  await cp(path.join(scratch, file), path.join(destination, 'adapters', file), { errorOnExist: true, force: false });
}
const name = 'overnight-checkpoint-blind-02', target = path.join(destination, 'critique');
await mkdir(target);
await cp(path.join(scratch, name), path.join(target, 'packet'), { recursive: true, errorOnExist: true, force: false });
for (const suffix of ['mapping', 'critique']) {
  await cp(path.join(scratch, `${name}-${suffix}.json`), path.join(target, `${suffix}.json`), { errorOnExist: true, force: false });
}
await cp(path.join(scratch, 'overnight-02-unit.json'), path.join(destination, 'evidence', 'unit.json'), { errorOnExist: true, force: false });
await mkdir(path.join(destination, 'source'));
for (const folder of ['src', 'scripts', 'tests']) {
  await cp(path.join(root, 'apps', 'carbon-harbor', folder), path.join(destination, 'source', folder), { recursive: true, errorOnExist: true, force: false });
}
await cp(path.join(root, 'apps', 'carbon-harbor', 'README.md'), path.join(destination, 'source', 'README.md'), { errorOnExist: true, force: false });
for (const file of preview.files) assert.equal(hash(await readFile(path.join(destination, 'snapshot', file.path))), file.sha256);
for (const frame of captures.frames) assert.equal(hash(await readFile(path.join(destination, 'captures', frame.file))), frame.sha256);
for (const file of await readdir(path.join(destination, 'source', 'src'))) {
  assert.equal(hash(await readFile(path.join(destination, 'source', 'src', file))), hash(await readFile(path.join(destination, 'snapshot', file))));
}
const status = {
  scope: 'Supplemental retained checkpoint; original canonical run remains terminal',
  savedAt: new Date().toISOString(), accepted: false, sourceBuild: 'overnight-02-contact',
  originalCanonicalStatus: 'CAPPED / ELAPSED_LIMIT',
  changes: [
    'Actual clipped local scene reflections in large 3D inset views, distorted by the existing water normals and clock.',
    '768pixel reflection targets only for tiles with at least192device-pixel short edge; native display and model resolution unchanged.',
    'Preserve renderer target, viewport, scissor, clear color, background, visibility, XR and shadow-auto state, including render failure.',
    'Reflections follow existing pause, reduced-motion, hidden/offscreen suspension and disposal. Atlas, geometry, lights and business fixtures unchanged.',
  ],
  evidence: {
    unit, smoke, totalFrames: 56, frozenFrames: 27, nativeFrames: 29,
    actualGeometryConfigurations: 20, previewChecks: preview.checks, performance: preview.performance,
    independentIntegratedPreference: critique.preferredVariantOrTie, independentReferenceCraftMet: false,
    artifactFileManifestSha256: hash(await readFile(path.join(destination, 'evidence', 'artifact-files.json'))),
  },
  diagnostics: {
    relativePackage: '..\\20261005-water-contact-diagnostic',
    inventorySha256: hash(await readFile(path.join(recovery, '20261005-water-contact-diagnostic', 'package-files.json'))),
    retainedFiles: 263, includes: 'All3componentPoCs,2ABBAprofiles,2blindcriticisms, substituted modules and exact base deployment',
  },
  limitations: [
    'Narrow contact improvement, not a major composition gain, reference parity, canonical PASS or human acceptance.',
    'Hard water shadows, occasional rod-like crane reflections, uniformly treated materials, vessel form and disconnected Story composition remain.',
    'Additional reflected scene passes have a performance cost; retained ABBA profile02shows installation browserp95~17mscontrol versus33msfocused on this shared host.',
    'Profile01route was inset-only; profile02and integrated performance checks explicitly activate moving atlas simulation.',
    'Integrated performance and profiling are observational and variable, not controlled causal proof or evidence of human comfort.',
    'All56captures and supplemental checks are not a new canonical evaluation; no acceptance boundary was changed.',
  ],
};
await writeFile(path.join(destination, 'status.json'), JSON.stringify(status, null, 2) + '\n', { flag: 'wx' });
const inventory = [];
for (const entry of await readdir(destination, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
  const file = path.join(entry.parentPath, entry.name);
  inventory.push({ path: path.relative(destination, file), sha256: hash(await readFile(file)) });
}
await writeFile(path.join(destination, 'package-files.json'), JSON.stringify(inventory, null, 2) + '\n', { flag: 'wx' });
const progressPath = path.join(recovery, '20261005-overnight', 'progress.json'), progress = JSON.parse(await readFile(progressPath));
progress.updatedAt = new Date().toISOString();
const experiment = progress.experiments.find(item => item.id === '05-water-contact');
assert.ok(experiment);
experiment.status = 'RETAINED_UNACCEPTED_CHECKPOINT'; experiment.frozenAndNativeFrames = 56;
experiment.independentIntegratedCritique = critique.preferredVariantOrTie; experiment.retainedAt = destination;
experiment.remaining = 'Hard shadows across water, occasional rod-like reflections, uniform materials and toy-like vessel construction remain. Reference craft not met.';
progress.snapshots.push({
  id: '20261005-water-contact', build: 'overnight-02-contact', status: 'SUPPLEMENTAL_UNACCEPTED',
  frozenAndNativeFrames: 56, smokeViewsPassed: 20, actualGeometryConfigurations: 20,
  live: 'http://127.0.0.1:50750/snapshots/20261005-water-contact/index.html',
  video: 'http://127.0.0.1:50750/watch/20261005-water-contact',
});
progress.latestSupplementalCheckpoint = '20261005-water-contact';
progress.remaining = [
  'Reference-quality maritime form, materials, terrain/coast integration and Story composition remain unmet',
  'Next concrete hypothesis: isolate hard shadows on water from actual reflected light, then improve vessel primary form instead of more subpixel fittings',
  'Candidate14depth optimization remains unadopted, with53of56exact frames and3unexplained differences',
  'Latest live/video: http://127.0.0.1:50750/snapshots/20261005-water-contact/index.html and http://127.0.0.1:50750/watch/20261005-water-contact',
];
await writeFile(progressPath, JSON.stringify(progress, null, 2) + '\n');
console.log(JSON.stringify({ destination, files: inventory.length, manifestHash: status.evidence.artifactFileManifestSha256 }));
