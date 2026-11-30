import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {servePlayer} from '../v0242/serve-player.mjs';
import {EXPERT_DATABASE} from '../../packages/operations/player-store.mjs';
import {emptyPlayer} from '../../packages/operations/model.mjs';

const out=resolve('docs/v0243/challenges');await mkdir(out,{recursive:true});
const entries=JSON.parse(await readFile('public/expert100-v2/release.json','utf8')).payload.entries.sort((a,b)=>a.sortOrder-b.sortOrder);
const targets=[1,5,10,25,50,75,100],fixture=emptyPlayer();
for(const [i,e] of entries.entries()){
  if(targets.includes(i+1))continue;
  const firstAt=new Date(0).toISOString();
  fixture.completed[e.levelId]={animalId:e.animalId,version:e.version,usedTools:false,firstAt};
  fixture.unlocked[e.animalId]={levelId:e.levelId,firstAt};
}
const server=await servePlayer({port:0}), browser=await chromium.launch({channel:'chrome'});
const report={browser:browser.version(),scope:'Disposable production-player profile. Imported 93 prerequisite completions. All seven tested levels and animals start unclaimed.',wins:[],errors:[]};
try {
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const page=await ctx.newPage();page.setDefaultTimeout(25000);
  page.on('pageerror',e=>report.errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(server.origin+'/play/?diagnostics=1');
  const ready=()=>page.locator('#replayTutorial').waitFor({state:'attached'});await ready();
  const skip=page.getByRole('button',{name:'跳过教学',exact:true});if(await skip.isVisible())await skip.tap();
  await page.evaluate(async({fixture,name})=>{
    const db=await new Promise((ok,no)=>{const q=indexedDB.open(name);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
    try{await new Promise((ok,no)=>{const tx=db.transaction('player','readwrite');tx.objectStore('player').put(fixture,'current');tx.oncomplete=ok;tx.onabort=()=>no(tx.error);});}finally{db.close();}
  },{fixture,name:EXPERT_DATABASE});
  await page.reload();await ready();
  const state=()=>page.locator('#runtimeInspection').textContent().then(JSON.parse);
  async function pick(column){
    const old=(await state()).queue.flat().length;
    await page.locator('#queue > *').nth(column).tap();
    await page.waitForFunction(n=>{const s=JSON.parse(document.querySelector('#runtimeInspection').textContent);return s.queue.flat().length<n&&!s.active&&!s.arrivals&&!document.querySelector('.flight,.pixel-flight,.departing');},old);
  }
  for(const number of targets){
    const entry=entries[number-1];await page.locator('#frontLevels').tap();
    await page.locator('[data-level-id="'+entry.levelId+'"]').tap();await page.waitForSelector('body.screen-game');
    if(number===5){
      const initial=(await state()).queue;
      await pick(entry.proof.path[0]);await page.locator('#toolUndo').tap();
      await page.waitForFunction(n=>JSON.parse(document.querySelector('#runtimeInspection').textContent).queue.flat().length===n,initial.flat().length);
    }
    for(const col of entry.proof.path)await pick(col);
    await page.locator('#endOverlay:not([hidden]) .first-capture:not([hidden])').waitFor();
    const end=await state();assert.equal(end.session.status,'won');assert.equal(end.session.usedTools,number===5);
    assert.equal(end.session.revives,0);assert.ok(end.grid.every(c=>c===-1));assert.equal(end.animationAudit.duplicatePixels,0);
    await page.screenshot({path:resolve(out,number+'-win.png')});
    report.wins.push({number,levelId:entry.levelId,animalId:entry.animalId,steps:entry.proof.path.length,session:end.session.id,tools:end.session.usedTools,slots:end.slots.length,firstUnlock:true});
    await page.locator('#endHome').tap();await page.waitForSelector('body:not(.screen-game)');
    await page.reload();await ready();await page.locator('#frontCollection').tap();
    assert.equal(await page.locator('[data-animal-id="'+entry.animalId+'"]').getAttribute('data-state'),'unlocked');
    await page.locator('#collectionPage [data-home]').tap();
  }
  assert.equal(report.wins.length,7);assert.deepEqual(report.errors,[]);report.passed=true;
}finally{await writeFile(resolve(out,'result.json'),JSON.stringify(report,null,2));await browser.close();await server.close();}
