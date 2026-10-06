import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
for (const [file, field, status] of [
  ['overnight-13-preview\\preview-check.json', 'status', 'PASS'],
  ['overnight-13-captures\\captures.json', 'status', 'CAPTURED'],
  ['overnight-13-smoke\\smoke.json', 'result', 'PASS'],
]) {
  const report = JSON.parse(await readFile(path.join(scratch, file)));
  assert.equal(report[field], status); assert.deepEqual(report.errors, []);
}
const packet = (await readFile(path.join(scratch, 'overnight-checkpoint-packet-12-generated.py'), 'utf8'))
  .replaceAll('overnight-checkpoint-unlabelled-12', 'overnight-checkpoint-unlabelled-13')
  .replaceAll('overnight-checkpoint-blind-12', 'overnight-checkpoint-blind-13')
  .replaceAll('overnight-12-captures', 'overnight-13-captures').replaceAll('overnight-12-preview', 'overnight-13-preview');
const packetFile = path.join(scratch, 'overnight-checkpoint-packet-13-generated.py');
await writeFile(packetFile, packet, { flag: 'wx' });
execFileSync('python', [packetFile], { stdio: 'inherit' });
const pixels = (await readFile(path.join(scratch, 'overnight-sharing-pixels-11.py'), 'utf8'))
  .replaceAll('overnight-11-captures', 'overnight-13-captures')
  .replaceAll('overnight-sharing-pixels-11', 'overnight-stable-tiles-pixels-13')
  .replaceAll('shared-metal-only11', 'atlas-disposal-and-stable-tiles13');
const pixelsFile = path.join(scratch, 'overnight-stable-tiles-pixels-13.py');
await writeFile(pixelsFile, pixels, { flag: 'wx' });
execFileSync('python', [pixelsFile], { stdio: 'inherit' });
