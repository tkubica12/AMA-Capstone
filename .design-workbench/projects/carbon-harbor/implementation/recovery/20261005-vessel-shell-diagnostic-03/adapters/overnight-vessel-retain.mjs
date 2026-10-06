import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = path.dirname(fileURLToPath(import.meta.url));
const attempt = process.argv[2], topology = process.argv[3];
assert.ok(['02', '03'].includes(attempt)); assert.ok(['01', '02'].includes(topology));
const destination = path.join('D:\\AMA-Capstone\\.design-workbench\\projects\\carbon-harbor\\implementation\\recovery', `20261005-vessel-shell-diagnostic-${attempt}`);
const experiment = `overnight-vessel-form-poc-${attempt}`, critique = `overnight-vessel-form-blind-${attempt}`;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const report = JSON.parse(await readFile(path.join(scratch, experiment, 'report.json')));
assert.equal(report.status, 'CAPTURED'); assert.deepEqual(report.errors, []);
for (const variant of report.variants) {
  for (const source of variant.sources) assert.equal(hash(await readFile(path.join(scratch, experiment, variant.id, source.file))), source.sha256);
  for (const frame of variant.captures) assert.equal(hash(await readFile(path.join(scratch, experiment, variant.id, frame.file))), frame.sha256);
}
const mapping = JSON.parse(await readFile(path.join(scratch, `${critique}-mapping.json`)));
for (const item of mapping) assert.equal(hash(await readFile(path.join(scratch, critique, item.file))), item.sha256);
const judgment = JSON.parse(await readFile(path.join(scratch, `${critique}-critique.json`)));
await mkdir(destination, { recursive: false });
for (const [from, to] of [['overnight-02-contact', 'base-deployment'], [experiment, 'experiment'], [critique, 'critique-packet']]) {
  await cp(path.join(scratch, from), path.join(destination, to), { recursive: true, force: false, errorOnExist: true });
}
for (const [from, to] of [[`${critique}-mapping.json`, 'critique-mapping.json'], [`${critique}-critique.json`, 'critique.json'],
  [`overnight-vessel-shell-check-${topology}.json`, 'topology.json']]) {
  await cp(path.join(scratch, from), path.join(destination, to), { force: false, errorOnExist: true });
}
await mkdir(path.join(destination, 'adapters'));
for (const file of ['overnight-vessel-shell.mjs', 'overnight-vessel-loft-check.mjs', 'overnight-vessel-form-poc.mjs', 'overnight-vessel-form-packet.py', 'overnight-vessel-retain.mjs']) {
  await cp(path.join(scratch, file), path.join(destination, 'adapters', file), { force: false, errorOnExist: true });
}
await writeFile(path.join(destination, 'status.json'), JSON.stringify({
  savedAt: new Date().toISOString(), scope: report.scope, accepted: false, productionChanged: false, originalCanonicalStatus: 'CAPPED / ELAPSED_LIMIT',
  reconstruction: attempt === '03'
    ? 'Use base-deployment plus each variant world.mjs, miniatures.mjs and vessel-loft.mjs from its experiment/<variant>/ directory. The prior-shell variant intentionally uses its older geometry module; do not replace it with the experiment root module.'
    : 'Use base-deployment plus each variant world.mjs and miniatures.mjs; modified hull variants also serve experiment/vessel-loft.mjs at the deployment root.',
  evidence: { variantCount: report.variants.length, browserVersion: report.browserVersion, repeatHashes: 'Exact native0-12-0 repeats', actualGeometry: 'Topology/winding/finite normals/draft/bounds/five-port checks and actual browser hull face rays' },
  independentPreference: judgment.overallPreference,
  regressions: judgment.regressions, referenceQualityMet: judgment.referenceQualityMet,
  limitations: ['Supplemental component evidence, not integrated56-frame acceptance.', 'Enlarged ship is diagnostic framing, not approved UI.', 'No temporal fluidity or human acceptance claim.'],
}, null, 2) + '\n', { flag: 'wx' });
const inventory = [];
for (const entry of await readdir(destination, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
  const file = path.join(entry.parentPath, entry.name); inventory.push({ path: path.relative(destination, file), sha256: hash(await readFile(file)) });
}
await writeFile(path.join(destination, 'package-files.json'), JSON.stringify(inventory, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ destination, files: inventory.length }));
