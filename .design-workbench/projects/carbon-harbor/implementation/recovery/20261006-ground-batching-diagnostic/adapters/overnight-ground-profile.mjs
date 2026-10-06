import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const output=path.join(scratch,'overnight-ground-profile-02');await mkdir(output,{recursive:false});
const captured=path.join(scratch,'overnight-ground-batch-poc-01'),candidate=path.join(captured,'batched');
const binding=JSON.parse(await readFile(path.join(captured,'report.json')));
assert.equal(binding.status,'CAPTURED_WITH_DIFFERENCES');
const sources=binding.variants.find(variant=>variant.id==='batched').sources;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),overrides={baseline:{},control:{},candidate:{}};
for(const file of binding.files)assert.equal(hash(await readFile(path.join(binding.artifact,file.path))),file.sha256);
for(const[id,sourceId]of [['control','control'],['candidate','batched']])for(const file of binding.variants.find(variant=>variant.id===sourceId).sources){
  const bytes=await readFile(path.join(captured,sourceId,file.file));assert.equal(hash(bytes),file.sha256);overrides[id][file.file]=bytes;
}
const require=createRequire(path.join(root,'tools','ui-framework-tools','package.json'));
const {chromium}=require('@playwright/test');
const {startServer}=await import(pathToFileURL(path.join(root,'tools','ui-framework-tools','scripts','server.mjs')));
const browser=await chromium.launch({channel:'msedge',headless:true});
const effective=new Map(binding.files.map(file=>[file.path,file.sha256]));
for(const file of sources)effective.set(file.file,file.sha256);
const controlSources=binding.variants.find(variant=>variant.id==='control').sources,controlFiles=new Map(binding.files.map(file=>[file.path,file.sha256]));
for(const file of controlSources)controlFiles.set(file.file,file.sha256);
const report={scope:'Second balanced source07 baseline, unmodified coastal control and flat-ground-batched coastal candidate at nativeDPR2 (ABC-CBA), with no concurrent critic or image processing owned by this session. First profile ran alongside image-only critic reads; retain that possible host-load confound rather than replacing it. No screenshot/recording or timer instrumentation during observations. One render-frame call-count observer installed and removed AFTER each timing window; not used to claim pure CPU cost. Candidate has quantified image differences, not assumed equivalent. Shared-host observations, no acceptance/comfort claim.',
  startedAt:new Date().toISOString(),browserVersion:browser.version(),artifacts:{
    baseline:{root:binding.artifact,files:binding.files},
    control:{root:binding.artifact,overrideRoot:path.join(captured,'control'),overrides:controlSources,files:[...controlFiles].map(([path,sha256])=>({path,sha256}))},
    candidate:{root:binding.artifact,overrideRoot:candidate,overrides:sources,files:[...effective].map(([path,sha256])=>({path,sha256}))},
  },trials:[],errors:[]};
const summary=values=>{
  assert.ok(values.length>0);
  const sorted=[...values].sort((a,b)=>a-b);
  return{samples:sorted.length,p50:sorted[Math.floor(sorted.length*.5)],p95:sorted[Math.floor(sorted.length*.95)],max:sorted.at(-1)};
};
try{
  for(const variant of ['baseline','control','candidate','candidate','control','baseline']){
    const server=await startServer({root:binding.artifact,port:0});
    const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:2});
    try{
      for(const[file,bytes]of Object.entries(overrides[variant]))
        await context.route(`**/${file}`,route=>route.fulfill({contentType:'text/javascript',body:bytes}));
      const page=await context.newPage();
      page.on('pageerror',error=>report.errors.push(error.message));
      page.on('console',message=>{if(message.type()==='error')report.errors.push(message.text());});
      const startup=performance.now();
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(()=>window.cityFramework?.ready,null,{timeout:60000});
      const readyMilliseconds=performance.now()-startup;
      for(const scenario of ['world-reverse-installation','route-simulation-keyframes','presentation-evidence-journey']){
        await page.locator('#view-select').selectOption(scenario);
        if(scenario==='route-simulation-keyframes')await page.locator('#context [data-action=simulation]').click();
        if(scenario==='presentation-evidence-journey')await page.locator('#context [data-action=pause]').click();
        await page.waitForTimeout(1800);
        const before=await page.evaluate(()=>window.cityFramework.getState());
        assert.equal(before.miniatures.paused,false);assert.equal(before.miniatures.reduced,false);
        const observations=await page.evaluate(()=>new Promise(resolve=>{
          const frames=[],start=performance.now();
          const tick=time=>{frames.push(time);if(time-start<5000)requestAnimationFrame(tick);else resolve(frames);};
          requestAnimationFrame(tick);
        }));
        const after=await page.evaluate(()=>window.cityFramework.getState());
        assert.ok(after.miniatures.renders>before.miniatures.renders);
        assert.ok(after.miniatures.time>before.miniatures.time);assert.deepEqual(after.miniatures.errors,[]);
        const movingFrames=after.miniatures.frames.filter(frame=>frame.at>=observations[0]);
        const atlasRenders=after.worldMetrics.renders.filter(frame=>frame.at>=observations[0]);
        if(scenario==='route-simulation-keyframes')assert.ok(atlasRenders.length>20);
        if(scenario==='presentation-evidence-journey')assert.equal(atlasRenders.length,0);
        const drawCountsAfterObservation=await page.evaluate(async()=>{
          const[{MiniatureViews},THREE]=await Promise.all([import('./miniatures.mjs'),import('three')]);
          return new Promise((resolve,reject)=>{
            const originalFrame=MiniatureViews.prototype.render;
            const timer=setTimeout(()=>{MiniatureViews.prototype.render=originalFrame;reject(new Error('No moving frame for draw-count observation'));},5000);
            MiniatureViews.prototype.render=function(now){
              if(!this.renderer)return originalFrame.call(this,now);
              const renderer=this.renderer,originalRender=renderer.render,calls=[];
              renderer.render=(scene,camera)=>{
                const result=originalRender.call(renderer,scene,camera),target=renderer.getRenderTarget();
                calls.push({model:[...this.scenes].find(([,rig])=>rig.scene===scene)?.[0],stage:target?'reflection':'main',
                  calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
                  viewport:renderer.getViewport(new THREE.Vector4()).toArray(),target:target?[target.width,target.height]:null});
                return result;
              };
              try{return originalFrame.call(this,now);}
              finally{
                renderer.render=originalRender;
                if(calls.length){clearTimeout(timer);MiniatureViews.prototype.render=originalFrame;resolve({at:now,calls});}
              }
            };
          });
        });
        report.trials.push({variant,scenario,dpr:2,readyMilliseconds,browserFrameTimes:observations,miniatureFrames:movingFrames,
          drawCountsAfterObservation,
          atlasRenders,reflectionRenders:after.miniatures.reflectionRenders-before.miniatures.reflectionRenders,
          browser:summary(observations.slice(1).map((value,index)=>value-observations[index])),
          miniature:summary(movingFrames.slice(1).map((value,index)=>value.at-movingFrames[index].at)),
          activeModels:after.miniatures.visible,renderer:after.renderer});
      }
      await page.evaluate(()=>window.cityFramework.dispose());
    }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
  }
  assert.deepEqual(report.errors,[]);report.status='MEASURED';
}catch(error){report.status='FAIL';report.failure=error.stack;throw error;}
finally{
  await browser.close();report.completedAt=new Date().toISOString();
  await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2),{flag:'wx'});
  await writeFile(path.join(output,'profile-adapter.mjs'),await readFile(fileURLToPath(import.meta.url)),{flag:'wx'});
}
console.log(JSON.stringify({status:report.status,trials:report.trials.map(({variant,scenario,browser,miniature,activeModels,readyMilliseconds})=>({variant,scenario,browser,miniature,activeModels,readyMilliseconds}))}));
