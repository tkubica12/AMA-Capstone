import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
for (const [from, to, replacements] of [
  ['overnight-stable-tiles-evidence-13.mjs', 'overnight-stable-tiles-evidence-14.mjs', [
    ['overnight-13-', 'overnight-14-'], ['-blind-13', '-blind-14'], ['-unlabelled-13', '-unlabelled-14'],
    ['-packet-13-', '-packet-14-'], ['-pixels-13', '-pixels-14'], ['stable-tiles13', 'stable-tiles14']]],
  ['overnight-stable-tiles-profile-13.mjs', 'overnight-stable-tiles-profile-14.mjs', [
    ['overnight-13-preview-02', 'overnight-14-preview'], ['-profile-13', '-profile-14'], ['candidate13', 'candidate14']]],
  ['overnight-verify-source-12.mjs', 'overnight-verify-source-14.mjs', [
    ['overnight-12-atlas-disposal-01', 'overnight-14-stable-tiles-01'], ['overnight-12-', 'overnight-14-'],
    ['overnight-preview-check-12.mjs', 'overnight-preview-check-14.mjs']]],
  ['overnight-publication-check-10-generated.mjs', 'overnight-publication-check-14.mjs', [
    ['overnight-10-publication-check-01', 'overnight-14-publication-check-01'],
    ['20261006-bridge-glazing', '20261006-stable-preview-tiles'], ['20261006-hull-normals', '20261006-bridge-glazing']]],
]) {
  let text = await readFile(path.join(scratch, from), 'utf8');
  for (const [before, after] of replacements) { assert.ok(text.includes(before), before); text = text.replaceAll(before, after); }
  await writeFile(path.join(scratch, to), text, { flag: 'wx' });
}
