import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {servePlayer} from '../v0242/serve-player.mjs';
import {context as engine,legalOperations,transition} from '../../packages/analysis/index.mjs';
const level=JSON.parse(await readFile('campaign/expert100-v2/levels/001.json','utf8'));
const model=engine(level),losingPath=[];
let s=model.initial;
while(model.rules.outcome(s,5)==='play'){
  const choices=legalOperations(model.rules,s).map(op=>{
    const col=op.initiators[0];return {col,next:transition(model,s,col).state};
  }).sort((a,b)=>b.next.ss.length-a.next.ss.length);
  losingPath.push(choices[0].col);s=choices[0].next;
}
assert.equal(model.rules.outcome(s,5),'lose');
const proof=JSON.parse(await readFile('campaign/expert100-v2/proofs/001.json','utf8')).path;
const out='docs/v0243/performance';await mkdir(out,{recursive:true});
const server=await servePlayer({port:0}),browser=await chromium.launch({channel:'chrome'});
const report={browser:browser.version(),profile:'standalone, touch 320x568; 5 complete victories and 25 final losses; reduced motion',losingPath,samples:[],outcomes:[],completed:0,errors:[]};
try{
 const context=await browser.newContext({viewport:{width:320,height:568},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 const page=await context.newPage(),cdp=await context.newCDPSession(page);page.on('pageerror',e=>report.errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto(server.origin+'/play/');await page.locator('#replayTutorial').waitFor({state:'attached'});const skip=page.getByRole('button',{name:'跳过教学',exact:true});if(await skip.isVisible())await skip.click();
 for(let run=1;run<=30;run++){
   const win=run%6===0;
   await page.locator('#frontLevels').tap();await page.locator('[data-level-id="'+level.id+'"]').tap();await page.waitForSelector('body.screen-game');
   for(const col of win?proof:losingPath){
     const remaining=await page.locator('#remaining').innerText();await page.locator('#queue > *').nth(col).tap();
     await page.waitForFunction(n=>document.getElementById('remaining').textContent!==n&&!document.querySelector('.flight,.pixel-flight,.departing'),remaining);
   }
   if(!win)await page.getByRole('button',{name:'放弃挑战',exact:true}).tap();
   await page.locator('#endOverlay:not([hidden]) #endDialog'+(win?':not(.lose)':'.lose')).waitFor();
   report.outcomes.push(await page.locator('#endTitle').innerText());
   await page.locator('#endHome').tap();await page.waitForSelector('body:not(.screen-game)');report.completed++;
   if([1,5,10,20,30].includes(run)){
     await cdp.send('HeapProfiler.collectGarbage');
     report.samples.push({run,heap:await cdp.send('Runtime.getHeapUsage'),dom:await cdp.send('Memory.getDOMCounters'),pendingParticles:await page.locator('.flight,.pixel-flight').count()});
   }
 }
 assert.equal(report.completed,30);assert.deepEqual(report.errors,[]);assert.ok(report.samples.every(x=>x.pendingParticles===0));report.passed=true;
}finally{await writeFile(out+'/endurance.json',JSON.stringify(report,null,2));await browser.close();await server.close();}
