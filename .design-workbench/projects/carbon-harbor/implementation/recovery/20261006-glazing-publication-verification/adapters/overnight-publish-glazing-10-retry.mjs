import { cp, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
const implementation = 'D:\\AMA-Capstone\\.design-workbench\\projects\\carbon-harbor\\implementation';
const source = path.join(scratch, 'overnight-10-sealed-stage');
const stage = path.join(implementation, 'publication-staging', 'bridge-glazing-10');
const destination = path.join(implementation, 'recovery', '20261006-bridge-glazing');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = await readFile(path.join(source, 'package-files.json'));
await writeFile(path.join(scratch, 'overnight-10-publication-copy-failure.json'), JSON.stringify({
  savedAt: new Date().toISOString(), attemptedAdapter: 'overnight-retain-glazing-10.mjs',
  error: 'EXDEV: cross-device link not permitted when renaming sealed C: scratch package into D: recovery.',
  source, destination, sealedManifestSha256: hash(manifest),
  correction: 'Copy already sealed package to a unique nondiscoverable D: publication-staging path, reverify every byte, then rename on the same volume. Original C: package and manifest remain unchanged.',
}, null, 2) + '\n', { flag: 'wx' });
for (const file of JSON.parse(manifest)) assert.equal(hash(await readFile(path.join(source, file.path))), file.sha256);
await cp(source, stage, { recursive: true, errorOnExist: true, force: false });
assert.ok((await readFile(path.join(stage, 'package-files.json'))).equals(manifest));
for (const file of JSON.parse(manifest)) assert.equal(hash(await readFile(path.join(stage, file.path))), file.sha256);
await rename(stage, destination);
console.log(JSON.stringify({ destination, entries: JSON.parse(manifest).length, packageFileManifestSha256: hash(manifest),
  artifactFileManifestSha256: hash(await readFile(path.join(destination, 'evidence', 'artifact-files.json'))) }));
execFileSync(process.execPath, [path.join(scratch, 'overnight-publication-10.mjs')], { stdio: 'inherit' });
