import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const destination = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation', 'recovery', '20261006-stage-profile-diagnostic');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = async file => JSON.parse(await readFile(path.join(scratch, file)));
const profiles = await Promise.all(['01', '02'].map(id => json(`overnight-stage-profile-${id}\\report.json`)));
const pixels = await json('overnight-stage-pixels-01\\report.json');
assert.equal(pixels.status, 'CAPTURED_EXACT'); assert.equal(pixels.variants.length, 6); assert.equal(pixels.comparisons.length, 54);
assert.deepEqual(pixels.errors, []);
for (const [index, report] of profiles.entries()) {
  assert.equal(report.status, 'MEASURED'); assert.equal(report.trials.length, 24); assert.deepEqual(report.errors, []);
  assert.deepEqual(report.base, profiles[0].base);
  for (const [variantId, variant] of Object.entries(report.variants)) for (const file of variant.sources)
    assert.equal(hash(await readFile(path.join(scratch, `overnight-stage-profile-0${index + 1}`, variantId, file.file))), file.sha256);
  for (const trial of report.trials.filter(trial => trial.profile)) {
    assert.equal(trial.profile.gpuRequested ?? true, index === 0);
    assert.equal(trial.profile.supported, index === 0 ? true : null);
    assert.equal(trial.profile.disjointPolls, 0); assert.equal(trial.profile.skipped, 0); assert.equal(trial.profile.evicted, 0);
    assert.ok(trial.stages.length > 0); assert.ok(trial.stages.every(stage => !stage.failed));
    for (const record of trial.stages) {
      assert.ok(Number.isFinite(record.cpuMs) && record.cpuMs >= 0);
      if (record.stage !== 'copy') assert.equal(record.gpuStatus, index === 0 ? 'RESOLVED' : 'DISABLED');
    }
  }
  for (const trial of report.trials.filter(trial => trial.queryDisposal)) {
    assert.equal(trial.queryDisposal.created, trial.queryDisposal.deleted);
    assert.equal(trial.queryDisposal.pending, 0);
  }
}
for (const variant of pixels.variants) {
  assert.equal(variant.captures.length, 12);
  for (const file of variant.captures)
    assert.equal(hash(await readFile(path.join(scratch, 'overnight-stage-pixels-01', variant.id, file.file))), file.sha256);
  for (const scene of ['installation', 'story', 'vessel'])
    assert.equal(variant.captures.find(file => file.file === `${scene}-0-0-native.png`).sha256,
      variant.captures.find(file => file.file === `${scene}-0-2-native.png`).sha256);
}
for (const file of profiles[0].base.files) assert.equal(hash(await readFile(path.join(profiles[0].base.root, file.path))), file.sha256);
const sourceChecks = [];
for (const file of await readdir(path.join(root, 'apps', 'carbon-harbor', 'src'))) {
  const actual = hash(await readFile(path.join(root, 'apps', 'carbon-harbor', 'src', file)));
  assert.equal(actual, hash(await readFile(path.join(profiles[0].base.root, file))));
  sourceChecks.push({ file, sha256: actual });
}
await mkdir(destination, { recursive: false });
await cp(profiles[0].base.root, path.join(destination, 'base-deployment'), { recursive: true, errorOnExist: true, force: false });
for (const id of ['01', '02'])
  await cp(path.join(scratch, `overnight-stage-profile-${id}`), path.join(destination, 'performance', id), { recursive: true, errorOnExist: true, force: false });
await cp(path.join(scratch, 'overnight-stage-pixels-01'), path.join(destination, 'observer-pixels'), { recursive: true, errorOnExist: true, force: false });
await mkdir(path.join(destination, 'adapters'));
for (const name of ['overnight-stage-profile.mjs', 'overnight-stage-probe.mjs', 'overnight-stage-probe.test.mjs', 'overnight-stage-probe-test-results.tap', 'overnight-stage-pixels.mjs',
  'overnight-stage-profile-preflight-rejected.mjs', 'overnight-stage-profile-preflight-rejection.json', 'overnight-retain-stage-profile.mjs'])
  await cp(path.join(scratch, name), path.join(destination, 'adapters', name), { errorOnExist: true, force: false });
const effective = [];
for (const [index, report] of profiles.entries()) for (const [id, variant] of Object.entries(report.variants)) {
  const folder = path.join('performance', `0${index + 1}`, id);
  const overrides = new Set(variant.sources.map(file => file.file));
  for (const file of variant.files)
    assert.equal(hash(await readFile(path.join(destination, overrides.has(file.path) ? folder : 'base-deployment', file.path))), file.sha256);
  const file = path.join(folder, 'effective-artifact-files.json');
  effective.push({ file, sha256: hash(await readFile(path.join(destination, file))) });
}
const average = values => values.reduce((a, b) => a + b, 0) / values.length;
const statistics = profiles.flatMap((profile, index) => profile.trials.filter(trial => trial.profile).map(trial => {
  const groups = new Map();
  for (const stage of trial.stages) {
    const key = [stage.id, `${stage.width}x${stage.height}`, stage.stage].join(':');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(stage);
  }
  return { profile: `0${index + 1}`, index: trial.index, variant: trial.variant, scenario: trial.scenario,
    browser: trial.browser, frameCpu: trial.frameCpu, backingSize: trial.backingSize, batches: trial.batches,
    stages: [...groups].map(([key, rows]) => ({ key, samples: rows.length, cpuMean: average(rows.map(row => row.cpuMs)),
      gpuMean: index === 0 && rows[0].stage !== 'copy' ? average(rows.map(row => row.gpuMs)) : null,
      callsMean: average(rows.map(row => row.calls)), trianglesMean: average(rows.map(row => row.triangles)) })) };
}));
await writeFile(path.join(destination, 'stage-summary.json'), JSON.stringify(statistics, null, 2), { flag: 'wx' });
await writeFile(path.join(destination, 'status.json'), JSON.stringify({
  scope: 'Supplemental render-stage measurement, observer-effect assessment and sampled pixel noninterference; no production optimization or approval',
  savedAt: new Date().toISOString(), accepted: false, productionChanged: false, publishedCheckpointUnchanged: '20261005-receiving-hold',
  canonicalStatus: 'CAPPED / ELAPSED_LIMIT', productionSourceChecks: sourceChecks, effectiveArtifactManifests: effective,
  evidence: { profiles: 2, movingTrials: 48, rawNativeFrames: 54, fullPageFrames: 18, exactRawRepeats: 18,
    instrumentedVersusUninstrumentedNativeComparisons: 36, candidateNativeComparisonsWithHistorical: 27, viewport: [1920, 1080], dpr: 2,
    gpuExtension: 'EXT_disjoint_timer_query_webgl2 available on normal Edge path; second session explicitly disables queries, not an unsupported result',
    queryDisposal: profiles[0].trials.filter(trial => trial.queryDisposal).map(trial => trial.queryDisposal),
    queryBacklogSkips: 0, disjointPolls: 0, freshVisualCritic: 'NOT_RUN: all sampled raw observer images match their uninstrumented controls exactly',
    fullFrozenCycle: 'NOT_RUN: instrumentation-only diagnostic, not integrated implementation' },
  finding: 'Host-observed scene submission is substantial even in140x156 native card previews. These each report216-311drawcalls and roughly5-12ms host submission in observed trials, yet GPU elapsed is about0.39-0.65ms. Large Story main-pass GPU is14.03-14.65ms source07 versus16.40-16.52ms coastal; reflectionGPU0.58-0.62 versus0.76-0.89ms. Immediate UIcopy CPU is0.23-0.27ms in Story. Submission measurements include traversal, GL commands, driver waits and scheduling; neither pure-CPU attribution nor free compositor/copy GPU work is established.',
  observerEffect: 'GPU-probed installation browserp95 control66.7/83.3ms versus uninstrumented49.9/66.7, candidate83.5/99.9 versus66.9/83.4. CPU-only repetition still shows large scene submission and variable cadence: instrumentedcontrol66.6/49.8 vs baseline50/66.7; candidate83.5/83.7 vs baseline66.8/83.2. Order/shared-host variation prevents subtraction into a reliable causal overhead. Do not present instrumented latency as ordinary performance.',
  nextHypothesis: 'Investigate unchanged flat terminal surfaces rather than reducing quality/resolution or blindly tightening shadows: terminalGround submits55identical flat centerline dashes plus flat parking/joint markings separately per preview. Existing batchDetails excludes PlaneGeometry to avoid confusing modified graded planes. A bounded extension could preselect only unnamed, unmodified one-segment planes with identical attributes/material/shadow state, preserve named supports and all graded planes, and reuse the batching helper. Capture native output and actual support/disposal checks, quantify any changed pixels, then run uninstrumented moving ABBA. Exact-sample failure is not visual approval; any non-equivalent optimization requires fresh image-only criticism before integration. No such optimization is implemented here.',
  reconstruction: 'Copy base-deployment then overlay sources listed in performance/<01-or-02>/report.json variants.<id>.sources from the corresponding variant folder. Eight effective inventories hash every deployable byte. Observer captures specify exact profile/variant and original report hash. Original adapters are retained in each output; failed CRLF preflight is retained separately.',
  limitations: ['No model/material/camera/shadow changes relative to bound input in this diagnostic. No optimization, publish, staging, commit or push.',
    'Atlas/compositor/cross-context2D GPU cost not measured. Per-stage GL queries cannot attribute it.',
    'No canonical run reset or threshold change. Earlier performance and pixel discrepancies remain retained.'],
}, null, 2), { flag: 'wx' });
const inventory = [];
for (const entry of await readdir(destination, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
  const file = path.join(entry.parentPath, entry.name);
  inventory.push({ path: path.relative(destination, file), sha256: hash(await readFile(file)) });
}
inventory.sort((a, b) => a.path.localeCompare(b.path));
await writeFile(path.join(destination, 'package-files.json'), JSON.stringify(inventory, null, 2), { flag: 'wx' });
for (const file of inventory) assert.equal(hash(await readFile(path.join(destination, file.path))), file.sha256);
console.log(JSON.stringify({ destination, files: inventory.length, packageFileManifestSha256: hash(await readFile(path.join(destination, 'package-files.json'))),
  productionSourceFilesUnchanged: sourceChecks.length, effectiveArtifactManifests: effective.length }));
