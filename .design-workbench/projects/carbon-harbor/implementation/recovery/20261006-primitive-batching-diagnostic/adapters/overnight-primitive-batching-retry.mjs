import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
const original = await readFile(path.join(scratch, 'overnight-primitive-batching.mjs'), 'utf8');
const world = await readFile(path.join(scratch, 'overnight-10-bridge-glazing-03', 'world.mjs'), 'utf8');
const uses = world.slice(world.indexOf('export function vessel('), world.indexOf('const paleMetal ='))
  .split('\n').filter(line => line.includes('paleMetal()'));
assert.equal(uses.length, 2);
assert.ok(uses[0].includes('for (let rung = 0; rung < 7; rung++)'));
assert.ok(uses[1].includes('[0, 1.08, -.65]'));
const failure = path.join(scratch, 'overnight-primitive-batching-generation-failure');
await mkdir(failure, { recursive: false });
await writeFile(path.join(failure, 'original-adapter.mjs'), original, { flag: 'wx' });
await writeFile(path.join(failure, 'failure.json'), JSON.stringify({
  savedAt: new Date().toISOString(), error: 'AssertionError3!==4 before output creation/browser launch.',
  cause: 'Adapter incorrectly expected three textual paleMetal() call sites. Actual vessel has two:14rungs from nestedloops plus one antenna bar.',
  observedSourceLines: uses, correction: 'Assert both actual call sites and exactlytwo occurrences; create new02output. No production change.',
}, null, 2) + '\n', { flag: 'wx' });
const adapter = original.replace("assert.equal(body.split('paleMetal()').length, 4);", "assert.equal(body.split('paleMetal()').length, 3);")
  .replaceAll('overnight-primitive-batching-01', 'overnight-primitive-batching-02');
assert.notEqual(adapter, original);
const file = path.join(scratch, 'overnight-primitive-batching-generated-02.mjs');
await writeFile(file, adapter, { flag: 'wx' });
execFileSync(process.execPath, [file], { stdio: 'inherit' });
