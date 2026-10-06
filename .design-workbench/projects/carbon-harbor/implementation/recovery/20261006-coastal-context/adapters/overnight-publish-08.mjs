import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const destination=path.join(root,'.design-workbench','projects','carbon-harbor','implementation','recovery','20261006-coastal-context');
const artifact=path.join(scratch,'overnight-08-coastal-context-02');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=async file=>JSON.parse(await readFile(path.join(scratch,file)));
const preview=await json('overnight-08-preview-check\\preview-check.json');
const captures=await json('overnight-08-captures\\captures.json'),smoke=await json('overnight-08-smoke\\smoke.json');
const critiqueBytes=await readFile(path.join(scratch,'overnight-checkpoint-blind-08-critique.json')),critique=JSON.parse(critiqueBytes);
const mapping=await json('overnight-checkpoint-blind-08-mapping.json'),proof=await json('overnight-08-source-proof.json');
assert.equal(preview.status,'PASS');assert.deepEqual(preview.errors,[]);
assert.equal(captures.status,'CAPTURED');assert.equal(captures.frames.length,56);assert.deepEqual(captures.errors,[]);
assert.equal(captures.frames.filter(frame=>frame.devicePixelRatio===1).length,27);
assert.deepEqual(preview.files,captures.artifactFiles);assert.equal(smoke.result,'PASS');assert.equal(smoke.views,20);
assert.equal(preview.checks.actualPortGeometry.length,20);assert.equal(preview.checks.actualTerminalGround.length,5);
assert.equal(preview.checks.instanceGPUResources.before,458);assert.equal(preview.checks.instanceGPUResources.after,0);
assert.equal(preview.checks.instanceGPUResources.contextLost,false);
for(const check of ['storyMotionPauseAndReducedMotion','storySourceNavigation','storyCameraReset','storyRawCanvasRepeat','storyHiddenAtlasSuspended','disposal'])
  assert.equal(preview.checks[check],true);
assert.equal(critique.preferredVariantOrTie,'B');assert.equal(critique.overallDelta,'small');
assert.equal(critique.conceptIntentReached,false);assert.equal(critique.inspectedFiles.length,24);
assert.equal(mapping.length,24);assert.equal(proof.files.length,22);
assert.match(await readFile(path.join(scratch,'overnight-08-unit.tap'),'utf8'),/\bpass 21\b/);
assert.match(await readFile(path.join(scratch,'overnight-08-unit.tap'),'utf8'),/\bfail 0\b/);
for(const file of preview.files)assert.equal(hash(await readFile(path.join(artifact,file.path))),file.sha256);
for(const file of proof.files)assert.equal(hash(await readFile(path.join(root,'apps','carbon-harbor','src',file.file))),file.sha256);
for(const frame of captures.frames)assert.equal(hash(await readFile(path.join(scratch,'overnight-08-captures',frame.file))),frame.sha256);
for(const file of mapping){
  assert.equal(hash(await readFile(file.source)),file.sourceSha256);
  assert.equal(hash(await readFile(path.join(scratch,'overnight-checkpoint-blind-08',file.file))),file.sha256);
}
const rebuilt=path.join(scratch,'overnight-08-source-build'),rebuiltFiles=[];
for(const entry of await readdir(rebuilt,{recursive:true,withFileTypes:true}))if(entry.isFile()){
  const file=path.join(entry.parentPath,entry.name);rebuiltFiles.push({path:path.relative(rebuilt,file),sha256:hash(await readFile(file))});
}
rebuiltFiles.sort((a,b)=>a.path.localeCompare(b.path));assert.equal(rebuiltFiles.length,42);
const rebuiltDifferences=rebuiltFiles.filter(file=>file.sha256!==preview.files.find(parent=>parent.path===file.path)?.sha256);
assert.deepEqual(rebuiltDifferences.map(file=>file.path),['build.json'],'Normal source build changed executable/data bytes');
await mkdir(destination,{recursive:false});
for(const [from,to]of[
  ['overnight-08-coastal-context-02','snapshot'],['overnight-08-preview-check','evidence'],
  ['overnight-08-captures','captures'],['overnight-08-smoke','smoke'],
  ['overnight-08-package','assembly-rejected'],['overnight-08-package-02','assembly'],
  ['overnight-checkpoint-blind-08','critique\\packet'],
])await cp(path.join(scratch,from),path.join(destination,to),{recursive:true,errorOnExist:true,force:false});
await cp(path.join(scratch,'overnight-checkpoint-blind-08-critique.json'),path.join(destination,'critique','critique.json'),{errorOnExist:true,force:false});
await cp(path.join(scratch,'overnight-checkpoint-blind-08-mapping.json'),path.join(destination,'critique','mapping.json'),{errorOnExist:true,force:false});
await mkdir(path.join(destination,'reference-originals'));
for(const file of mapping.filter(file=>file.file.startsWith('intent-')))
  await cp(file.source,path.join(destination,'reference-originals',file.file),{errorOnExist:true,force:false});
await mkdir(path.join(destination,'adapters'));
for(const name of ['overnight-publish-08.mjs','overnight-package-08.mjs','overnight-preview-check-08.mjs',
  'overnight-checkpoint-packet-08.py','overnight-source-proof-08.mjs','overnight-08-source-proof.json',
  'overnight-08-unit.tap','overnight-08-preview-check.log','overnight-08-smoke.log'])
  await cp(path.join(scratch,name),path.join(destination,'adapters',name),{errorOnExist:true,force:false});
await mkdir(path.join(destination,'source'));
for(const folder of ['src','scripts','tests'])
  await cp(path.join(root,'apps','carbon-harbor',folder),path.join(destination,'source',folder),{recursive:true,errorOnExist:true,force:false});
await cp(path.join(root,'apps','carbon-harbor','README.md'),path.join(destination,'source','README.md'),{errorOnExist:true,force:false});
await writeFile(path.join(destination,'assembly','source-build-verification.json'),JSON.stringify({
  statement:'Fresh normal build reproduces all 41 non-metadata deployment files exactly. Only new build.json metadata differs. Published snapshot and all its capture bindings are unchanged.',
  files:rebuiltFiles,metadataOnlyDifferences:rebuiltDifferences,
  metadata:JSON.parse(await readFile(path.join(rebuilt,'build.json'))),
},null,2)+'\n',{flag:'wx'});
const artifactFileManifestSha256=hash(await readFile(path.join(destination,'evidence','artifact-files.json')));
await writeFile(path.join(destination,'status.json'),JSON.stringify({
  scope:'Supplemental coastal-context checkpoint; not a canonical cycle or software acceptance',
  savedAt:new Date().toISOString(),accepted:false,originalCanonicalStatus:'CAPPED / ELAPSED_LIMIT',
  sourceBuild:'overnight-08-coastal-context-02',previousCheckpoint:'20261005-receiving-hold',
  decision:'Retain modest contextual improvement after complete integrated evidence. Fresh24-image critic prefers B(candidate) over A(source07), overallDelta small, conceptIntentReached false. The foreground vessel is a visual tie; overview/Finance/shipment packet views are exact ties. No claim of premium4K, meaningful canonical progress, stable performance parity or human comfort.',
  changes:[
    'Ain Sokhna illustrative inset receives three supported coastal lots, access connections and a shaped shore/revetment, without changing geographic data, foreground berth, vessel geometry or cameras.',
    '4096-square static shadow map expands coverage while preserving original world texel density and adjusted depth bias; greater memory use is explicit.',
    'Only original flat unnamed paint/joint planes become four instance batches perport. Named/graded/weathered geometry remains outside those batches and actual typed attribute/index equality is guarded.',
    'Preview scene release explicitly disposes instance GPU attributes, verified in a real five-port fixture while its graphics context remains alive.',
  ],
  evidence:{
    frozenFrames:27,nativeFrames:29,totalFrames:56,smokeViews:20,unitTestsPassed:21,unitTestsFailed:0,
    portGeometryConfigurations:20,terminalGroundConfigurations:5,previewChecks:preview.checks,
    sourceFilesMatchingSnapshot:22,sourceBuildRuntimeFilesMatchingSnapshot:41,
    artifactFileManifest:'evidence\\artifact-files.json',artifactFileManifestSha256,
    originalCritique:'critique\\critique.json',critiqueSha256:hash(critiqueBytes),inspectedImages:24,
    motionVideo:'evidence\\recovery-motion.webm',
  },
  priorComponentEvidence:{
    archive:'20261006-ground-batching-diagnostic',
    manifestSha256:'7deffc9bcf292076cb9c01c5c79b49583ed9a520b3dad5bba68c2310234883c7',
    prototypeEffectiveManifestSha256:'4e40258a7be6fa8f1aee32ab249b27ab2b2c5b5fc595a870deb21249e9d4d09b',
    qualification:'Prior component evidence retains its own prototype binding. This complete deployment changed only build metadata before its own new56captures; no old image was relabelled.',
    finding:'Native repeats exact; batching changed1installationpixel/4Storytime0pixels/1Storytime12pixel, preserved and independently judged as sampled visualtie. Two moving18trial profiles retain host/order variation. No pixelidentity claim for those changed samples.',
  },
  performance:{
    current:preview.performance.map(({scenario,deviceDpr,p95,max,previewRenders,visiblePreviews})=>({scenario,deviceDpr,p95,max,previewRenders,visiblePreviews})),
    statement:'DPR2 current browserp95 approximately installation66.9ms/route83.6ms/Story50.1ms; not a sustained benchmark or human-comfort claim. Earlier one-frame after-timing counts reduced original coastal submission from1463-1464 to1277 installation and658-659 to576 Story. Baseline07 was1327-1329 and560 respectively; route324 unchanged. Wider coast still adds geometry and memory. Unfavorable first-profile results and strong host/order drift remain preserved.',
  },
  knownRegressions:critique.regressions,
  remaining:[
    'Neither variant reaches premium4K intent. Hull mass/bow/bridge proportions, water and berth contact, material hierarchy and foundation grounding remain primary gaps.',
    'Short/medium Story: added background tanks/shed reduce quiet space near the context placard. Critic calls this minor crowding, not demonstrated text/function failure. Do not omit this tradeoff.',
    'Coastal edge remains smooth/uniform and hinterland sparse. No surveyed port likeness, loading state or physical engineering validity is asserted.',
    'Actual instance-buffer proof is for MiniatureViews only. World.dispose currently does not explicitly call InstancedMesh.dispose; atlas instance cleanup remains unmeasured and unchanged, not silently credited by preview tests.',
    'Earlier cause-unresolved capture differences, original performance risk and canonical cap remain. No staging, commit, push, calibration edit or fabricated approval.',
  ],
  next:'Investigate a bounded foreground shading/material or primary-form hypothesis against native images, not more object-count density. Diagnose the visible bridge-roof stripes before blind light/detail changes, retain existing shadows/contact/foreground geometry as controls, and use fresh component criticism before another integrated build. Keep the minor short-view crowding open.',
},null,2)+'\n',{flag:'wx'});
const inventory=[];
for(const entry of await readdir(destination,{recursive:true,withFileTypes:true}))if(entry.isFile()){
  const file=path.join(entry.parentPath,entry.name);inventory.push({path:path.relative(destination,file),sha256:hash(await readFile(file))});
}
inventory.sort((a,b)=>a.path.localeCompare(b.path));
await writeFile(path.join(destination,'package-files.json'),JSON.stringify(inventory,null,2)+'\n',{flag:'wx'});
for(const file of inventory)assert.equal(hash(await readFile(path.join(destination,file.path))),file.sha256);
for(const file of proof.files)assert.equal(hash(await readFile(path.join(destination,'source','src',file.file))),hash(await readFile(path.join(destination,'snapshot',file.file))));
console.log(JSON.stringify({destination,files:inventory.length,artifactFileManifestSha256,
  packageFileManifestSha256:hash(await readFile(path.join(destination,'package-files.json'))),sourceFilesMatchingSnapshot:proof.files.length}));
