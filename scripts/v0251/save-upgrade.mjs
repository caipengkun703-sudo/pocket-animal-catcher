import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {staticHost} from '../v0250/static-host.mjs';
import {base,read,write} from './common.mjs';
import {EXPERT_DATABASE} from '../../packages/operations/player-store.mjs';

const site=await staticHost({directory:process.argv[2]??'player-dist'}),browser=await chromium.launch({channel:'chrome'});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
const page=await context.newPage(),url=site.url+'?diagnostics=1',errors=[];
page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
const ready=()=>page.locator('#bundledContentStatus[data-offline-ready=true]').waitFor({state:'attached',timeout:60000});
const state=()=>page.locator('#runtimeInspection').textContent().then(JSON.parse);
const player=()=>page.evaluate(async name=>{
 const db=await new Promise((ok,no)=>{const q=indexedDB.open(name);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
 try{return await new Promise((ok,no)=>{const q=db.transaction('player').objectStore('player').get('current');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});}finally{db.close();}
},EXPERT_DATABASE);
async function pick(col){
 const size=(await state()).queue.flat().length;
 await page.locator('#queue > *').nth(col).tap();await page.waitForFunction(n=>{const s=JSON.parse(document.querySelector('#runtimeInspection').textContent);
 return s.queue.flat().length<n&&!s.active&&!s.arrivals&&!document.querySelector('.flight,.pixel-flight,.departing');},size);
}
async function start(entry){await page.locator('#frontLevels').click();await page.locator('[data-level-id="'+entry.levelId+'"]').click();await page.waitForSelector('body.screen-game');}
try{
 await page.goto(url);await ready();await page.getByRole('button',{name:'跳过教学',exact:true}).click();
 await start(base[0]);for(const col of base[0].proof.path)await pick(col);
 await page.locator('#endHome').click();const prior=await player();assert.ok(prior.unlocked[base[0].animalId]);
 await start(base[1]);await pick(base[1].proof.path[0]);const partial=await state();
 await site.switchDirectory('stage1-dist');
 await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();if(r.waiting)return;
   const w=r.installing;if(!w)throw Error('No pending upgrade');await new Promise((ok,no)=>{const run=()=>{if(w.state==='installed')ok();if(w.state==='redundant')no(Error('Install failed'));};w.addEventListener('statechange',run);run();});});
 assert.deepEqual((await state()).queue,partial.queue);
 await page.goto('about:blank');await page.goto(url);await ready();await page.getByRole('button',{name:'继续未结束的挑战'}).click();await page.waitForSelector('body.screen-game');
 const restored=await state();assert.equal(restored.session.id,partial.session.id);assert.deepEqual(restored.grid,partial.grid);assert.deepEqual(restored.queue,partial.queue);assert.deepEqual(await player(),prior);
 for(const c of base[1].proof.path.slice(1))await pick(c);await page.locator('#endHome').click();
 const newer=read('campaign/v0251/stage1/levels/003.json');await start(base[2]);
 await page.waitForFunction(v=>{const el=document.querySelector('#runtimeInspection');return el&&JSON.parse(el.textContent).session?.version===v;},newer.version);
 const fresh=await state();assert.deepEqual(fresh.queue,newer.level.queue);assert.equal(fresh.session.bundledRelease.releaseId,2);
 const now=await player();assert.deepEqual(now.unlocked[base[0].animalId],prior.unlocked[base[0].animalId]);assert.ok(now.completed[base[1].levelId]);assert.deepEqual(errors,[]);
 write('docs/v0251/save-upgrade.json',{passed:true,browser:browser.version(),oldCompleted:base[0].levelId,pinnedAcrossUpgrade:base[1].levelId,
   oldSessionVersion:restored.session.version,unchangedQueueAndGrid:true,oldCollectionPreserved:true,newSessionLevel:newer.levelId,newLevelVersion:newer.version,release:2});
}finally{await browser.close();await site.close();}
