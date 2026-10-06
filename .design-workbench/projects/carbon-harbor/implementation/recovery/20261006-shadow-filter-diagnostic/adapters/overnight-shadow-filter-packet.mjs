import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
let source=(await readFile(path.join(scratch,'overnight-hull-paint-packet.py'),'utf8')).replaceAll('overnight-hull-paint','overnight-shadow-filter');
function replace(before,after){assert.equal(source.split(before).length,2);source=source.replace(before,after);}
replace('[("A", "dielectric-matte"), ("B", "control"), ("C", "dielectric")]',
  '[("A", "half-radius"), ("B", "zero-radius"), ("C", "control")]');
replace('for record in report["variants"]:',`roof = next(item for item in report["variants"][0]["roofSamples"] if item["scene"] == "story")
xs = [item["pixel"][0] for item in roof["samples"]]
ys = [item["pixel"][1] for item in roof["samples"]]
cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
half_width, half_height = max(120, (max(xs) - min(xs)) / 2 + 20), max(65, (max(ys) - min(ys)) / 2 + 20)
roof_crop = (int(cx - half_width), int(cy - half_height), int(cx + half_width + 1), int(cy + half_height + 1))
assert 0 <= roof_crop[0] < roof_crop[2] <= roof["width"]
assert 0 <= roof_crop[1] < roof_crop[3] <= roof["height"]
for record in report["variants"]:`);
replace('("bow-native", "story-0-0-native.png", (2420, 1480, 2930, 1840), None),',
  '("roof-native", "story-0-0-native.png", roof_crop, None),');
const file=path.join(scratch,'overnight-shadow-filter-packet-generated-01.py');
await writeFile(file,source,{flag:'wx'});
execFileSync('python',[file],{stdio:'inherit'});
