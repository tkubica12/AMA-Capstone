import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const priorRoot=path.join(scratch,'overnight-coastal-batch-poc-03');
const priorBytes=await readFile(path.join(priorRoot,'report.json')),prior=JSON.parse(priorBytes);
assert.equal(prior.status,'CAPTURED_EXACT');
const artifact=prior.artifact,output=path.join(scratch,'overnight-ground-batch-poc-01');
await mkdir(output,{recursive:false});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
for(const file of prior.files)assert.equal(hash(await readFile(path.join(artifact,file.path))),file.sha256);
const control={};
for(const file of prior.variants.find(variant=>variant.id==='batched').sources){
  const bytes=await readFile(path.join(priorRoot,'batched',file.file));assert.equal(hash(bytes),file.sha256);control[file.file]=bytes.toString('utf8');
}
const replace=(source,before,after)=>{
  assert.equal(source.split(before).length,2,`Expected unique replacement: ${before}`);return source.replace(before,after);
};
let world=replace(control['world.mjs'],
  'export function batchDetails(group, { named = false } = {})',
  "export function batchDetails(group, { named = false, geometryTypes = ['BoxGeometry', 'CylinderGeometry'] } = {})");
world=replace(world,"!['BoxGeometry', 'CylinderGeometry'].includes(child.geometry.type)","!geometryTypes.includes(child.geometry.type)");
world=replace(world,'    const first = meshes[0], batch = new THREE.InstancedMesh(first.geometry, first.material, meshes.length);',`    const first = meshes[0];
    if (first.geometry.type === 'PlaneGeometry') {
      for (const mesh of meshes) {
        const attributes = geometry => ({ ...geometry.attributes, index: geometry.index });
        const expected = attributes(first.geometry), actual = attributes(mesh.geometry);
        if (JSON.stringify(Object.keys(expected).sort()) !== JSON.stringify(Object.keys(actual).sort())) throw new Error('Surface attributes differ');
        for (const name of Object.keys(expected)) {
          const a = expected[name], b = actual[name];
          if (!a || !b) { if (a !== b) throw new Error('Surface indices differ'); continue; }
          if (a.itemSize !== b.itemSize || a.normalized !== b.normalized || a.array.constructor !== b.array.constructor ||
              a.array.length !== b.array.length || !a.array.every((value, index) => Object.is(value, b.array[index])))
            throw new Error('Modified surface geometry cannot share an instance batch');
        }
      }
    }
    const batch = new THREE.InstancedMesh(first.geometry, first.material, meshes.length);`);
let ground=replace(control['terminal-ground.mjs'],"import { weatheredMaterial } from './world.mjs';","import { weatheredMaterial, batchDetails } from './world.mjs';");
ground=replace(ground,'  group.userData.illustrative = true;',`  const markings = new THREE.Group(); markings.name = 'terminal-surface-markings';
  for (const mesh of [...group.children]) {
    if (mesh.isMesh && !mesh.name && mesh.geometry.type === 'PlaneGeometry' &&
        mesh.geometry.parameters.widthSegments === 1 && mesh.geometry.parameters.heightSegments === 1 &&
        (mesh.material === paint || mesh.material === joints)) markings.add(mesh);
  }
  group.add(markings); batchDetails(markings, { geometryTypes: ['PlaneGeometry'] });
  group.userData.illustrative = true;`);
const miniatures=replace(control['miniatures.mjs'],'  scene.traverse(object => {','  scene.traverse(object => {\n    if (object.isInstancedMesh) object.dispose();');
const candidate={...control,'terminal-ground.mjs':ground,'world.mjs':world,'miniatures.mjs':miniatures};
const require=createRequire(path.join(root,'tools','ui-framework-tools','package.json'));
const {chromium}=require('@playwright/test');
const {startServer}=await import(pathToFileURL(path.join(root,'tools','ui-framework-tools','scripts','server.mjs')));
const report={status:'RUNNING',artifact,files:prior.files,createdAt:new Date().toISOString(),
  scope:'Measured host-submission hypothesis: batch equivalent original flat terminal paint/joint planes, preserving named/graded/support geometry and all coastal rendering. Repair coupled instance disposal and verify actual GPU buffers. No production adoption or acceptance.',
  priorEvidence:{file:path.join(priorRoot,'report.json'),sha256:hash(priorBytes)},variants:[],comparisons:[],errors:[],launch:{channel:'msedge',headless:true}};
await writeFile(path.join(output,'capture-adapter.mjs'),await readFile(fileURLToPath(import.meta.url)),{flag:'wx'});
const server=await startServer({root:artifact,port:0}),browser=await chromium.launch(report.launch);report.browserVersion=browser.version();
try{
  for(const[id,sources]of [['control',control],['batched',candidate]]){
    const folder=path.join(output,id);await mkdir(folder);
    const record={id,sources:[],captures:[]};report.variants.push(record);
    const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:2});
    try{
      for(const[file,source]of Object.entries(sources)){
        await writeFile(path.join(folder,file),source,{flag:'wx'});record.sources.push({file,sha256:hash(source)});
        await context.route(`**/${file}`,route=>route.fulfill({contentType:'text/javascript',body:source}));
      }
      const page=await context.newPage();page.on('pageerror',error=>report.errors.push(`${id}: ${error.message}`));
      page.on('console',message=>{if(message.type()==='error')report.errors.push(`${id}: ${message.text()}`);});
      await page.goto(`http://127.0.0.1:${server.address().port}`);await page.waitForFunction(()=>window.cityFramework?.ready,null,{timeout:60000});
      record.geometry=await page.evaluate(async()=>{
        const[THREE,{terminalGround}]=await Promise.all([import('three'),import('./terminal-ground.mjs')]);
        const checks=[];
        for(const id of ['port-ain-sokhna','port-sines','port-odesa','port-barcelona','port-tangier']){
          const group=terminalGround(id);group.updateMatrixWorld(true);
          const land=group.getObjectByName('terminal-inland'),district=group.getObjectByName('representative-coastal-district');
          const check={id,finite:true,maxZ:new THREE.Box3().setFromObject(group).max.z,illustrative:group.userData.illustrative===true,
            foundations:[],buildings:[],roads:[],districtMeshes:0,districtInstances:0,surfaceMeshes:0,surfaceInstances:0,
            warehouseSupports:[],accessGaps:[],namedGeometry:[]};
          const height=(mesh,x,z)=>new THREE.Raycaster(new THREE.Vector3(x,10,z),new THREE.Vector3(0,-1,0)).intersectObject(mesh,true)[0]?.point.y;
          const apron=group.getObjectByName('graded-terminal-apron'),access=group.getObjectByName('terminal-access-road');
          for(const building of group.children.filter(object=>object.name==='landside-warehouse')){
            const box=new THREE.Box3().setFromObject(building);
            for(const x of [box.min.x+.01,box.max.x-.01])for(const z of [box.min.z+.01,box.max.z-.01])
              check.warehouseSupports.push({gap:box.min.y-height(apron,x,z)});
          }
          for(let i=0;i<=30;i++){const z=-3.3+i*2.5/30;check.accessGaps.push(height(access,0,z)-height(apron,0,z));}
          const named=[];
          group.traverse(object=>{if(object.name&&object.geometry)named.push(object);});
          for(const object of named){
            const attributes={...object.geometry.attributes,index:object.geometry.index},digests={};
            for(const[name,attribute]of Object.entries(attributes))if(attribute){
              const bytes=new Uint8Array(attribute.array.buffer,attribute.array.byteOffset,attribute.array.byteLength);
              digests[name]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),value=>value.toString(16).padStart(2,'0')).join('');
            }
            check.namedGeometry.push({name:object.name,matrix:object.matrixWorld.toArray(),attributes:digests});
          }
          const surfaces=group.getObjectByName('terminal-surface-markings');
          surfaces?.traverse(object=>{if(object.isMesh)check.surfaceMeshes++;if(object.isInstancedMesh)check.surfaceInstances+=object.count;});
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
            district.traverse(object=>{
              if(object.isMesh)check.districtMeshes++;
              if(object.isInstancedMesh)check.districtInstances+=object.count;
            });
          }
          const geometries=new Set(),materials=new Set();
          group.traverse(object=>{
            if(object.geometry){geometries.add(object.geometry);for(const attr of Object.values(object.geometry.attributes))if(!attr.array.every(Number.isFinite))check.finite=false;}
            if(object.isInstancedMesh){if(!object.instanceMatrix.array.every(Number.isFinite))check.finite=false;object.dispose();}
            if(object.material)materials.add(object.material);
          });
          geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());checks.push(check);
        }
        return checks;
      });
      for(const check of record.geometry){
        assert.ok(check.finite&&check.illustrative);assert.ok(check.maxZ<-.5);
        if(check.id==='port-ain-sokhna'){
          assert.equal(check.foundations.length,12);assert.equal(check.buildings.length,24);assert.equal(check.roads.length,39);
          for(const foundation of check.foundations)assert.ok(foundation.topGap>.01&&foundation.topGap<.02&&foundation.bottomGap<0);
          for(const building of check.buildings)assert.ok(Math.abs(building.gap)<1e-6);
          for(const road of check.roads)assert.ok(Math.abs(road.gap)<1e-6);
          assert.equal(check.districtInstances,20);
        }else assert.equal(check.districtMeshes,0);
        for(const value of check.warehouseSupports)assert.ok(Number.isFinite(value.gap)&&Math.abs(value.gap)<1e-6);
        for(const value of check.accessGaps)assert.ok(Number.isFinite(value)&&value>=-.001&&value<.009);
        assert.equal(check.surfaceMeshes,id==='batched'?4:0);
        assert.equal(check.surfaceInstances,id==='batched'?(['port-sines','port-barcelona'].includes(check.id)?70:73):0);
      }
      record.resourceDisposal=await page.evaluate(async()=>{
        const[{MiniatureViews},{portPlacement},source,land]=await Promise.all([
          import('./miniatures.mjs'),import('./spatial-geometry.mjs'),
          fetch('./data/scene.json').then(response=>response.json()),fetch('./data/land.json').then(response=>response.json()),
        ]);
        const errors=[],views=new MiniatureViews(source,source.ports.map(port=>portPlacement(port,land.polygons)),true,error=>errors.push(error.message));
        views.initialize();views.renderer.setSize(320,240,false);
        const gl=views.renderer.getContext(),buffers=new Map(),counts=[];
        for(const port of source.ports){
          const rig=views.sceneFor('port',port.id);
          rig.scene.traverse(object=>{
            if(!object.isInstancedMesh)return;
            object.frustumCulled=false;
            const attribute=object.instanceMatrix,previous=attribute.onUploadCallback;
            attribute.onUpload(function(){
              previous.call(this);
              const buffer=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
              buffers.set(buffer,{portId:port.id,surface:object.parent?.name==='terminal-surface-markings'});
            });
          });
          rig.camera.aspect=320/240;rig.camera.position.set(0,8,10);rig.camera.lookAt(rig.target);rig.camera.updateProjectionMatrix();
          views.renderer.render(rig.scene,rig.camera);
          counts.push({portId:port.id,surfaceBuffers:[...buffers.values()].filter(value=>value.portId===port.id&&value.surface).length});
        }
        const before=[...buffers.keys()].filter(buffer=>gl.isBuffer(buffer)).length;
        views.dispose();
        const after=[...buffers.keys()].filter(buffer=>gl.isBuffer(buffer)).length;
        const survivingSurfaceBuffers=[...buffers].filter(([buffer,value])=>value.surface&&gl.isBuffer(buffer)).length;
        const result={before,after,survivingSurfaceBuffers,counts,errors,contextLost:gl.isContextLost()};
        views.renderer.forceContextLoss();return result;
      });
      assert.deepEqual(record.resourceDisposal.errors,[]);
      assert.equal(record.resourceDisposal.contextLost,false);
      assert.ok(record.resourceDisposal.before>0);
      if(id==='batched'){
        assert.equal(record.resourceDisposal.after,0);assert.equal(record.resourceDisposal.survivingSurfaceBuffers,0);
        assert.ok(record.resourceDisposal.counts.every(value=>value.surfaceBuffers===4));
        record.modifiedPlaneGuard=await page.evaluate(async()=>{
          const[THREE,{batchDetails}]=await Promise.all([import('three'),import('./world.mjs')]);
          const group=new THREE.Group(),material=new THREE.MeshStandardMaterial();
          const a=new THREE.Mesh(new THREE.PlaneGeometry(1,1),material),b=new THREE.Mesh(new THREE.PlaneGeometry(1,1),material);
          b.geometry.attributes.position.setY(0,.123);group.add(a,b);
          let error=null;
          try{batchDetails(group,{geometryTypes:['PlaneGeometry']});}catch(caught){error=caught.message;}
          a.geometry.dispose();b.geometry.dispose();material.dispose();
          return{error,children:group.children.length};
        });
        assert.match(record.modifiedPlaneGuard.error,/Modified surface geometry/);
        assert.equal(record.modifiedPlaneGuard.children,2);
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
  for(const capture of report.variants[0].captures.filter(item=>!item.kind)){
    const historical=prior.variants.find(item=>item.id==='batched').captures.find(item=>item.file===capture.file);
    const batched=report.variants[1].captures.find(item=>item.file===capture.file);
    report.comparisons.push({file:capture.file,priorSha256:historical.sha256,controlSha256:capture.sha256,batchedSha256:batched.sha256,
      controlMatchesPrior:historical.sha256===capture.sha256,batchedMatchesControl:batched.sha256===capture.sha256});
  }
  for(const check of report.variants[0].geometry)
    assert.deepEqual(check.namedGeometry,report.variants[1].geometry.find(item=>item.id===check.id).namedGeometry);
  assert.deepEqual(report.errors,[]);
  report.status=report.comparisons.every(item=>item.controlMatchesPrior&&item.batchedMatchesControl)?'CAPTURED_EXACT':'CAPTURED_WITH_DIFFERENCES';
}catch(error){report.status='FAIL';report.failure=error.stack;throw error;}
finally{await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2),{flag:'wx'});await browser.close();await new Promise(resolve=>server.close(resolve));}
console.log(JSON.stringify({status:report.status,output,comparisons:report.comparisons,
  geometry:report.variants.map(variant=>({id:variant.id,surfaceMeshes:variant.geometry[0].surfaceMeshes,surfaceInstances:variant.geometry[0].surfaceInstances,resourceDisposal:variant.resourceDisposal})),errors:report.errors}));
