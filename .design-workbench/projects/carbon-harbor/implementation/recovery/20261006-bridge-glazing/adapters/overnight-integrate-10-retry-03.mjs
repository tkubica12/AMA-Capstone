import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
const failure=path.join(scratch,'overnight-10-retry-generation-failure');
await mkdir(failure,{recursive:false});
await cp(path.join(scratch,'overnight-integrate-10-retry.mjs'),path.join(failure,'original-adapter.mjs'),{errorOnExist:true,force:false});
await writeFile(path.join(failure,'failure.json'),JSON.stringify({
  recordedAt:new Date().toISOString(),stage:'Retry generation before candidate or evidence creation',
  observedError:'Exact LF-terminated anchor assertion failed (1 !== 2) against a CRLF source adapter.',
  repair:'Normalize only copied adapter text before replacing the anchor. Runtime candidate source bytes remain exact.',
},null,2)+'\n',{flag:'wx'});
let source=(await readFile(path.join(scratch,'overnight-integrate-10.mjs'),'utf8')).replaceAll('\r\n','\n');
const anchor='await mkdir(artifact,{recursive:false});\n';
assert.equal(source.split(anchor).length,2);
source=source.replace(anchor,'').replaceAll('overnight-10-bridge-glazing','overnight-10-bridge-glazing-03')
  .replaceAll('overnight-10-package','overnight-10-package-03');
const file=path.join(scratch,'overnight-integrate-10-generated-03.mjs');
await writeFile(file,source,{flag:'wx'});
await import(pathToFileURL(file));
