import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
const base=path.join(scratch,'overnight-08-coastal-context-02'),prototype=path.join(scratch,'overnight-vessel-normals-01');
const artifact=path.join(scratch,'overnight-09-hull-normals'),output=path.join(scratch,'overnight-09-package');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const manifestBytes=await readFile(path.join(prototype,'hull-normals','effective-artifact-files.json')),manifest=JSON.parse(manifestBytes);
assert.equal(manifest.length,43);
for(const file of manifest){
  const source=file.path==='world.mjs'?path.join(prototype,'hull-normals',file.path):
    file.path===path.join('vendor','BufferGeometryUtils.js')?path.join(prototype,'BufferGeometryUtils.js'):path.join(base,file.path);
  assert.equal(hash(await readFile(source)),file.sha256);
}
await mkdir(output,{recursive:false});
await cp(base,artifact,{recursive:true,errorOnExist:true,force:false});
await cp(path.join(prototype,'hull-normals','world.mjs'),path.join(artifact,'world.mjs'));
await cp(path.join(prototype,'BufferGeometryUtils.js'),path.join(artifact,'vendor','BufferGeometryUtils.js'),{errorOnExist:true,force:false});
for(const file of manifest)assert.equal(hash(await readFile(path.join(artifact,file.path))),file.sha256);
const previous=await readFile(path.join(artifact,'build.json')),builtAt=new Date().toISOString();
await writeFile(path.join(output,'parent-build.json'),previous,{flag:'wx'});
await writeFile(path.join(artifact,'build.json'),JSON.stringify({
  ...JSON.parse(previous),builtAt,status:'supplemental-candidate-not-human-accepted',
  assembly:{method:'Exact source08 plus reviewed hull-normal world.mjs and installed Three geometry utility; unchanged other runtime/vendor/data bytes',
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
await cp(fileURLToPath(import.meta.url),path.join(output,'package-adapter.mjs'),{errorOnExist:true,force:false});
console.log(JSON.stringify({artifact,files:files.length,manifestSha256:hash(await readFile(path.join(output,'artifact-files.json')))}));
