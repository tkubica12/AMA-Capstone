import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = path.dirname(fileURLToPath(import.meta.url)), root = 'D:\\AMA-Capstone';
const destination = path.join(root,'.design-workbench','projects','carbon-harbor','implementation','recovery','20261005-freeboard-diagnostic');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const report = JSON.parse(await readFile(path.join(scratch,'overnight-freeboard-poc-01','report.json')));
const critic = JSON.parse(await readFile(path.join(scratch,'overnight-freeboard-blind-01-critique.json')));
assert.equal(report.status,'CAPTURED'); assert.deepEqual(report.errors,[]); assert.equal(report.variants.length,3);
assert.equal(critic.inspectedImages.length,23); assert.equal(critic.preferredVariantOrTie,'tie'); assert.equal(critic.overallDelta,'tie');
assert.equal(critic.verdict.conceptIntentReached,false);
for (const file of report.files) assert.equal(hash(await readFile(path.join(report.artifact,file.path))),file.sha256);
for (const variant of report.variants) {
  assert.equal(variant.captures.length,12); assert.equal(variant.sources.length,3); assert.equal(variant.geometry.length,14);
  for (const file of [...variant.captures,...variant.sources])
    assert.equal(hash(await readFile(path.join(scratch,'overnight-freeboard-poc-01',variant.id,file.file))),file.sha256);
  for (const scene of ['installation','story','vessel']) {
    const a = variant.captures.find(item=>item.file===`${scene}-0-0-native.png`);
    const b = variant.captures.find(item=>item.file===`${scene}-0-2-native.png`);
    assert.equal(a.sha256,b.sha256);
  }
}
await mkdir(destination,{recursive:false});
for (const [from,to] of [['overnight-07-receiving-hold','base-deployment'],['overnight-freeboard-poc-01','diagnostics'],
  ['overnight-freeboard-blind-01','critique\\packet']])
  await cp(path.join(scratch,from),path.join(destination,to),{recursive:true,errorOnExist:true,force:false});
for (const suffix of ['mapping','critique'])
  await cp(path.join(scratch,`overnight-freeboard-blind-01-${suffix}.json`),path.join(destination,'critique',`${suffix}.json`),{errorOnExist:true,force:false});
const mapping = JSON.parse(await readFile(path.join(destination,'critique','mapping.json')));
for (const file of mapping) assert.equal(hash(await readFile(path.join(destination,'critique','packet',file.file))),file.sha256);
await mkdir(path.join(destination,'adapters'));
for (const file of ['overnight-freeboard-poc.mjs','overnight-freeboard-packet.py','overnight-retain-freeboard-01.mjs'])
  await cp(path.join(scratch,file),path.join(destination,'adapters',file),{errorOnExist:true,force:false});
const effective = [];
for (const variant of report.variants) {
  const inventory = report.files.map(file=>{
    const override = variant.sources.find(source=>source.file===file.path);
    return {...file,...(override?{sha256:override.sha256}:{})};
  });
  for (const file of inventory) {
    const override = variant.sources.some(source=>source.file===file.path);
    assert.equal(hash(await readFile(path.join(destination,override?'diagnostics':'base-deployment',...(override?[variant.id]:[]),file.path))),file.sha256);
  }
  const relative = path.join('diagnostics',variant.id,'effective-artifact-files.json');
  const bytes = JSON.stringify(inventory,null,2)+'\n';
  await writeFile(path.join(destination,relative),bytes,{flag:'wx'});
  effective.push({variant:variant.id,file:relative,sha256:hash(bytes)});
}
await writeFile(path.join(destination,'status.json'),JSON.stringify({
  scope:'Supplemental component diagnostic only; no promoted deployment or integrated acceptance cycle',
  savedAt:new Date().toISOString(),accepted:false,productionChanged:false,publishedCheckpointUnchanged:'20261005-receiving-hold',
  canonicalStatus:'CAPPED / ELAPSED_LIMIT',
  decision:'Do not promote either raised-freeboard variant. Fresh23-image critic returns preferredVariantOrTie=tie and overallDelta=tie. Stronger A gains a qualified local silhouette preference but creates more blank hull sidewall and does not improve whole-screen craft; C is intermediate, B is control. All fail concept intent.',
  variants:report.variants.map(({id,lift,geometry})=>({id,lift,geometry})),effectiveArtifactManifests:effective,
  evidence:{rawNativeFrames:27,fullPageFrames:9,exactRawRepeats:9,viewport:[1920,1080],dpr:2,criticImages:23,
    unchangedHullXZ:true,unchangedSubmergedVertices:true,unchangedBootstripe:true,actualReceivingAndMooringAnchorsChecked:true,
    fullFrozenCycle:'NOT_RUN: component evidence did not justify promotion',motionPerformance:'NOT_RUN: deterministic still diagnostic only'},
  reconstruction:'Copy base-deployment, overlay the three module sources from diagnostics/<variant>. Effective artifact manifests bind each actual served variant; no old deployed snapshot was modified.',
  limitations:['No whole-screen craft gain established. Narrow silhouette preference retained for future research only.',
    'Camera auto-fit can change framing. Native captures, actual camera metadata, original critic, mappings and source bindings are retained.',
    'Prior berth motion-cost risk and unexplained frame differences remain open. No new source implementation, git staging, commit or push.'],
},null,2)+'\n',{flag:'wx'});
const inventory = [];
for (const entry of await readdir(destination,{recursive:true,withFileTypes:true})) if (entry.isFile()) {
  const file = path.join(entry.parentPath,entry.name); inventory.push({path:path.relative(destination,file),sha256:hash(await readFile(file))});
}
inventory.sort((a,b)=>a.path.localeCompare(b.path));
const bytes = JSON.stringify(inventory,null,2)+'\n';
await writeFile(path.join(destination,'package-files.json'),bytes,{flag:'wx'});
for (const file of inventory) assert.equal(hash(await readFile(path.join(destination,file.path))),file.sha256);
console.log(JSON.stringify({destination,files:inventory.length,packageFileManifest:'package-files.json',packageFileManifestSha256:hash(bytes),effectiveArtifactManifests:effective}));
