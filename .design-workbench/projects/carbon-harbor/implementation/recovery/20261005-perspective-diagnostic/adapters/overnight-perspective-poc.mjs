import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const artifact=path.join(scratch,'overnight-07-receiving-hold'),output=path.join(scratch,'overnight-perspective-poc-01');
await mkdir(output,{recursive:false});
const require=createRequire(path.join(root,'tools','ui-framework-tools','package.json'));
const {chromium}=require('@playwright/test');
const {startServer}=await import(pathToFileURL(path.join(root,'tools','ui-framework-tools','scripts','server.mjs')));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const original=await readFile(path.join(artifact,'miniatures.mjs'),'utf8');
const before='          rig.camera.aspect = width / height; rig.camera.zoom = 1; rig.camera.updateProjectionMatrix();';
assert.equal(original.split(before).length,2);
const newline=original.includes('\r\n')?'\r\n':'\n';
const variants=[{id:'control',fov:34},{id:'wide',fov:58},{id:'wider',fov:78}].map(item=>({...item,
  source:item.fov===34?original:original.replace(before,`          rig.camera.fov = harbor ? ${item.fov} : 34;${newline}${before}`)}));
const files=JSON.parse(await readFile(path.join(scratch,'overnight-07-captures','artifact-files.json')));
for(const file of files)assert.equal(hash(await readFile(path.join(artifact,file.path))),file.sha256);
const report={status:'RUNNING',artifact,files,createdAt:new Date().toISOString(),
  scope:'Controlled Story perspective/stand-off diagnostic only. Change nominal FoV34/58/78 before existing bounding-sphere stand-off and fitted zoom. Keep all geometry/materials/light/framing/elevation/orbit unchanged. Ordinary previews explicitly reset34. Published build07 unchanged; no promotion.',
  launch:{channel:'msedge',headless:true},variants:[],errors:[]};
const server=await startServer({root:artifact,port:0}),browser=await chromium.launch(report.launch);report.browserVersion=browser.version();
try{
  for(const variant of variants){
    const folder=path.join(output,variant.id);await mkdir(folder);
    const record={id:variant.id,fov:variant.fov,sources:[{file:'miniatures.mjs',sha256:hash(variant.source)}],captures:[]};report.variants.push(record);
    await writeFile(path.join(folder,'miniatures.mjs'),variant.source,{flag:'wx'});
    const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:2});
    try{
      await context.route('**/miniatures.mjs',route=>route.fulfill({contentType:'text/javascript',body:variant.source}));
      const page=await context.newPage();
      page.on('pageerror',error=>report.errors.push(`${variant.id}: ${error.message}`));
      page.on('console',message=>{if(message.type()==='error')report.errors.push(`${variant.id}: ${message.text()}`);});
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(()=>window.cityFramework?.ready,null,{timeout:60000});
      for(const[scenarioId,selectedId,name,selector]of[
        ['presentation-evidence-journey','shipment-026','story','#story-spatial-context canvas'],
        ['world-reverse-installation','installation-demo-sokhna','installation','#workspace canvas[data-model-kind=port]'],
        ['shipment-tracking-declaration','shipment-026','vessel','#inspector canvas[data-model-kind=vessel]'],
      ])for(const[index,time]of[0,12,0].entries()){
        await page.evaluate(frame=>window.cityFramework.capture(frame),{scenarioId,selectedId,time});await page.waitForTimeout(250);
        const state=await page.evaluate(()=>window.cityFramework.getState());assert.equal(state.selectedId,selectedId);assert.deepEqual(state.miniatures.errors,[]);
        for(const camera of state.miniatures.cameras){
          assert.equal(camera.fov,camera.framing==='harbor'?variant.fov:34);
          assert.ok([...camera.position,...camera.target,camera.zoom].every(Number.isFinite));
          if(camera.framing==='inset')assert.equal(camera.view,null);
        }
        const bytes=Buffer.from((await page.locator(selector).evaluate(canvas=>canvas.toDataURL())).split(',')[1],'base64');
        const file=`${name}-${time}-${index}-native.png`;await writeFile(path.join(folder,file),bytes,{flag:'wx'});
        const capture={file,sha256:hash(bytes),scenarioId,selectedId,time,viewport:[1920,1080],dpr:2,renderer:state.renderer,
          miniatureTime:state.miniatures.time,primaryCamera:state.camera,miniatureCameras:state.miniatures.cameras,capturedAt:new Date().toISOString()};
        record.captures.push(capture);
        if(index===2)assert.equal(capture.sha256,record.captures.find(item=>item.scenarioId===scenarioId&&item.time===0).sha256);
        if(index===0){
          const full=`${name}-full.png`,bytes=await page.screenshot({path:path.join(folder,full)});
          record.captures.push({...capture,file:full,sha256:hash(bytes),kind:'full-page'});
        }
      }
      await page.evaluate(()=>window.cityFramework.dispose());
    }finally{await context.close();}
  }
  for(const variant of report.variants)for(const scene of ['installation','vessel'])for(const suffix of ['0-0','12-1','0-2']){
    const file=`${scene}-${suffix}-native.png`;
    assert.equal(variant.captures.find(item=>item.file===file).sha256,report.variants[0].captures.find(item=>item.file===file).sha256);
  }
  assert.deepEqual(report.errors,[]);report.status='CAPTURED';
}catch(error){report.status='FAIL';report.failure=error.stack;throw error;}
finally{
  await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2),{flag:'wx'});
  await browser.close();await new Promise(resolve=>server.close(resolve));
}
console.log(JSON.stringify({status:report.status,output,errors:report.errors}));
