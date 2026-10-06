import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const recovery=path.join(root,'.design-workbench','projects','carbon-harbor','implementation','recovery');
const destination=path.join(recovery,'20261006-roof-shadow-diagnostic');
const artifact=path.join(scratch,'overnight-08-coastal-context-02');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=async file=>JSON.parse(await readFile(path.join(scratch,file)));
const isolation=await json('overnight-roof-isolation-01\\report.json');
const lighting=await json('overnight-roof-lighting-01\\report.json');
const critique=await json('overnight-roof-lighting-blind-01-critique.json');
const mapping=await json('overnight-roof-lighting-blind-01-mapping.json');
const analysis=await json('overnight-roof-isolation-01\\pixel-analysis\\analysis.json');
assert.equal(critique.preferredVariantOrTie,'tie');assert.equal(critique.conceptIntentReached,false);
assert.equal(critique.inspectedFiles.length,19);assert.equal(mapping.length,19);
for(const [folder,report]of[['overnight-roof-isolation-01',isolation],['overnight-roof-lighting-01',lighting]]){
  assert.equal(report.status,'CAPTURED');assert.deepEqual(report.errors,[]);
  assert.equal(report.variants.length,3);assert.equal(report.files.length,42);
  for(const variant of report.variants){
    assert.equal(variant.captures.length,12);assert.equal(variant.roofSamples.length,3);
    for(const capture of variant.captures)
      assert.equal(hash(await readFile(path.join(scratch,folder,variant.id,capture.file))),capture.sha256);
    assert.equal(variant.instrumentation.before,variant.instrumentation.after);
    for(const kind of ['before','after']){
      const file=kind==='before'?'story-uninstrumented-native.png':'story-instrumented-native.png';
      assert.equal(hash(await readFile(path.join(scratch,folder,variant.id,file))),variant.instrumentation[kind]);
    }
    const effective=await json(path.join(folder,variant.id,'effective-artifact-files.json'));
    const module=folder.includes('isolation')?'world.mjs':'miniatures.mjs';
    for(const file of effective)
      assert.equal(hash(await readFile(file.path===module?path.join(scratch,folder,variant.id,module):path.join(artifact,file.path))),file.sha256);
  }
}
const native=report=>report.variants[0].captures.filter(file=>file.file.includes('native')).map(file=>file.sha256);
assert.deepEqual(native(isolation),native(lighting),'Independent diagnostic controls differ');
for(const file of isolation.files)assert.equal(hash(await readFile(path.join(artifact,file.path))),file.sha256);
for(const file of mapping){
  assert.equal(hash(await readFile(file.source)),file.sourceSha256);
  assert.equal(hash(await readFile(path.join(scratch,'overnight-roof-lighting-blind-01',file.file))),file.sha256);
}
const proof=await json('overnight-08-source-proof.json');
for(const file of proof.files)assert.equal(hash(await readFile(path.join(root,'apps','carbon-harbor','src',file.file))),file.sha256);
await mkdir(destination,{recursive:false});
for(const [from,to]of[
  ['overnight-08-coastal-context-02','base-snapshot'],
  ['overnight-roof-isolation-01','isolation'],['overnight-roof-lighting-01','lighting'],
  ['overnight-roof-lighting-blind-01','critique\\packet'],
])await cp(path.join(scratch,from),path.join(destination,to),{recursive:true,errorOnExist:true,force:false});
await mkdir(path.join(destination,'adapters'));
for(const name of ['overnight-roof-isolation.mjs','overnight-roof-analysis.py','overnight-roof-lighting.mjs',
  'overnight-roof-lighting-generated-01.mjs','overnight-roof-lighting-packet.py','overnight-retain-roof-diagnostic.mjs',
  'overnight-roof-lighting-blind-01-mapping.json','overnight-08-source-proof.json'])
  await cp(path.join(scratch,name),path.join(destination,'adapters',name),{errorOnExist:true,force:false});
await cp(path.join(scratch,'overnight-roof-lighting-blind-01-critique.json'),path.join(destination,'critique','original.json'),{errorOnExist:true,force:false});
await mkdir(path.join(destination,'reference-originals'));
for(const reference of mapping.filter(file=>file.file.startsWith('intent-')))
  await cp(reference.source,path.join(destination,'reference-originals',reference.file),{errorOnExist:true,force:false});
const critiqueAudit={
  scope:'Builder evidence/attribution addendum, not a replacement critic or revised objective score. Original judgment retained verbatim.',
  originalVerdict:{preferredVariantOrTie:critique.preferredVariantOrTie,overallDelta:critique.overallDelta,conceptIntentReached:critique.conceptIntentReached},
  mapping:{A:'seaward-high',B:'control',C:'seaward'},
  inconsistency:'The critic describes conspicuous roof bands in C-first and calls B-first comparatively bright. Builder inspection of these exact native PNGs sees bands on B-first, while C-first and A-first have a clear roof. Several frame-specific labels therefore appear confused. Its claims about within-label lighting variation must not be treated as established runtime behavior.',
  bindingFacts:[
    'For each label, story-context and story-foreground-native are transformations of the exact same raw time0 PNG, verified by the mapping source hash. They cannot depict different light configurations.',
    'The alternate frame changes deterministic camera time, not the configured key position. Sun positions are retained in the actual-scene report; original materials and cast/receive-shadow behavior remain enabled.',
    'All nine raw control frames match exactly across the independent isolation and lighting runs. Each0/12/0 repeat and each before/after diagnostic-observer comparison passed.',
  ],
  decision:'Conservative non-adoption. Overall tie and remaining craft gaps do not justify promotion. No new critic was used to fish for a favorable verdict; original label-attribution limitation remains explicit.',
};
await writeFile(path.join(destination,'critique','attribution-addendum.json'),JSON.stringify(critiqueAudit,null,2)+'\n',{flag:'wx'});
await writeFile(path.join(destination,'status.json'),JSON.stringify({
  scope:'Supplemental component diagnostics only; no candidate promotion or canonical acceptance cycle',
  savedAt:new Date().toISOString(),accepted:false,status:'DIAGNOSED_VARIANTS_NOT_ADOPTED',
  originalCanonicalStatus:'CAPPED / ELAPSED_LIMIT',publishedCheckpointUnchanged:'20261006-coastal-context',
  sourceFilesVerifiedUnchanged:proof.files.length,completeBaseFiles:isolation.files.length,
  reconstruction:'Copy base-snapshot to a new directory; overlay world.mjs from an isolation variant, or miniatures.mjs from a lighting variant. Each variant has its complete42-file effective-artifact-files.json. All original vendor/data bytes are retained. The test-only observer and rays are in each executed capture-adapter.mjs, not an unrecorded deployment edit.',
  isolation:{
    variants:['control','no-roof-shadow','no-roof-weathering'],capturedImages:42,
    finding:'Removing only roof receiveShadow removes bands; replacing only its weathered material does not. Actual geometric rays hit terminal conveyor beams and ship fittings, not a coplanar roof surface. Broad bands are principally real cast shadows, not demonstrated self-shadow acne or diffuse-noise stripes. Ragged boundary quality remains unresolved.',
    installation:{visibleSamples:121,geometricallyOccluded:78,mainConveyorBeamSamples:65},
    story:{visibleSamples:116,geometricallyOccluded:74,mainConveyorBeamSamples:61},
    pixelAnalysis:analysis.scenes.map(({scene,shadowedSamples,clearSamples})=>({scene,shadowedSamples,clearSamples})),
    qualification:'Point rays do not model bias or PCF filtering. The clear-sample differences near boundaries are not automatically rendering errors. Blanket removal would also erase real mast/stack/conveyor shadows and is not proposed as a fix.',
  },
  lighting:{
    variants:['control','seaward','seaward-high'],capturedImages:42,
    change:'Only Ain Sokhna key-light position, preserving all original geometry, camera, materials and cast/receive shadows.',
    unrelatedVesselNativeFramesExact:true,controlNativeFramesExactAcrossRuns:9,
    originalCritique:'critique\\original.json',criticImages:19,verdict:'tie / small / conceptIntentReached false',
    critiqueAttributionLimitation:'critique\\attribution-addendum.json',
    decision:'Not adopted. Brighter roof/bridge trades readability against flatter mass or harder water shadows; it does not solve primary form, material or edge craft.',
  },
  checks:{errors:[],deterministicCases:18,observerPixelIdentityPairs:6,geometryAndCameraInvariant:true},
  capture:{browser:lighting.browserVersion,viewport:lighting.viewport,dpr:2,launch:lighting.launch,times:[0,12,0]},
  limitations:[
    'This is component attribution and still-image criticism, not full56-frame/20-view integration, moving-performance observation or hands-on approval.',
    'No performance, smoothness, premium4K or whole-app improvement is inferred from these PNGs.',
    'Original roof, lighting, preferred hull, camera, berth/loading/mooring coordinates and the published deployment remain unchanged.',
    'Responsive Story placard crowding, atlas instance disposal and existing performance risks remain open.',
  ],
  next:'Move to a single bounded primary-form or native-edge hypothesis under unchanged source08 lighting. Preserve preferred hull envelope and functional berth/receiving/mast coordinates. Diagnose faceting versus normals and over-thick bridge/railing mass before another broad redesign; compare native pixels with a fresh critic and retain rejected alternatives.',
},null,2)+'\n',{flag:'wx'});
const inventory=[];
for(const entry of await readdir(destination,{recursive:true,withFileTypes:true}))if(entry.isFile()){
  const file=path.join(entry.parentPath,entry.name);inventory.push({path:path.relative(destination,file),sha256:hash(await readFile(file))});
}
inventory.sort((a,b)=>a.path.localeCompare(b.path));
await writeFile(path.join(destination,'package-files.json'),JSON.stringify(inventory,null,2)+'\n',{flag:'wx'});
for(const file of inventory)assert.equal(hash(await readFile(path.join(destination,file.path))),file.sha256);
const prior=path.join(recovery,'20261006-coastal-context');
for(const file of JSON.parse(await readFile(path.join(prior,'package-files.json'))))
  assert.equal(hash(await readFile(path.join(prior,file.path))),file.sha256);
console.log(JSON.stringify({destination,entries:inventory.length,packageFileManifestSha256:hash(await readFile(path.join(destination,'package-files.json'))),
  sourceFilesUnchanged:proof.files.length,priorArchiveVerifiedUnchanged:true}));
