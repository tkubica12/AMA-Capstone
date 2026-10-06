import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url)),captureRoot=path.join(scratch,'overnight-coastal-batch-poc-02');
const source=JSON.parse(await readFile(path.join(captureRoot,'report.json')));
const differences=JSON.parse(await readFile(path.join(scratch,'overnight-coastal-batch-diff-02','report.json')));
const output=path.join(scratch,'overnight-coastal-batch-hit-02');await mkdir(output,{recursive:false});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const require=createRequire(path.join(root,'tools','ui-framework-tools','package.json'));
const {chromium}=require('@playwright/test');
const {startServer}=await import(pathToFileURL(path.join(root,'tools','ui-framework-tools','scripts','server.mjs')));
const server=await startServer({root:source.artifact,port:0}),browser=await chromium.launch({channel:'msedge',headless:true});
const report={scope:'Geometric attribution of changed-pixel locations, not proof of shader/rasterizer internals',hits:[]};
try{
  const context=await browser.newContext();
  for(const file of source.variants[0].sources){
    const bytes=await readFile(path.join(captureRoot,'control',file.file));assert.equal(hash(bytes),file.sha256);
    await context.route(`**/${file.file}`,route=>route.fulfill({contentType:'text/javascript',body:bytes}));
  }
  const page=await context.newPage();await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.waitForFunction(()=>window.cityFramework?.ready,null,{timeout:60000});await page.evaluate(()=>window.cityFramework.dispose());
  for(const difference of differences.records.filter(record=>record.pixels&&!record.file.includes('-0-2-'))){
    const capture=source.variants[0].captures.find(capture=>capture.file===difference.file);
    const camera=capture.miniatureCameras.find(camera=>camera.kind==='port'&&camera.id==='port-ain-sokhna');
    assert.ok(camera);
    report.hits.push({file:difference.file,results:await page.evaluate(async({camera,record})=>{
      const[THREE,{terminalGround}]=await Promise.all([import('three'),import('./terminal-ground.mjs')]);
      const ground=terminalGround('port-ain-sokhna');ground.updateMatrixWorld(true);
      const view=new THREE.PerspectiveCamera(camera.fov,camera.aspect,.05,500);
      view.position.fromArray(camera.position);view.lookAt(new THREE.Vector3(...camera.target));view.zoom=camera.zoom;
      if(camera.view){const v=camera.view;view.setViewOffset(v.fullWidth,v.fullHeight,v.offsetX,v.offsetY,v.width,v.height);}
      else view.updateProjectionMatrix();
      view.updateMatrixWorld(true);
      const describe=hit=>({name:hit.object.name,geometry:hit.object.geometry.type,parameters:hit.object.geometry.parameters,
        position:hit.object.position.toArray(),point:hit.point.toArray(),color:hit.object.material.color.getHexString()});
      const hits=[];
      for(const pixel of record.pixels)for(const offset of [[.5,.5],[.25,.25],[.75,.75]]){
        const ray=new THREE.Raycaster();
        ray.setFromCamera(new THREE.Vector2(2*(pixel.x+offset[0])/record.size[0]-1,1-2*(pixel.y+offset[1])/record.size[1]),view);
        const hit=ray.intersectObject(ground,true)[0];
        hits.push({x:pixel.x,y:pixel.y,offset,hit:hit?describe(hit):null});
      }
      const geometries=new Set(),materials=new Set();
      ground.traverse(object=>{if(object.geometry)geometries.add(object.geometry);if(object.material)materials.add(object.material);});
      geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());return hits;
    },{camera,record:difference})});
  }
  await context.close();report.status='TRACED';
}finally{
  await browser.close();await new Promise(resolve=>server.close(resolve));
  await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2),{flag:'wx'});
  await writeFile(path.join(output,'probe-adapter.mjs'),await readFile(fileURLToPath(import.meta.url)),{flag:'wx'});
}
console.log(JSON.stringify(report));
