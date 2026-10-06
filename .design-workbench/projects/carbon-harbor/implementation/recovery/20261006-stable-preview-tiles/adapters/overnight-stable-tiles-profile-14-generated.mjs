import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const output=path.join(scratch,'overnight-stable-tiles-profile-14');await mkdir(output,{recursive:false});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const artifacts={"baseline":{"root":"C:\\Users\\tokubica\\.copilot\\session-state\\8732db78-731a-4321-94fd-3dee64537b69\\files\\overnight-10-bridge-glazing-03","files":[{"path":"app.mjs","sha256":"211b18ccb22e597f1925a71ce674470a9083284a33b48073de8369635a9abc09"},{"path":"berth-detail.mjs","sha256":"9765bcf1072264e50d65b3b1eb4c095e7d23f4951a7c21ef84108dba9eb692dc"},{"path":"build.json","sha256":"85a788158e98b1ca76c4934c464f36a57d815b1b2d641f2a7197d375cb31b713"},{"path":"coastal-district.mjs","sha256":"c5149ad18ba5902b96349cc283052b9f553330837863f4fff273a5d835a1ae5b"},{"path":"data\\elevation-regional-source.json","sha256":"59a912e95b42c8de44472b6c3273d73ede3a9fe95de2211ef93687564f9a51cc"},{"path":"data\\elevation-source.json","sha256":"1d74296877b98474642ab6a5f16962832b0ed969ecec09400479d67499d0046f"},{"path":"data\\geography-source.json","sha256":"8a27bcb677b8e6424c33c31ad2af8b63748f52ab9479ff08961c7b94d536b59c"},{"path":"data\\land.json","sha256":"11dc7a3513523d392d06af12949c93debc010b6cc53ae02ceab77a3a98aada25"},{"path":"data\\scenarios.json","sha256":"caa0c6a6df95ae8b9591d66156851795343fce7e6f17635747ff1c10e31520b3"},{"path":"data\\scene.json","sha256":"42deea90d5cf622a57110dc7bb72e8d625a2bb1bc3a75949dd5cbb22f870d98a"},{"path":"data\\terrain.bin","sha256":"1fd6e43cfd5713b4f160ce92678a8750f57a99fe56735b775e459ae64764cbe9"},{"path":"data\\waterways-source.json","sha256":"6b94ea51060e09566fc6b255bc8979ae8e3ab1ccb516b8b1e50265ba0591d272"},{"path":"data\\waterways.json","sha256":"1971951119acf1c0b61b548d39abf4387bdf09045f1f944dc90897d18a609eea"},{"path":"elevation-grid.json","sha256":"4b85f9f7e6e35a7640eb821894a436efcd9203b4c424429b00024700acfd7eec"},{"path":"elevation-regional-grid.json","sha256":"10cec72006b5defb1acf75437bc51cd8474d193785a657cf5880215ac6a771c2"},{"path":"elevation.mjs","sha256":"55ddd81cc86b3193007b955d93f95815db60b8032cf1d3b3c9e7f745299816ca"},{"path":"index.html","sha256":"fe7088ebf7826f08056cbf81b92c4d6ff6feb4cfcec34b51b4ed922df7bbc8db"},{"path":"mesh-topology.mjs","sha256":"22086a38f74a6545adacb3063469cb4509a6169df03632be273ebfd9c4a547d3"},{"path":"miniatures.mjs","sha256":"21e03e6ff34951bf3a09bd7622309df9c90d36f7a0c715de941a09837966d960"},{"path":"model.mjs","sha256":"849a862d68d262392b78c5048c2975f2e333f4e6b9a387b6be19e4b257dffc40"},{"path":"motion.mjs","sha256":"dc3bcd30fe8597639f8386f633e5727d7a1287458b7b1b3f3d38805efc7ad3ea"},{"path":"preview-layout.mjs","sha256":"3b18838dd5866fa58b5320c89e76cb4f4517da12f40784e629f7a4a02e62fb0d"},{"path":"spatial-geometry.mjs","sha256":"34da4085a8c7ffa4f59119fb593c43514c60c003e03f9982f3df5ae484c95aee"},{"path":"styles.css","sha256":"17d876fd535edb250fa3931481cdab37319aa451bcca9a10df227c4fe9bbbd68"},{"path":"terminal-ground.mjs","sha256":"8b1725af1ccd19047bdc6e75c9dcc883446dd7088444e0aa45e63195c6c3cf99"},{"path":"terrain-data.mjs","sha256":"56d3ead352b39a48e392f9152b26e316eb7ddea065eb8b7f7b71ee3304943846"},{"path":"unavailable-world.mjs","sha256":"11cf8914136a62d5746197791aec89f66281986cd09eb31cf3aa5d9b9f11f254"},{"path":"vendor\\BufferGeometryUtils.js","sha256":"5c552223a9309883743b80538d6e9cdb45e3227f30d3ec56fb2c39b46e78d595"},{"path":"vendor\\labels.mjs","sha256":"4eb19d43f71639c9f959966ea6d56c1f65eba84166f363efaf97aa1e1bffc2b2"},{"path":"vendor\\lines\\Line2.js","sha256":"69dd2120d4df14208796acf199f80a64d37e042cfa65dc2b98286694b2954194"},{"path":"vendor\\lines\\LineGeometry.js","sha256":"b7ec6b0011e3b09dc72e17cfd8e8945295cb2bc8c8aa9aa19e47119680bdad7e"},{"path":"vendor\\lines\\LineMaterial.js","sha256":"d4517001f9d7b3e885ea5baa930de0077351e885db52ef4565cde4c7dd17eb23"},{"path":"vendor\\lines\\LineSegments2.js","sha256":"fcbc20f576e88343cea12131f49b7003d7ab44ede422fcb694e567456022f7a0"},{"path":"vendor\\lines\\LineSegmentsGeometry.js","sha256":"471f0a954a0c9c59d3d151392f424142a9164a722802f63b371971378a84a1b1"},{"path":"vendor\\Reflector.js","sha256":"57836df976f02a474b2dcfbb6609bca8bde0ccc6e77159ad8e418fa11c065d3b"},{"path":"vendor\\THREE-LICENSE.txt","sha256":"8b378ebe60e2fe500158cb0ac71cb5e8b7d92953c2abcc63a0eb90499653b5bc"},{"path":"vendor\\three.core.js","sha256":"3718df126d69c125362a03340913204470d8c50238605150e57f808840fb7759"},{"path":"vendor\\three.module.js","sha256":"bbf5ed13fe4373f5bd38b14ea8e62e9f157327da5638edc6d3863e08b167c9c7"},{"path":"vessel-contract.mjs","sha256":"9635729379b9bf3af501bc885ed06c23e06beb66afa348dff00646adddda7f0d"},{"path":"views.mjs","sha256":"a913bf47b0cdfc26bf2fe61477ba2b9df7111891ed94b2224e8fca318328ad51"},{"path":"water-reflection.mjs","sha256":"262da6fdc46ac034b33a895dd8599a5f6a9e7ea6e74bf403a281c851941960dd"},{"path":"waterway-geometry.mjs","sha256":"6bddc1721712893dde9dd3ef4d2f7280ad4049ef2b25afeed37a807f58646a01"},{"path":"world.mjs","sha256":"2f225a3c8868693725e292530aff90e2bc6f98c3102a01246aa95117c078cc8a"}]},"candidate":{"root":"C:\\Users\\tokubica\\.copilot\\session-state\\8732db78-731a-4321-94fd-3dee64537b69\\files\\overnight-14-stable-tiles-01","files":[{"path":"app.mjs","sha256":"211b18ccb22e597f1925a71ce674470a9083284a33b48073de8369635a9abc09"},{"path":"berth-detail.mjs","sha256":"9765bcf1072264e50d65b3b1eb4c095e7d23f4951a7c21ef84108dba9eb692dc"},{"path":"build.json","sha256":"f1e93123eb45fa767f0a2e050499e7fc4e6f833a064818baa21c1fef21895e46"},{"path":"coastal-district.mjs","sha256":"c5149ad18ba5902b96349cc283052b9f553330837863f4fff273a5d835a1ae5b"},{"path":"data\\elevation-regional-source.json","sha256":"59a912e95b42c8de44472b6c3273d73ede3a9fe95de2211ef93687564f9a51cc"},{"path":"data\\elevation-source.json","sha256":"1d74296877b98474642ab6a5f16962832b0ed969ecec09400479d67499d0046f"},{"path":"data\\geography-source.json","sha256":"8a27bcb677b8e6424c33c31ad2af8b63748f52ab9479ff08961c7b94d536b59c"},{"path":"data\\land.json","sha256":"11dc7a3513523d392d06af12949c93debc010b6cc53ae02ceab77a3a98aada25"},{"path":"data\\scenarios.json","sha256":"caa0c6a6df95ae8b9591d66156851795343fce7e6f17635747ff1c10e31520b3"},{"path":"data\\scene.json","sha256":"42deea90d5cf622a57110dc7bb72e8d625a2bb1bc3a75949dd5cbb22f870d98a"},{"path":"data\\terrain.bin","sha256":"1fd6e43cfd5713b4f160ce92678a8750f57a99fe56735b775e459ae64764cbe9"},{"path":"data\\waterways-source.json","sha256":"6b94ea51060e09566fc6b255bc8979ae8e3ab1ccb516b8b1e50265ba0591d272"},{"path":"data\\waterways.json","sha256":"1971951119acf1c0b61b548d39abf4387bdf09045f1f944dc90897d18a609eea"},{"path":"elevation-grid.json","sha256":"4b85f9f7e6e35a7640eb821894a436efcd9203b4c424429b00024700acfd7eec"},{"path":"elevation-regional-grid.json","sha256":"10cec72006b5defb1acf75437bc51cd8474d193785a657cf5880215ac6a771c2"},{"path":"elevation.mjs","sha256":"55ddd81cc86b3193007b955d93f95815db60b8032cf1d3b3c9e7f745299816ca"},{"path":"index.html","sha256":"fe7088ebf7826f08056cbf81b92c4d6ff6feb4cfcec34b51b4ed922df7bbc8db"},{"path":"mesh-topology.mjs","sha256":"22086a38f74a6545adacb3063469cb4509a6169df03632be273ebfd9c4a547d3"},{"path":"miniatures.mjs","sha256":"27309dd83310d148f85c3b80b06ff2e4bfa4b70c0b28821a87d2bd4114162f98"},{"path":"model.mjs","sha256":"849a862d68d262392b78c5048c2975f2e333f4e6b9a387b6be19e4b257dffc40"},{"path":"motion.mjs","sha256":"dc3bcd30fe8597639f8386f633e5727d7a1287458b7b1b3f3d38805efc7ad3ea"},{"path":"preview-layout.mjs","sha256":"3b18838dd5866fa58b5320c89e76cb4f4517da12f40784e629f7a4a02e62fb0d"},{"path":"spatial-geometry.mjs","sha256":"34da4085a8c7ffa4f59119fb593c43514c60c003e03f9982f3df5ae484c95aee"},{"path":"styles.css","sha256":"17d876fd535edb250fa3931481cdab37319aa451bcca9a10df227c4fe9bbbd68"},{"path":"terminal-ground.mjs","sha256":"8b1725af1ccd19047bdc6e75c9dcc883446dd7088444e0aa45e63195c6c3cf99"},{"path":"terrain-data.mjs","sha256":"56d3ead352b39a48e392f9152b26e316eb7ddea065eb8b7f7b71ee3304943846"},{"path":"unavailable-world.mjs","sha256":"11cf8914136a62d5746197791aec89f66281986cd09eb31cf3aa5d9b9f11f254"},{"path":"vendor\\BufferGeometryUtils.js","sha256":"5c552223a9309883743b80538d6e9cdb45e3227f30d3ec56fb2c39b46e78d595"},{"path":"vendor\\Reflector.js","sha256":"57836df976f02a474b2dcfbb6609bca8bde0ccc6e77159ad8e418fa11c065d3b"},{"path":"vendor\\THREE-LICENSE.txt","sha256":"8b378ebe60e2fe500158cb0ac71cb5e8b7d92953c2abcc63a0eb90499653b5bc"},{"path":"vendor\\labels.mjs","sha256":"4eb19d43f71639c9f959966ea6d56c1f65eba84166f363efaf97aa1e1bffc2b2"},{"path":"vendor\\lines\\Line2.js","sha256":"69dd2120d4df14208796acf199f80a64d37e042cfa65dc2b98286694b2954194"},{"path":"vendor\\lines\\LineGeometry.js","sha256":"b7ec6b0011e3b09dc72e17cfd8e8945295cb2bc8c8aa9aa19e47119680bdad7e"},{"path":"vendor\\lines\\LineMaterial.js","sha256":"d4517001f9d7b3e885ea5baa930de0077351e885db52ef4565cde4c7dd17eb23"},{"path":"vendor\\lines\\LineSegments2.js","sha256":"fcbc20f576e88343cea12131f49b7003d7ab44ede422fcb694e567456022f7a0"},{"path":"vendor\\lines\\LineSegmentsGeometry.js","sha256":"471f0a954a0c9c59d3d151392f424142a9164a722802f63b371971378a84a1b1"},{"path":"vendor\\three.core.js","sha256":"3718df126d69c125362a03340913204470d8c50238605150e57f808840fb7759"},{"path":"vendor\\three.module.js","sha256":"bbf5ed13fe4373f5bd38b14ea8e62e9f157327da5638edc6d3863e08b167c9c7"},{"path":"vessel-contract.mjs","sha256":"9635729379b9bf3af501bc885ed06c23e06beb66afa348dff00646adddda7f0d"},{"path":"views.mjs","sha256":"a913bf47b0cdfc26bf2fe61477ba2b9df7111891ed94b2224e8fca318328ad51"},{"path":"water-reflection.mjs","sha256":"262da6fdc46ac034b33a895dd8599a5f6a9e7ea6e74bf403a281c851941960dd"},{"path":"waterway-geometry.mjs","sha256":"6bddc1721712893dde9dd3ef4d2f7280ad4049ef2b25afeed37a807f58646a01"},{"path":"world.mjs","sha256":"5cc23cd5268d4b3f0d64dc8379ba69ccb2146d9e194e6092eb17ac2207f5a003"}]}};
async function verify(){for(const artifact of Object.values(artifacts))for(const file of artifact.files)assert.equal(hash(await readFile(path.join(artifact.root,file.path))),file.sha256);}
await verify();
const require=createRequire(path.join(root,'tools','ui-framework-tools','package.json'));
const {chromium}=require('@playwright/test');
const {startServer}=await import(pathToFileURL(path.join(root,'tools','ui-framework-tools','scripts','server.mjs')));
const browser=await chromium.launch({channel:'msedge',headless:true});
const report={scope:'NativeDPR2 ABBA of source10 versus43-file candidate14 atlas GPU disposal and stable partial preview packing. No geometry/material/shader change; disposal and frozen partial-repaint guards are separately measured. No speedup or comfort assumption. No screenshot/video/critic/image processing owned by this session during observation. Per-frame render counting occurs AFTER timing only. Shared-host/order variance; no acceptance or comfort claim.',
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
