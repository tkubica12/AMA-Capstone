import { cp, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
const recovery = 'D:\\AMA-Capstone\\.design-workbench\\projects\\carbon-harbor\\implementation\\recovery';
const original = path.join(recovery, '20261006-stable-preview-tiles');
const stage = path.join(recovery, 'staging-stable-tiles-publication-14');
const destination = path.join(recovery, '20261006-stable-tiles-publication-verification');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = await readFile(path.join(original, 'package-files.json'));
for (const file of JSON.parse(manifest)) assert.equal(hash(await readFile(path.join(original, file.path))), file.sha256);
const report = JSON.parse(await readFile(path.join(scratch, 'overnight-14-publication-check-01', 'report.json')));
assert.equal(report.status, 'PASS'); assert.equal(report.files.length, 43); assert.equal(report.videoFrames.length, 3);
assert.deepEqual(report.errors, []); assert.deepEqual(report.httpErrors, []);
await mkdir(stage);
await cp(path.join(scratch, 'overnight-14-publication-check-01'), path.join(stage, 'verification'), { recursive: true, errorOnExist: true, force: false });
await mkdir(path.join(stage, 'adapters'));
for (const file of ['overnight-publication-check-14.mjs', 'overnight-retain-publication-14.mjs'])
  await cp(path.join(scratch, file), path.join(stage, 'adapters', file), { errorOnExist: true, force: false });
await writeFile(path.join(stage, 'status.json'), JSON.stringify({
  savedAt: new Date().toISOString(), accepted: false, status: 'PASS',
  scope: 'Publication identity, availability and video decoding, not visual craft or motion approval',
  originalCheckpoint: '20261006-stable-preview-tiles', originalManifestSha256: hash(manifest),
  originalEntriesVerified: JSON.parse(manifest).length, servedFileHashes: 43,
  liveView: report.live.view, visibleModels: report.live.miniatures.visible,
  previousCheckpointStillAvailable: report.previousCheckpointStillAvailable,
  video: report.video, decodedFrames: report.videoFrames,
  limitation: 'Retained1080p video decoding at three distinct times does not establish native4K craft, smoothness or human comfort. Original native captures and mixed/adverse moving observations remain bound to the checkpoint.',
}, null, 2) + '\n', { flag: 'wx' });
const files = [];
for (const item of await readdir(stage, { recursive: true, withFileTypes: true })) if (item.isFile()) {
  const full = path.join(item.parentPath, item.name);
  files.push({ path: path.relative(stage, full), sha256: hash(await readFile(full)) });
}
files.sort((a, b) => a.path.localeCompare(b.path));
await writeFile(path.join(stage, 'package-files.json'), JSON.stringify(files, null, 2) + '\n', { flag: 'wx' });
await rename(stage, destination);
for (const file of files) assert.equal(hash(await readFile(path.join(destination, file.path))), file.sha256);
console.log(JSON.stringify({ destination, entries: files.length, packageFileManifestSha256: hash(await readFile(path.join(destination, 'package-files.json'))) }));
