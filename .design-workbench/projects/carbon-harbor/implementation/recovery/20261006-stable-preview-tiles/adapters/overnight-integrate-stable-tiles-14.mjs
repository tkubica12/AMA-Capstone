import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-14-stable-tiles-01'), files = [];
for (const item of await readdir(artifact, { recursive: true, withFileTypes: true })) if (item.isFile()) {
  const full = path.join(item.parentPath, item.name);
  files.push({ path: path.relative(artifact, full), sha256: createHash('sha256').update(await readFile(full)).digest('hex') });
}
files.sort((a, b) => a.path.localeCompare(b.path)); assert.equal(files.length, 43);
const previous = JSON.parse(await readFile(path.join(scratch, 'overnight-13-package-01', 'artifact-files.json')));
assert.deepEqual(files.filter(file => previous.find(old => old.path === file.path)?.sha256 !== file.sha256).map(file => file.path), ['miniatures.mjs']);
await mkdir(path.join(scratch, 'overnight-14-package-01'));
await writeFile(path.join(scratch, 'overnight-14-package-01', 'artifact-files.json'), JSON.stringify(files, null, 2) + '\n', { flag: 'wx' });
for (const [script, target] of [
  [path.join(scratch, 'overnight-preview-check-14.mjs'), 'overnight-14-preview'],
  [path.join(root, 'apps', 'carbon-harbor', 'scripts', 'snapshot-capture.mjs'), 'overnight-14-captures'],
  [path.join(root, 'apps', 'carbon-harbor', 'scripts', 'smoke.mjs'), 'overnight-14-smoke'],
]) {
  console.log(`Running ${path.basename(script)} into ${target}`);
  execFileSync(process.execPath, [script], { stdio: 'inherit', env: { ...process.env, FRAMEWORK_ARTIFACT_ROOT: artifact, FRAMEWORK_OUTPUT: path.join(scratch, target) } });
}
console.log(JSON.stringify({ status: 'INTEGRATION_CAPTURED', artifact, files: files.length }));
