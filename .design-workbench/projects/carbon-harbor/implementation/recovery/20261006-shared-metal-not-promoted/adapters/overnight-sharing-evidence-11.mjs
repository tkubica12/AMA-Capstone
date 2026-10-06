import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = async file => JSON.parse(await readFile(path.join(scratch, file)));
const captures = await json('overnight-11-captures\\captures.json');
const preview = await json('overnight-11-preview\\preview-check.json');
const smoke = await json('overnight-11-smoke\\smoke.json');
assert.equal(captures.status, 'CAPTURED'); assert.equal(captures.frames.length, 56);
assert.equal(preview.status, 'PASS'); assert.equal(smoke.result, 'PASS'); assert.equal(smoke.views, 20);
assert.equal(preview.checks.vesselPrimitiveSharing.length, 4);
for (const report of [captures, preview, smoke]) assert.deepEqual(report.errors, []);
assert.deepEqual(captures.artifactFiles, preview.files);
for (const file of captures.artifactFiles) assert.equal(hash(await readFile(path.join(captures.artifact, file.path))), file.sha256);
const old = await json('overnight-primitive-profile-01\\report.json');
const artifacts = { baseline: old.artifacts.baseline, candidate: { root: captures.artifact, files: captures.artifactFiles } };
let source = await readFile(path.join(scratch, 'overnight-primitive-profile-generated-01.mjs'), 'utf8');
const start = source.indexOf('const artifacts='), end = source.indexOf('async function verify()');
assert.ok(start > 0 && end > start);
source = (source.slice(0, start) + `const artifacts=${JSON.stringify(artifacts)};\n` + source.slice(end))
  .replaceAll('overnight-primitive-profile-01', 'overnight-sharing-profile-11')
  .replace('NativeDPR2 ABBA of source10 versus43-file torus/shared-metal primitive-batching diagnostic; images are not bit-identical and no integration/adoption is claimed.',
    'NativeDPR2 ABBA of source10 versus43-file shared-vessel-metal-only candidate11, original silo rings retained. Full integration is captured, no adoption or visual acceptance inferred.');
const profile = path.join(scratch, 'overnight-sharing-profile-11-generated.mjs');
await writeFile(profile, source, { flag: 'wx' });
execFileSync(process.execPath, [profile], { stdio: 'inherit' });
let packet = (await readFile(path.join(scratch, 'overnight-checkpoint-packet-09.py'), 'utf8')).replaceAll('\r\n', '\n');
const replace = (before, after) => {
  assert.equal(packet.split(before).length, 2, before); packet = packet.replace(before, after);
};
packet = packet.replaceAll('overnight-checkpoint-unlabelled-09', 'overnight-checkpoint-unlabelled-11')
  .replaceAll('overnight-checkpoint-blind-09', 'overnight-checkpoint-blind-11');
replace('("A", "overnight-09-captures", "overnight-09-preview")', '("A", "overnight-11-captures", "overnight-11-preview")');
replace('("B", "overnight-08-captures", "overnight-08-preview-check")', '("B", "overnight-10-captures", "overnight-10-preview")');
replace('shipment="shipment-tracking-declaration")', 'shipment="shipment-tracking-declaration", route="route-simulation-keyframes")');
replace('assert len(manifest) == 24', 'assert len(manifest) == 26');
const packetFile = path.join(scratch, 'overnight-checkpoint-packet-11-generated.py');
await writeFile(packetFile, packet, { flag: 'wx' });
execFileSync('python', [packetFile], { stdio: 'inherit' });
execFileSync('python', [path.join(scratch, 'overnight-sharing-pixels-11.py')], { stdio: 'inherit' });
