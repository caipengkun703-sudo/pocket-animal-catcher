import assert from 'node:assert/strict';
import os from 'node:os';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {staticHost} from './static-host.mjs';
if(!process.argv[2])throw Error('Pass the baseline player-dist directory');
const network={latencyMs:40,bytesPerSecond:1250000},browser=await chromium.launch({channel:'chrome'});
const report={browser:browser.version(),cpu:os.cpus()[0].model,os:os.version(),memoryGiB:Math.round(os.totalmem()/2**30),network,device:'Windows desktop mobile viewport 390x844, DPR2, no CPU limit',runs:[]};
try{
 for(const [version,dir] of [['0.24.3',process.argv[2]],['0.25.0','player-dist']]){
  for(let i=0;i<3;i++){
   const host=await staticHost({directory:dir,network}),ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
   try{
    const page=await ctx.newPage();
    await page.addInitScript(()=>{
     const t={};window.loadMilestones=t;
     const observer=new MutationObserver(()=>{
       if(t.playable===undefined&&document.querySelector('#frontStart:not(:disabled)')&&!document.querySelector('#front').inert)t.playable=performance.now();
       if(t.offline===undefined&&document.querySelector('#bundledContentStatus[data-offline-ready=true]'))t.offline=performance.now();
       if(t.offline!==undefined&&t.playable!==undefined)observer.disconnect();
     });observer.observe(document,{subtree:true,childList:true,attributes:true});
    });
    await page.goto(host.url,{waitUntil:'commit'});await page.waitForFunction(()=>window.loadMilestones.offline!==undefined&&window.loadMilestones.playable!==undefined,{},{timeout:60000});
    const m=await page.evaluate(()=>({...window.loadMilestones,timeOrigin:performance.timeOrigin,
      paint:performance.getEntriesByName('first-contentful-paint')[0]?.startTime}));
    assert.ok(m.playable>0&&m.offline>0);
    const reads=host.requests.filter(x=>x.at<=m.timeOrigin+m.playable);
    report.runs.push({version,trial:i+1,fcpMs:m.paint,playableMs:m.playable,offlineReadyMs:m.offline,
      serverPayloadByPlayable:reads.reduce((s,x)=>s+x.bytes,0),responsesByPlayable:reads.length,
      allServerPayloadBytes:host.requests.reduce((s,x)=>s+x.bytes,0),totalResponses:host.requests.length});
   }finally{await ctx.close();await host.close();}
  }
 }
}finally{await writeFile('docs/v0250/loading.json',JSON.stringify(report,null,2));await browser.close();}
