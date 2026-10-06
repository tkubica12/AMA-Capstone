import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
for (const [file, field, status] of [
  ['overnight-14-preview\\preview-check.json', 'status', 'PASS'],
  ['overnight-14-captures\\captures.json', 'status', 'CAPTURED'],
  ['overnight-14-smoke\\smoke.json', 'result', 'PASS'],
]) {
  const report = JSON.parse(await readFile(path.join(scratch, file)));
  assert.equal(report[field], status); assert.deepEqual(report.errors, []);
}
const packet = (await readFile(path.join(scratch, 'overnight-checkpoint-packet-12-generated.py'), 'utf8'))
  .replaceAll('overnight-checkpoint-unlabelled-12', 'overnight-checkpoint-unlabelled-14')
  .replaceAll('overnight-checkpoint-blind-12', 'overnight-checkpoint-blind-14')
  .replaceAll('overnight-12-captures', 'overnight-14-captures').replaceAll('overnight-12-preview', 'overnight-14-preview');
const packetFile = path.join(scratch, 'overnight-checkpoint-packet-14-generated.py');
await writeFile(packetFile, packet, { flag: 'wx' });
execFileSync('python', [packetFile], { stdio: 'inherit' });
const pixels = (await readFile(path.join(scratch, 'overnight-sharing-pixels-11.py'), 'utf8'))
  .replaceAll('overnight-11-captures', 'overnight-14-captures')
  .replaceAll('overnight-sharing-pixels-11', 'overnight-stable-tiles-pixels-14')
  .replaceAll('shared-metal-only11', 'atlas-disposal-and-stable-tiles14');
const pixelsFile = path.join(scratch, 'overnight-stable-tiles-pixels-14.py');
await writeFile(pixelsFile, pixels, { flag: 'wx' });
execFileSync('python', [pixelsFile], { stdio: 'inherit' });
