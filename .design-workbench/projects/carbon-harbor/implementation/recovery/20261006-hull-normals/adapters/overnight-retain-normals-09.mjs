import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const recovery=path.join(root,'.design-workbench','projects','carbon-harbor','implementation','recovery');
const destination=path.join(recovery,'20261006-hull-normals');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=async file=>JSON.parse(await readFile(path.join(scratch,file)));
const preview=await json('overnight-09-preview\\preview-check.json'),captures=await json('overnight-09-captures\\captures.json');
const smoke=await json('overnight-09-smoke\\smoke.json'),proof=await json('overnight-09-source-proof.json');
const component=await json('overnight-vessel-normals-01\\report.json'),profile=await json('overnight-normal-profile-02\\report.json');
const integratedCritic=await json('overnight-checkpoint-blind-09-critique.json'),componentCritic=await json('overnight-vessel-normals-blind-01-critique.json');
assert.equal(preview.status,'PASS');assert.deepEqual(preview.errors,[]);
assert.equal(captures.status,'CAPTURED');assert.equal(captures.frames.length,56);
assert.equal(captures.frames.filter(frame=>frame.devicePixelRatio===1).length,27);
assert.deepEqual(preview.files,captures.artifactFiles);assert.equal(preview.files.length,43);
assert.equal(smoke.result,'PASS');assert.equal(smoke.views,20);
assert.equal(preview.checks.hullNormalContinuity.length,4);
assert.equal(preview.checks.actualPortGeometry.length,20);assert.equal(preview.checks.actualTerminalGround.length,5);
assert.equal(preview.checks.instanceGPUResources.after,0);assert.equal(preview.checks.instanceGPUResources.contextLost,false);
assert.equal(integratedCritic.preferredVariantOrTie,'A');assert.equal(integratedCritic.overallDelta,'small');
assert.equal(integratedCritic.conceptIntentReached,false);assert.equal(integratedCritic.inspectedFiles.length,24);
assert.equal(componentCritic.preferredVariantOrTie,'C');assert.equal(componentCritic.overallDelta,'small');
assert.equal(componentCritic.conceptIntentReached,false);assert.equal(componentCritic.inspectedFiles.length,25);
assert.equal(profile.status,'MEASURED');assert.equal(profile.trials.length,12);assert.deepEqual(profile.errors,[]);
assert.match(await readFile(path.join(scratch,'overnight-09-unit.tap'),'utf8'),/\bpass 13\b/);
assert.match(await readFile(path.join(scratch,'overnight-09-unit.tap'),'utf8'),/\bfail 0\b/);
for(const file of preview.files)
  assert.equal(hash(await readFile(path.join(scratch,'overnight-09-hull-normals',file.path))),file.sha256);
for(const file of proof.files)
  assert.equal(hash(await readFile(path.join(root,'apps','carbon-harbor','src',file.file))),file.sha256);
for(const frame of captures.frames)
  assert.equal(hash(await readFile(path.join(scratch,'overnight-09-captures',frame.file))),frame.sha256);
assert.equal(component.status,'CAPTURED');assert.deepEqual(component.errors,[]);
const roofControl=(await json('overnight-roof-isolation-01\\report.json')).variants[0];
assert.deepEqual(component.variants[0].captures.filter(file=>file.file.includes('native')).map(file=>file.sha256),
  roofControl.captures.filter(file=>file.file.includes('native')).map(file=>file.sha256));
for(const variant of component.variants){
  assert.equal(variant.captures.length,12);assert.equal(variant.instrumentation.before,variant.instrumentation.after);
  for(const capture of variant.captures)
    assert.equal(hash(await readFile(path.join(scratch,'overnight-vessel-normals-01',variant.id,capture.file))),capture.sha256);
  const effective=await json(path.join('overnight-vessel-normals-01',variant.id,'effective-artifact-files.json'));
  for(const file of effective){
    const actual=file.path==='world.mjs'?path.join(scratch,'overnight-vessel-normals-01',variant.id,'world.mjs'):
      file.path.endsWith('BufferGeometryUtils.js')?path.join(scratch,'overnight-vessel-normals-01','BufferGeometryUtils.js'):
      path.join(scratch,'overnight-08-coastal-context-02',file.path);
    assert.equal(hash(await readFile(actual)),file.sha256);
  }
}
for(const [manifest,folder]of[
  ['overnight-vessel-normals-blind-01-mapping.json','overnight-vessel-normals-blind-01'],
  ['overnight-vessel-normals-blind-labelled-01-mapping.json','overnight-vessel-normals-blind-labelled-01'],
  ['overnight-checkpoint-blind-09-mapping.json','overnight-checkpoint-blind-09'],
]){
  for(const file of await json(manifest)){
    assert.equal(hash(await readFile(file.source)),file.sourceSha256);
    assert.equal(hash(await readFile(path.join(scratch,folder,file.file))),file.sha256);
  }
}
const rebuilt=[];
for(const entry of await readdir(path.join(scratch,'overnight-09-source-build'),{recursive:true,withFileTypes:true}))if(entry.isFile()){
  const file=path.join(entry.parentPath,entry.name);
  rebuilt.push({path:path.relative(path.join(scratch,'overnight-09-source-build'),file),sha256:hash(await readFile(file))});
}
assert.equal(rebuilt.length,43);
const differences=rebuilt.filter(file=>file.sha256!==preview.files.find(expected=>expected.path===file.path)?.sha256);
assert.deepEqual(differences.map(file=>file.path),['build.json']);
const prior=path.join(recovery,'20261006-coastal-context'),priorManifest=await readFile(path.join(prior,'package-files.json'));
assert.equal(hash(priorManifest),'9000c3195a07b8aec8a929a3911f285179e4621acccfc87f4130a052eed2832d');
for(const file of JSON.parse(priorManifest))assert.equal(hash(await readFile(path.join(prior,file.path))),file.sha256);
await mkdir(destination,{recursive:false});
for(const [from,to]of[
  ['overnight-09-hull-normals','snapshot'],['overnight-09-preview','evidence'],['overnight-09-captures','captures'],
  ['overnight-09-smoke','smoke'],['overnight-09-package','assembly'],
  ['overnight-08-coastal-context-02','component\\base-snapshot'],
  ['overnight-vessel-normals-01','component\\probe'],
  ['overnight-vessel-normals-blind-01','component\\unlabelled-packet'],
  ['overnight-vessel-normals-blind-labelled-01','component\\labelled-packet'],
  ['overnight-normal-profile-generation-failure','profile\\generation-failure'],
  ['overnight-normal-profile-02','profile\\measurement'],
  ['overnight-checkpoint-unlabelled-09','critique\\unlabelled-packet'],
  ['overnight-checkpoint-blind-09','critique\\packet'],
])await cp(path.join(scratch,from),path.join(destination,to),{recursive:true,errorOnExist:true,force:false});
await mkdir(path.join(destination,'adapters'));
for(const file of [
  'overnight-vessel-normals.mjs','overnight-vessel-normals-generated-01.mjs',
  'overnight-vessel-normals-packet.py','overnight-vessel-normals-packet-generated-01.py','overnight-vessel-normals-labels.py',
  'overnight-vessel-normals-blind-01-mapping.json','overnight-vessel-normals-blind-labelled-01-mapping.json',
  'overnight-normal-profile.mjs','overnight-normal-profile-retry.mjs','overnight-normal-profile-generator-02.mjs',
  'overnight-normal-profile-generated-02.mjs','overnight-package-09.mjs','overnight-preview-check-09-generator.mjs',
  'overnight-preview-check-09.mjs','overnight-checkpoint-packet-09.py','overnight-checkpoint-blind-09-mapping.json',
  'overnight-source-proof-09.mjs','overnight-09-source-proof.json','overnight-09-unit.tap','overnight-retain-normals-09.mjs',
])await cp(path.join(scratch,file),path.join(destination,'adapters',file),{errorOnExist:true,force:false});
await cp(path.join(scratch,'overnight-vessel-normals-blind-01-critique.json'),path.join(destination,'component','original-critique.json'));
await cp(path.join(scratch,'overnight-checkpoint-blind-09-critique.json'),path.join(destination,'critique','original.json'));
await mkdir(path.join(destination,'component','reference-originals'));
for(const file of (await json('overnight-vessel-normals-blind-01-mapping.json')).filter(file=>file.file.startsWith('intent-')))
  await cp(file.source,path.join(destination,'component','reference-originals',file.file),{errorOnExist:true,force:false});
await mkdir(path.join(destination,'reference-originals'));
for(const file of (await json('overnight-checkpoint-blind-09-mapping.json')).filter(file=>file.file.startsWith('intent-')))
  await cp(file.source,path.join(destination,'reference-originals',file.file),{errorOnExist:true,force:false});
await mkdir(path.join(destination,'source'));
for(const folder of ['src','scripts','tests'])
  await cp(path.join(root,'apps','carbon-harbor',folder),path.join(destination,'source',folder),{recursive:true,errorOnExist:true,force:false});
await cp(path.join(root,'apps','carbon-harbor','README.md'),path.join(destination,'source','README.md'));
await writeFile(path.join(destination,'assembly','source-build-verification.json'),JSON.stringify({
  checkedAt:new Date().toISOString(),files:rebuilt,metadataOnlyDifferences:differences,
  statement:'Fresh normal source build exactly reproduces all42non-metadata deployment files; only new build.json metadata differs.',
},null,2)+'\n',{flag:'wx'});
const artifactFileManifestSha256=hash(await readFile(path.join(destination,'evidence','artifact-files.json')));
await writeFile(path.join(destination,'status.json'),JSON.stringify({
  savedAt:new Date().toISOString(),accepted:false,scope:'Supplemental development checkpoint, not a canonical acceptance cycle',
  originalCanonicalStatus:'CAPPED / ELAPSED_LIMIT',previousCheckpoint:'20261006-coastal-context',
  sourceBuild:'overnight-09-hull-normals',status:'SMALL_HULL_SHADING_GAIN_NOT_PREMIUM4K',
  change:'Only hull and its cloned bootstripe normals are smoothed; rendered positions/indices/UVs/materials/transforms/cameras and separate foredeck remain unchanged. Both detail tiers use the same bounded normal treatment. Installed Three utility/license retained; no dependencies added.',
  component:{
    variants:['control','hull-normals','hull-foredeck-normals'],mapping:{A:'control',B:'hull-foredeck-normals',C:'hull-normals'},
    imagesIncludingObserverPairs:42,exactRawRepeats:9,observerPixelIdentityPairs:3,
    controlNativeFramesMatchingRoofDiagnostic:9,
    normalOnlyGeometryCensus:'Actual capture adapter verifies all non-normal attributes, indices, instances, materials, transforms and shadow flags; exactly2meshes change normals for hull-only,3for hull+foredeck.',
    originalCritique:'component\\original-critique.json',verdict:'C / small / conceptIntentReached false / medium confidence',
    rejectedAlternative:'Foredeck smoothing reads overly rounded; retain its original independent geometry and normals.',
    limitations:'Rubber/molded appearance remains a material tradeoff. Finer bridge-corner remarks are perceptual observations, not demonstrated topology changes. Original critique unedited.',
    reconstruction:'Copy component/base-snapshot into a new directory; overlay probe/<variant>/world.mjs and probe/BufferGeometryUtils.js into vendor. Compare with each complete effective-artifact-files.json before use.',
  },
  integrated:{
    frozenFrames:27,nativeFrames:29,totalFrames:56,smokeViews:20,unitTestsPassed:13,
    actualPortConfigurations:20,terminalGroundConfigurations:5,hullNormalConfigurations:4,
    lifecycle:preview.checks,sourceFilesMatchingSnapshot:22,rebuiltRuntimeFilesMatchingSnapshot:42,
    originalCritique:'critique\\original.json',mapping:{A:'candidate09',B:'source08'},
    verdict:'A / small / conceptIntentReached false / medium confidence',
    decision:'Adopt narrow hull-shading improvement after full integration, preserving source08. Whole-screen/UI views mostly tied; no premium4K or meaningful canonical improvement claimed.',
    regressions:integratedCritic.regressions,
  },
  imageIdentity:'Original and labelled packets retained. Neutral filenames are rendered in36pixels of added top padding; content pixels verified unchanged. Visible identity, not parallel response order, governed fresh criticism. Original history and critiques unchanged.',
  artifactFileManifest:'evidence\\artifact-files.json',artifactFileManifestSha256,
  performance:{
    scope:profile.scope,browser:profile.browserVersion,trials:12,
    observations:profile.trials.map(trial=>({variant:trial.variant,scenario:trial.scenario,browser:trial.browser,miniature:trial.miniature,
      activeModels:trial.activeModels,readyMilliseconds:trial.readyMilliseconds,atlasRenders:trial.atlasRenders.length,
      observedDraws:trial.drawCountsAfterObservation.calls.reduce((sum,call)=>sum+call.calls,0)})),
    qualification:'Strong order/host variance. Baseline installationp95 shifts50to83.5ms; candidate83.2/83.3. Route miniaturep50 worsens baseline66.7-66.9 to83.2-83.5, while browserp95 is mixed. Storybrowserp95 remains~50ms. Preserve adverse results; no performance improvement, stable parity or comfort established. Draw counts unchanged1277installation/324route; Story577-578varies with actual moving sample/culling, not an exact all-scenario count claim.',
  },
  retainedFailure:'Original profile generator failed on a CRLF/LF exact-text anchor before browser launch. Failed generator and explanation retained; retry normalizes only copied adapter text and uses unique02outputs.',
  previousArchiveVerifiedUnchanged:{entries:JSON.parse(priorManifest).length,manifestSha256:hash(priorManifest)},
  remaining:[
    'Convincing painted-steel/material separation, bridge/rail edge quality, water contact and environmental hierarchy remain below intent.',
    'Real conveyor roof shadows retained. Their ragged filtered boundaries are not fixed by smoothing the hull.',
    'Shorter Story placard/background crowding remains; secondary text and panel-boundary polish are shared gaps.',
    'Sustained all-inset motion cost, human comfort and atlas instance-buffer disposal remain unresolved.',
    'Canonical cap, historical unexplained pixel differences and no human acceptance remain unchanged.',
  ],
  next:'Bounded painted-hull material experiment under fixed source09 geometry/light/camera. Test physically plausible paint response against current metallic/roughness settings, with native matched images and one fresh critic. Do not remove real shadows or stack previously rejected geometry.',
},null,2)+'\n',{flag:'wx'});
const files=[];
for(const entry of await readdir(destination,{recursive:true,withFileTypes:true}))if(entry.isFile()){
  const file=path.join(entry.parentPath,entry.name);files.push({path:path.relative(destination,file),sha256:hash(await readFile(file))});
}
files.sort((a,b)=>a.path.localeCompare(b.path));
await writeFile(path.join(destination,'package-files.json'),JSON.stringify(files,null,2)+'\n',{flag:'wx'});
for(const file of files)assert.equal(hash(await readFile(path.join(destination,file.path))),file.sha256);
console.log(JSON.stringify({destination,entries:files.length,artifactFileManifestSha256,
  packageFileManifestSha256:hash(await readFile(path.join(destination,'package-files.json'))),sourceFilesExact:proof.files.length}));
