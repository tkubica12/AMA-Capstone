import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch=path.dirname(fileURLToPath(import.meta.url)),root='D:\\AMA-Capstone';
const destination=path.join(root,'.design-workbench','projects','carbon-harbor','implementation','recovery','20261006-coastal-batching-diagnostic');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=async file=>JSON.parse(await readFile(path.join(scratch,file)));
const reports=await Promise.all(['01','02','03'].map(id=>json(`overnight-coastal-batch-poc-${id}\\report.json`)));
const profiles=await Promise.all(['01','02'].map(id=>json(`overnight-coastal-profile-${id}\\report.json`)));
const prior=await json('overnight-coastal-shadow-poc-02\\report.json');
for(const[index,report]of reports.entries()){
  const id=String(index+1).padStart(2,'0');
  assert.equal(report.status,index===2?'CAPTURED_EXACT':'CAPTURED_WITH_DIFFERENCES');assert.deepEqual(report.errors,[]);
  assert.equal(report.variants.length,2);assert.deepEqual(report.files,prior.files);
  for(const variant of report.variants){
    assert.equal(variant.captures.length,12);assert.equal(variant.geometry.length,5);
    for(const file of [...variant.captures,...variant.sources])
      assert.equal(hash(await readFile(path.join(scratch,`overnight-coastal-batch-poc-${id}`,variant.id,file.file))),file.sha256);
    for(const scene of ['installation','story','vessel'])
      assert.equal(variant.captures.find(file=>file.file===`${scene}-0-0-native.png`).sha256,variant.captures.find(file=>file.file===`${scene}-0-2-native.png`).sha256);
    for(const check of variant.geometry){
      assert.ok(check.finite&&check.illustrative&&check.maxZ<-.5);
      if(check.id==='port-ain-sokhna'){
        assert.equal(check.foundations.length,12);assert.equal(check.buildings.length,24);assert.equal(check.roads.length,39);
      }
    }
  }
  assert.equal(report.comparisons.length,9);assert.ok(report.comparisons.every(item=>item.controlMatchesPrior));
  assert.equal(report.comparisons.filter(item=>!item.batchedMatchesControl).length,[6,3,0][index]);
}
for(const profile of profiles){assert.equal(profile.status,'MEASURED');assert.equal(profile.trials.length,12);assert.deepEqual(profile.errors,[]);}
assert.deepEqual(profiles[1].artifacts.candidate.overrides,reports[2].variants[1].sources);
for(const file of prior.files)assert.equal(hash(await readFile(path.join(prior.artifact,file.path))),file.sha256);
const sourceChecks=[];
for(const file of await readdir(path.join(root,'apps','carbon-harbor','src'))){
  const actual=hash(await readFile(path.join(root,'apps','carbon-harbor','src',file)));
  assert.equal(actual,hash(await readFile(path.join(prior.artifact,file))));sourceChecks.push({file,sha256:actual});
}
await mkdir(destination,{recursive:false});
await cp(prior.artifact,path.join(destination,'base-deployment'),{recursive:true,errorOnExist:true,force:false});
await cp(path.join(scratch,'overnight-coastal-shadow-poc-02'),path.join(destination,'prior-candidate'),{recursive:true,errorOnExist:true,force:false});
for(const id of ['01','02','03'])
  await cp(path.join(scratch,`overnight-coastal-batch-poc-${id}`),path.join(destination,'diagnostics',id),{recursive:true,errorOnExist:true,force:false});
for(const id of ['01','02']){
  await cp(path.join(scratch,`overnight-coastal-batch-diff-${id}`),path.join(destination,'differences',id),{recursive:true,errorOnExist:true,force:false});
  await cp(path.join(scratch,`overnight-coastal-profile-${id}`),path.join(destination,'performance',id),{recursive:true,errorOnExist:true,force:false});
}
await cp(path.join(scratch,'overnight-coastal-batch-hit-02'),path.join(destination,'differences','geometric-attribution'),{recursive:true,errorOnExist:true,force:false});
await mkdir(path.join(destination,'adapters'));
for(const file of ['overnight-coastal-batch-poc.mjs','overnight-coastal-batch-diff.py','overnight-coastal-hit-probe.mjs','overnight-coastal-profile.mjs','overnight-retain-coastal-batching.mjs'])
  await cp(path.join(scratch,file),path.join(destination,'adapters',file),{errorOnExist:true,force:false});
const effective=[];
for(const[index,report]of reports.entries())for(const variant of report.variants){
  const id=String(index+1).padStart(2,'0'),folder=path.join('diagnostics',id,variant.id);
  const overrides=new Map(variant.sources.map(file=>[file.file,file.sha256]));
  const inventory=new Map(report.files.map(file=>[file.path,file.sha256]));
  for(const[file,sha256]of overrides)inventory.set(file,sha256);
  const files=[...inventory].map(([path,sha256])=>({path,sha256})).sort((a,b)=>a.path.localeCompare(b.path));
  for(const file of files)assert.equal(hash(await readFile(path.join(destination,overrides.has(file.path)?folder:'base-deployment',file.path))),file.sha256);
  const manifest=path.join(folder,'effective-artifact-files.json');
  await writeFile(path.join(destination,manifest),JSON.stringify(files,null,2)+'\n',{flag:'wx'});
  effective.push({attempt:id,variant:variant.id,file:manifest,sha256:hash(await readFile(path.join(destination,manifest)))});
}
await writeFile(path.join(destination,'status.json'),JSON.stringify({
  scope:'Supplemental rendering-cost diagnostic; pixel-exact limited instancing, but no demonstrated overall cost repair and no promotion',
  savedAt:new Date().toISOString(),accepted:false,productionChanged:false,publishedCheckpointUnchanged:'20261005-receiving-hold',
  canonicalStatus:'CAPPED / ELAPSED_LIMIT',productionSourceChecks:sourceChecks,effectiveArtifactManifests:effective,
  attempts:[
    {id:'01',result:'NOT_PIXEL_EQUIVALENT',districtMeshes:[86,33],instances:63,changedRawFrames:6,
      pixels:'3 changed pixels in each installation sample;32-33 in Story, maximum33channel units. All controls match prior candidate and repeats are exact. Small magnitude is not an equivalence claim.'},
    {id:'02',result:'NOT_PIXEL_EQUIVALENT',districtMeshes:[86,38],instances:55,changedRawFrames:3,
      pixels:'Keeping gutters and vents individual removes most differences, but installationtime12 has2 changed pixels and Storytime0 has6, maximum15channel units. Geometric ray probe locates door/window/beam-support edges and receiver surfaces; GPU arithmetic/root cause is not proven.'},
    {id:'03',result:'EXACT_FOR_NINE_NATIVE_SAMPLES',districtMeshes:[86,68],instances:20,changedRawFrames:0,
      pixels:'Only flat painted markings are instanced. All9 raw native samples match same-run control and historical fine-shadow candidate exactly. No claim of all-view/full-cycle image equivalence.'},
  ],
  evidence:{rawNativeFrames:54,fullPageFrames:18,exactRawRepeats:18,actualGroundConfigurations:30,viewport:[1920,1080],dpr:2,
    supportChecksPerCoastalConfiguration:{foundationCorners:12,buildingOrTankCorners:24,roadSamples:39},
    freshVisualCritic:'NOT_RUN: diagnostic only; final native pixels exactly match prior reviewed candidate, but original criticism is not reused as integrated approval.',
    fullFrozenCycle:'NOT_RUN: performance repair not established',integratedLifecycle:'NOT_RUN'},
  performance:{
    method:profiles[1].scope,trials:profiles[1].trials.map(({variant,scenario,browser,miniature,activeModels})=>({variant,scenario,browser,miniature,activeModels})),
    observation:'After paint-only instancing, installation browserp95 control50/66.9ms versus candidate83.2/83.4; movingroute83.3/66.9 versus83.3/83.3; Story49.9/33.7 versus50.1/50.0. Installation moving cost is still adverse. Earlier unbatched-session values differ substantially, so the two sessions do not isolate a causal batching benefit. No parity or comfort claim.',
  },
  reconstruction:'Copy base-deployment and overlay all modules named in diagnostics/<attempt>/<variant>/report parent sources. Each effective inventory includes the added coastal module and exported world helper. Every original capture/classifier/probe/profile adapter remains in its own evidence directory.',
  next:'Stop blind draw-count micro-optimization. Instrument separate CPU scene submission, reflection submission and2D canvas copying, and use nonblocking WebGL elapsed-time queries only if the normal supported extension is available. Compare source07 with the identical-look coastal candidate at nativeDPR2, no recording/capture. Report unsupported/disjoint GPU timing and observer overhead explicitly. Establish the expensive stage before choosing a remedy such as bounded shadow coverage at unchanged world-space texel density.',
  integrationCaveat:'Before adopting any new InstancedMesh in miniatures, add actual instance-resource disposal checks. Current MiniatureViews release disposes geometries/materials but not each InstancedMesh; installed Three WebGLObjects deletes instanceMatrix/instanceColor attributes on the mesh dispose event. This coupled resource concern has not been repaired or measured in production here.',
  limitations:['All21 production source files remain source07. No live snapshot, staging, commit or push.',
    'Unresolved older image differences are not explained by this new attribution. Whole-scene concept craft remains unmet.',
    'Canonical run, frozen thresholds and human approval boundary are unchanged.'],
},null,2)+'\n',{flag:'wx'});
const inventory=[];
for(const entry of await readdir(destination,{recursive:true,withFileTypes:true}))if(entry.isFile()){
  const file=path.join(entry.parentPath,entry.name);inventory.push({path:path.relative(destination,file),sha256:hash(await readFile(file))});
}
inventory.sort((a,b)=>a.path.localeCompare(b.path));
await writeFile(path.join(destination,'package-files.json'),JSON.stringify(inventory,null,2)+'\n',{flag:'wx'});
for(const file of inventory)assert.equal(hash(await readFile(path.join(destination,file.path))),file.sha256);
console.log(JSON.stringify({destination,files:inventory.length,packageFileManifest:'package-files.json',
  packageFileManifestSha256:hash(await readFile(path.join(destination,'package-files.json'))),
  productionSourceFilesUnchanged:sourceChecks.length,effectiveArtifactManifests:effective}));
