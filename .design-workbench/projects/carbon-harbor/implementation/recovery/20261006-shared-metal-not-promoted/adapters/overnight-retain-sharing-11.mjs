import { cp, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const implementation = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation');
const stage = path.join(implementation, 'publication-staging', 'sharing-11-nonpromotion-01');
const destination = path.join(implementation, 'recovery', '20261006-shared-metal-not-promoted');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = async file => JSON.parse(await readFile(path.join(scratch, file)));
const verify = async (base, files) => {
  for (const file of files) assert.equal(hash(await readFile(path.join(base, file.path ?? file.file))), file.sha256);
};
const inventory = async base => {
  const files = [];
  for (const entry of await readdir(base, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
    const file = path.join(entry.parentPath, entry.name);
    files.push({ path: path.relative(base, file), sha256: hash(await readFile(file)) });
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
};
const preview = await json('overnight-11-preview\\preview-check.json');
const captures = await json('overnight-11-captures\\captures.json');
const smoke = await json('overnight-11-smoke\\smoke.json');
const profile = await json('overnight-sharing-profile-11\\report.json');
const critic = await json('overnight-checkpoint-blind-11-critique.json');
const pixels = await json('overnight-sharing-pixels-11.json');
assert.equal(preview.status, 'PASS'); assert.equal(captures.status, 'CAPTURED');
assert.equal(smoke.result, 'PASS'); assert.equal(smoke.views, 20); assert.equal(captures.frames.length, 56);
assert.deepEqual(preview.files, captures.artifactFiles);
assert.equal(profile.status, 'MEASURED'); assert.equal(profile.trials.length, 12);
assert.equal(critic.preferredVariantOrTie, 'tie'); assert.equal(critic.overallDelta, 'none'); assert.equal(critic.conceptIntentReached, false);
assert.equal(critic.inspectedFiles.filter(file => file.endsWith('.png')).length, 26);
assert.equal(pixels.status, 'COMPARED'); assert.equal(pixels.frames.filter(frame => frame.changedPixels === 0).length, 50);
for (const report of [preview, captures, smoke, profile]) assert.deepEqual(report.errors, []);
await verify(preview.artifact, preview.files); await verify(path.join(scratch, 'overnight-11-captures'), captures.frames);
for (const artifact of Object.values(profile.artifacts)) await verify(artifact.root, artifact.files);
await verify(path.join(root, 'apps', 'carbon-harbor', 'src'), (await json('overnight-10-source-proof.json')).files);
const mapping = await json('overnight-checkpoint-blind-11-mapping.json');
for (const image of mapping) {
  assert.equal(hash(await readFile(image.source)), image.sourceSha256);
  assert.equal(hash(await readFile(path.join(scratch, 'overnight-checkpoint-blind-11', image.file))), image.sha256);
  assert.equal(hash(await readFile(path.join(scratch, 'overnight-checkpoint-unlabelled-11', image.file))), image.unlabelledSha256);
}
await mkdir(stage, { recursive: false });
for (const [source, target] of [
  ['overnight-10-bridge-glazing-03', 'base-snapshot'], ['overnight-11-shared-metal-01', 'candidate-snapshot'],
  ['overnight-11-package-01', 'assembly'], ['overnight-11-preview', 'preview'],
  ['overnight-11-captures', 'captures'], ['overnight-11-smoke', 'smoke'],
  ['overnight-sharing-profile-11', 'profile'], ['overnight-checkpoint-blind-11', 'critique\\labelled'],
  ['overnight-checkpoint-unlabelled-11', 'critique\\unlabelled'],
]) await cp(path.join(scratch, source), path.join(stage, target), { recursive: true, errorOnExist: true, force: false });
await mkdir(path.join(stage, 'adapters')); await mkdir(path.join(stage, 'packet-originals'));
for (const file of [
  'overnight-integrate-sharing-11.mjs', 'overnight-preview-check-11.mjs', 'overnight-sharing-evidence-11.mjs',
  'overnight-sharing-profile-11-generated.mjs', 'overnight-sharing-pixels-11.py', 'overnight-sharing-pixels-11.json',
  'overnight-checkpoint-packet-11-generated.py', 'overnight-checkpoint-blind-11-mapping.json',
  'overnight-checkpoint-blind-11-critique.json', 'overnight-retain-sharing-11.mjs',
]) await cp(path.join(scratch, file), path.join(stage, 'adapters', file), { errorOnExist: true, force: false });
for (const [sha, image] of new Map(mapping.map(image => [image.sourceSha256, image])))
  await cp(image.source, path.join(stage, 'packet-originals', `${sha}.png`), { errorOnExist: true, force: false });
await cp(path.join(scratch, 'overnight-10-captures', 'captures.json'), path.join(stage, 'base-captures.json'));
await writeFile(path.join(stage, 'status.json'), JSON.stringify({
  savedAt: new Date().toISOString(), status: 'INTEGRATED_VISUAL_TIE_NO_STABLE_SPEEDUP_NOT_PROMOTED', accepted: false,
  scope: 'Supplemental experiment26, not canonical acceptance. Production/live remains source10; capped run unchanged.',
  change: 'One shared per-vessel pale-metal material instead of15identical materials;14ladder rungs share one existing BoxGeometry instance batch. Silo rings unchanged.',
  integration: { frozenFrames: 27, nativeFrames: 29, smokeViews: 20, actualSharingConfigurations: 4,
    previewLifecycle: 'PASS', miniatureInstanceBuffers: { before: 468, after: 0, repeatedSurvivors: 0, contextAlive: true } },
  visual: { mapping: { A: 'candidate11', B: 'source10' }, freshImageReview: '26images, tie/none/intentfalse/mediumconfidence',
    originalCritique: 'adapters\\overnight-checkpoint-blind-11-critique.json', exactFrames: 50, totalFrames: 56,
    differences: 'Two pairs of duplicated port-angle/install frames:1px max2 and2px max1. BusinessStory114px max1, executiveStory93px max2. Exact cameras/time/selection/resolution checked. Small differences are not claimed to be harmless or causally explained.',
    note: 'Reviewer-visible material/geometry/UI/Story remained tied. No4Kcraft gain.' },
  performance: {
    trials: 12, dpr: 2, activeInsetModels: '4installation/route;1Story',
    draws: 'Installation1217candidate versus1282/1281control;route264versus329;Story553/552versus578/579. Moving samples differ by a culled12trianglebox in some cases; do not claim all per-frame triangle counts identical.',
    installation: 'Miniature p50~33.3-33.4ms both; p95~50ms both. Latecontrolmax383.4ms retained.',
    route: 'Controlminiaturep50~83.3/83.4ms, candidate100/83.5ms;candidatep95~200.2/166.7ms versus150/149.9ms.',
    story: 'Controlminiaturep50~49.9/50.1ms, candidate66.6/50ms;candidatep95~100/66.8ms versus66.9/66.9ms.',
    decision: 'Lower submission counts/material allocations did not establish a stable moving-workload benefit; some candidate samples adverse. Combined experiment25routegain is not credited to this candidate. No comfort claim.',
  },
  decision: 'Retain complete candidate/evidence without adoption. Stop batching micro-optimization promotion rather than re-reviewing until favorable.',
  relatedNextDiagnostic: 'Atlas disposal probe separately demonstrates262controlGPUinstancebuffers plus sun-shadowtexture survive renderer.dispose; explicit instance/shadow disposal releases them whilecontextalive. Candidate12startsfromsource10withoutsharedmetal and requires its own integration.',
  baselineArchive: { path: '20261006-bridge-glazing', packageManifestSha256: '0edbbd6062ab7e5f2d5cd26392d09a44eda266978424bee827109d019b9b7442' },
  componentArchive: { path: '20261006-primitive-batching-diagnostic', packageManifestSha256: 'e5e5c55a1b53f3540ff2e6a416c2671df9fff27e4700659b8917d134db1eed3c' },
}, null, 2) + '\n', { flag: 'wx' });
const files = await inventory(stage);
await writeFile(path.join(stage, 'package-files.json'), JSON.stringify(files, null, 2) + '\n', { flag: 'wx' });
await verify(stage, files);
const packageManifestSha256 = hash(await readFile(path.join(stage, 'package-files.json')));
await rename(stage, destination); await verify(destination, files);
console.log(JSON.stringify({ destination, entries: files.length, packageManifestSha256 }));
