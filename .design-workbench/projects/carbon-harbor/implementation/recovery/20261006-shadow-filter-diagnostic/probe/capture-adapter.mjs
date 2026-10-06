import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const artifact=path.join(scratch,'overnight-09-hull-normals'),output=path.join(scratch,'overnight-shadow-filter-01');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const files=JSON.parse(await readFile(path.join(scratch,'overnight-09-captures','artifact-files.json')));
for(const file of files)assert.equal(hash(await readFile(path.join(artifact,file.path))),file.sha256);
const original=await readFile(path.join(artifact,'miniatures.mjs'),'utf8');
const anchor="  if (kind === 'port' && id === 'port-ain-sokhna') sun.shadow.bias *= 19.9 / 44.9;";
assert.equal(original.split(anchor).length,2);
const radius=value=>original.replace(anchor,anchor+"\n  if (kind === 'port' && id === 'port-ain-sokhna') sun.shadow.radius = "+value+";");
const variants=[['control',original],['half-radius',radius(.5)],['zero-radius',radius(0)]];
const cases=[
  {id:'installation',scenarioId:'world-reverse-installation',selectedId:'installation-demo-sokhna',selector:'#workspace canvas[data-model-kind=port]'},
  {id:'story',scenarioId:'presentation-evidence-journey',selectedId:'shipment-026',selector:'#story-spatial-context canvas'},
  {id:'vessel',scenarioId:'shipment-tracking-declaration',selectedId:'shipment-026',selector:'#inspector canvas[data-model-kind=vessel]'},
];
await mkdir(output,{recursive:false});
await writeFile(path.join(output,'capture-adapter.mjs'),await readFile(fileURLToPath(import.meta.url)),{flag:'wx'});
const report={status:'RUNNING',createdAt:new Date().toISOString(),artifact,files,variants:[],errors:[],warnings:[],
  scope:'Source09 Ain Sokhna shadow-filter radius comparison: default1 versus.5 versus0, same actual PCF algorithm/map size/light/cameras/geometry/materials/casters/receivers. No removed shadows or VSM substitution. Other port/vessel settings unchanged. Not a candidate promotion or acceptance.',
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
    const record={id,miniaturesSha256:hash(source),captures:[],roofSamples:[]};report.variants.push(record);
    const context=await browser.newContext({viewport:report.viewport,deviceScaleFactor:2});
    try{
      await context.route('**/miniatures.mjs',route=>route.fulfill({contentType:'text/javascript',body:source}));
      const page=await context.newPage();
      page.on('pageerror',error=>report.errors.push(`${id}: ${error.message}`));
      page.on('console',message=>{if(message.type()==='error')report.errors.push(`${id}: ${message.text()}`);else if(message.type()==='warning')report.warnings.push(`${id}: ${message.text()}`);});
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
              const modelGeometry=[],objects=[];
              rig.model.traverse(object=>{if(object.isMesh)objects.push(object);});
              const digest=async attribute=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
                new Uint8Array(attribute.array.buffer,attribute.array.byteOffset,attribute.array.byteLength))),byte=>byte.toString(16).padStart(2,'0')).join('');
              for(const object of objects){
                const attributes={};
                for(const[name,attribute]of Object.entries(object.geometry.attributes))
                  attributes[name]={sha256:await digest(attribute),itemSize:attribute.itemSize,type:attribute.array.constructor.name,count:attribute.count};
                const materials=Array.isArray(object.material)?object.material:[object.material];
                modelGeometry.push({name:object.name,type:object.geometry.type,attributes,
                  index:object.geometry.index?await digest(object.geometry.index):null,
                  instanceMatrix:object.isInstancedMesh?await digest(object.instanceMatrix):null,
                  matrix:object.matrixWorld.toArray(),groups:object.geometry.groups,
                  castShadow:object.castShadow,receiveShadow:object.receiveShadow,
                  materials:materials.map(material=>({color:material.color?.getHexString(),roughness:material.roughness,metalness:material.metalness,opacity:material.opacity}))});
              }
              return{modelGeometry,meshes,width:canvas.width,height:canvas.height,roofMatrix:roof.matrixWorld.toArray(),
                roofReceiveShadow:roof.receiveShadow,roofMaterial:roof.material.type,
                shadow:{bias:rig.sun.shadow.bias,normalBias:rig.sun.shadow.normalBias,mapSize:rig.sun.shadow.mapSize.toArray(),radius:rig.sun.shadow.radius,rendererType:views.renderer.shadowMap.type},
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
      assert.deepEqual(actual.samples,baseline.samples,'Actual roof projection or geometric shadow rays changed');
      assert.equal(actual.modelGeometry.length,baseline.modelGeometry.length);
      assert.deepEqual(actual.modelGeometry,baseline.modelGeometry,'Actual geometry, normals, materials, transforms or shadow flags changed');
      const {radius:actualRadius,...actualShadow}=actual.shadow,{radius:baseRadius,...baseShadow}=baseline.shadow;
      assert.deepEqual(actualShadow,baseShadow,'Shadow map, bias or actual renderer algorithm changed');
      assert.equal(baseRadius,1);
      assert.equal(actual.shadow.rendererType,1,'Installed renderer must use actual PCFShadowMap');
      assert.equal(actualRadius,item.id==='vessel'?1:variant.id==='half-radius'?.5:0);
      actual.geometryAndMaterialsExact=true;
    }
  }
  for(const variant of report.variants.slice(1))for(let i=0;i<variant.captures.length;i++){
    assert.deepEqual(variant.captures[i].cameras,report.variants[0].captures[i].cameras,'Capture camera changed');
  }
  const prior=JSON.parse(await readFile(path.join(scratch,'overnight-vessel-normals-01','report.json')));
  const previous=prior.variants.find(variant=>variant.id==='hull-normals');
  assert.deepEqual(report.variants[0].captures.filter(capture=>capture.file.includes('native')).map(capture=>capture.sha256),
    previous.captures.filter(capture=>capture.file.includes('native')).map(capture=>capture.sha256),
    'Source09 paint control differs from prior exact hull-normal prototype');
  report.controlNativeFramesMatchPrior=9;
  for(const variant of report.variants.slice(1)){
    assert.deepEqual(variant.captures.filter(capture=>capture.scene==='vessel'&&capture.file.includes('native')).map(capture=>capture.sha256),
      report.variants[0].captures.filter(capture=>capture.scene==='vessel'&&capture.file.includes('native')).map(capture=>capture.sha256),
      'Unchanged independent vessel view differs');
  }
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
