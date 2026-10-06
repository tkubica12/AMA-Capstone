import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const artifact=path.join(scratch,'overnight-07-receiving-hold'),output=path.join(scratch,'overnight-coastal-poc-01');
await mkdir(output,{recursive:false});
const require=createRequire(path.join(root,'tools','ui-framework-tools','package.json'));
const {chromium}=require('@playwright/test');
const {startServer}=await import(pathToFileURL(path.join(root,'tools','ui-framework-tools','scripts','server.mjs')));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const original=await readFile(path.join(artifact,'terminal-ground.mjs'),'utf8');
const district=await readFile(path.join(scratch,'overnight-coastal-district.mjs'),'utf8');
const replace=(source,before,after)=>{
  const newline=source.includes('\r\n')?'\r\n':'\n',expected=before.replaceAll('\n',newline);
  assert.equal(source.split(expected).length,2,`Expected unique replacement: ${before}`);
  return source.replace(expected,after.replaceAll('\n',newline));
};
let candidate=replace(original,"import { noise } from './motion.mjs';","import { noise } from './motion.mjs';\nimport { districtShore, districtGrade, coastalDistrict } from './coastal-district.mjs';");
candidate=replace(candidate,'    const x = positions.getX(index), z = positions.getZ(index) - 15.6;',`    const x = positions.getX(index), originalZ = positions.getZ(index) - 15.6;
    const z = originalZ + (dry ? (districtShore(x) + .6) * THREE.MathUtils.smoothstep(originalZ, -3.1, -.6) : 0);`);
candidate=replace(candidate,'    positions.setXYZ(index, x, elevation, z);','    positions.setXYZ(index, x, dry ? districtGrade(x, z, elevation) : elevation, z);');
candidate=replace(candidate,'  group.userData.illustrative = true;','  if (dry) group.add(coastalDistrict());\n  group.userData.illustrative = true;');
const variants=[{id:'control',sources:{'terminal-ground.mjs':original}},{id:'district',sources:{'terminal-ground.mjs':candidate,'coastal-district.mjs':district}}];
const files=JSON.parse(await readFile(path.join(scratch,'overnight-07-captures','artifact-files.json')));
for(const file of files)assert.equal(hash(await readFile(path.join(artifact,file.path))),file.sha256);
const report={status:'RUNNING',artifact,files,createdAt:new Date().toISOString(),
  scope:'Single coherent context hypothesis: shaped shoreline with real revetment, supported secondary industrial lots and road connections. Dry-port inset only, illustrative/not-surveyed. Source07 foreground/camera/light/materials unchanged. No promotion.',
  launch:{channel:'msedge',headless:true},variants:[],errors:[]};
const server=await startServer({root:artifact,port:0}),browser=await chromium.launch(report.launch);report.browserVersion=browser.version();
try{
  for(const variant of variants){
    const folder=path.join(output,variant.id);await mkdir(folder);
    const record={id:variant.id,sources:[],captures:[]};report.variants.push(record);
    const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:2});
    try{
      for(const[file,source]of Object.entries(variant.sources)){
        record.sources.push({file,sha256:hash(source)});await writeFile(path.join(folder,file),source,{flag:'wx'});
        await context.route(`**/${file}`,route=>route.fulfill({contentType:'text/javascript',body:source}));
      }
      const page=await context.newPage();page.on('pageerror',error=>report.errors.push(`${variant.id}: ${error.message}`));
      page.on('console',message=>{if(message.type()==='error')report.errors.push(`${variant.id}: ${message.text()}`);});
      await page.goto(`http://127.0.0.1:${server.address().port}`);await page.waitForFunction(()=>window.cityFramework?.ready,null,{timeout:60000});
      record.geometry=await page.evaluate(async()=>{
        const[THREE,{terminalGround}]=await Promise.all([import('three'),import('./terminal-ground.mjs')]);
        const checks=[];
        for(const id of ['port-ain-sokhna','port-sines','port-odesa','port-barcelona','port-tangier']){
          const group=terminalGround(id);group.updateMatrixWorld(true);
          const land=group.getObjectByName('terminal-inland'),district=group.getObjectByName('representative-coastal-district');
          const check={id,finite:true,maxZ:new THREE.Box3().setFromObject(group).max.z,illustrative:group.userData.illustrative===true,foundations:[],buildings:[],roads:[]};
          const height=(mesh,x,z)=>new THREE.Raycaster(new THREE.Vector3(x,10,z),new THREE.Vector3(0,-1,0)).intersectObject(mesh,true)[0]?.point.y;
          if(district){
            const pads=district.children.filter(object=>object.name==='district-foundation');
            for(const pad of pads){
              const box=new THREE.Box3().setFromObject(pad);
              for(const x of [box.min.x+.01,box.max.x-.01])for(const z of [box.min.z+.01,box.max.z-.01])
                check.foundations.push({x,z,topGap:box.max.y-height(land,x,z),bottomGap:box.min.y-height(land,x,z)});
            }
            for(const building of district.children.filter(object=>['district-building','district-tank'].includes(object.name))){
              const box=new THREE.Box3().setFromObject(building),pad=pads.find(p=>p.userData.lot===building.userData.lot);
              for(const x of [box.min.x+.01,box.max.x-.01])for(const z of [box.min.z+.01,box.max.z-.01])
                check.buildings.push({gap:box.min.y-height(pad,x,z)});
            }
            for(const road of district.children.filter(object=>object.name==='district-access-road')){
              const box=new THREE.Box3().setFromObject(road);
              for(let i=0;i<=12;i++){
                const z=THREE.MathUtils.lerp(box.min.z+.001,box.max.z-.001,i/12);
                check.roads.push({gap:box.min.y-height(land,road.position.x,z)});
              }
            }
          }
          const geometries=new Set(),materials=new Set();
          group.traverse(object=>{if(object.geometry){geometries.add(object.geometry);for(const attr of Object.values(object.geometry.attributes))if(!attr.array.every(Number.isFinite))check.finite=false;}if(object.material)materials.add(object.material);});
          geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());checks.push(check);
        }
        return checks;
      });
      for(const check of record.geometry){
        assert.ok(check.finite&&check.illustrative);assert.ok(check.maxZ<-.5);
        if(variant.id==='district'&&check.id==='port-ain-sokhna'){
          assert.equal(check.foundations.length,12);assert.equal(check.buildings.length,24);assert.equal(check.roads.length,39);
          for(const foundation of check.foundations)assert.ok(foundation.topGap>.01&&foundation.topGap<.02&&foundation.bottomGap<0);
          for(const building of check.buildings)assert.ok(Math.abs(building.gap)<1e-6);
          for(const road of check.roads)assert.ok(Math.abs(road.gap)<1e-6);
        }else assert.equal(check.foundations.length,0);
      }
      for(const[scenarioId,selectedId,name,selector]of[
        ['world-reverse-installation','installation-demo-sokhna','installation','#workspace canvas[data-model-kind=port]'],
        ['presentation-evidence-journey','shipment-026','story','#story-spatial-context canvas'],
        ['shipment-tracking-declaration','shipment-026','vessel','#inspector canvas[data-model-kind=vessel]'],
      ])for(const[index,time]of[0,12,0].entries()){
        await page.evaluate(frame=>window.cityFramework.capture(frame),{scenarioId,selectedId,time});await page.waitForTimeout(250);
        const state=await page.evaluate(()=>window.cityFramework.getState());assert.equal(state.selectedId,selectedId);assert.deepEqual(state.miniatures.errors,[]);
        const bytes=Buffer.from((await page.locator(selector).evaluate(canvas=>canvas.toDataURL())).split(',')[1],'base64');
        const file=`${name}-${time}-${index}-native.png`;await writeFile(path.join(folder,file),bytes,{flag:'wx'});
        const capture={file,sha256:hash(bytes),scenarioId,selectedId,time,viewport:[1920,1080],dpr:2,renderer:state.renderer,
          miniatureTime:state.miniatures.time,primaryCamera:state.camera,miniatureCameras:state.miniatures.cameras,capturedAt:new Date().toISOString()};
        record.captures.push(capture);
        if(index===2)assert.equal(capture.sha256,record.captures.find(item=>item.scenarioId===scenarioId&&item.time===0).sha256);
        if(index===0){const full=`${name}-full.png`,bytes=await page.screenshot({path:path.join(folder,full)});record.captures.push({...capture,file:full,sha256:hash(bytes),kind:'full-page'});}
      }
      await page.evaluate(()=>window.cityFramework.dispose());
    }finally{await context.close();}
  }
  for(const suffix of ['0-0','12-1','0-2'])assert.equal(report.variants[0].captures.find(item=>item.file===`vessel-${suffix}-native.png`).sha256,report.variants[1].captures.find(item=>item.file===`vessel-${suffix}-native.png`).sha256);
  assert.deepEqual(report.errors,[]);report.status='CAPTURED';
}catch(error){report.status='FAIL';report.failure=error.stack;throw error;}
finally{await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2),{flag:'wx'});await browser.close();await new Promise(resolve=>server.close(resolve));}
console.log(JSON.stringify({status:report.status,output,errors:report.errors}));
