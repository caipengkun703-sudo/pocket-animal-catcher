import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {staticHost} from './static-host.mjs';
const previous=process.argv[2];if(!previous)throw Error('Pass the V0.24.3 player-dist directory');
let corrupt=false;
const site=await staticHost({directory:previous,intercept:(name,b)=>corrupt&&name==='media/home.mp3'?Buffer.from('incomplete deployment'):b});
const browser=await chromium.launch({channel:'chrome'});
const context=await browser.newContext({reducedMotion:'reduce'});let page=await context.newPage();
const result={browser:browser.version(),steps:[]};
const state=()=>page.locator('#runtimeInspection').textContent().then(JSON.parse);
const ready=()=>page.locator('#bundledContentStatus[data-offline-ready=true]').waitFor({state:'attached',timeout:45000});
async function update(expected){
 return page.evaluate(async expected=>{
   const r=await navigator.serviceWorker.getRegistration();
   if(r.waiting && expected==='installed')return 'installed';
   return new Promise((ok,no)=>{
     const timeout=setTimeout(()=>no(Error('Worker did not reach '+expected)),30000);
     const ended=worker=>{if(worker.state===expected){clearTimeout(timeout);ok(worker.state);}};
     r.addEventListener('updatefound',()=>{const w=r.installing;w.addEventListener('statechange',()=>ended(w));ended(w);},{once:true});
     r.update().catch(no);
   });
 },expected);
}
async function reopen(){
 // Give the waiting worker its normal activation opportunity by closing the last controlled document.
 await page.goto('about:blank');await page.goto(site.url+'?diagnostics=1');await ready();
}
try{
 await page.goto(site.url+'?diagnostics=1');await ready();await page.getByRole('button',{name:'跳过教学',exact:true}).click();
 await page.locator('#frontStart').click();await page.waitForSelector('body.screen-game');await page.locator('#queue button:enabled').first().click();
 await page.waitForFunction(()=>!document.getElementById('hint').disabled&&!document.querySelector('.flight,.pixel-flight'));
 const first=await state(),oldCache=await page.evaluate(()=>caches.keys());await site.switchDirectory('player-dist');corrupt=true;
 assert.equal(await update('redundant'),'redundant');assert.deepEqual(await page.evaluate(()=>caches.keys()),oldCache);
 await context.setOffline(true);await page.reload();await ready();await page.getByRole('button',{name:'继续未结束的挑战'}).click();
 assert.deepEqual((await state()).grid,first.grid);await context.setOffline(false);corrupt=false;
 assert.equal(await update('installed'),'installed');assert.deepEqual((await state()).grid,first.grid);
 result.steps.push('Failed upgrade retained old cache; offline restored the original challenge; valid update waited while it was open.');
 await reopen();await page.getByRole('button',{name:'继续未结束的挑战'}).click();await page.waitForSelector('body.screen-game');const next=await state();
 assert.equal(next.session.id,first.session.id);assert.deepEqual(next.grid,first.grid);
 assert.ok(await page.locator('#settingsPage').getByRole('button',{name:'玩家反馈',includeHidden:true}).count());
 await site.switchDirectory(previous);assert.equal(await update('installed'),'installed');await reopen();
 await page.getByRole('button',{name:'继续未结束的挑战'}).click();assert.equal((await state()).session.id,first.session.id);
 assert.deepEqual((await state()).grid,first.grid);result.steps.push('Activated 0.25.0 and redeployed 0.24.3 at the same origin; session ID and board survived both transitions.');
 result.passed=true;
} catch(e){result.failure=e.message;throw e;}
finally{await writeFile('docs/v0250/update.json',JSON.stringify(result,null,2));await browser.close();await site.close();}
