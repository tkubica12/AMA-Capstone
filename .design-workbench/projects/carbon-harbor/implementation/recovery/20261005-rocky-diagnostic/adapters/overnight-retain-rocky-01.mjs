import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch=path.dirname(fileURLToPath(import.meta.url)),root='D:\\AMA-Capstone';
const destination=path.join(root,'.design-workbench','projects','carbon-harbor','implementation','recovery','20261005-rocky-diagnostic');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const report=JSON.parse(await readFile(path.join(scratch,'overnight-rocky-poc-01','report.json')));
const critic=JSON.parse(await readFile(path.join(scratch,'overnight-rocky-blind-01-critique.json')));
assert.equal(report.status,'CAPTURED');assert.deepEqual(report.errors,[]);assert.equal(report.variants.length,3);
assert.equal(critic.inspectedImages.length,17);assert.equal(critic.overallDelta,'tie');assert.equal(critic.conceptIntentReached,false);
for(const file of report.files)assert.equal(hash(await readFile(path.join(report.artifact,file.path))),file.sha256);
for(const variant of report.variants){
  assert.equal(variant.captures.length,12);assert.equal(variant.sources.length,1);assert.equal(variant.geometry.length,5);
  for(const file of [...variant.captures,...variant.sources])
    assert.equal(hash(await readFile(path.join(scratch,'overnight-rocky-poc-01',variant.id,file.file))),file.sha256);
  for(const scene of ['installation','story','vessel'])
    assert.equal(variant.captures.find(item=>item.file===`${scene}-0-0-native.png`).sha256,variant.captures.find(item=>item.file===`${scene}-0-2-native.png`).sha256);
  for(const suffix of ['0-0','12-1','0-2'])
    assert.equal(variant.captures.find(item=>item.file===`vessel-${suffix}-native.png`).sha256,
      report.variants[0].captures.find(item=>item.file===`vessel-${suffix}-native.png`).sha256);
}
await mkdir(destination,{recursive:false});
for(const [from,to]of [['overnight-07-receiving-hold','base-deployment'],['overnight-rocky-poc-01','diagnostics'],['overnight-rocky-blind-01','critique\\packet']])
  await cp(path.join(scratch,from),path.join(destination,to),{recursive:true,errorOnExist:true,force:false});
for(const suffix of ['mapping','critique'])
  await cp(path.join(scratch,`overnight-rocky-blind-01-${suffix}.json`),path.join(destination,'critique',`${suffix}.json`),{errorOnExist:true,force:false});
for(const file of JSON.parse(await readFile(path.join(destination,'critique','mapping.json'))))
  assert.equal(hash(await readFile(path.join(destination,'critique','packet',file.file))),file.sha256);
await mkdir(path.join(destination,'adapters'));
for(const file of ['overnight-rocky-poc.mjs','overnight-rocky-packet.py','overnight-retain-rocky-01.mjs'])
  await cp(path.join(scratch,file),path.join(destination,'adapters',file),{errorOnExist:true,force:false});
const effective=[];
for(const variant of report.variants){
  const inventory=report.files.map(file=>({...file,...(file.path==='terminal-ground.mjs'?{sha256:variant.sources[0].sha256}:{})}));
  for(const file of inventory)assert.equal(hash(await readFile(path.join(destination,...(file.path==='terminal-ground.mjs'?['diagnostics',variant.id]:['base-deployment']),file.path))),file.sha256);
  const relative=path.join('diagnostics',variant.id,'effective-artifact-files.json'),bytes=JSON.stringify(inventory,null,2)+'\n';
  await writeFile(path.join(destination,relative),bytes,{flag:'wx'});effective.push({variant:variant.id,file:relative,sha256:hash(bytes)});
}
await writeFile(path.join(destination,'status.json'),JSON.stringify({
  scope:'Supplemental component diagnostic; no promoted deployment or integrated acceptance cycle',
  savedAt:new Date().toISOString(),accepted:false,productionChanged:false,publishedCheckpointUnchanged:'20261005-receiving-hold',
  canonicalStatus:'CAPPED / ELAPSED_LIMIT',
  decision:'Do not promote terrain variants. Fresh17-image critic ranks geometry A and surface B jointly above smooth control C for mountain-like setting, but overallDelta=tie. Broad slopes still resemble rubber/clay; B adds dirty/streaky detail and distracting contrast. All remain below concept intent.',
  variants:report.variants.map(({id,geometry})=>({id,geometry})),effectiveArtifactManifests:effective,
  evidence:{rawNativeFrames:27,fullPageFrames:9,exactRawRepeats:9,viewport:[1920,1080],dpr:2,criticImages:17,
    isolatedVesselExactlyUnchanged:true,finiteGeometryAndFlatFrontageConfigurations:15,
    fullFrozenCycle:'NOT_RUN: component evidence did not justify promotion',motionPerformance:'NOT_RUN: deterministic still diagnostic only'},
  reconstruction:'Copy base-deployment and overlay diagnostics/<variant>/terminal-ground.mjs. Effective manifests bind the actual served modules; no historical deployment changed.',
  diagnosis:'Repeated isolated refinements do not solve a sparse terminal on a slab, an empty middle distance, a small vessel and weak photographic depth. Pause incremental detail promotion and inspect camera perspective and scene-scale hierarchy before adding more geometry or noise.',
  limitations:['All subjective judgments remain image-only, not engineering or motion evidence.',
    'No source adoption, acceptance, staging, commit or push. Existing berth motion-cost and frame-repeat limitations remain open.'],
},null,2)+'\n',{flag:'wx'});
const inventory=[];
for(const entry of await readdir(destination,{recursive:true,withFileTypes:true}))if(entry.isFile()){
  const file=path.join(entry.parentPath,entry.name);inventory.push({path:path.relative(destination,file),sha256:hash(await readFile(file))});
}
inventory.sort((a,b)=>a.path.localeCompare(b.path));const bytes=JSON.stringify(inventory,null,2)+'\n';
await writeFile(path.join(destination,'package-files.json'),bytes,{flag:'wx'});
for(const file of inventory)assert.equal(hash(await readFile(path.join(destination,file.path))),file.sha256);
console.log(JSON.stringify({destination,files:inventory.length,packageFileManifest:'package-files.json',packageFileManifestSha256:hash(bytes),effectiveArtifactManifests:effective}));
