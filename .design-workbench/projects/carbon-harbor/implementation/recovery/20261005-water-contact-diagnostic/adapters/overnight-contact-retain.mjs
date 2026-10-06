import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = path.dirname(fileURLToPath(import.meta.url)), root = 'D:\\AMA-Capstone';
const recovery = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation', 'recovery');
const destination = path.join(recovery, '20261005-water-contact-diagnostic');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
await mkdir(destination, { recursive: false });
await cp(path.join(scratch, 'overnight-01-terminal'), path.join(destination, 'base-deployment'), { recursive: true, force: false, errorOnExist: true });
for (const name of ['overnight-contact-poc-01', 'overnight-contact-poc-02', 'overnight-contact-poc-03', 'overnight-contact-profile-01', 'overnight-contact-profile-02']) {
  await cp(path.join(scratch, name), path.join(destination, 'experiments', name), { recursive: true, force: false, errorOnExist: true });
}
for (const name of ['overnight-contact-blind-01', 'overnight-contact-blind-02']) {
  await cp(path.join(scratch, name), path.join(destination, 'critiques', name, 'packet'), { recursive: true, force: false, errorOnExist: true });
  for (const suffix of ['mapping', 'critique']) await cp(path.join(scratch, `${name}-${suffix}.json`), path.join(destination, 'critiques', name, `${suffix}.json`), { force: false, errorOnExist: true });
}
await mkdir(path.join(destination, 'adapters'));
for (const file of ['overnight-water-reflection.mjs', 'overnight-contact-poc.mjs', 'overnight-contact-profile.mjs',
  'overnight-contact-packet.py', 'overnight-contact-packet-02.py', 'overnight-contact-retain.mjs']) {
  await cp(path.join(scratch, file), path.join(destination, 'adapters', file), { force: false, errorOnExist: true });
}
const evidence = [];
for (const name of ['overnight-contact-poc-01', 'overnight-contact-poc-02', 'overnight-contact-poc-03']) {
  const directory = path.join(destination, 'experiments', name), report = JSON.parse(await readFile(path.join(directory, 'report.json')));
  assert.equal(report.status, 'CAPTURED'); assert.deepEqual(report.errors, []);
  for (const variant of report.variants) {
    for (const source of variant.sources) assert.equal(hash(await readFile(path.join(directory, variant.id, source.file))), source.sha256);
    for (const frame of variant.captures) {
      assert.equal(hash(await readFile(path.join(directory, variant.id, frame.file))), frame.sha256);
      assert.equal(hash(await readFile(path.join(directory, variant.id, frame.file.replace('.png', '-native.png')))), frame.nativeSha256);
    }
  }
  evidence.push({ name, status: report.status, variantCount: report.variants.length, scope: report.scope });
}
const profile = JSON.parse(await readFile(path.join(destination, 'experiments', 'overnight-contact-profile-02', 'report.json')));
assert.equal(profile.status, 'MEASURED'); assert.equal(profile.trials.length, 8); assert.deepEqual(profile.errors, []);
for (const trial of profile.trials) {
  if (trial.scenario === 'route-simulation-keyframes') assert.ok(trial.atlasRenders.length > 20);
  if (trial.variant === 'focused') assert.ok(trial.reflectionRenders > 20);
}
await writeFile(path.join(destination, 'status.json'), JSON.stringify({
  savedAt: new Date().toISOString(), scope: 'Immutable component diagnostic, not a full checkpoint or canonical evaluation', accepted: false,
  originalCanonicalStatus: 'CAPPED / ELAPSED_LIMIT', evidence,
  reconstruction: 'Use base-deployment plus each variant world.mjs, miniatures.mjs, water-reflection.mjs and the experiment Reflector.js at vendor/Reflector.js. PoC01 shares its root water-reflection.mjs. Original source and frame hashes are retained.',
  findings: [
    'Two fresh image-only critics prefer actual reflected geometry over no local reflection, but neither establishes reference quality.',
    'Revised focused reflection ties the original reflection visually. Its large-tile gating limits extra scene passes; it is not a visual-quality breakthrough.',
    'Material-only adjustments do not establish improvement and remain unadopted.',
    'Lower384reflection target was visibly coarser; focused uses768without downsampling native model canvases.',
    'All native0-12-0 component repeat comparisons succeeded for all three experiments.',
  ],
  profile02: profile.trials.map(({ variant, scenario, browser, miniature, reflectionRenders, atlasRenders }) => ({
    variant, scenario, browser, miniature, reflectionRenders, atlasRenders: atlasRenders.length,
  })),
  limitations: [
    'Profile01 route scenario did not explicitly start atlas simulation. It is inset-only evidence, not a combined moving-atlas benchmark.',
    'Profile02 explicitly starts atlas simulation and retains actual render counts. Installation browserp95~17ms control versus33ms focused; moving atlas~67ms both, insetp95~100ms with one116msfocused trial.',
    'Shared-host measurements are observations, not controlled causal proof or a guarantee of comfortable animation.',
    'Reflected crane stems can look like underwater rods; hard water shadows, uniformly matte materials and toy-like vessel form remain.',
    'Current adapters target the last experiment; exact earlier substituted modules/reports are retained independently.',
    'Production integration and full56frame/lifecycle evidence are separate work, not established by this package.',
  ],
}, null, 2) + '\n', { flag: 'wx' });
const inventory = [];
for (const entry of await readdir(destination, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
  const file = path.join(entry.parentPath, entry.name);
  inventory.push({ path: path.relative(destination, file), sha256: hash(await readFile(file)) });
}
await writeFile(path.join(destination, 'package-files.json'), JSON.stringify(inventory, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ destination, files: inventory.length }));
