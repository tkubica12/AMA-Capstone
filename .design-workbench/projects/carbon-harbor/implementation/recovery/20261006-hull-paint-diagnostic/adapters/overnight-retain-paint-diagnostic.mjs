import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const recovery=path.join(root,'.design-workbench','projects','carbon-harbor','implementation','recovery');
const destination=path.join(recovery,'20261006-hull-paint-diagnostic'),base=path.join(scratch,'overnight-09-hull-normals');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=async file=>JSON.parse(await readFile(path.join(scratch,file)));
const report=await json('overnight-hull-paint-01\\report.json'),critic=await json('overnight-hull-paint-blind-01-critique.json');
const mapping=await json('overnight-hull-paint-blind-01-mapping.json'),proof=await json('overnight-09-source-proof.json');
assert.equal(report.status,'CAPTURED');assert.deepEqual(report.errors,[]);assert.equal(report.controlNativeFramesMatchPrior,9);
assert.equal(critic.preferredVariantOrTie,'tie');assert.equal(critic.overallDelta,'small');assert.equal(critic.conceptIntentReached,false);
assert.equal(mapping.length,25);assert.equal(critic.inspectedFiles.length,25);
for(const file of report.files)assert.equal(hash(await readFile(path.join(base,file.path))),file.sha256);
for(const variant of report.variants){
  assert.equal(variant.captures.length,12);assert.equal(variant.instrumentation.before,variant.instrumentation.after);
  for(const capture of variant.captures)
    assert.equal(hash(await readFile(path.join(scratch,'overnight-hull-paint-01',variant.id,capture.file))),capture.sha256);
  for(const [kind,file]of[['before','story-uninstrumented-native.png'],['after','story-instrumented-native.png']])
    assert.equal(hash(await readFile(path.join(scratch,'overnight-hull-paint-01',variant.id,file))),variant.instrumentation[kind]);
  const effective=await json(path.join('overnight-hull-paint-01',variant.id,'effective-artifact-files.json'));
  assert.equal(effective.length,43);
  for(const file of effective){
    const actual=file.path==='world.mjs'?path.join(scratch,'overnight-hull-paint-01',variant.id,'world.mjs'):path.join(base,file.path);
    assert.equal(hash(await readFile(actual)),file.sha256);
  }
}
for(const file of mapping){
  assert.equal(hash(await readFile(file.source)),file.sourceSha256);
  assert.equal(hash(await readFile(path.join(scratch,'overnight-hull-paint-blind-01',file.file))),file.sha256);
  assert.equal(hash(await readFile(path.join(scratch,'overnight-hull-paint-unlabelled-01',file.file))),file.unlabelledSha256);
}
for(const file of proof.files)assert.equal(hash(await readFile(path.join(root,'apps','carbon-harbor','src',file.file))),file.sha256);
await mkdir(destination,{recursive:false});
for(const [from,to]of[
  ['overnight-09-hull-normals','base-snapshot'],['overnight-hull-paint-01','probe'],
  ['overnight-hull-paint-unlabelled-01','critique\\unlabelled'],['overnight-hull-paint-blind-01','critique\\packet'],
])await cp(path.join(scratch,from),path.join(destination,to),{recursive:true,errorOnExist:true,force:false});
await cp(path.join(scratch,'overnight-hull-paint-blind-01-critique.json'),path.join(destination,'critique','original.json'));
await cp(path.join(scratch,'overnight-hull-paint-blind-01-mapping.json'),path.join(destination,'critique','mapping.json'));
await mkdir(path.join(destination,'adapters'));
for(const file of ['overnight-hull-paint.mjs','overnight-hull-paint-generated-01.mjs','overnight-hull-paint-packet.py','overnight-retain-paint-diagnostic.mjs','overnight-09-source-proof.json'])
  await cp(path.join(scratch,file),path.join(destination,'adapters',file),{errorOnExist:true,force:false});
await mkdir(path.join(destination,'reference-originals'));
for(const file of mapping.filter(file=>file.file.startsWith('intent-')))
  await cp(file.source,path.join(destination,'reference-originals',file.file),{errorOnExist:true,force:false});
await writeFile(path.join(destination,'status.json'),JSON.stringify({
  savedAt:new Date().toISOString(),accepted:false,status:'DIAGNOSTIC_TIE_NOT_ADOPTED',
  scope:'Supplemental material-only comparison, not a canonical cycle or software acceptance',
  originalCanonicalStatus:'CAPPED / ELAPSED_LIMIT',productionAndPublishedCheckpointUnchanged:'20261006-hull-normals',
  sourceFilesVerifiedUnchanged:proof.files.length,baseFiles:report.files.length,
  mapping:{A:'dielectric-matte .65roughness/0metalness',B:'control .42roughness/.35metalness',C:'dielectric .42roughness/0metalness'},
  controls:'Actual model census verifies geometry including normals, positions/indices/UVs, transforms/instances, colors and other materials/shadow flags exact. Exactly one hull material changes per actual scene. All camera poses and roof geometric visibility/occlusion samples equal control.',
  captures:{imagesIncludingObserverPairs:42,exactRawRepeats:9,observerPixelIdentityPairs:3,controlNativeFramesMatchingPrior:9,
    viewport:report.viewport,dpr:report.dpr,browser:report.browserVersion,launch:report.launch,times:[0,12,0]},
  originalCritique:'critique\\original.json',verdict:'tie / small visible differences / conceptIntentReached false / medium confidence',
  decision:'No adoption. Matte A suppresses useful bow-highlight definition; B/C are closely tied and retain a glossy/molded tradeoff. A more plausible scalar metalness setting alone does not establish visibly convincing marine paint or integrated improvement.',
  qualifications:critic.qualifications,remainingGaps:critic.remainingGaps,
  fullIntegration:'NOT_RUN: no selected rendering change. No56-frame promotion, moving-performance claim, reused acceptance or replacement of published09.',
  reconstruction:'Copy base-snapshot into a new directory and overlay probe/<variant>/world.mjs; verify against the variant complete43-file effective-artifact-files.json.',
  next:'Stop scalar hull material tuning. Diagnose shadow-filter granularity under unchanged original light/casters/receivers: installed Three185 maps deprecated PCFSoft to PCF and its5-sample per-pixel rotated disk obeys shadow.radius. A bounded radius comparison can test noisy/soft boundary tradeoffs without removing real shadows, moving the light or increasing map memory. VSM not a pure filter replacement here: its renderer additionally includes receive-only meshes as casters. Retain negative outcomes.',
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
