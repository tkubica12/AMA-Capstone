import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
let source=await readFile(path.join(scratch,'overnight-ground-profile-02','profile-adapter.mjs'),'utf8');
source=source.replaceAll('\r\n','\n');
const start=source.indexOf("const root="),end=source.indexOf("const summary=");
assert.ok(start>0&&end>start);
source=source.slice(0,start)+`const root='D:\\\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const output=path.join(scratch,'overnight-normal-profile-02');await mkdir(output,{recursive:false});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const artifacts={
  baseline:{root:path.join(scratch,'overnight-08-coastal-context-02'),files:JSON.parse(await readFile(path.join(scratch,'overnight-08-captures','artifact-files.json')))},
  candidate:{root:path.join(scratch,'overnight-09-hull-normals'),files:JSON.parse(await readFile(path.join(scratch,'overnight-09-package','artifact-files.json')))},
};
async function verify(){for(const artifact of Object.values(artifacts))for(const file of artifact.files)assert.equal(hash(await readFile(path.join(artifact.root,file.path))),file.sha256);}
await verify();
const require=createRequire(path.join(root,'tools','ui-framework-tools','package.json'));
const {chromium}=require('@playwright/test');
const {startServer}=await import(pathToFileURL(path.join(root,'tools','ui-framework-tools','scripts','server.mjs')));
const browser=await chromium.launch({channel:'msedge',headless:true});
const report={scope:'NativeDPR2 ABBA of complete source08 and43-file hull-normal candidate09. No screenshot/video/critic/image processing owned by this session during observation. Per-frame render counting occurs AFTER timing only. Shared-host/order variance; no acceptance or comfort claim.',
  startedAt:new Date().toISOString(),browserVersion:browser.version(),artifacts,trials:[],errors:[]};
`+source.slice(end);
function replace(before,after){assert.equal(source.split(before).length,2,`Expected one profile anchor: ${before}`);source=source.replace(before,after);}
replace("['baseline','control','candidate','candidate','control','baseline']","['baseline','candidate','candidate','baseline']");
replace('startServer({root:binding.artifact,port:0})','startServer({root:artifacts[variant].root,port:0})');
replace("      for(const[file,bytes]of Object.entries(overrides[variant]))\n        await context.route(`**/${file}`,route=>route.fulfill({contentType:'text/javascript',body:bytes}));\n",'');
replace("  assert.deepEqual(report.errors,[]);report.status='MEASURED';","  await verify();assert.deepEqual(report.errors,[]);report.status='MEASURED';");
const adapter=path.join(scratch,'overnight-normal-profile-generated-02.mjs');
await writeFile(adapter,source,{flag:'wx'});
await import(pathToFileURL(adapter));
