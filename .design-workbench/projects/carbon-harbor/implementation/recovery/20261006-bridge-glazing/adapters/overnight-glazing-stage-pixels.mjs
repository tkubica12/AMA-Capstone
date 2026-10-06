import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
let source=(await readFile(path.join(scratch,'overnight-stage-pixels.mjs'),'utf8')).replaceAll('\r\n','\n');
function replace(before,after){assert.equal(source.split(before).length,2);source=source.replace(before,after);}
replace("'overnight-stage-pixels-01'","'overnight-glazing-stage-pixels-01'");
const start=source.indexOf('const modes = ['),end=source.indexOf('const profiles =');
assert.ok(start>0&&end>start);
source=source.slice(0,start)+`const modes = [
  ['control','01','control'],['control-cpu','01','control-timed'],
  ['candidate','01','candidate'],['candidate-cpu','01','candidate-timed'],
];
`+source.slice(end);
replace("for (const id of ['01', '02'])","for (const id of ['01'])");
replace('`overnight-stage-profile-${id}`','`overnight-glazing-stage-profile-${id}`');
replace("'overnight-coastal-batch-poc-03'","'overnight-bridge-glazing-01'");
replace("const prior = parent === 'candidate' ? historical.variants.find(item => item.id === 'batched').captures.find(item => item.file === capture.file) : null;",
  "const prior = historical.variants.find(item => item.id === (parent==='candidate'?'recessed-frames':'control')).captures.find(item => item.file === capture.file);");
const file=path.join(scratch,'overnight-glazing-stage-pixels-generated-01.mjs');
await writeFile(file,source,{flag:'wx'});
await import(pathToFileURL(file));
