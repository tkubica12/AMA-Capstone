import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
const recovery = 'D:\\AMA-Capstone\\.design-workbench\\projects\\carbon-harbor\\implementation\\recovery';
const destination = path.join(recovery, '20261006-glazing-publication-verification');
const original = path.join(recovery, '20261006-bridge-glazing');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = await readFile(path.join(original, 'package-files.json'));
assert.equal(hash(manifest), '0edbbd6062ab7e5f2d5cd26392d09a44eda266978424bee827109d019b9b7442');
for (const file of JSON.parse(manifest)) assert.equal(hash(await readFile(path.join(original, file.path))), file.sha256);
const result = JSON.parse(await readFile(path.join(scratch, 'overnight-10-publication-check-01', 'report.json')));
assert.equal(result.status, 'PASS'); assert.equal(result.files.length, 43);
assert.deepEqual(result.errors, []); assert.deepEqual(result.httpErrors, []); assert.equal(result.videoFrames.length, 3);
await mkdir(destination, { recursive: false });
await cp(path.join(scratch, 'overnight-10-publication-check-01'), path.join(destination, 'verification'),
  { recursive: true, errorOnExist: true, force: false });
await mkdir(path.join(destination, 'adapters'));
for (const file of ['overnight-publication-10.mjs', 'overnight-publication-check-10-generated.mjs',
  'overnight-publish-glazing-10-retry.mjs', 'overnight-10-publication-copy-failure.json', 'overnight-retain-publication-10.mjs']) {
  await cp(path.join(scratch, file), path.join(destination, 'adapters', file), { errorOnExist: true, force: false });
}
await writeFile(path.join(destination, 'status.json'), JSON.stringify({
  savedAt: new Date().toISOString(), accepted: false, status: 'PASS',
  scope: 'Publication identity/availability/decoding only, not quality or motion comfort approval',
  originalCheckpoint: '20261006-bridge-glazing', originalManifestSha256: hash(manifest),
  originalEntriesVerified: JSON.parse(manifest).length, servedFileHashes: 43,
  liveView: result.live.view, visibleModels: result.live.miniatures.visible,
  previousCheckpointStillAvailable: result.previousCheckpointStillAvailable,
  video: result.video, decodedFrames: result.videoFrames, errors: result.errors, httpErrors: result.httpErrors,
  publicationFailure: 'Initial C:->D: rename rejected EXDEV before publication. Original493-entry sealed package preserved. Retry copied to unique undiscoverable D: staging, verified every manifest entry and atomically renamed on D:. Failure and retry retained here without rewriting the sealed package.',
  limitation: '1080p video decode at three distinct times does not establish4Kdetail, smoothness or human comfort. Complete native captures and adverse/mixed moving observations remain bound to the original checkpoint.',
}, null, 2) + '\n', { flag: 'wx' });
const files = [];
for (const entry of await readdir(destination, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
  const file = path.join(entry.parentPath, entry.name);
  files.push({ path: path.relative(destination, file), sha256: hash(await readFile(file)) });
}
files.sort((a, b) => a.path.localeCompare(b.path));
await writeFile(path.join(destination, 'package-files.json'), JSON.stringify(files, null, 2) + '\n', { flag: 'wx' });
for (const file of files) assert.equal(hash(await readFile(path.join(destination, file.path))), file.sha256);
console.log(JSON.stringify({ destination, entries: files.length,
  packageFileManifestSha256: hash(await readFile(path.join(destination, 'package-files.json'))) }));
