import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import os from 'node:os';
const [mode,out,dir='wechat-minigame/dist']=process.argv.slice(2);
import {observe} from './observe.mjs';
const rows=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json'));
const report={mode,environment:'Windows desktop Chrome, offline isolated wx interface running production game.js. JS heap and callback times, not smartphone GPU.',os:os.release(),cpu:os.cpus()[0].model,errors:[],touches:[],sections:{},heap:[]};
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--disable-background-timer-throttling','--disable-renderer-backgrounding']});report.browser=browser.version();
const seed=mode==='loops'?{version:1,active:null,stats:{completed:rows.slice(0,6).map(r=>r.levelId),collected:rows.slice(0,6).map(r=>r.animalId),inventory:{undo:2,extra:2,grab:2,net:2}}}:undefined;
const h=await openHost(browser,{directory:dir,output:out,report,seed,beforeGame:observe});
const cdp=await h.ctx.newCDPSession(h.page);
async function memory(label,gc=false){if(gc)await cdp.send('HeapProfiler.collectGarbage');const heap=await cdp.send('Runtime.getHeapUsage');report.heap.push({label,gc,used:heap.usedSize,total:heap.totalSize,...await h.page.evaluate(()=>s4.sample())});}
const wait=ms=>h.page.waitForTimeout(ms);
async function sample(key,fn){
 await h.page.evaluate(()=>{s4.frames=[];s4.start=performance.now();});await fn();
 report.sections[key]=await h.page.evaluate(()=>{const f=s4.frames,elapsed=performance.now()-s4.start,dt=f.slice(1).map((t,i)=>t-f[i]).sort((a,b)=>a-b);return {elapsedMs:elapsed,scheduledPaints:f.length,scheduledPaintsPerSecond:f.length*1000/elapsed,frameGapP95Ms:dt[Math.floor(dt.length*.95)]??null,gapsOver100ms:dt.filter(n=>n>100).length,...s4.sample()};});
}
try{
 await h.label('开始捕捉');
 await h.page.waitForFunction(()=>s4.firstTexture!==undefined&&s4.decode.length>=8);
 report.cold=await h.page.evaluate(()=>({firstHomeMs:s4.firstHome,firstTextureMs:s4.firstTexture,visibleAssetsAtLeast8Ms:performance.now()}));
 await memory('initial',true);
 if(mode==='idle'){
   await sample('idle5minutes',async()=>{for(let i=1;i<=10;i++){await wait(30000);await memory('idle-'+i*30);}});
   await memory('idle-final-collected',true);
 }else if(mode==='loops'){
   await sample('switch30',async()=>{for(let i=1;i<=30;i++){await h.tap('›');await wait(420);} });
   await memory('after-switches',true);
   await sample('home-battle-home30',async()=>{
    for(let i=1;i<=30;i++){
      await h.tap('开始捕捉');await h.label('捕捉进度');await wait(570);
      await h.page.touchscreen.tap(365,90);await h.tap('退出挑战');await h.tap('退出挑战');await h.label('开始捕捉');await wait(570);
      if(i%5===0)await memory('loops-'+i,true);
    }
   });
   await sample('foreground-background10',async()=>{for(let i=0;i<10;i++){
      await h.page.evaluate(()=>testProbe.hide.forEach(fn=>fn()));await wait(60);
      await h.page.evaluate(()=>testProbe.show.forEach(fn=>fn()));await wait(140);
   }});
   await memory('loops-final',true);
 }
 report.decode=await h.page.evaluate(()=>{const a=[...s4.decode].sort((x,y)=>x-y);return {samples:a.length,p50Ms:a[Math.floor(a.length*.5)],p95Ms:a[Math.floor(a.length*.95)],maxMs:a.at(-1),peakScheduledRAF:s4.peakActive,peakCache:s4.peakCache};});
 assert.deepEqual(report.errors,[]);
}finally{await writeFile(out+'/perf-'+mode+'.json',JSON.stringify(report,null,2));await h.close();await browser.close();}
