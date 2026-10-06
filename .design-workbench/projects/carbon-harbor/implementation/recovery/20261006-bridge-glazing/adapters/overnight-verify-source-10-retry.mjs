import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
const failure=path.join(scratch,'overnight-10-source-proof-failure');
await mkdir(failure,{recursive:false});
await cp('C:\\Users\\tokubica\\AppData\\Local\\Temp\\1791252098788-copilot-tool-output-43824-c06cbeda-594b-4cd7-9ca0-a41942e8a728.txt',
  path.join(failure,'original-output.txt'),{errorOnExist:true,force:false});
for(const file of ['overnight-verify-source-10.mjs','overnight-source-proof-10.mjs'])
  await cp(path.join(scratch,file),path.join(failure,file),{errorOnExist:true,force:false});
await writeFile(path.join(failure,'failure.json'),JSON.stringify({
  recordedAt:new Date().toISOString(),stage:'Executed-adapter body proof after runtime source byte matching',
  observation:'Production preview checker lacked one empty separator line after the new glazing check. Full normalized-body comparison failed, not runtime or test behavior.',
  repair:'Restore the exact spacer. Preserve original failure and use a separate retry driver; build/test output directories were not yet created.',
},null,2)+'\n',{flag:'wx'});
let source=(await readFile(path.join(scratch,'overnight-verify-source-10.mjs'),'utf8')).replaceAll('\r\n','\n');
const start=source.indexOf('let source=await readFile'),end=source.indexOf('execFileSync(process.execPath,[path.join(root');
assert.ok(start>0&&end>start);
source=source.slice(0,start)+"await import(pathToFileURL(path.join(scratch,'overnight-source-proof-10.mjs')));\n"+source.slice(end);
const adapter=path.join(scratch,'overnight-verify-source-10-generated-02.mjs');
await writeFile(adapter,source,{flag:'wx'});
await import(pathToFileURL(adapter));
