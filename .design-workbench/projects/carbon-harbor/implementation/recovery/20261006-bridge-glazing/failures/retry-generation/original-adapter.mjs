import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
const failure=path.join(scratch,'overnight-10-package-failure');
await mkdir(failure,{recursive:false});
await cp(path.join(scratch,'overnight-integrate-10.mjs'),path.join(failure,'original-adapter.mjs'),{errorOnExist:true,force:false});
await writeFile(path.join(failure,'failure.json'),JSON.stringify({
  recordedAt:new Date().toISOString(),stage:'Packaging before candidate files or browser captures',
  observedError:'ERR_FS_CP_EEXIST: recursive cp with errorOnExist=true rejected the newly pre-created empty destination directory.',
  unchanged:'Source09 and reviewed component files were not modified. Original empty artifact/package directories retained.',
  repair:'Let exclusive cp create its destination rather than mkdir first. Use new -02 artifact/package directories; initial evidence outputs were never created.',
},null,2)+'\n',{flag:'wx'});
let source=await readFile(path.join(scratch,'overnight-integrate-10.mjs'),'utf8');
const anchor='await mkdir(artifact,{recursive:false});\n';
assert.equal(source.split(anchor).length,2);
source=source.replace(anchor,'').replaceAll('overnight-10-bridge-glazing','overnight-10-bridge-glazing-02')
  .replaceAll('overnight-10-package','overnight-10-package-02');
const file=path.join(scratch,'overnight-integrate-10-generated-02.mjs');
await writeFile(file,source,{flag:'wx'});
await import(pathToFileURL(file));
