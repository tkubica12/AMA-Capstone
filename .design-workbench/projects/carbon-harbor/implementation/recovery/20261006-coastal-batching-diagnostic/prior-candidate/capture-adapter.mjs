import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const artifact=path.join(scratch,'overnight-07-receiving-hold'),output=path.join(scratch,'overnight-coastal-shadow-poc-02');
await mkdir(output,{recursive:false});
const require=createRequire(path.join(root,'tools','ui-framework-tools','package.json'));
const {chromium}=require('@playwright/test');
const {startServer}=await import(pathToFileURL(path.join(root,'tools','ui-framework-tools','scripts','server.mjs')));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const priorPath=path.join(scratch,'overnight-coastal-poc-01','report.json'),priorBytes=await readFile(priorPath),prior=JSON.parse(priorBytes);
assert.equal(prior.status,'CAPTURED');
const sources={};
for(const entry of prior.variants.find(item=>item.id==='district').sources){
  const bytes=await readFile(path.join(scratch,'overnight-coastal-poc-01','district',entry.file));
  assert.equal(hash(bytes),entry.sha256);sources[entry.file]=bytes.toString('utf8');
}
const original=await readFile(path.join(artifact,'miniatures.mjs'),'utf8'),newline=original.includes('\r\n')?'\r\n':'\n';
const before='    sun.shadow.normalBias = .008; sun.shadow.bias = -.0002; scene.add(sun);';
assert.equal(original.split(before).length,2);
sources['miniatures.mjs']=original.replace(before,[
  "    if (kind === 'port' && id === 'port-ain-sokhna') {",
  '      sun.shadow.mapSize.set(4096, 4096);',
  '      Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: .1, far: 45 });',
  '    }',before,
  "    if (kind === 'port' && id === 'port-ain-sokhna') sun.shadow.bias *= 19.9 / 44.9;",
].join(newline));
for(const file of prior.files)assert.equal(hash(await readFile(path.join(artifact,file.path))),file.sha256);
const report={status:'RUNNING',artifact,files:prior.files,createdAt:new Date().toISOString(),sources:[],captures:[],errors:[],
  scope:'Same coastal-district geometry as prior exact PoC; only dry-port shadow coverage changes1024/+/-4 to4096/+/-16 and far45. Normalized depth bias scales by19.9/44.9 to preserve world-space depth offset. Light color/intensity/pose and all camera/material/geometry stay unchanged. Original texel density restored, but shadow texture area16x control; memory/startup and moving-cost evidence required before adoption.',
  geometryEvidence:{file:priorPath,sha256:hash(priorBytes),configuration:'district',checks:prior.variants.find(item=>item.id==='district').geometry},
  launch:{channel:'msedge',headless:true}};
for(const[file,source]of Object.entries(sources)){await writeFile(path.join(output,file),source,{flag:'wx'});report.sources.push({file,sha256:hash(source)});}
await writeFile(path.join(output,'capture-adapter.mjs'),await readFile(fileURLToPath(import.meta.url)),{flag:'wx'});
const server=await startServer({root:artifact,port:0}),browser=await chromium.launch(report.launch);report.browserVersion=browser.version();
try{
  const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:2});
  try{
    for(const[file,source]of Object.entries(sources))await context.route(`**/${file}`,route=>route.fulfill({contentType:'text/javascript',body:source}));
    const page=await context.newPage();page.on('pageerror',error=>report.errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')report.errors.push(message.text());});
    await page.goto(`http://127.0.0.1:${server.address().port}`);await page.waitForFunction(()=>window.cityFramework?.ready,null,{timeout:60000});
    for(const[scenarioId,selectedId,name,selector]of[
      ['world-reverse-installation','installation-demo-sokhna','installation','#workspace canvas[data-model-kind=port]'],
      ['presentation-evidence-journey','shipment-026','story','#story-spatial-context canvas'],
      ['shipment-tracking-declaration','shipment-026','vessel','#inspector canvas[data-model-kind=vessel]'],
    ])for(const[index,time]of[0,12,0].entries()){
      await page.evaluate(frame=>window.cityFramework.capture(frame),{scenarioId,selectedId,time});await page.waitForTimeout(250);
      const state=await page.evaluate(()=>window.cityFramework.getState());assert.equal(state.selectedId,selectedId);assert.deepEqual(state.miniatures.errors,[]);
      const bytes=Buffer.from((await page.locator(selector).evaluate(canvas=>canvas.toDataURL())).split(',')[1],'base64');
      const file=`${name}-${time}-${index}-native.png`;await writeFile(path.join(output,file),bytes,{flag:'wx'});
      const capture={file,sha256:hash(bytes),scenarioId,selectedId,time,viewport:[1920,1080],dpr:2,renderer:state.renderer,
        miniatureTime:state.miniatures.time,primaryCamera:state.camera,miniatureCameras:state.miniatures.cameras,capturedAt:new Date().toISOString()};
      report.captures.push(capture);
      if(index===2)assert.equal(capture.sha256,report.captures.find(item=>item.scenarioId===scenarioId&&item.time===0).sha256);
      if(index===0){const full=`${name}-full.png`,bytes=await page.screenshot({path:path.join(output,full)});report.captures.push({...capture,file:full,sha256:hash(bytes),kind:'full-page'});}
    }
    for(const suffix of ['0-0','12-1','0-2'])assert.equal(report.captures.find(item=>item.file===`vessel-${suffix}-native.png`).sha256,prior.variants[0].captures.find(item=>item.file===`vessel-${suffix}-native.png`).sha256);
    await page.evaluate(()=>window.cityFramework.dispose());
  }finally{await context.close();}
  assert.deepEqual(report.errors,[]);report.status='CAPTURED';
}catch(error){report.status='FAIL';report.failure=error.stack;throw error;}
finally{await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2),{flag:'wx'});await browser.close();await new Promise(resolve=>server.close(resolve));}
console.log(JSON.stringify({status:report.status,output,errors:report.errors}));
