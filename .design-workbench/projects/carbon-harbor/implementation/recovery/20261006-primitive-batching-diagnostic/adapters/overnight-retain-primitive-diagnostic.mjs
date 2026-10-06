import { cp, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const implementation = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation');
const stage = path.join(implementation, 'publication-staging', 'primitive-diagnostic-01');
const destination = path.join(implementation, 'recovery', '20261006-primitive-batching-diagnostic');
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
const component = await json('overnight-primitive-batching-02\\report.json');
const guarded = await json('overnight-primitive-batching-03\\report.json');
assert.equal(component.status, 'CAPTURED'); assert.equal(component.controlNativeFramesMatchingSource10, 9);
assert.equal(guarded.status, 'FAIL'); assert.match(guarded.failure, /instances: 1/);
for (const [folder, report] of [['overnight-primitive-batching-02', component], ['overnight-primitive-batching-03', guarded]]) {
  await verify(report.artifact, report.files);
  for (const variant of report.variants) {
    const base = path.join(scratch, folder, variant.id);
    assert.equal(hash(await readFile(path.join(base, 'world.mjs'))), variant.worldSha256);
    assert.equal(variant.captures.length, 12); await verify(base, variant.captures);
    for (const file of await json(`${folder}\\${variant.id}\\effective-artifact-files.json`))
      await verify(file.path === 'world.mjs' ? base : report.artifact, [file]);
    assert.equal(hash(await readFile(path.join(base, 'story-uninstrumented-native.png'))), variant.instrumentation.before);
    assert.equal(hash(await readFile(path.join(base, 'story-instrumented-native.png'))), variant.instrumentation.after);
    assert.equal(variant.instrumentation.before, variant.instrumentation.after);
  }
}
const profile = await json('overnight-primitive-profile-01\\report.json');
assert.equal(profile.status, 'MEASURED'); assert.equal(profile.trials.length, 12);
for (const artifact of Object.values(profile.artifacts)) await verify(artifact.root, artifact.files);
const rays = await json('overnight-primitive-rays-01\\report.json');
assert.equal(rays.status, 'ATTRIBUTED'); assert.equal(rays.frames.length, 8);
await verify(path.join(scratch, 'overnight-primitive-rays-01'), rays.frames);
const critique = await json('overnight-primitive-blind-01-critique.json');
assert.equal(critique.preferredVariantOrTie, 'B'); assert.equal(critique.overallDelta, 'small');
assert.equal(critique.conceptIntentReached, false); assert.equal(critique.inspectedFiles.length, 20);
const mapping = await json('overnight-primitive-blind-01-mapping.json');
for (const image of mapping) {
  assert.equal(hash(await readFile(image.source)), image.sourceSha256);
  assert.equal(hash(await readFile(path.join(scratch, 'overnight-primitive-blind-01', image.file))), image.sha256);
  assert.equal(hash(await readFile(path.join(scratch, 'overnight-primitive-unlabelled-01', image.file))), image.unlabelledSha256);
}
const prior = path.join(implementation, 'recovery', '20261006-bridge-glazing');
const priorBytes = await readFile(path.join(prior, 'package-files.json'));
assert.equal(hash(priorBytes), '0edbbd6062ab7e5f2d5cd26392d09a44eda266978424bee827109d019b9b7442');
await verify(prior, JSON.parse(priorBytes));
await verify(path.join(root, 'apps', 'carbon-harbor', 'src'), (await json('overnight-10-source-proof.json')).files);
await mkdir(stage, { recursive: false });
for (const [source, target] of [
  ['overnight-10-bridge-glazing-03', 'base-snapshot'], ['overnight-primitive-census-01', 'census'],
  ['overnight-primitive-batching-02', 'component'], ['overnight-primitive-batching-03', 'failed-guard-attempt'],
  ['overnight-primitive-batching-generation-failure', 'generation-failure'],
  ['overnight-primitive-differences-01', 'differences'], ['overnight-primitive-rays-01', 'ray-attribution'],
  ['overnight-primitive-blind-01', 'critique\\labelled'], ['overnight-primitive-unlabelled-01', 'critique\\unlabelled'],
  ['overnight-primitive-profile-01', 'profile'], ['overnight-primitive-combined-01', 'combined-diagnostic-snapshot'],
  ['overnight-primitive-package-01', 'combined-diagnostic-assembly'],
]) await cp(path.join(scratch, source), path.join(stage, target), { recursive: true, errorOnExist: true, force: false });
await mkdir(path.join(stage, 'adapters')); await mkdir(path.join(stage, 'reference-originals'));
for (const entry of await readdir(scratch, { withFileTypes: true })) {
  if (entry.isFile() && (entry.name.startsWith('overnight-primitive-') || entry.name === path.basename(fileURLToPath(import.meta.url))))
    await cp(path.join(scratch, entry.name), path.join(stage, 'adapters', entry.name), { errorOnExist: true, force: false });
}
for (const image of mapping.filter(image => image.file.startsWith('intent-')))
  await cp(image.source, path.join(stage, 'reference-originals', `${image.sourceSha256}.png`), { errorOnExist: true, force: false });
await writeFile(path.join(stage, 'status.json'), JSON.stringify({
  savedAt: new Date().toISOString(), status: 'COMBINED_AND_TORI_NOT_PROMOTED', accepted: false,
  scope: 'Supplemental diagnostic. Original canonical run remains CAPPED / ELAPSED_LIMIT. Production remains source10 framed glazing.',
  primitiveInputs: 'All actual geometry/index/groups/material/shader signatures and ordered Float32 local transforms match when instances are expanded. This boundary does not guarantee identical GPU arithmetic or pixels.',
  component: { variants: ['control', 'tori', 'shared-metal', 'combined'], images: 56, guardedAttemptImages: 28,
    nineControlNativeFramesMatchSource10: true, exactWithinBuildRepeats: true,
    distinctFrameDifferences: {
      tori: ['installation0:2px/max1', 'installation12:7px/max11', 'Story0:43px/max16', 'Story12:37px/max33'],
      sharedMetal: ['installation0:1px/max1', 'installation12:0', 'Story0:0', 'Story12:1px/max7'],
      combined: ['installation0:3px/max1', 'installation12:7px/max11', 'Story0:43px/max16', 'Story12:38px/max33'],
    }, isolatedVesselFramesExact: true,
    reconstruction: 'Copy base-snapshot; overlay component/<variant>/world.mjs or failed-guard-attempt/<variant>/world.mjs. Verify that variant effective-artifact-files.json. No historical files were overwritten.',
  },
  critique: { mapping: { A: 'combined', B: 'control' }, original: 'adapters\\overnight-primitive-blind-01-critique.json',
    preference: 'B / small / intentfalse / medium confidence',
    qualification: 'Reported cleaner silo boundaries in control. Whole-screen and vessel appearances tied. Seam-end descriptions are perceptual findings, not proof that geometry changed. Empty regressions array is not equivalence.' },
  performance: { trials: 12, installationDraws: [1282, 1149], routeDraws: [329, 264], storyDraws: [579, 523],
    correspondingTriangleCountsEqual: true,
    finding: 'Combined route miniature p50~83.2-83.3ms to66.8ms both candidate trials. Installation variable/adverse: baseline browserp95~50/83.4ms versus83.3/83.3ms. Story browserp50 improves but miniature remains~33.4ms. No stable overall performance, installation parity or comfort claim.',
    limitation: 'Only combined attempt02 was profiled here. Shared-metal alone and guarded03 cannot inherit these measurements.' },
  attribution: { recreatedFrames: 8, changedPixelsAcrossFourDistinctFrames: 91, raysPerPixel: 5,
    finding: 'Most changed pixels localize to silo bands/skin/seams, with some vessel and water hits. CPU hit distributions identical across variants. Reflection paths not fully traced; GPU cause and harmlessness not established.' },
  retainedFailures: [
    'Initial adapter call-site assertion expected3calls; actualvessel has2textual calls (one inside14-rung loop). Failed before output/browser launch; original retained.',
    'Guard03 correctly rejects modified torus geometry, but checker expected no count property on ordinary Mesh. Installed Three Mesh.count is1. Original FAIL retained; subsequent final image/census assertions never ran. No retrospective PASS.',
  ],
  decision: 'Do not adopt tori/combined. A separate shared-metal-only integration is being tested without changing production; its result is not part of this sealed diagnostic.',
  priorPublishedArchiveVerified: { entries: JSON.parse(priorBytes).length, packageManifestSha256: hash(priorBytes) },
}, null, 2) + '\n', { flag: 'wx' });
const files = await inventory(stage);
await writeFile(path.join(stage, 'package-files.json'), JSON.stringify(files, null, 2) + '\n', { flag: 'wx' });
await verify(stage, files);
const packageManifestSha256 = hash(await readFile(path.join(stage, 'package-files.json')));
await rename(stage, destination); await verify(destination, files);
console.log(JSON.stringify({ destination, entries: files.length, packageManifestSha256 }));
