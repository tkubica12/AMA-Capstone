import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const artifact=path.join(scratch,'overnight-08-coastal-context-02'),output=path.join(scratch,'overnight-roof-lighting-01');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const files=JSON.parse(await readFile(path.join(scratch,'overnight-08-captures','artifact-files.json')));
for(const file of files)assert.equal(hash(await readFile(path.join(artifact,file.path))),file.sha256);
const original=await readFile(path.join(artifact,'miniatures.mjs'),'utf8');
const anchor='      sun.shadow.mapSize.set(4096, 4096);';
assert.equal(original.split(anchor).length,2);
const variants=[
  ['control',original],
  ['seaward',original.replace(anchor,anchor+'\n      sun.position.set(-5, 7, 3);')],
  ['seaward-high',original.replace(anchor,anchor+'\n      sun.position.set(-2, 8, 5);')],
];
const cases=[
  {id:'installation',scenarioId:'world-reverse-installation',selectedId:'installation-demo-sokhna',selector:'#workspace canvas[data-model-kind=port]'},
  {id:'story',scenarioId:'presentation-evidence-journey',selectedId:'shipment-026',selector:'#story-spatial-context canvas'},
  {id:'vessel',scenarioId:'shipment-tracking-declaration',selectedId:'shipment-026',selector:'#inspector canvas[data-model-kind=vessel]'},
];
await mkdir(output,{recursive:false});
await writeFile(path.join(output,'capture-adapter.mjs'),await readFile(fileURLToPath(import.meta.url)),{flag:'wx'});
const report={status:'RUNNING',createdAt:new Date().toISOString(),artifact,files,variants:[],errors:[],
  scope:'Lighting component probe only: unchanged geometry, material, shadow receivers/casters and camera, with two alternate key-light positions confined to the Ain Sokhna inset. Not a candidate adoption or visual acceptance.',
  launch:{channel:'msedge',headless:true},viewport:{width:1920,height:1080},dpr:2,
  instrumentation:'The capture adapter wraps MiniatureViews.render only to retain this, then invokes the unchanged original method. Common control explicitly compares raw Story pixels before and after this instrumentation. Ray samples are made only after frozen captures, not during performance measurement.'};
const {chromium}=createRequire(path.join(root,'tools','ui-framework-tools','package.json'))('@playwright/test');
const {startServer}=await import(pathToFileURL(path.join(root,'tools','ui-framework-tools','scripts','server.mjs')));
let server,browser;
try{
  server=await startServer({root:artifact,port:0});browser=await chromium.launch(report.launch);report.browserVersion=browser.version();
  for(const[id,source]of variants){
    const folder=path.join(output,id);await mkdir(folder);
    await writeFile(path.join(folder,'miniatures.mjs'),source,{flag:'wx'});
    const effective=files.map(file=>file.path==='miniatures.mjs'?{...file,sha256:hash(source)}:file);
    await writeFile(path.join(folder,'effective-artifact-files.json'),JSON.stringify(effective,null,2)+'\n',{flag:'wx'});
    const record={id,moduleSha256:hash(source),captures:[],roofSamples:[]};report.variants.push(record);
    const context=await browser.newContext({viewport:report.viewport,deviceScaleFactor:2});
    try{
      await context.route('**/miniatures.mjs',route=>route.fulfill({contentType:'text/javascript',body:source}));
      const page=await context.newPage();
      page.on('pageerror',error=>report.errors.push(`${id}: ${error.message}`));
      page.on('console',message=>{if(message.type()==='error')report.errors.push(`${id}: ${message.text()}`);});
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(()=>window.cityFramework?.ready,null,{timeout:60000});
      const frozen=async(item,time)=>{
        await page.evaluate(frame=>window.cityFramework.capture(frame),{scenarioId:item.scenarioId,selectedId:item.selectedId,time});
        await page.waitForTimeout(250);
        return Buffer.from((await page.locator(item.selector).evaluate(canvas=>canvas.toDataURL('image/png'))).split(',')[1],'base64');
      };
      const uninstrumented=await frozen(cases[1],0);
      await writeFile(path.join(folder,'story-uninstrumented-native.png'),uninstrumented,{flag:'wx'});
      await page.evaluate(async()=>{
        const {MiniatureViews}=await import('./miniatures.mjs'),render=MiniatureViews.prototype.render;
        MiniatureViews.prototype.render=function(...args){window.roofDiagnosticViews=this;return render.apply(this,args);};
      });
      const instrumented=await frozen(cases[1],0);
      await writeFile(path.join(folder,'story-instrumented-native.png'),instrumented,{flag:'wx'});
      record.instrumentation={before:hash(uninstrumented),after:hash(instrumented)};
      assert.equal(record.instrumentation.before,record.instrumentation.after,'Diagnostic observer changed actual raw Story pixels');
      for(const item of cases){
        const hashes=[];
        for(const[index,time]of [0,12,0].entries()){
          const bytes=await frozen(item,time),file=`${item.id}-${time}-${index}-native.png`;
          await writeFile(path.join(folder,file),bytes,{flag:'wx'});hashes.push(hash(bytes));
          const state=await page.evaluate(()=>window.cityFramework.getState());
          assert.equal(state.selectedId,item.selectedId);assert.deepEqual(state.miniatures.errors,[]);
          record.captures.push({file,sha256:hash(bytes),time,scene:item.id,capturedAt:new Date().toISOString(),
            cameras:state.miniatures.cameras,renderer:state.renderer,devicePixelRatio:2});
          if(index===0){
            const full=`${item.id}-full.png`;record.captures.push({file:full,sha256:hash(await page.screenshot({path:path.join(folder,full)})),time,scene:item.id});
            const samples=await page.evaluate(async selector=>{
              const THREE=await import('three'),canvas=document.querySelector(selector),views=window.roofDiagnosticViews;
              const entry=views.entries.get(canvas),rig=views.scenes.get(`${canvas.dataset.modelKind}:${canvas.dataset.modelId}`);
              const pose=entry.camera,camera=rig.camera.clone();
              camera.fov=pose.fov;camera.aspect=pose.aspect;camera.zoom=pose.zoom;camera.position.fromArray(pose.position);camera.lookAt(new THREE.Vector3(...pose.target));
              if(pose.view?.enabled)camera.setViewOffset(pose.view.fullWidth,pose.view.fullHeight,pose.view.offsetX,pose.view.offsetY,pose.view.width,pose.view.height);
              else{camera.clearViewOffset();camera.updateProjectionMatrix();}
              camera.updateMatrixWorld(true);rig.scene.updateMatrixWorld(true);
              const roofs=[],casters=[];let meshes=0;
              rig.scene.traverse(object=>{
                if(!object.isMesh)return;meshes++;
                if(object.castShadow)casters.push(object);
                const p=object.geometry.parameters;
                if(object.geometry.type==='BoxGeometry'&&p.width===.51&&p.height===.025&&p.depth===.33)roofs.push(object);
              });
              if(roofs.length!==1)throw new Error(`Expected one bridge roof, found ${roofs.length}`);
              const roof=roofs[0],normal=new THREE.Vector3(0,1,0).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(roof.matrixWorld));
              const lightDirection=rig.sun.getWorldPosition(new THREE.Vector3()).sub(rig.sun.target.getWorldPosition(new THREE.Vector3())).normalize();
              const samples=[];
              for(let row=0;row<9;row++)for(let column=0;column<15;column++){
                const local=new THREE.Vector3(THREE.MathUtils.lerp(-.235,.235,column/14),.0125,THREE.MathUtils.lerp(-.145,.145,row/8));
                const world=roof.localToWorld(local.clone()),ndc=world.clone().project(camera);
                const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(ndc.x,ndc.y),camera);
                const first=ray.intersectObject(rig.scene,true)[0];
                const hits=new THREE.Raycaster(world.clone().addScaledVector(normal,.00001),lightDirection,.00001,45).intersectObjects(casters,false);
                samples.push({row,column,local:local.toArray(),world:world.toArray(),
                  pixel:[(ndc.x+1)*canvas.width/2,(1-ndc.y)*canvas.height/2],visible:first?.object===roof,
                  occluder:hits[0]?{distance:hits[0].distance,instanceId:hits[0].instanceId??null,
                    geometry:hits[0].object.geometry.type,parameters:hits[0].object.geometry.parameters,
                    name:hits[0].object.name,color:hits[0].object.material.color?.getHexString()}:null});
              }
              return{meshes,width:canvas.width,height:canvas.height,roofMatrix:roof.matrixWorld.toArray(),
                roofReceiveShadow:roof.receiveShadow,roofMaterial:roof.material.type,sunPosition:rig.sun.position.toArray(),
                shadow:{bias:rig.sun.shadow.bias,normalBias:rig.sun.shadow.normalBias,mapSize:rig.sun.shadow.mapSize.toArray()},
                samples};
            },item.selector);
            record.roofSamples.push({scene:item.id,...samples});
          }
        }
        assert.equal(hashes[0],hashes[2],`${id}/${item.id}: frozen repeat failed`);
        assert.notEqual(hashes[0],hashes[1],`${id}/${item.id}: camera time did not alter pixels`);
      }
      await page.evaluate(()=>window.cityFramework.dispose());
    }finally{await context.close();}
  }
  for(const item of cases){
    const baseline=report.variants[0].roofSamples.find(sample=>sample.scene===item.id);
    for(const variant of report.variants.slice(1)){
      const actual=variant.roofSamples.find(sample=>sample.scene===item.id);
      assert.deepEqual(actual.roofMatrix,baseline.roofMatrix);assert.equal(actual.meshes,baseline.meshes);
      assert.deepEqual(actual.samples.map(({occluder,...point})=>point),baseline.samples.map(({occluder,...point})=>point),'Actual roof projection or geometry changed');
    }
  }
  for(const variant of report.variants.slice(1))assert.deepEqual(variant.captures.filter(frame=>frame.scene==='vessel'&&frame.file.includes('native')).map(frame=>frame.sha256),report.variants[0].captures.filter(frame=>frame.scene==='vessel'&&frame.file.includes('native')).map(frame=>frame.sha256),'Unrelated vessel inset pixels changed');
  assert.deepEqual(report.errors,[]);
  for(const file of files)assert.equal(hash(await readFile(path.join(artifact,file.path))),file.sha256);
  report.status='CAPTURED';
}catch(error){report.status='FAIL';report.failure=error.stack;throw error;}
finally{
  await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));
  report.completedAt=new Date().toISOString();
  await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({status:report.status,variants:report.variants.length,frames:report.variants.map(record=>record.captures.length),errors:report.errors,output}));
}
