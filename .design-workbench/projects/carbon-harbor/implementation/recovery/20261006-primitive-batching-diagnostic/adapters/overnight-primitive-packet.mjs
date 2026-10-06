import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
let source = await readFile(path.join(scratch, 'overnight-bridge-glazing-packet-generated-01.py'), 'utf8');
const change = (before, after) => { assert.equal(source.split(before).length, 2, before); source = source.replace(before, after); };
source = source.replaceAll('overnight-bridge-glazing-01', 'overnight-primitive-batching-02')
  .replaceAll('overnight-bridge-glazing-unlabelled-01', 'overnight-primitive-unlabelled-01')
  .replaceAll('overnight-bridge-glazing-blind-01', 'overnight-primitive-blind-01');
change('report["controlNativeFramesMatchPrior"]', 'report["controlNativeFramesMatchingSource10"]');
change('[("A", "recessed-frames"), ("B", "control"), ("C", "flush-placement")]', '[("A", "combined"), ("B", "control")]');
change('("bridge-native", "story-0-0-native.png", (2910, 1280, 3330, 1660), None),',
  '("rings-native", "story-0-0-native.png", (1940, 600, 2880, 1260), None),\n        ("rings-later-native", "story-12-1-native.png", (1940, 600, 2880, 1260), None),');
change('assert len(mapping) == 25', 'assert len(mapping) == 20');
source = source.replace('A/B/C labels', 'A/B labels');
const output = path.join(scratch, 'overnight-primitive-packet-generated-01.py');
await writeFile(output, source, { flag: 'wx' });
execFileSync('python', [output], { stdio: 'inherit' });
