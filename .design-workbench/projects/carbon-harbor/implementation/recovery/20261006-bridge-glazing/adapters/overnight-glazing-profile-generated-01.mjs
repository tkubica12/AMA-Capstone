import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const output=path.join(scratch,'overnight-glazing-profile-01');await mkdir(output,{recursive:false});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const artifacts={
  baseline:{root:path.join(scratch,'overnight-09-hull-normals'),files:JSON.parse(await readFile(path.join(scratch,'overnight-09-captures','artifact-files.json')))},
  candidate:{root:path.join(scratch,'overnight-10-bridge-glazing-03'),files:JSON.parse(await readFile(path.join(scratch,'overnight-10-package-03','artifact-files.json')))},
};
async function verify(){for(const artifact of Object.values(artifacts))for(const file of artifact.files)assert.equal(hash(await readFile(path.join(artifact.root,file.path))),file.sha256);}
await verify();
const require=createRequire(path.join(root,'tools','ui-framework-tools','package.json'));
const {chromium}=require('@playwright/test');
const {startServer}=await import(pathToFileURL(path.join(root,'tools','ui-framework-tools','scripts','server.mjs')));
const browser=await chromium.launch({channel:'msedge',headless:true});
const report={scope:'NativeDPR2 ABBA of complete source09 and43-file framed-glazing candidate10. No screenshot/video/critic/image processing owned by this session during observation. Per-frame render counting occurs AFTER timing only. Shared-host/order variance; no acceptance or comfort claim.',
  startedAt:new Date().toISOString(),browserVersion:browser.version(),artifacts,trials:[],errors:[]};
const summary=values=>{
  assert.ok(values.length>0);
  const sorted=[...values].sort((a,b)=>a-b);
  return{samples:sorted.length,p50:sorted[Math.floor(sorted.length*.5)],p95:sorted[Math.floor(sorted.length*.95)],max:sorted.at(-1)};
};
try{
  for(const variant of ['baseline','candidate','candidate','baseline']){
    const server=await startServer({root:artifacts[variant].root,port:0});
    const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:2});
    try{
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
  await verify();assert.deepEqual(report.errors,[]);report.status='MEASURED';
}catch(error){report.status='FAIL';report.failure=error.stack;throw error;}
finally{
  await browser.close();report.completedAt=new Date().toISOString();
  await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2),{flag:'wx'});
  await writeFile(path.join(output,'profile-adapter.mjs'),await readFile(fileURLToPath(import.meta.url)),{flag:'wx'});
}
console.log(JSON.stringify({status:report.status,trials:report.trials.map(({variant,scenario,browser,miniature,activeModels,readyMilliseconds})=>({variant,scenario,browser,miniature,activeModels,readyMilliseconds}))}));
