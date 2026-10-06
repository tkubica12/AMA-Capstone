import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch,'overnight-07-receiving-hold'), output = path.join(scratch,'overnight-rocky-poc-01');
await mkdir(output,{recursive:false});
const require = createRequire(path.join(root,'tools','ui-framework-tools','package.json'));
const {chromium} = require('@playwright/test');
const {startServer} = await import(pathToFileURL(path.join(root,'tools','ui-framework-tools','scripts','server.mjs')));
const hash = bytes=>createHash('sha256').update(bytes).digest('hex');
const original = await readFile(path.join(artifact,'terminal-ground.mjs'),'utf8');
const replace = (source,before,after)=>{
  const newline = source.includes('\r\n')?'\r\n':'\n', expected=before.replaceAll('\n',newline);
  assert.equal(source.split(expected).length,2,`Expected unique replacement: ${before}`);
  return source.replace(expected,after.replaceAll('\n',newline));
};
const variant = rich=>{
  let source=replace(original, '  const geometry = new THREE.PlaneGeometry(40, 30, 120, 90); geometry.rotateX(-Math.PI / 2);',
    '  const geometry = new THREE.PlaneGeometry(40, 30, dry ? 240 : 120, dry ? 180 : 90); geometry.rotateX(-Math.PI / 2);');
  source=replace(source,'    const elevation = .11 + inland * (.24 + ridge * 1.5);', `    const warp = noise(x * .13 + 8.1, z * .13 - 3.7);
    const folded = Math.pow(1 - Math.abs(2 * noise(x * .26 + warp * 1.2, z * .22) - 1), 3);
    const ribs = Math.pow(1 - Math.abs(2 * noise(x * 1.1 + warp * 2.5, z * .65 + 11.7) - 1), 2);
    const broken = noise(x * 3.1 + 5.8, z * 2.7);
    const elevation = .11 + inland * (dry ? .10 + folded * 1.8 + folded * ribs * .48 + broken * .075 : .24 + ridge * 1.5);`);
  if (rich) {
    source=replace(source,'  ground.vertexColors = true;', `  ground.vertexColors = true;
  if (dry) {
    ground.color.set('#ffffff');
    const compile = ground.onBeforeCompile;
    ground.onBeforeCompile = shader => {
      compile(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', \`#include <normal_fragment_maps>
        vec2 grainUv = surfacePosition.xz * 18.;
        float grainFade = 1. - smoothstep(.25, 1., length(fwidth(grainUv)));
        vec2 stoneGradient = surfaceGradient(grainUv);
        normal = normalize(normal + mat3(viewMatrix) * vec3(-stoneGradient.x, 0., -stoneGradient.y) * .14 * grainFade);\`);
    };
    ground.customProgramCacheKey = () => 'terminal-rock-strata-v1';
  }`);
    source=replace(source, "  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geometry.computeVertexNormals();", `  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geometry.computeVertexNormals();
  if (dry) {
    const sand = new THREE.Color('#a28a68'), limestone = new THREE.Color('#827c6d'), sediment = new THREE.Color('#af9878');
    const normal = geometry.attributes.normal, color = geometry.attributes.color;
    for (let index = 0; index < positions.count; index++) {
      const x = positions.getX(index), y = positions.getY(index), z = positions.getZ(index);
      const slope = THREE.MathUtils.smoothstep(1 - normal.getY(index), .06, .42);
      const strata = .5 + .5 * Math.sin(y * 36 + noise(x * 1.7, z * 1.7) * 2.2);
      const pigment = limestone.clone().lerp(sediment, strata * .4).lerp(sand, 1 - slope);
      pigment.multiplyScalar(.87 + .22 * noise(x * 2.6, z * 2.6));
      color.setXYZ(index, pigment.r, pigment.g, pigment.b);
    }
  }`);
  }
  return source;
};
const variants=[{id:'control',source:original},{id:'rock-geometry',source:variant(false)},{id:'rock-surface',source:variant(true)}];
const files=JSON.parse(await readFile(path.join(scratch,'overnight-07-captures','artifact-files.json')));
for(const file of files) assert.equal(hash(await readFile(path.join(artifact,file.path))),file.sha256);
const report={status:'RUNNING',artifact,files,createdAt:new Date().toISOString(),
  scope:'Representative dry-port hinterland only. Compare smooth baseline, folded/ribbed real terrain, then slope/strata pigment and filtered fine normal detail. Same source07 vessel, apron, shoreline support, UI, camera and lighting; not surveyed geography or adopted software.',
  launch:{channel:'msedge',headless:true},variants:[],errors:[]};
const server=await startServer({root:artifact,port:0}),browser=await chromium.launch(report.launch);
report.browserVersion=browser.version();
try {
  for(const variant of variants) {
    const folder=path.join(output,variant.id);await mkdir(folder);
    const record={id:variant.id,sources:[{file:'terminal-ground.mjs',sha256:hash(variant.source)}],captures:[]};report.variants.push(record);
    await writeFile(path.join(folder,'terminal-ground.mjs'),variant.source,{flag:'wx'});
    const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:2});
    try {
      await context.route('**/terminal-ground.mjs',route=>route.fulfill({contentType:'text/javascript',body:variant.source}));
      const page=await context.newPage();
      page.on('pageerror',error=>report.errors.push(`${variant.id}: ${error.message}`));
      page.on('console',message=>{if(message.type()==='error')report.errors.push(`${variant.id}: ${message.text()}`);});
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(()=>window.cityFramework?.ready,null,{timeout:60000});
      record.geometry=await page.evaluate(async()=>{
        const [{terminalGround},THREE]=await Promise.all([import('./terminal-ground.mjs'),import('three')]);
        return ['port-ain-sokhna','port-sines','port-odesa','port-barcelona','port-tangier'].map(id=>{
          const group=terminalGround(id),land=group.getObjectByName('terminal-inland'),pos=land.geometry.attributes.position;
          const elevations=Array.from({length:pos.count},(_,i)=>pos.getY(i));
          let flatError=0;for(let i=0;i<pos.count;i++) if(pos.getZ(i)>=-4.3)flatError=Math.max(flatError,Math.abs(pos.getY(i)-.11));
          const result={id,vertices:pos.count,flatError,min:Math.min(...elevations),max:Math.max(...elevations),
            finitePositions:pos.array.every(Number.isFinite),finiteNormals:land.geometry.attributes.normal.array.every(Number.isFinite),
            finiteColors:Array.from(land.geometry.attributes.color.array).every(value=>Number.isFinite(value)&&value>=0),
            illustrative:group.userData.illustrative===true};
          const geometries=new Set(),materials=new Set();group.traverse(object=>{if(object.geometry)geometries.add(object.geometry);if(object.material)materials.add(object.material);});
          geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());return result;
        });
      });
      for(const check of record.geometry) {
        assert.ok(check.flatError<1e-7);assert.ok(check.min>=.1&&check.max<3);
        assert.ok(check.finitePositions&&check.finiteNormals&&check.finiteColors&&check.illustrative);
      }
      for(const [scenarioId,selectedId,name,selector] of [
        ['world-reverse-installation','installation-demo-sokhna','installation','#workspace canvas[data-model-kind=port]'],
        ['presentation-evidence-journey','shipment-026','story','#story-spatial-context canvas'],
        ['shipment-tracking-declaration','shipment-026','vessel','#inspector canvas[data-model-kind=vessel]'],
      ]) for(const [index,time] of [0,12,0].entries()) {
        await page.evaluate(frame=>window.cityFramework.capture(frame),{scenarioId,selectedId,time});await page.waitForTimeout(250);
        const state=await page.evaluate(()=>window.cityFramework.getState());assert.equal(state.selectedId,selectedId);assert.deepEqual(state.miniatures.errors,[]);
        const bytes=Buffer.from((await page.locator(selector).evaluate(canvas=>canvas.toDataURL())).split(',')[1],'base64');
        const file=`${name}-${time}-${index}-native.png`;await writeFile(path.join(folder,file),bytes,{flag:'wx'});
        const capture={file,sha256:hash(bytes),scenarioId,selectedId,time,viewport:[1920,1080],dpr:2,renderer:state.renderer,
          miniatureTime:state.miniatures.time,primaryCamera:state.camera,miniatureCameras:state.miniatures.cameras,capturedAt:new Date().toISOString()};
        record.captures.push(capture);
        if(index===2)assert.equal(capture.sha256,record.captures.find(item=>item.scenarioId===scenarioId&&item.time===0).sha256);
        if(index===0) {
          const full=`${name}-full.png`,bytes=await page.screenshot({path:path.join(folder,full)});
          record.captures.push({...capture,file:full,sha256:hash(bytes),kind:'full-page'});
        }
      }
      await page.evaluate(()=>window.cityFramework.dispose());
    }finally{await context.close();}
  }
  assert.deepEqual(report.errors,[]);report.status='CAPTURED';
}catch(error){report.status='FAIL';report.failure=error.stack;throw error;}
finally{
  await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2),{flag:'wx'});
  await browser.close();await new Promise(resolve=>server.close(resolve));
}
console.log(JSON.stringify({status:report.status,output,errors:report.errors}));
