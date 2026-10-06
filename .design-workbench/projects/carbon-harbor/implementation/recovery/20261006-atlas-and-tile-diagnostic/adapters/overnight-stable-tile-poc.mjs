import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
const base = path.join(scratch, 'overnight-12-atlas-disposal-01');
const artifact = path.join(scratch, 'overnight-13-stable-tiles-01'), output = path.join(scratch, 'overnight-13-package-01');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const files = JSON.parse(await readFile(path.join(scratch, 'overnight-12-package-01', 'artifact-files.json')));
for (const file of files) assert.equal(hash(await readFile(path.join(base, file.path))), file.sha256);
let source = await readFile(path.join(base, 'miniatures.mjs'), 'utf8');
const replace = (before, after, count = 1) => {
  assert.equal(source.split(before).length, count + 1, before); source = source.replaceAll(before, after);
};
replace('      const sizes = entries.filter(entry => moving || entry.dirty).map(entry =>',
  '      if (!moving && !entries.some(entry => entry.dirty)) return;\n      const sizes = entries.map(entry =>');
replace('        for (const { entry, width, height, y } of batch.tiles) {',
  '        for (const { entry, width, height, y } of batch.tiles) {\n          if (!moving && !entry.dirty) continue;', 2);
await mkdir(output, { recursive: false });
await cp(base, artifact, { recursive: true, errorOnExist: true, force: false });
await writeFile(path.join(artifact, 'miniatures.mjs'), source);
const parent = await readFile(path.join(artifact, 'build.json'));
await writeFile(path.join(output, 'parent-build.json'), parent, { flag: 'wx' });
await writeFile(path.join(artifact, 'build.json'), JSON.stringify({
  ...JSON.parse(parent), builtAt: new Date().toISOString(),
  assembly: { method: 'Source12 atlas disposal plus stable packing of all visible preview tiles; render/copy only dirty tiles when paused. No shader/filter/material/geometry changes.',
    parentBuildSha256: hash(parent) },
}, null, 2) + '\n');
const manifest = [];
for (const file of files) manifest.push({ path: file.path, sha256: hash(await readFile(path.join(artifact, file.path))) });
assert.deepEqual(manifest.filter(file => file.sha256 !== files.find(expected => expected.path === file.path).sha256).map(file => file.path), ['build.json', 'miniatures.mjs']);
await writeFile(path.join(output, 'artifact-files.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
await cp(fileURLToPath(import.meta.url), path.join(output, 'adapter.mjs'));
let probe = await readFile(path.join(scratch, 'overnight-preview-tile-phase.mjs'), 'utf8');
probe = probe.replaceAll('overnight-preview-tile-phase-01', 'overnight-preview-tile-phase-02')
  .replaceAll('overnight-10-bridge-glazing-03', 'overnight-13-stable-tiles-01')
  .replaceAll('overnight-10-package-03', 'overnight-13-package-01')
  .replace('Same exact source10, frozen route/time/camera. Change only which existing preview canvases are dirty, hence shared-atlas tile origin. Diagnostic, not an adopted fix.',
    'Stable-tile candidate13, frozen route/time/camera; change only dirty subset. All-visible packing must retain inspector origin without rendering clean thumbnails.')
  .replace("  assert.deepEqual(report.errors, []); report.dirtySubsetChangesPixels = report.frames[0].sha256 !== report.frames[1].sha256;",
    "  assert.deepEqual(report.errors, []); report.dirtySubsetChangesPixels = report.frames[0].sha256 !== report.frames[1].sha256;\n  assert.equal(report.dirtySubsetChangesPixels, false);\n  assert.equal(report.frames[1].calls.length, 2); assert.equal(report.frames[0].calls.length, 5);");
const probeFile = path.join(scratch, 'overnight-stable-tile-generated-02.mjs');
await writeFile(probeFile, probe, { flag: 'wx' });
execFileSync(process.execPath, [probeFile], { stdio: 'inherit' });
