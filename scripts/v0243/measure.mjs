import assert from 'node:assert/strict';
import os from 'node:os';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {servePlayer} from '../v0242/serve-player.mjs';
const directory=resolve(process.argv[2]??'player-dist'),out=resolve(process.argv[3]??'docs/v0243/performance');
await mkdir(out,{recursive:true});
const server=await servePlayer({directory,port:0}),browser=await chromium.launch({channel:'chrome'});
const report={date:new Date().toISOString(),chrome:browser.version(),cpu:os.cpus()[0].model,memoryGiB:Math.round(os.totalmem()/1024**3),host:os.version(),physicalPhone:false,profiles:[]};
const proof=JSON.parse(await readFile('campaign/expert100-v2/proofs/001.json','utf8')).path;
try{
 for(const rate of [1,4]){
  const context=await browser.newContext({viewport:{width:360,height:640},isMobile:true,hasTouch:true,deviceScaleFactor:2,reducedMotion:'no-preference'});
  const page=await context.newPage();page.setDefaultTimeout(20000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message)); page.on('dialog',d=>d.accept());
  await page.goto(server.origin+'/play/');await page.locator('#replayTutorial').waitFor({state:'attached'});
  const skip=page.getByRole('button',{name:'跳过教学',exact:true});if(await skip.isVisible())await skip.click();
  const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate});
  await page.locator('#frontStart').click();await page.waitForSelector('body.screen-game #board .pixel');
  const board=await page.locator('#board').boundingBox();
  await page.evaluate(()=>{
    const frames=[],counts={boardNodes:0,queueNodes:0,albumNodes:0,flightNodes:0};let prev,raf;
    const obs=new MutationObserver(rows=>{for(const row of rows){
      const id=row.target.id;
      if(id==='board')counts.boardNodes+=row.addedNodes.length;
      if(id==='queue')counts.queueNodes+=row.addedNodes.length;
      if(id==='animalCards')counts.albumNodes+=row.addedNodes.length;
      if(row.target===document.body)for(const n of row.addedNodes)if(n.classList?.contains('pixel-flight'))counts.flightNodes++;
    }});
    obs.observe(document.body,{childList:true,subtree:true});
    function frame(t){if(prev!==undefined)frames.push(t-prev);prev=t;raf=requestAnimationFrame(frame);}
    raf=requestAnimationFrame(frame);window.stopPerf=()=>{cancelAnimationFrame(raf);obs.disconnect();return {frames,counts};};
  });
  // Measure real picks and a restart with the same initial board and proof.
  for(let run=0;run<2;run++){
    if(run){await page.locator('#gameHome').click();await page.waitForSelector('body:not(.screen-game)');await page.locator('#frontStart').click();await page.waitForSelector('body.screen-game');}
    for(const col of proof.slice(0,8)){
      const item=page.locator('#queue > *').nth(col),label=await page.locator('#remaining').textContent();
      await item.tap();await page.waitForFunction(n=>document.getElementById('remaining').textContent!==n,label);
      await page.waitForFunction(()=>!document.getElementById('hint').disabled && !document.querySelector('.flight,.pixel-flight'));
    }
  }
  const sample=await page.evaluate(()=>window.stopPerf());const ordered=sample.frames.slice().sort((a,b)=>a-b);
  const avg=sample.frames.reduce((a,b)=>a+b,0)/ordered.length;
  await cdp.send('HeapProfiler.collectGarbage');const heap=await cdp.send('Runtime.getHeapUsage'),dom=await cdp.send('Memory.getDOMCounters');
  report.profiles.push({cpuRate:rate,board,frames:ordered.length,meanFPS:Math.round(100000/avg)/100,p95ms:ordered[Math.floor(ordered.length*.95)],maxMs:ordered.at(-1),over33ms:ordered.filter(x=>x>33.34).length,over50ms:ordered.filter(x=>x>50).length,counts:sample.counts,heap,dom,errors});
  assert.deepEqual(errors,[]);await context.close();
 }
}finally{await writeFile(resolve(out,'measure.json'),JSON.stringify(report,null,2));await browser.close();await server.close();}
