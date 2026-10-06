import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url)),root='D:\\AMA-Capstone';
await import(pathToFileURL(path.join(scratch,'overnight-source-proof-10.mjs')));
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
