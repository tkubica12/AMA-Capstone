import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const recovery=path.join(root,'.design-workbench','projects','carbon-harbor','implementation','recovery');
const destination=path.join(recovery,'20261006-hull-publication-verification'),original=path.join(recovery,'20261006-hull-normals');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const originalManifest=await readFile(path.join(original,'package-files.json'));
assert.equal(hash(originalManifest),'61edc2a2609237e6c8edd3ec908ada0c103b31dcdc030dc47de3bd299c63ab06');
for(const file of JSON.parse(originalManifest))assert.equal(hash(await readFile(path.join(original,file.path))),file.sha256);
const result=JSON.parse(await readFile(path.join(scratch,'overnight-09-publication-check-01','report.json')));
assert.equal(result.status,'PASS');assert.equal(result.files.length,43);
assert.deepEqual(result.errors,[]);assert.deepEqual(result.httpErrors,[]);assert.equal(result.videoFrames.length,3);
await mkdir(destination,{recursive:false});
await cp(path.join(scratch,'overnight-09-publication-check-01'),path.join(destination,'verification'),{recursive:true,errorOnExist:true,force:false});
await mkdir(path.join(destination,'adapters'));
for(const file of ['overnight-publication-check-09-generator.mjs','overnight-publication-check-09.mjs','overnight-retain-publication-09.mjs'])
  await cp(path.join(scratch,file),path.join(destination,'adapters',file),{errorOnExist:true,force:false});
await writeFile(path.join(destination,'status.json'),JSON.stringify({
  savedAt:new Date().toISOString(),accepted:false,status:'PASS',scope:'Publication availability/identity/decoding only, not quality or comfort approval',
  originalCheckpoint:'20261006-hull-normals',originalManifestSha256:hash(originalManifest),originalEntriesVerified:JSON.parse(originalManifest).length,
  servedFileHashes:43,liveView:result.live.view,visibleModels:result.live.miniatures.visible,
  previousCheckpointStillAvailable:result.previousCheckpointStillAvailable,
  video:result.video,decodedFrames:result.videoFrames,errors:result.errors,httpErrors:result.httpErrors,
  limitation:'1080p video decoding at three distinct times is not native4K detail, smoothness or human comfort evidence. Complete native captures, moving observations and original independent critiques remain bound to the unchanged412-entry checkpoint.',
},null,2)+'\n',{flag:'wx'});
const files=[];
for(const entry of await readdir(destination,{recursive:true,withFileTypes:true}))if(entry.isFile()){
  const file=path.join(entry.parentPath,entry.name);files.push({path:path.relative(destination,file),sha256:hash(await readFile(file))});
}
files.sort((a,b)=>a.path.localeCompare(b.path));
await writeFile(path.join(destination,'package-files.json'),JSON.stringify(files,null,2)+'\n',{flag:'wx'});
for(const file of files)assert.equal(hash(await readFile(path.join(destination,file.path))),file.sha256);
console.log(JSON.stringify({destination,entries:files.length,packageFileManifestSha256:hash(await readFile(path.join(destination,'package-files.json')))}));
