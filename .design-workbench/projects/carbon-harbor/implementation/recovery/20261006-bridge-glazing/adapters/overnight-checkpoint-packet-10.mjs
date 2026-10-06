import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
let source=(await readFile(path.join(scratch,'overnight-checkpoint-packet-09.py'),'utf8')).replaceAll('\r\n','\n');
source=source.replaceAll('overnight-checkpoint-unlabelled-09','overnight-checkpoint-unlabelled-10')
  .replaceAll('overnight-checkpoint-blind-09','overnight-checkpoint-blind-10');
function replace(before,after){assert.equal(source.split(before).length,2);source=source.replace(before,after);}
replace('("A", "overnight-09-captures", "overnight-09-preview")',
  '("A", "overnight-09-captures", "overnight-09-preview")');
replace('("B", "overnight-08-captures", "overnight-08-preview-check")',
  '("B", "overnight-10-captures", "overnight-10-preview")');
replace('overnight-checkpoint-blind-08-mapping.json','overnight-checkpoint-blind-09-mapping.json');
const anchor='    save(folder / "native-presentation-evidence-journey.png", f"{label}-story-native.png", [2300, 1250, 3600, 2100])';
replace(anchor,anchor+'\n    save(folder / "native-presentation-evidence-journey.png", f"{label}-bridge-native.png", [2910, 1464, 3330, 1844])');
replace('assert len(manifest) == 24','assert len(manifest) == 26');
const file=path.join(scratch,'overnight-checkpoint-packet-10-generated.py');
await writeFile(file,source,{flag:'wx'});
execFileSync('python',[file],{stdio:'inherit'});
