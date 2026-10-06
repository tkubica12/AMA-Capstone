import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = path.dirname(fileURLToPath(import.meta.url)), root = 'D:\\AMA-Capstone';
const recovery = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation', 'recovery');
const destination = path.join(recovery, '20261005-terminal-context-02');
const json = async file => JSON.parse(await readFile(path.join(scratch, file)));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const preview = await json('overnight-04-preview-check\\preview-check.json'), captures = await json('overnight-04-captures\\captures.json');
const smoke = await json('overnight-04-smoke\\smoke.json'), critique = await json('overnight-checkpoint-blind-04-critique.json');
const repeat = await json('overnight-04-port-repeat\\report.json'), profile = await json('overnight-terminal-context-profile-01\\report.json');
const component = await json('overnight-terminal-context-poc-01\\report.json');
const unitLog = await readFile(path.join(scratch, 'overnight-04-unit.tap'), 'utf8');
const unit = { command: "node --test --test-reporter=tap --test-name-pattern='actual beveled hull' apps\\carbon-harbor\\tests\\geometry.test.mjs",
  passed: Number(unitLog.match(/\bpass\s+(\d+)/)?.[1]), failed: Number(unitLog.match(/\bfail\s+(\d+)/)?.[1]), log: 'unit.tap' };
assert.equal(preview.status, 'PASS'); assert.equal(captures.status, 'CAPTURED'); assert.equal(captures.frames.length, 56);
assert.deepEqual(preview.files, captures.artifactFiles); assert.deepEqual(repeat.files, preview.files);
assert.equal(repeat.status, 'PASS'); assert.equal(repeat.frames.length, 15);
assert.equal(profile.status, 'MEASURED'); assert.equal(profile.trials.length, 8);
assert.equal(component.status, 'CAPTURED'); assert.equal(critique.preferredVariantOrTie, 'B');
assert.equal(preview.checks.actualPortGeometry.length, 20); assert.equal(preview.checks.actualTerminalGround.length, 5);
assert.equal(unit.passed, 1); assert.equal(unit.failed, 0); assert.equal(smoke.result, 'PASS'); assert.equal(smoke.views, 20);
assert.equal(critique.inspectedFiles.length, 20); assert.deepEqual(preview.errors, []); assert.deepEqual(captures.errors, []);
assert.deepEqual(repeat.errors, []); assert.deepEqual(profile.errors, []); assert.deepEqual(component.errors, []);
for (const variant of component.variants) for (const file of [...variant.sources, ...variant.captures]) {
  assert.equal(hash(await readFile(path.join(scratch, 'overnight-terminal-context-poc-01', variant.id, file.file))), file.sha256);
}
await mkdir(destination, { recursive: false });
for (const [from, to] of [
  ['overnight-04-terminal-context', 'snapshot'], ['overnight-04-preview-check', 'evidence'],
  ['overnight-04-smoke', 'smoke'], ['overnight-04-captures', 'captures'],
  ['overnight-04-port-repeat', 'port-repeat'], ['overnight-terminal-context-profile-01', 'moving-profile'],
  ['overnight-terminal-context-poc-01', 'diagnostics\\experiment'], ['overnight-02-contact', 'diagnostics\\base-deployment'],
]) await cp(path.join(scratch, from), path.join(destination, to), { recursive: true, errorOnExist: true, force: false });
for (const [name, folder] of [['overnight-checkpoint-blind-04', 'critique'], ['overnight-terminal-context-blind-01', 'diagnostics\\critique']]) {
  const target = path.join(destination, folder); await mkdir(target);
  await cp(path.join(scratch, name), path.join(target, 'packet'), { recursive: true, errorOnExist: true, force: false });
  for (const suffix of name === 'overnight-checkpoint-blind-04' ? ['mapping', 'critique'] : ['mapping']) {
    await cp(path.join(scratch, `${name}-${suffix}.json`), path.join(target, `${suffix}.json`), { errorOnExist: true, force: false });
  }
  if (name === 'overnight-terminal-context-blind-01') for (const suffix of ['response.txt', 'response-provenance.json']) {
    await cp(path.join(scratch, `${name}-${suffix}`), path.join(target, `${name}-${suffix}`), { errorOnExist: true, force: false });
  }
  const mapping = await json(`${name}-mapping.json`);
  for (const item of mapping) assert.equal(hash(await readFile(path.join(target, 'packet', item.file))), item.sha256);
}
await mkdir(path.join(destination, 'adapters'));
for (const file of ['overnight-terminal-ground.mjs', 'overnight-terminal-context-poc.mjs', 'overnight-terminal-context-packet.py',
  'overnight-terminal-context-profile.mjs', 'overnight-terminal-context-repeat.mjs', 'overnight-checkpoint-packet-04.py', 'overnight-publish-04.mjs']) {
  await cp(path.join(scratch, file), path.join(destination, 'adapters', file), { errorOnExist: true, force: false });
}
await cp(path.join(scratch, 'overnight-04-unit.tap'), path.join(destination, 'evidence', 'unit.tap'), { errorOnExist: true, force: false });
await writeFile(path.join(destination, 'evidence', 'unit.json'), JSON.stringify(unit, null, 2) + '\n', { flag: 'wx' });
await mkdir(path.join(destination, 'source'));
for (const folder of ['src', 'scripts', 'tests']) {
  await cp(path.join(root, 'apps', 'carbon-harbor', folder), path.join(destination, 'source', folder), { recursive: true, errorOnExist: true, force: false });
}
await cp(path.join(root, 'apps', 'carbon-harbor', 'README.md'), path.join(destination, 'source', 'README.md'), { errorOnExist: true, force: false });
for (const file of preview.files) assert.equal(hash(await readFile(path.join(destination, 'snapshot', file.path))), file.sha256);
for (const frame of captures.frames) assert.equal(hash(await readFile(path.join(destination, 'captures', frame.file))), frame.sha256);
for (const frame of repeat.frames) assert.equal(hash(await readFile(path.join(destination, 'port-repeat', frame.file))), frame.sha256);
for (const file of await readdir(path.join(destination, 'source', 'src'))) {
  assert.equal(hash(await readFile(path.join(destination, 'source', 'src', file))), hash(await readFile(path.join(destination, 'snapshot', file))));
}
for (const [id, directory] of [['control', 'diagnostics\\base-deployment'], ['candidate', 'snapshot']]) {
  for (const file of profile.artifacts[id].files) assert.equal(hash(await readFile(path.join(destination, directory, file.path))), file.sha256);
}
const artifactFileManifestSha256 = hash(await readFile(path.join(destination, 'evidence', 'artifact-files.json')));
const status = {
  scope: 'Supplemental retained checkpoint; original canonical run remains terminal',
  savedAt: new Date().toISOString(), accepted: false, sourceBuild: 'overnight-04-terminal-context',
  originalCanonicalStatus: 'CAPPED / ELAPSED_LIMIT',
  decision: 'Retain a small integrated visual improvement, not reference parity or acceptance. B is this candidate; A is previous water-contact.',
  retentionRepair: 'First archive 20261005-terminal-context remains explicitly incomplete, with exact failed publisher and unchanged partial files. Component reviewer claimed a JSON file that was not persisted; its original returned response and missing-output provenance are retained, without reconstructing a structured judgment. Integrated critic original JSON is present.',
  changes: [
    'Continuous quay-height concrete apron, actual retaining waterfront edges and graded asphalt access connect the existing terminal to its landside context.',
    'Original procedural inland relief, subdued regional ground color and concrete/asphalt separation; existing primary terminal, ship, atlas and fixture data unchanged.',
    'Integration moved the grade behind actual warehouse corners and derives access-road geometry from the apron; addresses potential floating corner/pavement errors in the initial component prototype.',
    'Original native component comparison and exact substitutions retained separately from corrected integrated deployment. No screenshots retrofitted.',
  ],
  evidence: { unit, smoke, totalFrames: 56, frozenFrames: 27, nativeFrames: 29,
    actualPortGeometryConfigurations: 20, actualGroundConfigurations: 5, warehouseCornerSupports: 32,
    apronSamples: 100, accessGradeSamples: 155, quayHeightJoins: 5,
    nativePortRepeatCaptures: 15, exactPortRepeats: 5,
    previewChecks: preview.checks, performance: preview.performance,
    independentIntegratedCritique: critique,
    artifactFileManifest: 'evidence\\artifact-files.json', artifactFileManifestSha256 },
  performance: {
    scope: profile.scope, trials: profile.trials.map(({ variant, scenario, browser, miniature, activeModels }) => ({ variant, scenario, browser, miniature, activeModels })),
    finding: 'Strong host/order variation: installation control browser p95 33.5 then 66.6ms; candidate 50 then 66.5ms. Route p95 control99.7/83.5ms vs candidate99.9/83.4ms. No causal performance improvement or human comfort claim.',
  },
  limitations: [
    'Fresh component critic prefers candidate; fresh integrated critic confirms small installation benefit, substantial ties elsewhere. Neither reaches reference craft.',
    'Component critique is available only as its original returned response, not the requested structured JSON. See diagnostics\\critique\\overnight-terminal-context-blind-01-response-provenance.json; no replacement judgment was manufactured.',
    'Larger empty pale slab is a compositional cost. Straight adjacent shore, sparse hinterland, hard water shadows, uniform materials and duplicated Story scales remain.',
    'No canonical restart, PASS, changed acceptance boundaries or human software approval.',
    'These are synthetic representative models, not surveyed port geometry or evidence of supplier operations.',
  ],
};
await writeFile(path.join(destination, 'status.json'), JSON.stringify(status, null, 2) + '\n', { flag: 'wx' });
const inventory = [];
for (const entry of await readdir(destination, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
  const file = path.join(entry.parentPath, entry.name);
  inventory.push({ path: path.relative(destination, file), sha256: hash(await readFile(file)) });
}
inventory.sort((a, b) => a.path.localeCompare(b.path));
const packageBytes = JSON.stringify(inventory, null, 2) + '\n';
await writeFile(path.join(destination, 'package-files.json'), packageBytes, { flag: 'wx' });
for (const file of inventory) assert.equal(hash(await readFile(path.join(destination, file.path))), file.sha256);
console.log(JSON.stringify({ destination, files: inventory.length, artifactFileManifest: 'evidence\\artifact-files.json',
  artifactFileManifestSha256, packageFileManifest: 'package-files.json', packageFileManifestSha256: hash(packageBytes) }));
