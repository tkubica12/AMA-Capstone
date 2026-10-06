import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const recovery=path.join(root,'.design-workbench','projects','carbon-harbor','implementation','recovery');
const destination=path.join(recovery,'20261006-shadow-filter-diagnostic'),base=path.join(scratch,'overnight-09-hull-normals');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=async file=>JSON.parse(await readFile(path.join(scratch,file)));
const report=await json('overnight-shadow-filter-01\\report.json'),critic=await json('overnight-shadow-filter-blind-01-critique.json');
const mapping=await json('overnight-shadow-filter-blind-01-mapping.json'),proof=await json('overnight-09-source-proof.json');
assert.equal(report.status,'CAPTURED');assert.deepEqual(report.errors,[]);assert.equal(report.controlNativeFramesMatchPrior,9);
assert.equal(critic.preferredVariantOrTie,'C');assert.equal(critic.overallDelta,'small');assert.equal(critic.conceptIntentReached,false);
assert.equal(mapping.length,25);
assert.deepEqual([...critic.inspectedFiles].sort(),mapping.map(file=>file.file).sort());
for(const file of report.files)assert.equal(hash(await readFile(path.join(base,file.path))),file.sha256);
for(const variant of report.variants){
  assert.equal(variant.captures.length,12);assert.equal(variant.instrumentation.before,variant.instrumentation.after);
  for(const capture of variant.captures)
    assert.equal(hash(await readFile(path.join(scratch,'overnight-shadow-filter-01',variant.id,capture.file))),capture.sha256);
  for(const [kind,file]of[['before','story-uninstrumented-native.png'],['after','story-instrumented-native.png']])
    assert.equal(hash(await readFile(path.join(scratch,'overnight-shadow-filter-01',variant.id,file))),variant.instrumentation[kind]);
  for(const sample of variant.roofSamples){
    assert.equal(sample.shadow.rendererType,1);
    assert.equal(sample.shadow.radius,sample.scene==='vessel'||variant.id==='control'?1:variant.id==='half-radius'?.5:0);
    if(variant.id!=='control')assert.equal(sample.geometryAndMaterialsExact,true);
  }
  const effective=await json(path.join('overnight-shadow-filter-01',variant.id,'effective-artifact-files.json'));
  assert.equal(effective.length,43);
  for(const file of effective){
    const actual=file.path==='miniatures.mjs'?path.join(scratch,'overnight-shadow-filter-01',variant.id,'miniatures.mjs'):path.join(base,file.path);
    assert.equal(hash(await readFile(actual)),file.sha256);
  }
}
for(const file of mapping){
  assert.equal(hash(await readFile(file.source)),file.sourceSha256);
  assert.equal(hash(await readFile(path.join(scratch,'overnight-shadow-filter-blind-01',file.file))),file.sha256);
  assert.equal(hash(await readFile(path.join(scratch,'overnight-shadow-filter-unlabelled-01',file.file))),file.unlabelledSha256);
}
for(const file of proof.files)assert.equal(hash(await readFile(path.join(root,'apps','carbon-harbor','src',file.file))),file.sha256);
await mkdir(destination,{recursive:false});
for(const [from,to]of[
  ['overnight-09-hull-normals','base-snapshot'],['overnight-shadow-filter-01','probe'],
  ['overnight-shadow-filter-unlabelled-01','critique\\unlabelled'],['overnight-shadow-filter-blind-01','critique\\packet'],
])await cp(path.join(scratch,from),path.join(destination,to),{recursive:true,errorOnExist:true,force:false});
for(const [from,to]of[['overnight-shadow-filter-blind-01-critique.json','original.json'],['overnight-shadow-filter-blind-01-mapping.json','mapping.json']])
  await cp(path.join(scratch,from),path.join(destination,'critique',to),{errorOnExist:true,force:false});
await mkdir(path.join(destination,'adapters'));
for(const file of ['overnight-shadow-filter.mjs','overnight-shadow-filter-generated-01.mjs','overnight-shadow-filter-packet.mjs',
  'overnight-shadow-filter-packet-generated-01.py','overnight-retain-shadow-filter.mjs','overnight-09-source-proof.json'])
  await cp(path.join(scratch,file),path.join(destination,'adapters',file),{errorOnExist:true,force:false});
await mkdir(path.join(destination,'reference-originals'));
for(const file of mapping.filter(file=>file.file.startsWith('intent-')))
  await cp(file.source,path.join(destination,'reference-originals',file.file),{errorOnExist:true,force:false});
await writeFile(path.join(destination,'status.json'),JSON.stringify({
  savedAt:new Date().toISOString(),accepted:false,status:'CONTROL_PREFERRED_NOT_ADOPTED',
  scope:'Supplemental filter-radius comparison, not a canonical cycle or software acceptance',
  originalCanonicalStatus:'CAPPED / ELAPSED_LIMIT',productionAndPublishedCheckpointUnchanged:'20261006-hull-normals',
  sourceFilesVerifiedUnchanged:proof.files.length,baseFiles:report.files.length,
  mapping:{A:'Ain Sokhna radius .5',B:'Ain Sokhna radius 0',C:'control radius 1'},
  controls:'Actual geometry including normals, materials, transforms/instances and shadow flags exact. Original light/map/bias/actual PCF algorithm preserved. Camera and geometric roof rays exact. Independent vessel native pixels exact. No real shadows removed.',
  captures:{imagesIncludingObserverPairs:42,exactRawRepeats:9,observerPixelIdentityPairs:3,controlNativeFramesMatchingPrior:9,
    viewport:report.viewport,dpr:report.dpr,browser:report.browserVersion,launch:report.launch,times:[0,12,0],
    roofCrop:[2994,1309,3235,1440],roofCropScaled:false},
  originalCritique:'critique\\original.json',verdict:'C control narrowly preferred / small difference / conceptIntentReached false / medium confidence',
  decision:'Keep source09. Narrowing the filter exposes harder stair steps, especially at radius0. Radius1 softens the same underlying pattern but does not solve the roof or broader craft gap. No new improvement is established.',
  qualifications:critic.qualifications,remainingGaps:critic.remainingGaps,
  fullIntegration:'NOT_RUN: rejected rendering alternatives; no56-frame promotion, moving-performance claim or software acceptance.',
  reconstruction:'Copy base-snapshot into a new directory and overlay probe/<variant>/miniatures.mjs; verify the complete43-file effective-artifact-files.json.',
  next:'Stop scalar filter/material tuning. Investigate an independently bounded geometry mechanism: existing navigation-bridge panes stand off the cabin walls and read as applied blue blocks. Test coherent inset glazing/frames without altering hull/draft/receiving/contact/camera/light or stacking rejected changes. No visual improvement asserted in advance.',
},null,2)+'\n',{flag:'wx'});
const files=[];
for(const entry of await readdir(destination,{recursive:true,withFileTypes:true}))if(entry.isFile()){
  const file=path.join(entry.parentPath,entry.name);files.push({path:path.relative(destination,file),sha256:hash(await readFile(file))});
}
files.sort((a,b)=>a.path.localeCompare(b.path));
await writeFile(path.join(destination,'package-files.json'),JSON.stringify(files,null,2)+'\n',{flag:'wx'});
for(const file of files)assert.equal(hash(await readFile(path.join(destination,file.path))),file.sha256);
const prior=path.join(recovery,'20261006-hull-normals');
assert.equal(hash(await readFile(path.join(prior,'package-files.json'))),'61edc2a2609237e6c8edd3ec908ada0c103b31dcdc030dc47de3bd299c63ab06');
for(const file of JSON.parse(await readFile(path.join(prior,'package-files.json'))))
  assert.equal(hash(await readFile(path.join(prior,file.path))),file.sha256);
console.log(JSON.stringify({destination,entries:files.length,packageFileManifestSha256:hash(await readFile(path.join(destination,'package-files.json'))),
  sourceFilesUnchanged:proof.files.length,priorArchiveUnchanged:true}));
