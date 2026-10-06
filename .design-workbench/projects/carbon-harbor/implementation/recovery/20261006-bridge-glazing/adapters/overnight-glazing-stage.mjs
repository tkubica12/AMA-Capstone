import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
let source=(await readFile(path.join(scratch,'overnight-stage-profile.mjs'),'utf8')).replaceAll('\r\n','\n');
function replace(before,after){assert.equal(source.split(before).length,2,`Expected one anchor: ${before}`);source=source.replace(before,after);}
replace("const cpuOnly = process.argv.includes('--cpu-only');","const cpuOnly = true;");
replace("const output = path.join(scratch, cpuOnly ? 'overnight-stage-profile-02' : 'overnight-stage-profile-01');",
  "const output = path.join(scratch, 'overnight-glazing-stage-profile-01');");
replace("'overnight-coastal-batch-poc-03'","'overnight-bridge-glazing-01'");
replace("assert.equal(binding.status, 'CAPTURED_EXACT');","assert.equal(binding.status, 'CAPTURED');");
const start=source.indexOf("for (const file of binding.variants.find"),end=source.indexOf("const probe =");
assert.ok(start>0&&end>start);
source=source.slice(0,start)+`
const variant=binding.variants.find(variant=>variant.id==='recessed-frames');
const world=await readFile(path.join(input,'recessed-frames','world.mjs'));
assert.equal(hash(world),variant.worldSha256);
candidate['world.mjs']=world.toString('utf8');
`+source.slice(end);
replace("for (const scenario of ['world-reverse-installation', 'route-simulation-keyframes', 'presentation-evidence-journey'])",
  "for (const scenario of ['world-reverse-installation'])");
replace("const report = { status: 'RUNNING', gpuQueriesRequested:",
  "const report = { scope: 'Installation-only source09 versus framed-glazing component. Follow-up attribution of adverse installation cadence from independent12trialABBA. Balanced uninstrumented/CPU-stage observations, not a search for a passing performance score. GPU queries deliberately disabled; pixel noninterference checked separately afterward.', status: 'RUNNING', gpuQueriesRequested:");
const file=path.join(scratch,'overnight-glazing-stage-generated-01.mjs');
await writeFile(file,source,{flag:'wx'});
await import(pathToFileURL(file));
