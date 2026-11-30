import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {EXPERT_DATABASE} from '../../game/expert-content.mjs';
import {rapidFixture,oracle,temporaryPack} from '../../tests/rapid-bonds-fixture.mjs';

const origin=process.env.GAME_ORIGIN??'http://127.0.0.1:5258';
const out=new URL(process.env.RAPID_REPORT_PATH??'../../docs/v0238/rapid-bonds/',import.meta.url);
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL??'chrome'});
const projectQueue=q=>q.map(column=>column.map(b=>[b.id,b.n,b.bond??null]));
const project=(grid,queue,slots,bonds)=>({grid,queue:projectQueue(queue),
  slots:slots.filter(b=>b?.n>0).sort((a,b)=>a.serial-b.serial).map(b=>[b.id,b.n]),bonds});
const expected=(level,path)=>{
  const s=oracle(level,path);
  return project(s.a,s.q,s.ss,s.bondsActivated??0);
};
const real=s=>project(s.grid,s.queue,s.slots,s.bondsActivated);
const readLive=page=>page.locator('#runtimeInspection').textContent().then(JSON.parse);
async function readDisk(page){
  return page.evaluate(name=>new Promise((ok,no)=>{
    const req=indexedDB.open(name);req.onerror=()=>no(req.error);
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('economy'),q=tx.objectStore('economy').get('current');
      q.onsuccess=()=>ok(q.result.sessions[q.result.activeSessionId].runtime);
      q.onerror=()=>no(q.error);tx.oncomplete=()=>db.close();
    };
  }),EXPERT_DATABASE);
}
async function idle(page){
  await page.waitForFunction(()=>{
    const n=document.querySelector('#runtimeInspection');
    if(!n||!document.body.classList.contains('screen-game'))return false;
    const s=JSON.parse(n.textContent);
    return !s.arrivals&&!s.active&&!document.querySelector('.flight,.pixel-flight,.departing');
  });
}
async function run(binding) {
  const level=rapidFixture(binding),pack=await temporaryPack(level);
  const ctx=await browser.newContext({viewport:{width:1024,height:800},reducedMotion:'no-preference'});
  const page=await ctx.newPage(),errors=[];
  const button=i=>page.locator('#queue > :nth-child('+(i+1)+')');
  async function tap(i){
    const rect=await button(i).boundingBox();assert.ok(rect);
    await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
  }
  page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/expert100-v2/release.json',r=>r.fulfill({json:pack}));
  // Test-only animation timings. This does not patch selections, engine rules,
  // checkpoints or game callbacks. Deliberately finish the second flight first.
  await page.addInitScript(()=>{
    let count=0;window.auditLandings=[];
    const animate=Element.prototype.animate;
    Element.prototype.animate=function(frames,options){
      if(!this.classList.contains('flight'))return animate.call(this,frames,options);
      const i=++count,flight=animate.call(this,frames,{...options,duration:i===1?900:35});
      flight.finished.then(()=>window.auditLandings.push(i),()=>{});
      return flight;
    };
  });
  try{
    await page.goto(origin+'/game/?campaign=expert100-v2&diagnostics=1');
    await page.locator('#frontStart').click();await idle(page);await tap(0);
    await page.waitForFunction(()=>document.querySelector('.flight'));
    const firstDisk=real(await readDisk(page));
    const firstFlying=await page.locator('.flight').count();
    await tap(binding?0:1);
    if(!binding)await page.waitForFunction(()=>window.auditLandings.includes(2));
    const checkpoint=real(await readDisk(page));
    await idle(page);
    const live=await readLive(page),disk=real(await readDisk(page));
    const arrivals=await page.evaluate(()=>window.auditLandings);
    const okPath=binding?[0]:[0,1],reference=expected(level,okPath);
    await page.reload();
    await page.getByRole('button',{name:'继续未结束的挑战',exact:true}).click();
    await idle(page);const restored=real(await readLive(page));
    const row={fixture:level.id,firstFlying,firstDisk,checkpoint,arrivals,live:real(live),disk,restored,reference,
      confirmedEvents:live.animationAudit.events.map(e=>[e.ballId,e.pixel]),errors};
    if(process.argv.includes('--record-before')){
      await mkdir(out,{recursive:true});
      await writeFile(new URL(level.id+'-before.json',out),JSON.stringify(row,null,2)+'\n',{flag:'wx'});
    }
    console.log(JSON.stringify(row));
    assert.ok(firstFlying>0,'Audited click must occur during first ball flight');
    assert.deepEqual(firstDisk,expected(level,[0]),'First committed checkpoint must include the core threshold decision');
    assert.deepEqual(checkpoint,reference,'Second tap, while a ball flies, must respect the stable checkpoint');
    assert.deepEqual(real(live),reference,'Live control state');assert.deepEqual(disk,reference,'Persisted state');
    assert.deepEqual(restored,reference,'Refreshed state');assert.deepEqual(errors,[]);
    assert.deepEqual(arrivals,binding?[1]:[2,1],'Observed actual visual arrival order');
    assert.deepEqual(row.confirmedEvents,binding?[[1,6]]:[[1,6],[4,7]],'Engine pixel owner after reordered arrival callbacks');
    return row;
  }finally{await ctx.close();}
}
try{
  const settled=await Promise.allSettled([run(true),run(false)]);
  const failure=settled.find(r=>r.status==='rejected');if(failure)throw failure.reason;
  const runs=settled.map(r=>r.value);
  await mkdir(out,{recursive:true});
  await writeFile(new URL('browser.json',out),JSON.stringify({browser:browser.version(),origin,fixtureOnly:true,
    method:'Real browser mouse clicks. Two isolated published test fixtures. Presentation-only WAAPI timings 900ms/35ms. Six checks per fixture against shared engine and persistent player session.',runs},null,2)+'\n');
  console.log('PASS: fast dynamic boundary and reversed same-color landing');
}finally{await browser.close();}
