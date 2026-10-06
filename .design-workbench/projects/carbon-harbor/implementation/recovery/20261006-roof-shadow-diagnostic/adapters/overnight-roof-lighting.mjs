import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
let source=await readFile(path.join(scratch,'overnight-roof-isolation-01','capture-adapter.mjs'),'utf8');
function replace(before,after){assert.equal(source.split(before).length,2,`Expected one adapter anchor: ${before}`);source=source.replace(before,after);}
replace("'overnight-roof-isolation-01'","'overnight-roof-lighting-01'");
const start=source.indexOf("const anchor="),end=source.indexOf("const cases=");
assert.ok(start>0&&end>start);
source=source.slice(0,start)+`const anchor='      sun.shadow.mapSize.set(4096, 4096);';
assert.equal(original.split(anchor).length,2);
const variants=[
  ['control',original],
  ['seaward',original.replace(anchor,anchor+'\\n      sun.position.set(-5, 7, 3);')],
  ['seaward-high',original.replace(anchor,anchor+'\\n      sun.position.set(-2, 8, 5);')],
];
`+source.slice(end);
source=source.replaceAll('world.mjs','miniatures.mjs').replace('worldSha256:','moduleSha256:');
replace('Diagnostic isolation only: roof receiving shadows versus procedural diffuse weathering. Identical geometry, material roughness, cameras and lighting; not a candidate adoption or visual acceptance.',
  'Lighting component probe only: unchanged geometry, material, shadow receivers/casters and camera, with two alternate key-light positions confined to the Ain Sokhna inset. Not a candidate adoption or visual acceptance.');
replace('roofReceiveShadow:roof.receiveShadow,roofMaterial:roof.material.type,','roofReceiveShadow:roof.receiveShadow,roofMaterial:roof.material.type,sunPosition:rig.sun.position.toArray(),');
replace("assert.deepEqual(actual.samples,baseline.samples,'Actual roof projection or geometric shadow rays changed');",
  "assert.deepEqual(actual.samples.map(({occluder,...point})=>point),baseline.samples.map(({occluder,...point})=>point),'Actual roof projection or geometry changed');");
replace("  assert.deepEqual(report.errors,[]);",
  "  for(const variant of report.variants.slice(1))assert.deepEqual(variant.captures.filter(frame=>frame.scene==='vessel'&&frame.file.includes('native')).map(frame=>frame.sha256),report.variants[0].captures.filter(frame=>frame.scene==='vessel'&&frame.file.includes('native')).map(frame=>frame.sha256),'Unrelated vessel inset pixels changed');\n  assert.deepEqual(report.errors,[]);");
const adapter=path.join(scratch,'overnight-roof-lighting-generated-01.mjs');
await writeFile(adapter,source,{flag:'wx'});
await import(pathToFileURL(adapter));
