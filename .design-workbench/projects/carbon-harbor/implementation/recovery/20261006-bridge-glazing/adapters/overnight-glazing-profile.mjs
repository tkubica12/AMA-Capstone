import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
let source=await readFile(path.join(scratch,'overnight-normal-profile-generated-02.mjs'),'utf8');
function replace(before,after){assert.equal(source.split(before).length,2);source=source.replace(before,after);}
replace('overnight-normal-profile-02','overnight-glazing-profile-01');
replace('overnight-09-hull-normals','overnight-10-bridge-glazing-03');
replace('overnight-09-package','overnight-10-package-03');
replace('overnight-08-coastal-context-02','overnight-09-hull-normals');
replace('overnight-08-captures','overnight-09-captures');
replace('NativeDPR2 ABBA of complete source08 and43-file hull-normal candidate09.',
  'NativeDPR2 ABBA of complete source09 and43-file framed-glazing candidate10.');
const adapter=path.join(scratch,'overnight-glazing-profile-generated-01.mjs');
await writeFile(adapter,source,{flag:'wx'});
await import(pathToFileURL(adapter));
