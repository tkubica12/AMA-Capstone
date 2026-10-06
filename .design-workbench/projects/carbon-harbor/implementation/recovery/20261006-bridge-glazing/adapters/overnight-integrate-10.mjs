import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const base=path.join(scratch,'overnight-09-hull-normals'),prototype=path.join(scratch,'overnight-bridge-glazing-01','recessed-frames');
const artifact=path.join(scratch,'overnight-10-bridge-glazing'),output=path.join(scratch,'overnight-10-package');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const manifestBytes=await readFile(path.join(prototype,'effective-artifact-files.json')),manifest=JSON.parse(manifestBytes);
assert.equal(manifest.length,43);
for(const file of manifest)assert.equal(hash(await readFile(path.join(file.path==='world.mjs'?prototype:base,file.path))),file.sha256);
await mkdir(output,{recursive:false});
await mkdir(artifact,{recursive:false});
await cp(base,artifact,{recursive:true,errorOnExist:true,force:false});
await cp(path.join(prototype,'world.mjs'),path.join(artifact,'world.mjs'));
for(const file of manifest)assert.equal(hash(await readFile(path.join(artifact,file.path))),file.sha256);
const previous=await readFile(path.join(artifact,'build.json')),builtAt=new Date().toISOString();
await writeFile(path.join(output,'parent-build.json'),previous,{flag:'wx'});
await writeFile(path.join(artifact,'build.json'),JSON.stringify({
  ...JSON.parse(previous),builtAt,status:'supplemental-candidate-not-human-accepted',
  assembly:{method:'Exact source09 plus reviewed recessed-frame glazing world.mjs; all other runtime/vendor/data bytes unchanged',
    prototypeEffectiveManifestSha256:hash(manifestBytes),parentBuildSha256:hash(previous)},
},null,2)+'\n');
const files=[];
for(const entry of await readdir(artifact,{recursive:true,withFileTypes:true}))if(entry.isFile()){
  const file=path.join(entry.parentPath,entry.name);files.push({path:path.relative(artifact,file),sha256:hash(await readFile(file))});
}
files.sort((a,b)=>a.path.localeCompare(b.path));assert.equal(files.length,43);
assert.deepEqual(files.filter(file=>file.sha256!==manifest.find(item=>item.path===file.path)?.sha256).map(file=>file.path),['build.json']);
await writeFile(path.join(output,'artifact-files.json'),JSON.stringify(files,null,2)+'\n',{flag:'wx'});
await writeFile(path.join(output,'assembly.json'),JSON.stringify({artifact,builtAt,prototypeEffectiveManifestSha256:hash(manifestBytes),
  metadataOnlyChangeFromPrototype:true,accepted:false,files},null,2)+'\n',{flag:'wx'});
await cp(fileURLToPath(import.meta.url),path.join(output,'integration-adapter.mjs'),{errorOnExist:true,force:false});

let preview=await readFile(path.join(scratch,'overnight-preview-check-09.mjs'),'utf8');
const component=await readFile(path.join(scratch,'overnight-bridge-glazing-generated-01.mjs'),'utf8');
const from=component.indexOf('      record.geometryChecks=await page.evaluate'),to=component.indexOf('      await page.evaluate(()=>window.cityFramework.dispose());');
assert.ok(from>0&&to>from);
const check=component.slice(from,to).replace('record.geometryChecks','report.checks.bridgeGlazing').replace('},id);',"} ,'recessed-frames');");
const anchor='  const initial = await page.evaluate(() => window.cityFramework.getState());';
assert.equal(preview.split(anchor).length,2);
preview=preview.replace(anchor,anchor+'\n'+check);
const previewFile=path.join(scratch,'overnight-preview-check-10.mjs');
await writeFile(previewFile,preview,{flag:'wx'});
for(const [script,target]of[
  [previewFile,'overnight-10-preview'],
  [path.join(root,'apps','carbon-harbor','scripts','snapshot-capture.mjs'),'overnight-10-captures'],
  [path.join(root,'apps','carbon-harbor','scripts','smoke.mjs'),'overnight-10-smoke'],
]){
  console.log(`Running ${path.basename(script)} into ${target}`);
  execFileSync(process.execPath,[script],{stdio:'inherit',env:{...process.env,FRAMEWORK_ARTIFACT_ROOT:artifact,FRAMEWORK_OUTPUT:path.join(scratch,target)}});
}
console.log(JSON.stringify({status:'INTEGRATION_CAPTURED',artifact,files:files.length}));
