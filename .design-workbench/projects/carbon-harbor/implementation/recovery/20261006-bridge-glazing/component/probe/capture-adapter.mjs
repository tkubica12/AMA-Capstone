import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const artifact=path.join(scratch,'overnight-09-hull-normals'),output=path.join(scratch,'overnight-bridge-glazing-01');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const files=JSON.parse(await readFile(path.join(scratch,'overnight-09-captures','artifact-files.json')));
for(const file of files)assert.equal(hash(await readFile(path.join(artifact,file.path))),file.sha256);
const original=await readFile(path.join(artifact,'world.mjs'),'utf8');

const front="    box(group, [.04, .058, .008], [x, .65, -.426], glass);";
const sides="    for (let window = 0; window < 4; window++) box(group, [.009, .058, .04], [side * .249, .65, -.685 + window * .068], glass);";
const roof="  box(group, [.51, .025, .33], [0, .712, -.58], cabin);";
for(const anchor of [front,sides,roof])assert.equal(original.split(anchor).length,2);
const flush=original.replace(front,front.replace('-.426','-.4505')).replace(sides,sides.replace('side * .249','side * .24'));
const framed=original.replace('export function vessel(',"\nfunction vesselBridgeWindows(group, { cabin, glass, dark }, detail) {\n  const shapes = [[.048, .066, .04, .058, .005], [.04, .058, .035, .052, .002]];\n  const geometries = shapes.map(([width, height, insideWidth, insideHeight, depth]) => {\n    const shape = new THREE.Shape();\n    shape.moveTo(-width / 2, -height / 2); shape.lineTo(width / 2, -height / 2);\n    shape.lineTo(width / 2, height / 2); shape.lineTo(-width / 2, height / 2); shape.closePath();\n    const aperture = new THREE.Path();\n    aperture.moveTo(-insideWidth / 2, -insideHeight / 2); aperture.lineTo(-insideWidth / 2, insideHeight / 2);\n    aperture.lineTo(insideWidth / 2, insideHeight / 2); aperture.lineTo(insideWidth / 2, -insideHeight / 2); aperture.closePath();\n    shape.holes.push(aperture);\n    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });\n  });\n  geometries.push(new THREE.PlaneGeometry(.035, .052));\n  const poses = [-.18, -.12, -.06, 0, .06, .12, .18].map(x => ({ position: [x, .65, -.4545], rotation: 0 }));\n  if (detail) for (const side of [-1, 1]) for (const z of [-.677, -.619, -.561, -.503])\n    poses.push({ position: [side * .2355, .65, z], rotation: side * Math.PI / 2 });\n  const assembly = new THREE.Group(); assembly.name = 'navigation-glazing'; group.add(assembly);\n  [cabin, dark, glass].forEach((material, layer) => {\n    const mesh = new THREE.InstancedMesh(geometries[layer], material, poses.length);\n    mesh.name = ['bridge-window-frame', 'bridge-window-gasket', 'bridge-window-glass'][layer];\n    mesh.castShadow = true; mesh.receiveShadow = true;\n    poses.forEach((pose, index) => {\n      const transform = new THREE.Object3D();\n      transform.position.fromArray(pose.position); transform.rotation.y = pose.rotation;\n      if (layer === 2) transform.translateZ(.001);\n      transform.updateMatrix(); mesh.setMatrixAt(index, transform.matrix);\n    });\n    mesh.computeBoundingBox(); mesh.computeBoundingSphere(); assembly.add(mesh);\n  });\n}\n"+'\nexport function vessel(')
  .replace(front,'').replace(sides,'').replace(roof,roof+'\n  vesselBridgeWindows(group, { cabin, glass, dark }, detail);');
const variants=[['control',original],['flush-placement',flush],['recessed-frames',framed]];
const cases=[
  {id:'installation',scenarioId:'world-reverse-installation',selectedId:'installation-demo-sokhna',selector:'#workspace canvas[data-model-kind=port]'},
  {id:'story',scenarioId:'presentation-evidence-journey',selectedId:'shipment-026',selector:'#story-spatial-context canvas'},
  {id:'vessel',scenarioId:'shipment-tracking-declaration',selectedId:'shipment-026',selector:'#inspector canvas[data-model-kind=vessel]'},
];
await mkdir(output,{recursive:false});
await writeFile(path.join(output,'capture-adapter.mjs'),await readFile(fileURLToPath(import.meta.url)),{flag:'wx'});
const report={status:'RUNNING',createdAt:new Date().toISOString(),artifact,files,variants:[],errors:[],
  scope:'Source09 navigation glazing comparison: original applied panes, placement-only attachment, and opaque inset panes with actual extruded aperture frames/gaskets. The cabin body/roof/hull and all material/light/camera settings remain original. No transparent-interior or full integration claim.',
  launch:{channel:'msedge',headless:true},viewport:{width:1920,height:1080},dpr:2,
  instrumentation:'The capture adapter wraps MiniatureViews.render only to retain this, then invokes the unchanged original method. Common control explicitly compares raw Story pixels before and after this instrumentation. Ray samples are made only after frozen captures, not during performance measurement.'};
const {chromium}=createRequire(path.join(root,'tools','ui-framework-tools','package.json'))('@playwright/test');
const {startServer}=await import(pathToFileURL(path.join(root,'tools','ui-framework-tools','scripts','server.mjs')));
let server,browser;
try{
  server=await startServer({root:artifact,port:0});browser=await chromium.launch(report.launch);report.browserVersion=browser.version();
  for(const[id,source]of variants){
    const folder=path.join(output,id);await mkdir(folder);
    await writeFile(path.join(folder,'world.mjs'),source,{flag:'wx'});
    const effective=files.map(file=>file.path==='world.mjs'?{...file,sha256:hash(source)}:file);
    await writeFile(path.join(folder,'effective-artifact-files.json'),JSON.stringify(effective,null,2)+'\n',{flag:'wx'});
    const record={id,worldSha256:hash(source),captures:[],roofSamples:[]};report.variants.push(record);
    const context=await browser.newContext({viewport:report.viewport,deviceScaleFactor:2});
    try{
      await context.route('**/world.mjs',route=>route.fulfill({contentType:'text/javascript',body:source}));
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
              const modelGeometry=[],objects=[];
              rig.model.traverse(object=>{if(object.isMesh)objects.push(object);});
              const digest=async attribute=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
                new Uint8Array(attribute.array.buffer,attribute.array.byteOffset,attribute.array.byteLength))),byte=>byte.toString(16).padStart(2,'0')).join('');
              for(const object of objects){
                const attributes={};
                for(const[name,attribute]of Object.entries(object.geometry.attributes))
                  attributes[name]={sha256:await digest(attribute),itemSize:attribute.itemSize,type:attribute.array.constructor.name,count:attribute.count};
                const materials=Array.isArray(object.material)?object.material:[object.material];
                modelGeometry.push({bridgeWindow:object.name.startsWith('bridge-window-')||materials.some(material=>material.color?.getHexString()==='8ab4bd'),name:object.name,type:object.geometry.type,attributes,
                  index:object.geometry.index?await digest(object.geometry.index):null,
                  instanceMatrix:object.isInstancedMesh?await digest(object.instanceMatrix):null,
                  matrix:object.matrixWorld.toArray(),groups:object.geometry.groups,
                  castShadow:object.castShadow,receiveShadow:object.receiveShadow,
                  materials:materials.map(material=>({color:material.color?.getHexString(),roughness:material.roughness,metalness:material.metalness,opacity:material.opacity}))});
              }
              return{modelGeometry,meshes,width:canvas.width,height:canvas.height,roofMatrix:roof.matrixWorld.toArray(),
                roofReceiveShadow:roof.receiveShadow,roofMaterial:roof.material.type,
                shadow:{bias:rig.sun.shadow.bias,normalBias:rig.sun.shadow.normalBias,mapSize:rig.sun.shadow.mapSize.toArray()},
                samples};
            },item.selector);
            record.roofSamples.push({scene:item.id,...samples});
          }
        }
        assert.equal(hashes[0],hashes[2],`${id}/${item.id}: frozen repeat failed`);
        assert.notEqual(hashes[0],hashes[1],`${id}/${item.id}: camera time did not alter pixels`);
      }

      record.geometryChecks=await page.evaluate(async variantId=>{
        const THREE=await import('three'),{vessel}=await import('./world.mjs');
        const checks=[];
        for(const detail of [false,true])for(const loading of [false,true]){
          const model=vessel('#244452',{detail,loading}),group=model.children[0];
          const panes=[];
          model.traverse(object=>{
            if(!object.isMesh)return;
            if(object.name==='bridge-window-glass'||object.material.color?.getHexString()==='8ab4bd')panes.push(object);
          });
          let paneCount=0;const offsets=[];
          for(const pane of panes){
            pane.geometry.computeBoundingBox();
            const matrix=new THREE.Matrix4();
            for(let i=0;i<pane.count;i++){
              pane.getMatrixAt(i,matrix);const center=new THREE.Vector3().setFromMatrixPosition(matrix);
              const box=pane.geometry.boundingBox.clone().applyMatrix4(matrix);paneCount++;
              const front=Math.abs(center.x)<.21;
              const offset=front?box.min.z+.455:Math.abs(center.x)-(box.max.x-box.min.x)/2-.235;
              offsets.push(offset);
              if(variantId==='control'&&Math.abs(offset-(front?.025:.0095))>1e-6)throw new Error('Original stand-off diagnosis differs');
              if(variantId==='flush-placement'&&Math.abs(offset-.0005)>1e-6)throw new Error('Pane not attached');
              if(variantId==='recessed-frames'){
                if(Math.abs(offset-.0015)>1e-6)throw new Error('Inset pane depth differs');
                const frame=group.getObjectByName('bridge-window-frame'),gasket=group.getObjectByName('bridge-window-gasket');
                if(!frame||!gasket||frame.count!==pane.count||gasket.count!==pane.count)throw new Error('Frame/pane instance mismatch');
                frame.getMatrixAt(i,matrix);
                const inverse=matrix.clone().invert();
                const local=center.clone().applyMatrix4(inverse);
                if(Math.abs(local.x)>1e-6||Math.abs(local.y)>1e-6||Math.abs(local.z-.001)>1e-6)throw new Error('Pane not inside aperture');
                const ray=new THREE.Raycaster(new THREE.Vector3(0,0,.02),new THREE.Vector3(0,0,-1),0,.04);
                for(const rim of [frame,gasket]){
                  const mesh=new THREE.Mesh(rim.geometry,rim.material);mesh.updateMatrixWorld();
                  if(ray.intersectObject(mesh).length)throw new Error('Window center aperture obstructed');
                }
                if(front){
                  if(box.min.x<-.213-1e-6||box.max.x>.213+1e-6)throw new Error('Front pane beyond cabin flat face');
                }else if(box.min.z<-.703-1e-6||box.max.z>-.477+1e-6)throw new Error('Side pane beyond cabin flat face');
              }
            }
          }
          if(paneCount!==(detail?15:7))throw new Error('Missing navigation panes');
          checks.push({detail,loading,paneCount,minWallOffset:Math.min(...offsets),maxWallOffset:Math.max(...offsets)});
          const geometries=new Set(),materials=new Set();
          model.traverse(object=>{if(object.isInstancedMesh)object.dispose();if(object.geometry)geometries.add(object.geometry);if(object.material)materials.add(object.material);});
          geometries.forEach(geometry=>geometry.dispose());materials.forEach(material=>material.dispose());
        }
        return checks;
      },id);
      await page.evaluate(()=>window.cityFramework.dispose());
    }finally{await context.close();}
  }
  for(const item of cases){
    const baseline=report.variants[0].roofSamples.find(sample=>sample.scene===item.id);
    for(const variant of report.variants.slice(1)){
      const actual=variant.roofSamples.find(sample=>sample.scene===item.id);
      assert.deepEqual(actual.roofMatrix,baseline.roofMatrix);assert.equal(actual.meshes-baseline.meshes,variant.id==='recessed-frames'?1:0);
      assert.deepEqual(actual.samples,baseline.samples,'Actual roof projection or geometric shadow rays changed');

      const unchanged=items=>items.filter(item=>!item.bridgeWindow).map(item=>JSON.stringify(item)).sort();
      assert.deepEqual(unchanged(actual.modelGeometry),unchanged(baseline.modelGeometry),'Geometry/material outside bridge-window assembly changed');
      assert.deepEqual(actual.shadow,baseline.shadow);
      const a=actual.modelGeometry.filter(item=>item.bridgeWindow),b=baseline.modelGeometry.filter(item=>item.bridgeWindow);
      assert.equal(b.length,2);assert.equal(a.length,variant.id==='recessed-frames'?3:2);
      if(variant.id==='flush-placement')for(let i=0;i<a.length;i++){
        const {instanceMatrix:am,...ap}=a[i],{instanceMatrix:bm,...bp}=b[i];
        assert.deepEqual(ap,bp,'Placement-only candidate changed geometry/material');assert.notEqual(am,bm);
      }
      actual.outsideGlazingExact=true;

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
