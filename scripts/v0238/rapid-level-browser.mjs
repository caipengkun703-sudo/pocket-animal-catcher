import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {replayPath} from '../../packages/analysis/index.mjs';
import {INTERNAL_DATABASE} from '../../packages/playtest/profile.mjs';

const origin=process.env.GAME_ORIGIN??'http://127.0.0.1:5258';
const folder=new URL('../../campaign/expert100-v2/',import.meta.url);
const level=JSON.parse(await readFile(new URL('levels/011.json',folder)));
const proof=JSON.parse(await readFile(new URL('proofs/011.json',folder)));
const frames=replayPath(level,proof.path).frames;
const trigger=frames.find(f=>f.events.length);
const index=trigger.step-1; // frame steps are one-based; proof columns are zero-based.
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL??'chrome'});
const page=await browser.newPage({viewport:{width:1200,height:900},reducedMotion:'reduce'});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const queue=q=>q.map(c=>c.map(b=>[b.id,b.c,b.n,b.bond??null]));
const slots=s=>s.filter(b=>b?.n>0).sort((a,b)=>a.serial-b.serial).map(b=>[b.id,b.c,b.n]);
const signature=s=>({grid:s.grid,queue:queue(s.queue),slots:slots(s.slots),bonds:s.bondsActivated});
const expected=f=>({grid:f.state.a,queue:queue(f.state.q),slots:slots(f.state.ss),bonds:f.state.bondsActivated??0});
async function disk(){
  return page.evaluate(name=>new Promise((ok,no)=>{
    const req=indexedDB.open(name);req.onerror=()=>no(req.error);req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('economy'),q=tx.objectStore('economy').get('current');
      q.onsuccess=()=>ok(q.result.sessions[q.result.activeSessionId].runtime);tx.oncomplete=()=>db.close();
    };
  }),INTERNAL_DATABASE);
}
async function settled(f){
  await page.waitForFunction(({n,bonds})=>{
    const el=document.querySelector('#runtimeInspection');if(!el)return false;
    const s=JSON.parse(el.textContent);
    return s.queue.flat().length===n&&s.bondsActivated===bonds&&!s.active&&!s.arrivals&&!document.querySelector('.flight,.pixel-flight,.departing');
  },{n:f.state.q.flat().length,bonds:f.state.bondsActivated??0});
  const s=JSON.parse(await page.locator('#runtimeInspection').textContent());assert.deepEqual(signature(s),expected(f));
}
try{
  await page.goto(origin+'/game/?campaign=internal&diagnostics=1');
  await page.locator('#replayTutorial').waitFor({state:'attached'});
  await page.locator('#frontLevels').click();
  await page.locator('#levelCards [data-level-id="'+level.id+'"]').click();await settled(frames[0]);
  for(let j=0;j<index;j++){
    await page.locator('#queue > :nth-child('+(proof.path[j]+1)+')').click();await settled(frames[j+1]);
  }
  await page.emulateMedia({reducedMotion:'no-preference'});
  // Preserve a measurable window between actual visual arrivals; no rule hooks.
  await page.evaluate(()=>{
    const animate=Element.prototype.animate;let i=0;
    Element.prototype.animate=function(frames,options){
      if(this.classList.contains('flight'))options={...options,duration:++i===1?850:80};
      return animate.call(this,frames,options);
    };
  });
  const tap=async col=>{
    const b=await page.locator('#queue > :nth-child('+(col+1)+')').boundingBox();
    await page.mouse.click(b.x+b.width/2,b.y+b.height/2);
  };
  await tap(proof.path[index]);await page.waitForFunction(()=>!!document.querySelector('.flight'));
  assert.deepEqual(signature(await disk()),expected(frames[index+1]));
  const flying=await page.locator('.flight').count();assert.ok(flying>0);
  await tap(proof.path[index+1]);
  await settled(frames[index+2]);
  assert.deepEqual(signature(await disk()),expected(frames[index+2]));
  await page.reload();await page.getByRole('button',{name:'继续未结束的挑战',exact:true}).click();
  await settled(frames[index+2]);
  assert.deepEqual(errors,[]);
  const evidence={browser:browser.version(),origin,levelId:level.id,edition:'actual built-in V2 levels / internal isolated player',
    proofFingerprint:proof.fingerprint,firstStep:trigger.step,rapidSteps:[trigger.step,trigger.step+1],columnsZeroBased:proof.path.slice(index,index+2),
    liveFlightCountAtSecondTap:flying,dynamicEvents:trigger.events,verifiedDistinctLogicalFrames:index+3,
    validations:['shared-engine verified frames through boundary','first committed checkpoint during incoming animation','rapid two selections','settled client','persisted state','real refresh and resumed session'],errors};
  const out=new URL('../../docs/v0238/rapid-bonds/',import.meta.url);await mkdir(out,{recursive:true});
  await writeFile(new URL('level-011-browser.json',out),JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence));
}finally{await browser.close();}
