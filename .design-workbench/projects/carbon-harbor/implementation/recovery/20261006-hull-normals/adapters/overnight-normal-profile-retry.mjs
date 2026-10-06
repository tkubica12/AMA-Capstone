import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url)),failed=path.join(scratch,'overnight-normal-profile-generation-failure');
await mkdir(failed,{recursive:false});
const original=path.join(scratch,'overnight-normal-profile.mjs');
await cp(original,path.join(failed,'failed-generator.mjs'),{errorOnExist:true,force:false});
await writeFile(path.join(failed,'failure.json'),JSON.stringify({
  recordedAt:new Date().toISOString(),stage:'Adapter generation before browser/output creation',
  observation:'Exact multiline route-block assertion failed (1 !== 2); retained parent adapter has CRLF while replacement needle used LF.',
  action:'Normalize only the copied adapter text to LF, preserve original failed generator, and use new generated/output names. Candidate deployment is unchanged.',
},null,2)+'\n',{flag:'wx'});
let source=await readFile(original,'utf8');
assert.equal(source.split('const start=source.indexOf').length,2);
source=source.replace('const start=source.indexOf',"source=source.replaceAll('\\r\\n','\\n');\nconst start=source.indexOf");
source=source.replaceAll('overnight-normal-profile-01','overnight-normal-profile-02')
  .replaceAll('overnight-normal-profile-generated-01','overnight-normal-profile-generated-02');
const generator=path.join(scratch,'overnight-normal-profile-generator-02.mjs');
await writeFile(generator,source,{flag:'wx'});
await import(pathToFileURL(generator));
