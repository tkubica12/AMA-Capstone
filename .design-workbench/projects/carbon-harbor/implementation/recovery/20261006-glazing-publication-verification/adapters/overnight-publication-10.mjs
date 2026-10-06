import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
let adapter = await readFile(path.join(scratch, 'overnight-publication-check-09.mjs'), 'utf8');
assert.ok(adapter.includes('20261006-coastal-context'));
adapter = adapter.replaceAll('overnight-09-publication-check-01', 'overnight-10-publication-check-01')
  .replaceAll('20261006-hull-normals', '20261006-bridge-glazing')
  .replaceAll('20261006-coastal-context', '20261006-hull-normals');
const file = path.join(scratch, 'overnight-publication-check-10-generated.mjs');
await writeFile(file, adapter, { flag: 'wx' });
execFileSync(process.execPath, [file], { stdio: 'inherit' });
