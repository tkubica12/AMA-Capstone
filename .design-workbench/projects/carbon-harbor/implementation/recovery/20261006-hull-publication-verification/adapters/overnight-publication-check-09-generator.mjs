import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
let source=await readFile(path.join(scratch,'overnight-publication-check-08.mjs'),'utf8');
for(const [before,after,count]of[
  ['overnight-08-publication-check-04','overnight-09-publication-check-01',1],
  ['20261006-coastal-context','20261006-hull-normals',3],
  ['20261005-receiving-hold','20261006-coastal-context',1],
  ["assert.deepEqual(report.errors,[]);report.status='PASS';","assert.deepEqual(report.errors,[]);assert.deepEqual(report.httpErrors,[]);report.status='PASS';",1],
]){
  assert.equal(source.split(before).length,count+1);source=source.replaceAll(before,after);
}
const file=path.join(scratch,'overnight-publication-check-09.mjs');
await writeFile(file,source,{flag:'wx'});
await import(pathToFileURL(file));
