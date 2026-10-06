import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = path.dirname(fileURLToPath(import.meta.url));
const destination = 'D:\\AMA-Capstone\\.design-workbench\\projects\\carbon-harbor\\implementation\\recovery\\20261005-light-form-diagnostic-02';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
await mkdir(destination, { recursive: false });
await cp(path.join(scratch, 'overnight-02-contact'), path.join(destination, 'base-deployment'), { recursive: true, force: false, errorOnExist: true });
const evidence = [];
for (const name of ['overnight-water-light-poc-01', 'overnight-vessel-form-poc-01']) {
  const directory = path.join(destination, 'experiments', name);
  await cp(path.join(scratch, name), directory, { recursive: true, force: false, errorOnExist: true });
  const report = JSON.parse(await readFile(path.join(directory, 'report.json')));
  assert.equal(report.status, 'CAPTURED'); assert.deepEqual(report.errors, []);
  for (const variant of report.variants) {
    const sources = name === 'overnight-water-light-poc-01' ? [{ file: 'miniatures.mjs', sha256: variant.sourceSha256 }] : variant.sources;
    for (const source of sources) assert.equal(hash(await readFile(path.join(directory, variant.id, source.file))), source.sha256);
    for (const frame of variant.captures) {
      assert.equal(hash(await readFile(path.join(directory, variant.id, frame.file))), frame.sha256);
      if (frame.nativeSha256) assert.equal(hash(await readFile(path.join(directory, variant.id, frame.file.replace('.png', '-native.png')))), frame.nativeSha256);
      if (frame.full) assert.equal(hash(await readFile(path.join(directory, variant.id, frame.full.file))), frame.full.sha256);
    }
  }
  evidence.push({ name, status: report.status, variants: report.variants.length });
}
for (const name of ['overnight-water-light-blind-01', 'overnight-vessel-form-blind-01']) {
  await cp(path.join(scratch, name), path.join(destination, 'critiques', name, 'packet'), { recursive: true, force: false, errorOnExist: true });
  for (const suffix of ['mapping', 'critique']) await cp(path.join(scratch, `${name}-${suffix}.json`), path.join(destination, 'critiques', name, `${suffix}.json`), { force: false, errorOnExist: true });
  const mapping = JSON.parse(await readFile(path.join(scratch, `${name}-mapping.json`)));
  for (const item of mapping) assert.equal(hash(await readFile(path.join(destination, 'critiques', name, 'packet', item.file))), item.sha256);
}
await mkdir(path.join(destination, 'adapters'));
for (const file of ['overnight-water-light-poc.mjs', 'overnight-water-light-packet.py', 'overnight-vessel-loft.mjs',
  'overnight-vessel-loft-check.mjs', 'overnight-vessel-form-poc.mjs', 'overnight-vessel-form-packet.py', 'overnight-light-form-retain.mjs']) {
  await cp(path.join(scratch, file), path.join(destination, 'adapters', file), { force: false, errorOnExist: true });
}
await cp(path.join(scratch, 'overnight-vessel-loft-check-01.json'), path.join(destination, 'hull-topology.json'), { force: false, errorOnExist: true });
await writeFile(path.join(destination, 'status.json'), JSON.stringify({
  savedAt: new Date().toISOString(), scope: 'Immutable supplemental component diagnostics; not full integrated acceptance evidence',
  accepted: false, productionChanged: false, originalCanonicalStatus: 'CAPPED / ELAPSED_LIMIT', evidence,
  reconstruction: 'Use base-deployment plus each variant world.mjs and miniatures.mjs; hull variants additionally serve experiments/overnight-vessel-form-poc-01/vessel-loft.mjs at deployment root. Retained originals and exact source/capture hashes are authoritative.',
  findings: [
    'Water-only quarter-strength directional shadows modestly preferred in fresh18-image comparison; unadopted pending integrated evidence.',
    'Closed loft hull passed actual data topology, winding, finite normals, waterline, bounds and five-port clearance checks in both detail tiers.',
    'Browser actual mesh rays hit side material0 and top material1. Native0-12-0 repeat hashes matched all hull variants.',
    'Fresh17-image hull critic preferred B, which is the EXISTING production hull. New loft variants A/C were not improvements and remain rejected.',
    'Primary remaining correction: hull/deck perimeter should read as a unified shell, not stacked inset plates. No variant reaches reference craft.',
  ],
  limitations: [
    'Enlarged ship is a diagnostic native1920x1200component, not approved UI framing.',
    'Hull capture report records camera/state/time/resolution and launch configuration in its adapter but did not query actual GPU/backend/version; do not treat it as full frozen-cycle metadata.',
    'Still comparisons do not establish comfortable animation or integrated functional acceptance.',
    'Published water-contact deployment remains unchanged; no human acceptance.',
  ],
}, null, 2) + '\n', { flag: 'wx' });
const inventory = [];
for (const entry of await readdir(destination, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
  const file = path.join(entry.parentPath, entry.name);
  inventory.push({ path: path.relative(destination, file), sha256: hash(await readFile(file)) });
}
await writeFile(path.join(destination, 'package-files.json'), JSON.stringify(inventory, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ destination, files: inventory.length }));
