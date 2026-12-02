import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {staticHost} from '../v0250/static-host.mjs';
import {EXPERT_DATABASE} from '../../packages/operations/player-store.mjs';
import {emptyPlayer} from '../../packages/operations/model.mjs';
const output='docs/cartoon-gallery-full/';
const read=async file=>JSON.parse(await readFile(file,'utf8'));
const entries=(await read('public/expert100-v2/release.json')).payload.entries;
const entry=entries.slice().sort((a,b)=>a.sortOrder-b.sortOrder)[0];
const {animals}=await read('assets/cartoon-gallery/catalog.json');
const site=await staticHost({directory:process.argv[2]??'../animal-catcher-cartoon-gallery-batch1/player-dist'});
const browser=await chromium.launch({channel:'chrome'});
const report={browser:browser.version(),viewport:[390,844],platform:'Windows, simulated touch, Chromium',checks:[],errors:[]};
const url=site.url+'?diagnostics=1';
function check(message){report.checks.push(message);console.log(new Date().toISOString(),message);}
const timeout=(work,ms,label)=>new Promise((ok,no)=>{
 const timer=setTimeout(()=>no(Error('Timeout: '+label)),ms);
 work.then(ok,no).finally(()=>clearTimeout(timer));
});
async function setup(context){
 const page=await context.newPage();page.setDefaultTimeout(25000);page.on('pageerror',e=>report.errors.push(e.message));
 page.on('dialog',d=>d.accept());await page.goto(url);
 await page.locator('#bundledContentStatus[data-content-ready=true]').waitFor({state:'attached',timeout:60000});
 const skip=page.getByRole('button',{name:'跳过教学',exact:true});if(await skip.isVisible())await skip.tap();
 return page;
}
async function win(page){
 await page.locator('#frontLevels').tap();await page.locator('[data-level-id="'+entry.levelId+'"]').tap();await page.waitForSelector('body.screen-game');
 for(const col of entry.proof.path){
   const size=await page.locator('#runtimeInspection').evaluate(e=>JSON.parse(e.textContent).queue.flat().length);
   await page.locator('#queue > *').nth(col).tap();
   await page.waitForFunction(n=>{const s=JSON.parse(document.querySelector('#runtimeInspection').textContent);return s.queue.flat().length<n&&!s.active&&!s.arrivals&&!document.querySelector('.flight,.pixel-flight,.departing');},size);
 }
 await page.locator('#endHome').waitFor();
}
async function saved(page){
 return page.evaluate(async name=>{const db=await new Promise((ok,no)=>{const q=indexedDB.open(name);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
 try{return await new Promise((ok,no)=>{const q=db.transaction('player').objectStore('player').get('current');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});}finally{db.close();}
 },EXPERT_DATABASE);
}
const options={viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'};
async function verifyDisplayed(image,expected){
 const actual=await image.evaluate(async img=>{
   await img.decode();
   const bytes=await (await fetch(img.currentSrc)).arrayBuffer();
   const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
   return {width:img.naturalWidth,height:img.naturalHeight,hash:Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')};
 });
 assert.deepEqual(actual,{width:512,height:512,hash:expected});
}
try{
 const legacy=await browser.newContext({...options,serviceWorkers:'block'});
 let page=await setup(legacy);await win(page);
 const prior=await saved(page);assert.ok(prior.unlocked[entry.animalId]);
 await page.locator('#endHome').tap();await page.close();await site.switchDirectory('player-dist');
 page=await setup(legacy);await page.locator('#frontCollection').tap();
 const oldCard=page.locator('[data-animal-id="'+entry.animalId+'"]');
 assert.equal(await oldCard.getAttribute('data-state'),'unlocked');await oldCard.locator('.cartoon-art').evaluate(img=>img.decode());
 assert.deepEqual(await saved(page),prior);check('old public player win and unchanged IDB collection after full cartoon gallery same-origin upgrade');
 await legacy.close();
 const ctx=await browser.newContext(options);page=await setup(ctx);
 await page.locator('#frontCollection').tap();const cards=page.locator('#animalCards');
 assert.equal(await cards.locator('button').count(),100);
 for(const category of [...new Set(animals.map(a=>a.category))]){
   await page.locator('.album-filters button').filter({hasText:category}).tap();assert.equal(await cards.locator('button').count(),25);
   for(const animal of animals.filter(a=>a.category===category)){
     const card=cards.locator('[data-animal-id="'+animal.animalId+'"]');
     assert.equal(await card.getAttribute('data-state'),'locked');assert.equal(await card.locator('small').textContent(),'?');
     await card.scrollIntoViewIfNeeded();await card.locator('img').evaluate(img=>img.decode());await card.tap();
     await verifyDisplayed(page.locator('dialog[open] img'),animal.assets.silhouette.sha256);
     assert.ok(await page.locator('dialog[open]').getByText(/通关任一关联关卡/).count());
     await page.locator('dialog[open]').getByRole('button',{name:'关闭'}).tap();
   }
 }
 check('all four categories, 100 cards, 100 locked silhouettes and 100 details');
 report.albumTiming=await timeout(page.evaluate(async()=>{
   const samples=[];
   for(let i=0;i<10;i++){
     const start=performance.now();
     document.querySelectorAll('.album-filters button')[i%2].click();
     const images=Array.from(document.querySelectorAll('#animalCards img')).slice(0,9);
     await Promise.all(images.map(image=>image.decode()));
     await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
     samples.push(Math.round((performance.now()-start)*10)/10);
   }
   return {firstNineImagesAfterLocalInstallMs:samples,medianMs:samples.slice().sort((a,b)=>a-b)[5]};
 }),20000,'album decode timing');
 // Leave a different category selected to check where the capture link takes the player.
 await page.locator('.album-filters button').filter({hasText:'海洋动物'}).tap();
 await page.locator('#collectionPage [data-home]').tap();
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.evaluate(()=>{window.galleryMotions=[];document.addEventListener('animationstart',e=>{if(e.animationName.startsWith('gallery-'))window.galleryMotions.push(e.animationName);});});
 await win(page);
 const first=page.locator('.first-capture:not([hidden])');await first.locator('.cartoon-art').evaluate(img=>img.decode());
 await page.waitForFunction(()=>window.galleryMotions.includes('gallery-arrive')&&window.galleryMotions.includes('gallery-glint'));
 assert.equal(await page.locator('#endMessage').textContent(),'已加入动物图鉴');assert.equal(await first.locator('h3').textContent(),'小鸡');
 await first.locator('.cartoon-art').evaluate(img=>Promise.all(img.getAnimations().map(a=>a.finished)));await page.screenshot({path:output+'first-capture.png'});
 await page.locator('#endSecondary').tap();await page.locator('#collectionPage.active').waitFor();
 await cards.locator('[data-animal-id="'+entry.animalId+'"] img').evaluate(img=>img.decode());
 assert.match(await page.locator('#collectedText').textContent(),/1 \/ 100/);
 await page.screenshot({path:output+'mobile-album.png'});
 await cards.locator('[data-animal-id="'+entry.animalId+'"]').tap();await page.locator('dialog[open] img').evaluate(img=>img.decode());
 // Allow the native touch highlight and opening transition to finish.
 await page.waitForTimeout(450);await page.screenshot({path:output+'mobile-detail.png'});await page.locator('dialog[open] button').tap();await page.locator('#collectionPage [data-home]').tap();
 check('first capture after real queue clicks, animated portrait, opt-in detail and category progress');
 console.log('Starting repeat win');await page.emulateMedia({reducedMotion:'reduce'});await win(page);console.log('Repeat win settled');assert.equal(await first.count(),0);
 assert.equal(Object.keys((await saved(page)).unlocked).length,1);await page.locator('#endHome').tap();
 await page.locator('#bundledContentStatus[data-offline-ready=true]').waitFor({state:'attached',timeout:60000});
 console.log('Offline worker ready');await ctx.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});console.log('Offline page reloaded');
 await page.locator('#bundledContentStatus[data-content-ready=true]').waitFor({state:'attached',timeout:60000});
 await page.locator('#frontCollection').tap();await page.locator('#collectionPage.active').waitFor();
 await timeout(cards.locator('.unlocked .cartoon-art').first().evaluate(img=>img.decode()),25000,'offline unlocked image');
 await page.setViewportSize({width:320,height:568});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 check('repeat win stays ordinary, offline reload restores portrait and collection, 320px page fits');
 await ctx.close();
 // Isolated fixture for the visual review of all unlocked cards. Real first/repeat wins were checked above.
 const fixtureContext=await browser.newContext(options),fixturePage=await setup(fixtureContext),fixture=emptyPlayer();
 for(const row of entries){
   const firstAt='2000-01-01T00:00:00.000Z';
   fixture.completed[row.levelId]={animalId:row.animalId,version:row.version,usedTools:false,firstAt};
   fixture.unlocked[row.animalId]={levelId:row.levelId,firstAt};
 }
 await fixturePage.evaluate(async({name,fixture})=>{
   const db=await new Promise((ok,no)=>{const r=indexedDB.open(name);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
   try{await new Promise((ok,no)=>{const tx=db.transaction('player','readwrite');tx.objectStore('player').put(fixture,'current');tx.oncomplete=ok;tx.onabort=()=>no(tx.error);});}finally{db.close();}
 },{name:EXPERT_DATABASE,fixture});
 await fixturePage.reload();await fixturePage.locator('#bundledContentStatus[data-content-ready=true]').waitFor({state:'attached'});
 await fixturePage.locator('#frontCollection').tap();
 assert.match(await fixturePage.locator('#collectedText').textContent(),/100 \/ 100/);
 for(const category of [...new Set(animals.map(a=>a.category))]){
   await fixturePage.locator('.album-filters button').filter({hasText:category}).tap();
   const members=animals.filter(a=>a.category===category);
   for(const a of members){
     const card=fixturePage.locator('#animalCards [data-animal-id="'+a.animalId+'"]');
     assert.equal(await card.getAttribute('data-state'),'unlocked');
     await card.scrollIntoViewIfNeeded();await verifyDisplayed(card.locator('img'),a.assets.collection.sha256);
   }
 }
 await fixturePage.locator('.album-filters button').filter({hasText:'森林动物'}).tap();await fixturePage.locator('#collectedText').scrollIntoViewIfNeeded();
 await fixturePage.screenshot({path:output+'full-collection-fixture.png'});
 await fixtureContext.close();check('separate full-collection fixture displayed all 100 portrait SHA-256 values correctly');
 report.stepsPerWin=entry.proof.path.length;assert.deepEqual(report.errors,[]);report.accepted=true;
}finally{await writeFile(output+'browser.json',JSON.stringify(report,null,2));await browser.close();await site.close();}
