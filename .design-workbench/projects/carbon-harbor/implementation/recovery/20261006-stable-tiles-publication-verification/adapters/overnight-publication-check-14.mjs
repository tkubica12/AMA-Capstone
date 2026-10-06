import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root='D:\\AMA-Capstone',scratch=path.dirname(fileURLToPath(import.meta.url));
const output=path.join(scratch,'overnight-14-publication-check-01');
const archive=path.join(root,'.design-workbench','projects','carbon-harbor','implementation','recovery','20261006-stable-preview-tiles');
const snapshot='http://127.0.0.1:50750/snapshots/20261006-stable-preview-tiles/';
const videoPage='http://127.0.0.1:50750/watch/20261006-stable-preview-tiles';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const files=JSON.parse(await readFile(path.join(archive,'evidence','artifact-files.json')));
await mkdir(output,{recursive:false});
const report={startedAt:new Date().toISOString(),status:'RUNNING',snapshot,videoPage,errors:[],errorLocations:[],httpErrors:[],files:[]};
const {chromium}=createRequire(path.join(root,'tools','ui-framework-tools','package.json'))('@playwright/test');
let browser;
try{
  for(const file of files){
    const response=await fetch(snapshot+file.path.split(path.sep).map(encodeURIComponent).join('/'));
    assert.equal(response.status,200,file.path);
    const actual=hash(Buffer.from(await response.arrayBuffer()));assert.equal(actual,file.sha256,file.path);
    report.files.push({path:file.path,sha256:actual});
  }
  const old=await fetch('http://127.0.0.1:50750/snapshots/20261006-bridge-glazing/index.html');
  assert.equal(old.status,200);report.previousCheckpointStillAvailable=true;
  browser=await chromium.launch({channel:'msedge',headless:true});
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  page.on('pageerror',error=>report.errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error'){report.errors.push(message.text());report.errorLocations.push(message.location());}});
  page.on('response',response=>{if(response.status()>=400)report.httpErrors.push({url:response.url(),status:response.status(),resourceType:response.request().resourceType()});});
  await page.goto(snapshot+'index.html?view=presentation-evidence-journey');
  await page.waitForFunction(()=>window.cityFramework?.ready);
  await page.waitForFunction(()=>window.cityFramework.getState().miniatures.visible===1&&window.cityFramework.getState().miniatures.renders>0);
  report.live=await page.evaluate(()=>({view:window.cityFramework.getState().viewId,miniatures:window.cityFramework.getState().miniatures}));
  assert.equal(report.live.view,'presentation-evidence-journey');assert.equal(report.live.miniatures.visible,1);
  await page.evaluate(()=>window.cityFramework.dispose());
  await page.goto(videoPage);
  await page.locator('video').evaluate(video=>{video.load();});
  await page.waitForFunction(()=>{const video=document.querySelector('video');return Number.isFinite(video?.duration)&&video.readyState>=2;});
  report.video=await page.locator('video').evaluate(video=>({duration:video.duration,width:video.videoWidth,height:video.videoHeight}));
  assert.equal(report.video.width,1920);assert.equal(report.video.height,1080);assert.ok(report.video.duration>25);
  report.videoFrames=[];
  for(const time of [8,15,25]){
    const image=await page.locator('video').evaluate(async(video,time)=>{
      await new Promise((resolve,reject)=>{
        const fail=()=>reject(new Error('Retained video failed to decode'));
        video.addEventListener('error',fail,{once:true});
        video.addEventListener('seeked',()=>{video.removeEventListener('error',fail);resolve();},{once:true});
        video.currentTime=time;
      });
      const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;
      canvas.getContext('2d').drawImage(video,0,0);return canvas.toDataURL('image/png');
    },time);
    const bytes=Buffer.from(image.split(',')[1],'base64'),file=`video-${time}s.png`;
    await writeFile(path.join(output,file),bytes,{flag:'wx'});report.videoFrames.push({file,time,sha256:hash(bytes)});
  }
  assert.equal(new Set(report.videoFrames.map(frame=>frame.sha256)).size,3);
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.httpErrors,[]);report.status='PASS';
}catch(error){report.status='FAIL';report.failure=error.stack;throw error;}
finally{
  await browser?.close();report.completedAt=new Date().toISOString();
  await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({status:report.status,servedFiles:report.files.length,video:report.video,errors:report.errors,httpErrors:report.httpErrors,output}));
}
