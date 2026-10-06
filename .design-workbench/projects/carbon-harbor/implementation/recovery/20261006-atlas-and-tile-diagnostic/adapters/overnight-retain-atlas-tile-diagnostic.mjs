import { cp, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const implementation = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation');
const stage = path.join(implementation, 'publication-staging', 'atlas-tile-diagnostic-01');
const destination = path.join(implementation, 'recovery', '20261006-atlas-and-tile-diagnostic');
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
const disposal = await json('overnight-atlas-disposal-01\\report.json');
assert.equal(disposal.status, 'MEASURED'); assert.equal(disposal.variants.length, 4);
for (const variant of disposal.variants) {
  for (const file of variant.files) await verify(file.path === 'world.mjs' ?
    path.join(scratch, 'overnight-atlas-disposal-01', `${variant.build}-${variant.id}`) : variant.base, [file]);
  assert.equal(variant.result.contextLost, false);
}
const preview = await json('overnight-12-preview\\preview-check.json');
const captures = await json('overnight-12-captures\\captures.json');
const smoke = await json('overnight-12-smoke\\smoke.json');
assert.equal(preview.status, 'PASS'); assert.equal(captures.status, 'CAPTURED');
assert.equal(captures.frames.length, 56); assert.equal(smoke.result, 'PASS'); assert.equal(smoke.views, 20);
await verify(preview.artifact, preview.files); await verify(path.join(scratch, 'overnight-12-captures'), captures.frames);
for (const attempt of ['01', '02']) {
  const report = await json(`overnight-preview-tile-phase-${attempt}\\report.json`);
  assert.equal(report.status, 'MEASURED'); assert.equal(report.frames.length, 5);
  await verify(report.artifact, report.files); await verify(path.join(scratch, `overnight-preview-tile-phase-${attempt}`), report.frames);
  assert.equal(report.dirtySubsetChangesPixels, attempt === '01');
}
const attribution = await json('overnight-tile-attribution-addendum-01.json');
assert.equal(attribution.historicalChangedPixels, 7933);
assert.equal(attribution.historicalChangesWithExactSignedRGBAChange, 7933);
await mkdir(stage, { recursive: false });
for (const [source, target] of [
  ['overnight-10-bridge-glazing-03', 'source10-base'], ['overnight-11-shared-metal-01', 'source11-base'],
  ['overnight-atlas-disposal-01', 'disposal-probe'],
  ['overnight-12-atlas-disposal-01', 'candidate12-snapshot'], ['overnight-12-package-01', 'candidate12-assembly'],
  ['overnight-12-preview', 'candidate12-preview'], ['overnight-12-captures', 'candidate12-captures'],
  ['overnight-12-smoke', 'candidate12-smoke'],
  ['overnight-checkpoint-blind-12', 'candidate12-unreviewed-packet'], ['overnight-checkpoint-unlabelled-12', 'candidate12-unlabelled-packet'],
  ['overnight-preview-tile-phase-01', 'dirty-tile-control'], ['overnight-preview-tile-phase-02', 'stable-tile-probe'],
  ['overnight-13-stable-tiles-01', 'candidate13-component-snapshot'],
]) await cp(path.join(scratch, source), path.join(stage, target), { recursive: true, errorOnExist: true, force: false });
await mkdir(path.join(stage, 'adapters')); await mkdir(path.join(stage, 'packet-originals'));
for (const file of [
  'overnight-atlas-disposal.mjs', 'overnight-integrate-disposal-12.mjs', 'overnight-preview-check-12.mjs',
  'overnight-disposal-evidence-12.mjs', 'overnight-disposal-pixels-12.py', 'overnight-disposal-pixels-12.json',
  'overnight-checkpoint-packet-12-generated.py', 'overnight-checkpoint-blind-12-mapping.json',
  'overnight-preview-tile-phase.mjs', 'overnight-stable-tile-poc.mjs', 'overnight-stable-tile-generated-02.mjs',
  'overnight-tile-attribution.py', 'overnight-tile-attribution-01.json',
  'overnight-tile-attribution-addendum.py', 'overnight-tile-attribution-addendum-01.json',
  'overnight-retain-atlas-tile-diagnostic.mjs',
]) await cp(path.join(scratch, file), path.join(stage, 'adapters', file), { errorOnExist: true, force: false });
const mapping = await json('overnight-checkpoint-blind-12-mapping.json');
for (const image of mapping) {
  assert.equal(hash(await readFile(image.source)), image.sourceSha256);
  assert.equal(hash(await readFile(path.join(stage, 'candidate12-unreviewed-packet', image.file))), image.sha256);
}
for (const [sha, image] of new Map(mapping.map(image => [image.sourceSha256, image])))
  await cp(image.source, path.join(stage, 'packet-originals', `${sha}.png`), { errorOnExist: true, force: false });
await cp(path.join(scratch, 'overnight-10-captures', 'native-route-simulation-keyframes.png'), path.join(stage, 'source10-original-route.png'));
await mkdir(path.join(stage, 'installed-three-source'));
for (const file of ['webgl\\WebGLObjects.js', 'shaders\\ShaderChunk\\shadowmap_pars_fragment.glsl.js']) {
  await cp(path.join(root, 'tools', 'ui-framework-tools', 'node_modules', 'three', 'src', 'renderers', file),
    path.join(stage, 'installed-three-source', path.basename(file)));
}
await writeFile(path.join(stage, 'status.json'), JSON.stringify({
  savedAt: new Date().toISOString(), status: 'CONFIRMED_DISPOSAL_AND_DIRTY_TILE_DEFECTS_CANDIDATE13_PENDING', accepted: false,
  scope: 'Supplemental diagnostics; no production adoption or canonical reset. Published source10 retained.',
  disposal: {
    control10: '262instancebuffers plus sunshadowtexture survive renderer.dispose withcontextalive;repeatstill262.',
    control11: '263instancebuffers plus sunshadowtexture survive.',
    repair: 'Explicit InstancedMesh.dispose andsun.shadow.dispose yield0buffers/deletedshadowtexture inbothbuilds;repeat0,contextalive,listeners0.',
    scope: 'Actual application atlas, not miniature proxy.',
  },
  candidate12: {
    base: 'source10', change: 'Only atlas instance/shadow disposal; no material/torus batching.',
    integrated: '56frames(27frozen29native),20views/fullpreview includingactualatlas262->0 andminiature463->0.',
    pixelComparison: '53/56exact. BusinessStory114px/max1, CTOStory95px/max2, route7933px/max17 differ. Original captures/comparison retained.',
    review: '26image packet prepared but fresh visual review deliberately NOT_RUN after detecting route nondeterminism. No inherited11critique or publication.',
    disposition: 'Superseded as a candidate, not discarded; disposal repair carried into13 with separately tested dirty-tile repair.',
  },
  dirtyTileCause: {
    source: 'Unchanged source10; five all/inspector/all/inspector/all frozen route captures.',
    result: 'Dirtysubset alone shifts shared framebuffer from574x828/y468 to574x360/y0; samecamera/time yields7934rawchangedpixels. Eachmode repeats exactly.',
    shaderEvidence: 'InstalledThree185shadowfilter rotates its sampling disk using interleavedGradientNoise(gl_FragCoord.xy). Framebuffer pixel origin is therefore an appearance input.',
    historicalAttribution: 'All7933changedpixels in candidate12historicalroute lie in controlled raw-change mask and have EXACT signedRGBAchanges. Rawcrops themselves differ from composited screenshots at77pixels; originalcomparison andexplicitaddendum retained. Oneextra rawchange is absent in historicalscreen.',
    limitation: 'No CSS edge-compositing cause was separately tested. Does not resolve older candidate14 or Storytext color differences.',
  },
  stableTileComponent: {
    candidate: '13, not yet integrated/accepted at seal time',
    repair: 'Pack allvisible tiles consistently, render/copy onlydirty tiles whenpaused; do not change shaders/filter/radius/materials/geometry.',
    result: 'Allfive frozen rawframes exactlyequal source10all-dirty control. Inspector-only repaint keeps574x828/y468 whileissuingonly1main+1reflectionpass, not4mainpasses.',
    next: 'FullDPR1/DPR2 normal/splitbatch0/12/0guards,56captures20views andfreshintegratedreview beforepromotion.',
  },
}, null, 2) + '\n', { flag: 'wx' });
const files = await inventory(stage);
await writeFile(path.join(stage, 'package-files.json'), JSON.stringify(files, null, 2) + '\n', { flag: 'wx' });
await verify(stage, files);
const packageManifestSha256 = hash(await readFile(path.join(stage, 'package-files.json')));
await rename(stage, destination); await verify(destination, files);
console.log(JSON.stringify({ destination, entries: files.length, packageManifestSha256 }));
