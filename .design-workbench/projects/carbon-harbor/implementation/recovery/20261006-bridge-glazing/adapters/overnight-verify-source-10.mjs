import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url)),root='D:\\AMA-Capstone';
let source=await readFile(path.join(scratch,'overnight-source-proof-09.mjs'),'utf8');
source=source.replaceAll('overnight-09-hull-normals','overnight-10-bridge-glazing-03')
  .replaceAll('overnight-preview-check-09','overnight-preview-check-10')
  .replaceAll('overnight-09-source-proof','overnight-10-source-proof');
const file=path.join(scratch,'overnight-source-proof-10.mjs');
await writeFile(file,source,{flag:'wx'});
await import(pathToFileURL(file));
execFileSync(process.execPath,[path.join(root,'apps','carbon-harbor','scripts','build.mjs')],{
  stdio:'inherit',env:{...process.env,FRAMEWORK_BUILD_ROOT:path.join(scratch,'overnight-10-source-build')},
});
const files=JSON.parse(await readFile(path.join(scratch,'overnight-10-package-03','artifact-files.json')));
for(const file of files.filter(file=>file.path!=='build.json'))
  assert.ok((await readFile(path.join(scratch,'overnight-10-source-build',file.path))).equals(
    await readFile(path.join(scratch,'overnight-10-bridge-glazing-03',file.path))),file.path);
const tests=execFileSync(process.execPath,['--test',...['geometry','preview-layout','preview-history'].map(name=>
  path.join(root,'apps','carbon-harbor','tests',`${name}.test.mjs`))],{encoding:'utf8'});
await writeFile(path.join(scratch,'overnight-10-unit.tap'),tests,{flag:'wx'});
assert.match(tests,/\bpass 13\b/);assert.match(tests,/\bfail 0\b/);
console.log(JSON.stringify({nonmetadataFilesExact:42,focusedTestsPassed:13}));
