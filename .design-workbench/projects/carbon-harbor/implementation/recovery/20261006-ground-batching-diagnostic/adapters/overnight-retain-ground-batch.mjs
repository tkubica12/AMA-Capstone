import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const destination=path.join(root,'.design-workbench','projects','carbon-harbor','implementation','recovery','20261006-ground-batching-diagnostic');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=async file=>JSON.parse(await readFile(path.join(scratch,file)));
const captures=await json('overnight-ground-batch-poc-01\\report.json');
const differences=await json('overnight-ground-batch-diff-01\\report.json');
const profiles=await Promise.all(['01','02'].map(id=>json(`overnight-ground-profile-${id}\\report.json`)));
const criticFile='overnight-ground-blind-01-critique.json',criticBytes=await readFile(path.join(scratch,criticFile)),critic=JSON.parse(criticBytes);
const packet=await json('overnight-ground-blind-01\\packet.json'),mapping=await json('overnight-ground-blind-01-mapping.json');
assert.equal(captures.status,'CAPTURED_WITH_DIFFERENCES');assert.deepEqual(captures.errors,[]);
assert.equal(captures.comparisons.filter(item=>!item.batchedMatchesControl).length,5);
assert.ok(captures.comparisons.every(item=>item.controlMatchesPrior));
assert.equal(critic.preferred,'tie');assert.equal(critic.meaningfulDifference,'none');assert.equal(critic.conceptIntentReached,false);
assert.equal(critic.inspectedImages.length,16);assert.equal(packet.images.length,16);
for(const record of mapping){
  assert.equal(hash(await readFile(record.source)),record.sourceSha256);
  assert.equal(hash(await readFile(path.join(scratch,'overnight-ground-blind-01',record.file))),record.sha256);
}
for(const variant of captures.variants){
  assert.equal(variant.captures.length,12);assert.equal(variant.geometry.length,5);
  for(const file of [...variant.sources,...variant.captures])
    assert.equal(hash(await readFile(path.join(scratch,'overnight-ground-batch-poc-01',variant.id,file.file))),file.sha256);
  for(const scene of ['installation','story','vessel'])
    assert.equal(variant.captures.find(file=>file.file===`${scene}-0-0-native.png`).sha256,variant.captures.find(file=>file.file===`${scene}-0-2-native.png`).sha256);
  for(const check of variant.geometry){
    assert.ok(check.finite&&check.illustrative&&check.maxZ<-.5);
    for(const support of check.warehouseSupports)assert.ok(Number.isFinite(support.gap)&&Math.abs(support.gap)<1e-6);
    for(const gap of check.accessGaps)assert.ok(Number.isFinite(gap)&&gap>=-.001&&gap<.009);
    assert.equal(check.surfaceMeshes,variant.id==='batched'?4:0);
  }
}
assert.equal(captures.variants[0].resourceDisposal.before,438);assert.equal(captures.variants[0].resourceDisposal.after,438);
assert.equal(captures.variants[1].resourceDisposal.before,458);assert.equal(captures.variants[1].resourceDisposal.after,0);
assert.ok(captures.variants.every(variant=>!variant.resourceDisposal.contextLost));
assert.match(captures.variants[1].modifiedPlaneGuard.error,/Modified surface geometry/);
for(const profile of profiles){assert.equal(profile.status,'MEASURED');assert.equal(profile.trials.length,18);assert.deepEqual(profile.errors,[]);}
for(const check of captures.variants[0].geometry)assert.deepEqual(check.namedGeometry,captures.variants[1].geometry.find(item=>item.id===check.id).namedGeometry);
for(const file of captures.files)assert.equal(hash(await readFile(path.join(captures.artifact,file.path))),file.sha256);
const sourceChecks=[];
for(const file of await readdir(path.join(root,'apps','carbon-harbor','src'))){
  const actual=hash(await readFile(path.join(root,'apps','carbon-harbor','src',file)));
  assert.equal(actual,hash(await readFile(path.join(captures.artifact,file))));sourceChecks.push({file,sha256:actual});
}
await mkdir(destination,{recursive:false});
await cp(captures.artifact,path.join(destination,'base-deployment'),{recursive:true,errorOnExist:true,force:false});
await cp(path.join(scratch,'overnight-ground-batch-poc-01'),path.join(destination,'diagnostic'),{recursive:true,errorOnExist:true,force:false});
await cp(path.join(scratch,'overnight-ground-batch-diff-01'),path.join(destination,'differences'),{recursive:true,errorOnExist:true,force:false});
for(const id of ['01','02'])await cp(path.join(scratch,`overnight-ground-profile-${id}`),path.join(destination,'performance',id),{recursive:true,errorOnExist:true,force:false});
await cp(path.join(scratch,'overnight-ground-blind-01'),path.join(destination,'blind-packet'),{recursive:true,errorOnExist:true,force:false});
await mkdir(path.join(destination,'judgment'));
for(const file of [criticFile,'overnight-ground-blind-01-mapping.json','overnight-ground-blind-01-packet-adapter.py'])
  await cp(path.join(scratch,file),path.join(destination,'judgment',file),{errorOnExist:true,force:false});
await mkdir(path.join(destination,'reference-originals'));
for(const file of mapping.filter(item=>item.file.startsWith('intent-')))
  await cp(file.source,path.join(destination,'reference-originals',file.file),{errorOnExist:true,force:false});
await mkdir(path.join(destination,'adapters'));
for(const file of ['overnight-ground-batch-poc.mjs','overnight-ground-batch-diff.py','overnight-ground-profile.mjs','overnight-ground-packet.py','overnight-retain-ground-batch.mjs'])
  await cp(path.join(scratch,file),path.join(destination,'adapters',file),{errorOnExist:true,force:false});
const effective=[];
for(const variant of captures.variants){
  const overrides=new Set(variant.sources.map(file=>file.file)),files=new Map(captures.files.map(file=>[file.path,file.sha256]));
  for(const file of variant.sources)files.set(file.file,file.sha256);
  const inventory=[...files].map(([path,sha256])=>({path,sha256})).sort((a,b)=>a.path.localeCompare(b.path));
  for(const file of inventory)assert.equal(hash(await readFile(path.join(destination,overrides.has(file.path)?path.join('diagnostic',variant.id):'base-deployment',file.path))),file.sha256);
  const manifest=path.join('diagnostic',variant.id,'effective-artifact-files.json');
  await writeFile(path.join(destination,manifest),JSON.stringify(inventory,null,2),{flag:'wx'});
  effective.push({variant:variant.id,file:manifest,sha256:hash(await readFile(path.join(destination,manifest)))});
}
await writeFile(path.join(destination,'status.json'),JSON.stringify({
  scope:'Supplemental flat-ground batching and explicit instance-buffer disposal prototype; partial cost improvement and sampled visual tie, not integrated acceptance',
  savedAt:new Date().toISOString(),accepted:false,productionChanged:false,publishedCheckpointUnchanged:'20261005-receiving-hold',
  canonicalStatus:'CAPPED / ELAPSED_LIMIT',productionSourceChecks:sourceChecks,effectiveArtifactManifests:effective,
  changes:'Original terminal flat paint/joint planes only:70or73individual surfaces become4instancedmeshes perport. Named/graded geometry remains untouched, actual geometry attributes/index bytes are checked before batching; modified-plane test rejects with original meshes intact. Existing Box/Cylinder helper default unchanged. Miniature release now calls each InstancedMesh.dispose() in prototype.',
  evidence:{rawNativeFrames:18,fullPageFrames:6,exactRepeats:6,actualGroundConfigurations:10,movingTrials:36,freshCriticImages:16,
    namedGeometry:'All named actual geometry attribute hashes and world matrices match control across5ports. Real warehouse/apron/access/coastal support rays pass.',
    differences:differences.records.map(({file,changedPixels,maxChannelDifference})=>({file,changedPixels,maxChannelDifference})),
    resourceDisposal:captures.variants.map(variant=>({variant:variant.id,...variant.resourceDisposal})),
    fullFrozenCycle:'NOT_RUN',integratedSmokeAndLifecycle:'NOT_RUN'},
  resourceFinding:'In a real MiniatureViews fixture with5ports and retained instance-buffer handles, control leaves438/438GPUbuffers live immediately afterdispose; patched prototype deletes458/458, including20newflat-surface instance buffers. Context was not lost during measurement. Forced context loss cleans each fixture only after recording. This proves missing explicit cleanup, not persistent lifetime leakage after unobserved garbage collection/context teardown.',
  visual:{originalFile:path.join('judgment',criticFile),sha256:hash(criticBytes),preferred:critic.preferred,meaningfulDifference:critic.meaningfulDifference,
    conceptIntentReached:false,statement:'A=batched candidate/B=unmodifiedcoast. Freshcritic inspected16images, foundtie/no confident sample-specific regression; substantial shared material/form/coast/water craft gaps remain. Not pixelidentity, fullview equivalence, motion or acceptance.'},
  performance:{
    drawSubmission:'Actual one-frame post-observation counts:installation coastalcontrol1463-1464 vs candidate1277 (~13%fewer), baseline1327-1329. Story658-659 vs576 (~12.5%fewer), baseline560. Route stays324. Counts collected after timing windows, not inferred from mesh count.',
    first:'Browserp95 baseline/control/candidate:installation50/66.6,66.5/66.8,50.1/66.8; route83.3/100,133.4/99.9,116.7/150; Story50/50.1,66.7/50.1,50.2/50.2. Image-only critic ran concurrently with possible local file-processing load; no GPU capture or recording.',
    second:'Repeated without concurrent session-owned critic/image work. Installation50.1/83.3,66.8/83.1,66.8/67.1; route83.3/83.3,83.3/83.5,83.2/83.3; Story50/49.9,50.2/50.1,50.1/50.1. Originalbad/variablevaluesretained. Submission reduced, but whole-app stable performance parity or comfort not established; host/order drift visible evenbaseline.',
  },
  next:'Prototype merits a complete new staged artifact and integrated evidence rather than more blind micro-tuning. Preserve source07/live and this archive; before adopting source changes, package exactcandidate then run full56frozen/nativeframes,20views and geometry/reflection/pause/reduced/hidden/resource-disposal/Story-restore checks plus fresh integrated criticism. Carry residual performance risk, all tiny image differences and unmet craft honestly; do not reset capped run or reuse this component tie as integrated approval. If integration blocked, the directly verified resource-disposal correction can be isolated and tested separately.',
},null,2),{flag:'wx'});
const inventory=[];
for(const entry of await readdir(destination,{recursive:true,withFileTypes:true}))if(entry.isFile()){
  const file=path.join(entry.parentPath,entry.name);inventory.push({path:path.relative(destination,file),sha256:hash(await readFile(file))});
}
inventory.sort((a,b)=>a.path.localeCompare(b.path));
await writeFile(path.join(destination,'package-files.json'),JSON.stringify(inventory,null,2),{flag:'wx'});
for(const file of inventory)assert.equal(hash(await readFile(path.join(destination,file.path))),file.sha256);
console.log(JSON.stringify({destination,files:inventory.length,packageFileManifestSha256:hash(await readFile(path.join(destination,'package-files.json'))),
  productionSourceFilesUnchanged:sourceChecks.length,effectiveArtifactManifests:effective}));
