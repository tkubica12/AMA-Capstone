import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
for (const [file, field, status] of [
  ['overnight-12-preview\\preview-check.json', 'status', 'PASS'],
  ['overnight-12-captures\\captures.json', 'status', 'CAPTURED'],
  ['overnight-12-smoke\\smoke.json', 'result', 'PASS'],
]) {
  const report = JSON.parse(await readFile(path.join(scratch, file)));
  assert.equal(report[field], status); assert.deepEqual(report.errors, []);
}
const preview = JSON.parse(await readFile(path.join(scratch, 'overnight-12-preview', 'preview-check.json')));
assert.equal(preview.checks.atlasGPUResources.before.buffers, 262);
assert.equal(preview.checks.atlasGPUResources.after.buffers, 0);
assert.equal(preview.checks.atlasGPUResources.after.shadowTexture, false);
assert.equal(preview.checks.atlasGPUResources.contextLost, false);
let packet = await readFile(path.join(scratch, 'overnight-checkpoint-packet-11-generated.py'), 'utf8');
packet = packet.replaceAll('overnight-checkpoint-unlabelled-11', 'overnight-checkpoint-unlabelled-12')
  .replaceAll('overnight-checkpoint-blind-11', 'overnight-checkpoint-blind-12')
  .replaceAll('overnight-11-captures', 'overnight-12-captures').replaceAll('overnight-11-preview', 'overnight-12-preview');
const packetFile = path.join(scratch, 'overnight-checkpoint-packet-12-generated.py');
await writeFile(packetFile, packet, { flag: 'wx' });
execFileSync('python', [packetFile], { stdio: 'inherit' });
const pixels = (await readFile(path.join(scratch, 'overnight-sharing-pixels-11.py'), 'utf8'))
  .replaceAll('overnight-11-captures', 'overnight-12-captures')
  .replaceAll('overnight-sharing-pixels-11', 'overnight-disposal-pixels-12')
  .replaceAll('shared-metal-only11', 'atlas-disposal-only12');
const pixelsFile = path.join(scratch, 'overnight-disposal-pixels-12.py');
await writeFile(pixelsFile, pixels, { flag: 'wx' });
execFileSync('python', [pixelsFile], { stdio: 'inherit' });
