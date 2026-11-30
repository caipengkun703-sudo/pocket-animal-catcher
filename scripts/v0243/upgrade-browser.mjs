import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {servePlayer} from '../v0242/serve-player.mjs';
if(!process.argv[2])throw Error('请提供 V0.24.2 的 player-dist 路径');
const path=JSON.parse(await readFile('campaign/expert100-v2/proofs/001.json','utf8')).path;
const browser=await chromium.launch({channel:'chrome'});
let server=await servePlayer({directory:process.argv[2],port:0});
const port=Number(new URL(server.origin).port);
try {
 const ctx=await browser.newContext({reducedMotion:'reduce',serviceWorkers:'block'});
 // Isolate the storage migration: fetch each shell directly, retain the same origin and IndexedDB.
 let page=await ctx.newPage();
 const visit=async()=>{await page.goto(server.origin+'/play/?diagnostics=1');await page.locator('#replayTutorial').waitFor({state:'attached'});};
 const state=()=>page.locator('#runtimeInspection').textContent().then(JSON.parse);
 async function pick(col){
   const old=(await state()).queue.flat().length;await page.locator('#queue > *').nth(col).click();
   await page.waitForFunction(n=>{const s=JSON.parse(document.querySelector('#runtimeInspection').textContent);return s.queue.flat().length<n&&!s.active&&!s.arrivals&&!document.querySelector('.flight,.pixel-flight,.departing');},old);
 }
 await visit();await page.getByRole('button',{name:'跳过教学',exact:true}).click();await page.locator('#frontStart').click();await page.waitForSelector('body.screen-game');
 await pick(path[0]);const before=await state();await page.close();await server.close();server=await servePlayer({port});page=await ctx.newPage();
 await visit();await page.getByRole('button',{name:'继续未结束的挑战'}).click();await page.waitForSelector('body.screen-game');
 const resumed=await state();assert.equal(before.session.id,resumed.session.id);for(const k of ['queue','grid','slots','rescueSlots'])assert.deepEqual(resumed[k],before[k]);
 for(const col of path.slice(1))await pick(col);
 await page.locator('#endOverlay:not([hidden]) .first-capture:not([hidden])').waitFor();
 const end=await state();assert.equal(end.session.status,'won');
 await page.locator('#endRetry').click();await page.waitForFunction(()=>document.body.classList.contains('screen-game')&&document.getElementById('level').textContent.includes('第 2 '));
 const next=await state();assert.notEqual(next.session.bundledRelease.sha256,before.session.bundledRelease.sha256);
 await writeFile('docs/v0243/upgrade.json',JSON.stringify({passed:true,browser:browser.version(),oldRelease:before.session.bundledRelease,
   resumedSession:resumed.session.id,verifiedFields:['queue','grid','slots','rescueSlots'],wonAfterUpgrade:true,newChallenge:next.session.levelId,newRelease:next.session.bundledRelease,serviceWorkers:'blocked for controlled shell replacement'},null,2));
}finally{await browser.close();await server.close();}
