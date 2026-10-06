import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
let source=(await readFile(path.join(scratch,'overnight-hull-paint-packet.py'),'utf8')).replaceAll('overnight-hull-paint','overnight-bridge-glazing');
function replace(before,after){assert.equal(source.split(before).length,2);source=source.replace(before,after);}
replace('[("A", "dielectric-matte"), ("B", "control"), ("C", "dielectric")]',
  '[("A", "recessed-frames"), ("B", "control"), ("C", "flush-placement")]');
replace('("bow-native", "story-0-0-native.png", (2420, 1480, 2930, 1840), None),',
  '("bridge-native", "story-0-0-native.png", (2910, 1280, 3330, 1660), None),');
const file=path.join(scratch,'overnight-bridge-glazing-packet-generated-01.py');
await writeFile(file,source,{flag:'wx'});
execFileSync('python',[file],{stdio:'inherit'});
