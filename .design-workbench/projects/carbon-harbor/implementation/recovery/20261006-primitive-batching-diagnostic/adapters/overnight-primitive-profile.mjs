import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
const input = path.join(scratch, 'overnight-primitive-batching-02');
const binding = JSON.parse(await readFile(path.join(input, 'report.json')));
assert.equal(binding.status, 'CAPTURED');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const candidate = path.join(scratch, 'overnight-primitive-combined-01');
const output = path.join(scratch, 'overnight-primitive-package-01');
const world = await readFile(path.join(input, 'combined', 'world.mjs'));
assert.equal(hash(world), binding.variants.find(variant => variant.id === 'combined').worldSha256);
await mkdir(output, { recursive: false });
for (const file of binding.files) assert.equal(hash(await readFile(path.join(binding.artifact, file.path))), file.sha256);
await cp(binding.artifact, candidate, { recursive: true, errorOnExist: true, force: false });
await writeFile(path.join(candidate, 'world.mjs'), world);
const parent = JSON.parse(await readFile(path.join(candidate, 'build.json')));
await writeFile(path.join(candidate, 'build.json'), JSON.stringify({
  ...parent, builtAt: new Date().toISOString(), supplemental: 'Primitive batching component diagnostic, not integrated or accepted',
  parentBuild: parent, componentReportSha256: hash(await readFile(path.join(input, 'report.json'))),
}, null, 2) + '\n');
const files = [];
for (const file of binding.files) files.push({ path: file.path, sha256: hash(await readFile(path.join(candidate, file.path))) });
assert.deepEqual(files.filter(file => file.sha256 !== binding.files.find(base => base.path === file.path).sha256).map(file => file.path), ['build.json', 'world.mjs']);
await writeFile(path.join(output, 'artifact-files.json'), JSON.stringify(files, null, 2) + '\n', { flag: 'wx' });
const source = await readFile(path.join(scratch, 'overnight-glazing-profile-generated-01.mjs'), 'utf8');
const begin = source.indexOf('const artifacts={'), end = source.indexOf('async function verify()');
assert.ok(begin > 0 && end > begin);
const artifacts = { baseline: { root: binding.artifact, files: binding.files }, candidate: { root: candidate, files } };
const adapter = (source.slice(0, begin) + `const artifacts=${JSON.stringify(artifacts)};\n` + source.slice(end))
  .replaceAll('overnight-glazing-profile-01', 'overnight-primitive-profile-01')
  .replace('NativeDPR2 ABBA of complete source09 and43-file framed-glazing candidate10.',
    'NativeDPR2 ABBA of source10 versus43-file torus/shared-metal primitive-batching diagnostic; images are not bit-identical and no integration/adoption is claimed.');
const file = path.join(scratch, 'overnight-primitive-profile-generated-01.mjs');
await writeFile(file, adapter, { flag: 'wx' });
execFileSync(process.execPath, [file], { stdio: 'inherit' });
