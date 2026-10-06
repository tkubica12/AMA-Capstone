import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch=path.dirname(fileURLToPath(import.meta.url)),root='D:\\AMA-Capstone';
const destination=path.join(root,'.design-workbench','projects','carbon-harbor','implementation','recovery','20261005-coastal-diagnostic');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=async file=>JSON.parse(await readFile(path.join(scratch,file)));
const initial=await json('overnight-coastal-poc-01\\report.json');
const broad=await json('overnight-coastal-shadow-poc-01\\report.json');
const fine=await json('overnight-coastal-shadow-poc-02\\report.json');
const profile=await json('overnight-coastal-profile-01\\report.json');
const critics=[await json('overnight-coastal-blind-01-critique.json'),await json('overnight-coastal-blind-02-critique.json')];
assert.equal(critics[0].inspectedImages.length,23);assert.equal(critics[0].preferredVariantOrTie,'tie');
assert.equal(critics[1].inspectedImages.length,16);assert.equal(critics[1].preferredVariantOrTie,'B');
assert.equal(critics[1].overallDelta,'modest');
for(const critic of critics)assert.equal(critic.conceptIntentReached,false);
for(const report of [initial,broad,fine]){
  assert.equal(report.status,'CAPTURED');assert.deepEqual(report.errors,[]);assert.deepEqual(report.files,initial.files);
}
assert.equal(profile.status,'MEASURED');assert.equal(profile.trials.length,12);assert.deepEqual(profile.errors,[]);
const variants=[
  {id:'control',folder:'overnight-coastal-poc-01\\control',record:initial.variants[0]},
  {id:'district',folder:'overnight-coastal-poc-01\\district',record:initial.variants[1]},
  {id:'broad-shadow',folder:'overnight-coastal-shadow-poc-01',record:broad},
  {id:'fine-shadow',folder:'overnight-coastal-shadow-poc-02',record:fine},
];
for(const file of initial.files)assert.equal(hash(await readFile(path.join(initial.artifact,file.path))),file.sha256);
for(const variant of variants){
  assert.equal(variant.record.captures.length,12);
  for(const file of [...variant.record.captures,...variant.record.sources])
    assert.equal(hash(await readFile(path.join(scratch,variant.folder,file.file))),file.sha256);
  for(const scene of ['installation','story','vessel'])
    assert.equal(variant.record.captures.find(item=>item.file===`${scene}-0-0-native.png`).sha256,variant.record.captures.find(item=>item.file===`${scene}-0-2-native.png`).sha256);
  for(const suffix of ['0-0','12-1','0-2'])
    assert.equal(variant.record.captures.find(item=>item.file===`vessel-${suffix}-native.png`).sha256,
      initial.variants[0].captures.find(item=>item.file===`vessel-${suffix}-native.png`).sha256);
}
for(const report of [broad,fine])for(const file of initial.variants[1].sources)
  assert.equal(report.sources.find(item=>item.file===file.file).sha256,file.sha256);
assert.deepEqual(profile.artifacts.candidate.overrides,fine.sources);
const sourceChecks=[];
for(const file of await readdir(path.join(root,'apps','carbon-harbor','src'))){
  const actual=hash(await readFile(path.join(root,'apps','carbon-harbor','src',file)));
  assert.equal(actual,hash(await readFile(path.join(initial.artifact,file))));
  sourceChecks.push({file,sha256:actual});
}
await mkdir(destination,{recursive:false});
for(const[from,to]of [
  ['overnight-07-receiving-hold','base-deployment'],
  ['overnight-coastal-poc-01','diagnostics\\context'],
  ['overnight-coastal-shadow-poc-01','diagnostics\\broad-shadow'],
  ['overnight-coastal-shadow-poc-02','diagnostics\\fine-shadow'],
  ['overnight-coastal-profile-01','performance\\abba'],
])await cp(path.join(scratch,from),path.join(destination,to),{recursive:true,errorOnExist:true,force:false});
for(const iteration of ['01','02']){
  const prefix=`overnight-coastal-blind-${iteration}`,target=path.join(destination,'critique',iteration);
  await mkdir(target,{recursive:true});
  await cp(path.join(scratch,prefix),path.join(target,'packet'),{recursive:true,errorOnExist:true,force:false});
  for(const suffix of ['mapping','critique'])
    await cp(path.join(scratch,`${prefix}-${suffix}.json`),path.join(target,`${suffix}.json`),{errorOnExist:true,force:false});
  for(const file of await json(`${prefix}-mapping.json`))
    assert.equal(hash(await readFile(path.join(target,'packet',file.file))),file.sha256);
}
await mkdir(path.join(destination,'adapters'));
for(const file of ['overnight-coastal-district.mjs','overnight-coastal-poc.mjs','overnight-coastal-shadow-poc.mjs',
  'overnight-coastal-packet.py','overnight-coastal-fine-packet.py','overnight-coastal-profile.mjs','overnight-retain-coastal-01.mjs'])
  await cp(path.join(scratch,file),path.join(destination,'adapters',file),{errorOnExist:true,force:false});
const effective=[];
for(const variant of variants){
  const relative=variant.id==='control'||variant.id==='district'?path.join('diagnostics','context',variant.id):path.join('diagnostics',variant.id);
  const overrides=new Map(variant.record.sources.map(file=>[file.file,file.sha256]));
  const merged=new Map(initial.files.map(file=>[file.path,file.sha256]));
  for(const[file,sha256]of overrides)merged.set(file,sha256);
  const inventory=[...merged].map(([path,sha256])=>({path,sha256})).sort((a,b)=>a.path.localeCompare(b.path));
  for(const file of inventory)
    assert.equal(hash(await readFile(path.join(destination,overrides.has(file.path)?relative:'base-deployment',file.path))),file.sha256);
  const manifest=path.join(relative,'effective-artifact-files.json');
  await writeFile(path.join(destination,manifest),JSON.stringify(inventory,null,2)+'\n',{flag:'wx'});
  effective.push({variant:variant.id,file:manifest,sha256:hash(await readFile(path.join(destination,manifest))),files:inventory.length});
}
await writeFile(path.join(destination,'status.json'),JSON.stringify({
  scope:'Supplemental connected-coast and shadow diagnostic; modest image-only preference, NOT promoted or integrated acceptance',
  savedAt:new Date().toISOString(),accepted:false,productionChanged:false,publishedCheckpointUnchanged:'20261005-receiving-hold',
  canonicalStatus:'CAPPED / ELAPSED_LIMIT',effectiveArtifactManifests:effective,productionSourceChecks:sourceChecks,
  decision:'Keep source07 published. Fresh23-image critic prefers A/C setting to controlB but ties expanded2048 shadowsA against sharper unexpandedC. Fresh16-image critic modestly prefers fine4096 candidateB to controlA and finds no clear foreground detail loss. Neither reaches reference craft. Native moving observations are adverse enough to require a bounded cost repair before integration; no performance equivalence or comfort claim.',
  changesTested:[
    'Dry-port-only curved shoreline with real revetment, three supported secondary industrial plots and access roads. Hypothetical representative context, not surveyed site data. Existing foreground, camera and materials unchanged.',
    'First lighting alternative expands only dry-port shadow bounds from+/-4 to+/-16, far20 to45, resolution1024 to2048. This halves world-space texel density and loses foreground shadow articulation.',
    'Second alternative uses4096 for original world-space texel density and scales normalized depth bias by19.9/44.9. Shadow texture area is16x the old map; allocation/startup and rendering costs are not free.',
  ],
  evidence:{rawNativeFrames:36,fullPageFrames:12,exactRawRepeats:12,viewport:[1920,1080],dpr:2,
    independentGeometryConfigurations:10,foundationCorners:12,buildingOrTankSupportCorners:24,roadSupportSamples:39,
    shadowVariantsUseIdenticalContextGeometry:true,isolatedVesselPixelsExactlyUnchanged:true,
    critics:[{file:'critique\\01\\critique.json',images:23},{file:'critique\\02\\critique.json',images:16}],
    fullFrozenCycle:'NOT_RUN: candidate remains unpromoted pending cost repair',
    integratedSmokeAndLifecycle:'NOT_RUN: component support/capture checks are not full software acceptance'},
  performance:{
    method:profile.scope,trials:profile.trials.map(({variant,scenario,browser,miniature,activeModels,readyMilliseconds})=>({variant,scenario,browser,miniature,activeModels,readyMilliseconds})),
    observation:'Browserp95 installation control49.9/66.7ms vs candidate50.1/66.7; movingroute116.5/100 vs133.2/150.2; Story50.1/50.1 vs66.6/50.3. Story miniaturep50 shifts33.4/33.4 to49.8/49.9. Shared-host/order variance remains, but candidate is not proven cost-neutral and route/Story observations are adverse.',
  },
  reconstruction:'Copy base-deployment, then overlay the .mjs files named in the chosen diagnostic report.sources. Effective inventories include the ADDED coastal-district.mjs, not only replaced modules. Original capture adapters for2048 and4096 are retained in their diagnostic folders. Use normal local server/import map.',
  next:'One bounded performance hypothesis: batch only repeated unnamed coastal geometry using the existing batchDetails helper, preserving named support meshes. Capture fresh0/12/0 raw canvases and require exact comparison to the fine-shadow candidate, then repeat separate nativeDPR2 moving ABBA. Do not assume batching helps or close older unexplained image differences. If costs remain unacceptable, test bounded shadow coverage without sacrificing hero detail instead of silently lowering quality. Full56-frame20-view/lifecycle/motion evidence and a fresh integrated critic remain prerequisites to promotion.',
  limitations:['No new live deployment, human approval, canonical cycle, staging, commit or push.',
    'Background cylinders/pointed caps, simple warehouses, abrupt terrain grading and model-edge shore remain visible craft liabilities.',
    'Original vessel, water, material hierarchy and reference-quality4K craft remain unresolved.'],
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
