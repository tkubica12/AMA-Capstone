import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const retained=path.join(root,'.design-workbench','projects','carbon-harbor','implementation','recovery','20261006-ground-batching-diagnostic');
const artifact=path.join(scratch,'overnight-08-coastal-context'),output=path.join(scratch,'overnight-08-package');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const manifestBytes=await readFile(path.join(retained,'diagnostic','batched','effective-artifact-files.json'));
assert.equal(hash(manifestBytes),'4e40258a7be6fa8f1aee32ab249b27ab2b2c5b5fc595a870deb21249e9d4d09b');
const files=JSON.parse(manifestBytes),component=JSON.parse(await readFile(path.join(retained,'diagnostic','report.json')));
const overrides=new Set(component.variants.find(variant=>variant.id==='batched').sources.map(file=>file.file));
assert.equal(files.length,42);assert.equal(overrides.size,4);
for(const file of files){
  const source=path.join(retained,overrides.has(file.path)?path.join('diagnostic','batched'):'base-deployment',file.path);
  assert.equal(hash(await readFile(source)),file.sha256);
}
await mkdir(output,{recursive:false});await mkdir(artifact,{recursive:false});
await cp(path.join(retained,'base-deployment'),artifact,{recursive:true,errorOnExist:true,force:false});
for(const file of overrides)await cp(path.join(retained,'diagnostic','batched',file),path.join(artifact,file));
for(const file of files)assert.equal(hash(await readFile(path.join(artifact,file.path))),file.sha256);
const previousBuild=await readFile(path.join(artifact,'build.json'),'utf8');
await writeFile(path.join(output,'parent-build.json'),previousBuild,{flag:'wx'});
const builtAt=new Date().toISOString();
await writeFile(path.join(artifact,'build.json'),JSON.stringify({
  ...JSON.parse(previousBuild),builtAt,status:'supplemental-candidate-not-human-accepted',
  assembly:{method:'Verified complete parent deployment plus four retained source modules; unchanged vendor/data bytes',
    prototypeEffectiveManifestSha256:hash(manifestBytes),parentBuildSha256:hash(previousBuild)},
},null,2)+'\n');
const inventory=[];
for(const entry of await readdir(artifact,{recursive:true,withFileTypes:true}))if(entry.isFile()){
  const file=path.join(entry.parentPath,entry.name),relative=path.relative(artifact,file);
  if(file.endsWith('.mjs'))execFileSync(process.execPath,['--check',file],{stdio:'inherit'});
  inventory.push({path:relative,sha256:hash(await readFile(file))});
}
inventory.sort((a,b)=>a.path.localeCompare(b.path));assert.equal(inventory.length,42);
const changed=inventory.filter(file=>file.sha256!==files.find(parent=>parent.path===file.path)?.sha256);
assert.deepEqual(changed.map(file=>file.path),['build.json']);
await writeFile(path.join(output,'artifact-files.json'),JSON.stringify(inventory,null,2)+'\n',{flag:'wx'});
await writeFile(path.join(output,'assembly.json'),JSON.stringify({
  artifact,assembledAt:builtAt,accepted:false,canonicalStatus:'CAPPED / ELAPSED_LIMIT',
  prototypeEffectiveManifestSha256:hash(manifestBytes),metadataOnlyChangeFromPrototype:changed,
  sourceOverrides:[...overrides],files:inventory,
},null,2)+'\n',{flag:'wx'});
await cp(fileURLToPath(import.meta.url),path.join(output,'package-adapter.mjs'),{errorOnExist:true,force:false});
console.log(JSON.stringify({artifact,files:inventory.length,metadataOnlyChangeFromPrototype:changed.map(file=>file.path),
  artifactFileManifestSha256:hash(await readFile(path.join(output,'artifact-files.json')))}));
