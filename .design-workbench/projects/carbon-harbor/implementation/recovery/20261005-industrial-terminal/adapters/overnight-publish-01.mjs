import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = path.dirname(fileURLToPath(import.meta.url)), root = 'D:\\AMA-Capstone';
const recovery = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation', 'recovery');
const destination = path.join(recovery, '20261005-industrial-terminal');
const json = async file => JSON.parse(await readFile(path.join(scratch, file)));
const preview = await json('overnight-01-preview-check\\preview-check.json');
const captures = await json('overnight-01-captures\\captures.json');
const smoke = await json('overnight-01-smoke\\smoke.json');
const critique = await json('overnight-checkpoint-blind-01-critique.json');
const unit = await json('overnight-01-unit.json');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
assert.equal(preview.status, 'PASS'); assert.equal(captures.status, 'CAPTURED');
assert.equal(captures.frames.length, 56); assert.deepEqual(preview.files, captures.artifactFiles);
assert.equal(preview.checks.actualPortGeometry.length, 20); assert.equal(unit.passed, 28);
assert.equal(critique.preferredVariantOrTie, 'A'); assert.equal(critique.inspectedFiles.length, 15);
assert.deepEqual(preview.errors, []); assert.deepEqual(captures.errors, []);
await mkdir(destination, { recursive: false });
for (const [from, to] of [
  ['overnight-01-terminal', 'snapshot'], ['overnight-01-preview-check', 'evidence'],
  ['overnight-01-smoke', 'smoke'], ['overnight-01-captures', 'captures'],
  ['six-hour-13-regional-relief', 'experiments\\base-deployment'],
  ['overnight-maritime-poc-01', 'experiments\\maritime-01-invalid-locator'],
  ['overnight-maritime-poc-02', 'experiments\\maritime-02-invalid-installation'],
  ['overnight-maritime-poc-03', 'experiments\\maritime-03'],
  ['overnight-industrial-poc-01', 'experiments\\industrial-01'],
  ['overnight-industrial-poc-02', 'experiments\\industrial-02'],
  ['overnight-differences-01', 'experiments\\depth-difference-classification'],
]) await cp(path.join(scratch, from), path.join(destination, to), { recursive: true, errorOnExist: true, force: false });
await mkdir(path.join(destination, 'adapters'));
for (const file of ['overnight-evidence-packet.py', 'overnight-maritime-poc.mjs',
  'overnight-bulk-terminal-component.mjs', 'overnight-industrial-poc.mjs', 'overnight-industrial-packet.py',
  'overnight-checkpoint-packet.py', 'overnight-publish-01.mjs']) {
  await cp(path.join(scratch, file), path.join(destination, 'adapters', file), { errorOnExist: true, force: false });
}
for (const name of ['overnight-native-01', 'overnight-industrial-blind-01', 'overnight-checkpoint-blind-01']) {
  const target = path.join(destination, 'critiques', name);
  await mkdir(target, { recursive: true });
  await cp(path.join(scratch, name), path.join(target, 'packet'), { recursive: true, errorOnExist: true, force: false });
  for (const suffix of ['mapping', 'critique']) {
    await cp(path.join(scratch, `${name}-${suffix}.json`), path.join(target, `${suffix}.json`), { errorOnExist: true, force: false });
  }
}
await cp(path.join(scratch, 'overnight-01-unit.json'), path.join(destination, 'evidence', 'unit.json'), { errorOnExist: true, force: false });
await mkdir(path.join(destination, 'source'));
for (const folder of ['src', 'scripts', 'tests']) {
  await cp(path.join(root, 'apps', 'carbon-harbor', folder), path.join(destination, 'source', folder), { recursive: true, errorOnExist: true, force: false });
}
await cp(path.join(root, 'apps', 'carbon-harbor', 'README.md'), path.join(destination, 'source', 'README.md'), { errorOnExist: true, force: false });
for (const file of preview.files) assert.equal(hash(await readFile(path.join(destination, 'snapshot', file.path))), file.sha256);
for (const frame of captures.frames) assert.equal(hash(await readFile(path.join(destination, 'captures', frame.file))), frame.sha256);
const status = {
  scope: 'Supplemental retained checkpoint; original canonical run remains terminal',
  savedAt: new Date().toISOString(), accepted: false, sourceBuild: 'overnight-01-terminal',
  originalCanonicalStatus: 'CAPPED / ELAPSED_LIMIT',
  changes: [
    'Coherent bulk silo, hopper, catwalk, conveyor and service buildings replace overlapping generic bulk-port gantries.',
    'Model builders share the actual berth transform: loading spout aligns with a real scaled/rotated hatch while retaining deck clearance.',
    'Graded inset service apron, continuous road and warehouse context; existing Sines/Barcelona rear structures are not overlapped.',
    'Quieter surface color variation; previous renderer/light settings retained because the independent comparison did not establish a decisive lighting winner.',
  ],
  evidence: {
    unit, smoke, totalFrames: 56, frozenFrames: 27, nativeFrames: 29,
    actualGeometryConfigurations: 20, previewChecks: preview.checks,
    performance: preview.performance,
    independentIntegratedPreference: 'A / overnight-01-terminal',
    independentReferenceCraftMet: false,
    artifactFileManifestSha256: hash(await readFile(path.join(destination, 'evidence', 'artifact-files.json'))),
  },
  retainedDiagnostics: [
    'Maritime attempt01 failed due to a moved-canvas locator; attempt02 had invalid installation selection; both retained.',
    'Maritime attempt03 valid captures, but lofted hull remains unadopted and not geometry-validated.',
    'Industrial attempt01 improved massing but showed inconsistent tops and interrupted road; attempt02 corrected them.',
    'Fresh component critic prefers grounded campus/clear process hierarchy; soft-light variant ties, so original lighting is retained.',
    'Fresh integrated critic prefers this checkpoint with no severe new observed defect, but calls progress modest and below the reference.',
    'Depth-order candidate14 remains unadopted. Exact tiny pixel differences classified; causes remain unproven.',
    'All modified-response experiments are reconstructible from retained base-deployment plus each variant module; source module bytes and capture hashes retained.',
  ],
  limitations: [
    'Not premium-reference parity or human accepted; native thin-edge aliasing, blocky fittings, water contact and vessel finish remain.',
    'Story keeps a disconnected inset and existing unused space; this checkpoint does not claim to solve Story composition.',
    'Terrain hierarchy and isolated miniature-platform framing remain below the approved intent.',
    'Observed performance on shared Intel Iris Xe host is not controlled causal proof or human-comfort evidence.',
    '56captures and supplemental checks are not a new canonical evaluation; no acceptance threshold or terminal-run state changed.',
  ],
};
await writeFile(path.join(destination, 'status.json'), JSON.stringify(status, null, 2) + '\n', { flag: 'wx' });
const inventory = [];
for (const entry of await readdir(destination, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
  const file = path.join(entry.parentPath, entry.name);
  inventory.push({ path: path.relative(destination, file), sha256: hash(await readFile(file)) });
}
await writeFile(path.join(destination, 'package-files.json'), JSON.stringify(inventory, null, 2) + '\n', { flag: 'wx' });
const progressPath = path.join(recovery, '20261005-overnight', 'progress.json');
const progress = JSON.parse(await readFile(progressPath));
progress.updatedAt = new Date().toISOString();
const experiment = progress.experiments.find(item => item.id === '04-coherent-industrial-terminal');
experiment.status = 'RETAINED_UNACCEPTED_CHECKPOINT';
experiment.independentIntegratedCritique = 'Fresh image-only critic prefers new build; modest structural progress, not reference craft';
experiment.retainedAt = destination;
progress.snapshots.push({
  id: '20261005-industrial-terminal', build: 'overnight-01-terminal', status: 'SUPPLEMENTAL_UNACCEPTED',
  frozenAndNativeFrames: 56, smokeViewsPassed: 20, actualGeometryConfigurations: 20,
  live: 'http://127.0.0.1:50750/snapshots/20261005-industrial-terminal/index.html',
  video: 'http://127.0.0.1:50750/watch/20261005-industrial-terminal',
});
progress.latestSupplementalCheckpoint = '20261005-industrial-terminal';
await writeFile(progressPath, JSON.stringify(progress, null, 2) + '\n');
console.log(JSON.stringify({ destination, files: inventory.length, manifestHash: status.evidence.artifactFileManifestSha256 }));
