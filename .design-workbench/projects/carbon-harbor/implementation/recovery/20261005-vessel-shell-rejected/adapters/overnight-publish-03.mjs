import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = path.dirname(fileURLToPath(import.meta.url)), root = 'D:\\AMA-Capstone';
const recovery = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation', 'recovery');
const destination = path.join(recovery, '20261005-vessel-shell-rejected');
const json = async file => JSON.parse(await readFile(path.join(scratch, file)));
const preview = await json('overnight-03-preview-check\\preview-check.json'), captures = await json('overnight-03-captures\\captures.json');
const smoke = await json('overnight-03-smoke\\smoke.json'), critique = await json('overnight-checkpoint-blind-03-critique.json');
const unitLog = await readFile(path.join(scratch, 'overnight-03-unit.tap'), 'utf8');
const unit = { command: "node --test --test-name-pattern='actual hull' apps\\carbon-harbor\\tests\\geometry.test.mjs",
  passed: Number(unitLog.match(/\bpass\s+(\d+)/)?.[1]), failed: Number(unitLog.match(/\bfail\s+(\d+)/)?.[1]), log: 'unit.tap' };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
assert.equal(preview.status, 'PASS'); assert.equal(captures.status, 'CAPTURED');
assert.equal(captures.frames.length, 56); assert.deepEqual(preview.files, captures.artifactFiles);
assert.equal(preview.checks.actualPortGeometry.length, 20); assert.equal(unit.passed, 2); assert.equal(unit.failed, 0);
assert.equal(smoke.result, 'PASS'); assert.equal(smoke.views, 20);
assert.equal(critique.inspectedFiles.length, 20);
assert.deepEqual(preview.errors, []); assert.deepEqual(captures.errors, []);
for (const check of preview.checks.actualPortGeometry) {
  assert.equal(check.hatchDeckSupport.length, 16); assert.ok(check.hatchDeckSupport.every(Boolean));
  assert.equal(check.craneDeckGaps.length, check.detail ? 3 : 0);
}
await mkdir(destination, { recursive: false });
for (const [from, to] of [
  ['overnight-03-vessel', 'snapshot'], ['overnight-03-preview-check', 'evidence'],
  ['overnight-03-smoke', 'smoke'], ['overnight-03-captures', 'captures'],
]) await cp(path.join(scratch, from), path.join(destination, to), { recursive: true, errorOnExist: true, force: false });
await mkdir(path.join(destination, 'adapters'));
for (const file of ['overnight-checkpoint-packet-03.py', 'overnight-publish-03.mjs']) {
  await cp(path.join(scratch, file), path.join(destination, 'adapters', file), { errorOnExist: true, force: false });
}
const name = 'overnight-checkpoint-blind-03', target = path.join(destination, 'critique');
await mkdir(target);
await cp(path.join(scratch, name), path.join(target, 'packet'), { recursive: true, errorOnExist: true, force: false });
for (const suffix of ['mapping', 'critique']) {
  await cp(path.join(scratch, `${name}-${suffix}.json`), path.join(target, `${suffix}.json`), { errorOnExist: true, force: false });
}
const mapping = await json(`${name}-mapping.json`);
for (const item of mapping) assert.equal(hash(await readFile(path.join(target, 'packet', item.file))), item.sha256);
await cp(path.join(scratch, 'overnight-03-unit.tap'), path.join(destination, 'evidence', 'unit.tap'), { errorOnExist: true, force: false });
await writeFile(path.join(destination, 'evidence', 'unit.json'), JSON.stringify(unit, null, 2) + '\n', { flag: 'wx' });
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
  savedAt: new Date().toISOString(), accepted: false, sourceBuild: 'overnight-03-vessel',
  originalCanonicalStatus: 'CAPPED / ELAPSED_LIMIT',
  decision: 'NOT_ADOPTED: integrated blind comparison prefers previous water-contact build B over candidate A',
  criticDisagreement: 'Fresh component comparison preferred tapered shell. Fresh integrated20-image comparison instead preferred production hull. Both original judgments retained; no score averaging or human acceptance inferred.',
  changes: [
    'Closed continuous hull/deck in both actual model tiers, tapered waterline, raked bow and upper flare. Separate deck-edge normals avoid smearing vertical-side normals across the deck.',
    'Waterline paint on actual shell replaces oversized second hull; remove stacked foredeck/central slabs and detached panel ticks.',
    'Existing cargo-hatch coordinates preserved and actual hatches named for verification. Crane pedestal bases meet the continuous deck.',
    'No water-shadow experiment adopted; inset lighting, reflection settings, fixture data, terrain and camera behavior unchanged.',
  ],
  evidence: {
    unit, smoke, totalFrames: 56, frozenFrames: 27, nativeFrames: 29,
    actualGeometryConfigurations: 20, hatchCornerSupportChecks: 320, craneBaseSupportChecks: 30,
    previewChecks: preview.checks, performance: preview.performance,
    independentIntegratedCritique: critique,
    artifactFileManifestSha256: hash(await readFile(path.join(destination, 'evidence', 'artifact-files.json'))),
  },
  diagnostics: ['20261005-light-form-diagnostic-02', '20261005-vessel-shell-diagnostic-02', '20261005-vessel-shell-diagnostic-03'].map(name => ({
    relativePackage: `..\\${name}`,
  })),
  limitations: [
    'Demonstrated component improvement does not establish reference parity, canonical PASS or human acceptance.',
    'Angular shoulders, blocky accommodation, uniform material treatment, hard water shadows and disconnected Story composition remain.',
    'Integrated performance is shared-host observational evidence, not controlled causal proof or human comfort.',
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
console.log(JSON.stringify({ destination, files: inventory.length, manifestHash: status.evidence.artifactFileManifestSha256 }));
