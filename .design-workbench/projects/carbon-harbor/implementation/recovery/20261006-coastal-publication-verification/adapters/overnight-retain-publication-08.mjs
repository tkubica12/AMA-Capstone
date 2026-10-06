import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const recovery=path.join(root,'.design-workbench','projects','carbon-harbor','implementation','recovery');
const destination=path.join(recovery,'20261006-coastal-publication-verification');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const original=path.join(recovery,'20261006-coastal-context'),manifest=await readFile(path.join(original,'package-files.json'));
assert.equal(hash(manifest),'9000c3195a07b8aec8a929a3911f285179e4621acccfc87f4130a052eed2832d');
for(const file of JSON.parse(manifest))assert.equal(hash(await readFile(path.join(original,file.path))),file.sha256);
const passed=JSON.parse(await readFile(path.join(scratch,'overnight-08-publication-check-04','report.json')));
assert.equal(passed.status,'PASS');assert.equal(passed.files.length,42);
assert.deepEqual(passed.errors,[]);assert.deepEqual(passed.httpErrors,[]);assert.equal(passed.videoFrames.length,3);
await mkdir(destination,{recursive:false});
for(const [folder,label]of[
  ['overnight-08-publication-check','01-ready-race'],
  ['overnight-08-publication-check-02','02-gallery-http-error'],
  ['overnight-08-publication-check-03','03-error-attribution'],
  ['overnight-08-publication-check-04','04-passed'],
])await cp(path.join(scratch,folder),path.join(destination,label),{recursive:true,errorOnExist:true,force:false});
await mkdir(path.join(destination,'adapters'));
for(const file of ['overnight-publication-check-08.mjs','overnight-retain-publication-08.mjs','overnight-08-gallery-test.tap'])
  await cp(path.join(scratch,file),path.join(destination,'adapters',file),{errorOnExist:true,force:false});
await mkdir(path.join(destination,'source'));
for(const file of ['scripts\\preview-history.mjs','tests\\preview-history.test.mjs','README.md']){
  const target=path.join(destination,'source',file);await mkdir(path.dirname(target),{recursive:true});
  await cp(path.join(root,'apps','carbon-harbor',file),target,{errorOnExist:true,force:false});
}
await writeFile(path.join(destination,'status.json'),JSON.stringify({
  savedAt:new Date().toISOString(),accepted:false,scope:'Publication verification and gallery-only repair; no deployment or historical evidence mutation',
  originalArchive:'20261006-coastal-context',originalPackageFileManifestSha256:hash(manifest),originalFilesVerified:JSON.parse(manifest).length,
  attempts:[
    {id:'01',status:'FAIL',cause:'Probe sampled cityFramework.ready before IntersectionObserver reported its visible Story model. It verified all42served hashes; adapter now waits for actual visible/renders state.'},
    {id:'02',status:'FAIL',cause:'Video decoded27.96s at1920x1080 and3distinct seek frames, but a400console error remained.'},
    {id:'03',status:'FAIL',cause:'Same400not surfaced as page response. A separate targeted console location probe identified http://127.0.0.1:50750/favicon.ico exactly.'},
    {id:'04',status:'PASS',cause:'Gallery/watch documents now link a real same-origin SVG icon. No relaxed CSP, ignored error, snapshot modification or test suppression. Owned read-only gallery restarted on same50750port.'},
  ],
  result:{servedFiles:42,liveStory:passed.live.view,visibleModel:passed.live.miniatures.visible,video:passed.video,decodedFrames:passed.videoFrames,errors:passed.errors},
  tests:'One gallery regression test passed, including GET/HEAD icon behavior, POST405, root-bounded file paths and video ranges.',
  limitation:'Decoded1080pvideo frames verify availability/decoding, not native4K quality, fluid motion, comfort or human acceptance. Original native captures and independent image critique remain in original unchanged227-entry checkpoint.',
},null,2)+'\n',{flag:'wx'});
const files=[];
for(const entry of await readdir(destination,{recursive:true,withFileTypes:true}))if(entry.isFile()){
  const file=path.join(entry.parentPath,entry.name);files.push({path:path.relative(destination,file),sha256:hash(await readFile(file))});
}
files.sort((a,b)=>a.path.localeCompare(b.path));
await writeFile(path.join(destination,'package-files.json'),JSON.stringify(files,null,2)+'\n',{flag:'wx'});
for(const file of files)assert.equal(hash(await readFile(path.join(destination,file.path))),file.sha256);
console.log(JSON.stringify({destination,files:files.length,packageFileManifestSha256:hash(await readFile(path.join(destination,'package-files.json'))),
  originalManifestUnchanged:hash(manifest),savedAt:passed.completedAt}));
