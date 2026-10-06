import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
const preview = JSON.parse(await readFile(path.join(scratch, 'overnight-14-preview', 'preview-check.json')));
assert.equal(preview.status, 'PASS'); assert.equal(preview.checks.stablePreviewTiles.length, 4);
assert.equal(preview.checks.atlasGPUResources.after.buffers, 0);
const previous = JSON.parse(await readFile(path.join(scratch, 'overnight-sharing-profile-11', 'report.json')));
const artifacts = { baseline: previous.artifacts.baseline, candidate: { root: preview.artifact, files: preview.files } };
let source = await readFile(path.join(scratch, 'overnight-sharing-profile-11-generated.mjs'), 'utf8');
const start = source.indexOf('const artifacts='), end = source.indexOf('async function verify()');
assert.ok(start > 0 && end > start);
source = (source.slice(0, start) + `const artifacts=${JSON.stringify(artifacts)};\n` + source.slice(end))
  .replaceAll('overnight-sharing-profile-11', 'overnight-stable-tiles-profile-14')
  .replace('NativeDPR2 ABBA of source10 versus43-file shared-vessel-metal-only candidate11, original silo rings retained. Full integration is captured, no adoption or visual acceptance inferred.',
    'NativeDPR2 ABBA of source10 versus43-file candidate14 atlas GPU disposal and stable partial preview packing. No geometry/material/shader change; disposal and frozen partial-repaint guards are separately measured. No speedup or comfort assumption.');
const file = path.join(scratch, 'overnight-stable-tiles-profile-14-generated.mjs');
await writeFile(file, source, { flag: 'wx' });
execFileSync(process.execPath, [file], { stdio: 'inherit' });
