import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';
import {servePlayer} from '../../scripts/v0242/serve-player.mjs';
import {EXPERT_DATABASE} from '../../packages/operations/player-store.mjs';
import {emptyPlayer} from '../../packages/operations/model.mjs';
const [directory,version]=process.argv.slice(2);if(!directory||!['before','after'].includes(version))throw Error('Supply player-dist directory and before or after.');
const dest=resolve('docs/v0262.1/ui/'+version);await mkdir(dest,{recursive:true});
const entries=JSON.parse(await readFile('public/expert100-v2/release.json','utf8')).payload.entries.sort((a,b)=>a.sortOrder-b.sortOrder);
const server=await servePlayer({directory:resolve(directory),port:0});
const browser=await chromium.launch({channel:'chrome'}),context=await browser.newContext({viewport:{width:390,height:757},isMobile:true,hasTouch:true,serviceWorkers:'block'});
const page=await context.newPage(),issues=[];page.on('pageerror',e=>issues.push(e.message));
const report={environment:'Windows local production web build, Chromium '+browser.version()+', 390×757, emulated touchscreen',levelId:entries[4].levelId,fixture:'Only the first four completions and their animal collections are seeded.',inputs:[],shots:[],issues};
async function home(){
  await page.goto(server.origin+'/play/?diagnostics=1');
  await page.locator('#replayTutorial').waitFor({state:'attached'});
  const skip=page.getByRole('button',{name:'跳过教学',exact:true});if(await skip.isVisible())await skip.tap();
  await page.locator('#frontStart:enabled').waitFor();
}
const state=()=>page.locator('#runtimeInspection').textContent().then(JSON.parse);
async function shot(name){
  await page.screenshot({path:join(dest,'web-'+name+'.png')});report.shots.push(name);
  return page.evaluate(()=>{const q=document.querySelector('#queue');return {ballElements:[...q.querySelectorAll('button[data-pick]')].map(el=>({id:+el.dataset.pick,hint:el.dataset.bondHint||null})),paths:[...q.querySelectorAll('.bond-lines path')].map(el=>el.getAttribute('d'))};});
}
try{
  await home();const fixture=emptyPlayer(),firstAt=new Date(0).toISOString();
  for(const e of entries.slice(0,4)){fixture.completed[e.levelId]={animalId:e.animalId,version:e.version,usedTools:false,firstAt};fixture.unlocked[e.animalId]={levelId:e.levelId,firstAt};}
  await page.evaluate(async({fixture,name})=>{
    const db=await new Promise((ok,no)=>{const q=indexedDB.open(name);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
    try{await new Promise((ok,no)=>{const tx=db.transaction('player','readwrite');tx.objectStore('player').put(fixture,'current');tx.oncomplete=ok;tx.onabort=()=>no(tx.error);});}finally{db.close();}
  },{fixture,name:EXPERT_DATABASE});
  await home();await page.locator('#frontLevels').tap();await page.locator('[data-level-id="'+entries[4].levelId+'"]').tap();await page.locator('#queue .bond-lines path').first().waitFor();
  await page.waitForTimeout(420);report.opening=await shot('005-opening');
  for(const c of [2,2,1,2,1,3,3,4,3,2]){
    const before=(await state()).queue.flat().length;await page.locator('#queue > *').nth(c-1).tap();report.inputs.push(c);
    await page.waitForFunction(n=>{const s=JSON.parse(document.querySelector('#runtimeInspection').textContent);return s.queue.flat().length<n&&!s.active&&!s.arrivals&&!document.querySelector('.flight,.pixel-flight,.departing');},before);
  }
  await page.waitForTimeout(320);const s=await state();
  assert.equal(s.queue.flat().length,33);assert.equal(s.grid.filter(x=>x>=0).length,414);assert.deepEqual(s.queue[1].map(b=>[b.id,b.bond]),[[26,25],[34,33]]);
  report.progress=await shot('005-progress');
  if(version==='after')assert.deepEqual(report.progress.ballElements.filter(b=>b.id===26||b.id===34).map(b=>[b.id,b.hint]),[[26,'→3'],[34,'1←']]);
  assert.deepEqual(issues,[]);report.passed=true;
}finally{
  await writeFile(join(dest,'web-record.json'),JSON.stringify(report,null,2)+'\n');await browser.close();await server.close();
}
