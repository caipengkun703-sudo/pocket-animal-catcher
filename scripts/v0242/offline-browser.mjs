// Cold-load only the isolated production player. Then stop the file server AND take Chrome offline.
import assert from 'node:assert/strict';
import {servePlayer} from './serve-player.mjs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {EXPERT_DATABASE} from '../../packages/operations/player-store.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const out=resolve(process.env.OFFLINE_REPORT_DIR||resolve(root,'docs/v0242/browser'));
await mkdir(out,{recursive:true});
const original=JSON.parse(await readFile(resolve(root,'public/expert100-v2/release.json'),'utf8')).payload;
const entries=original.entries.slice().sort((a,b)=>a.sortOrder-b.sortOrder);
const stage=process.env.STAGE1_ACCEPTANCE==='1',challengeCount=stage?10:8;
if(stage)for(let i=0;i<10;i++){
  const update=JSON.parse(await readFile(resolve(root,'campaign/v0251/stage1/levels/'+String(i+1).padStart(3,'0')+'.json'),'utf8'));
  assert.equal(entries[i].levelId,update.levelId);entries[i]=update;
}
const paths=new Set(), forbidden=[], errors=[];
const server=await servePlayer({port:0,directory:stage?resolve(root,'stage1-dist'):undefined,onRequest(path){
  paths.add(path);if(!path.startsWith('/play/')&&path!=='/favicon.ico')forbidden.push(path);
}});
const origin=server.origin;
const stop=()=>server.close();
const report={started:new Date().toISOString(),platform:process.platform,origin,entry:'/play/?diagnostics=1',wins:[],screenshots:[],errors,forbidden};
let browser;
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  report.browser=browser.version();
  const context=await browser.newContext({viewport:{width:430,height:932},reducedMotion:'reduce',locale:'zh-CN'});
  const page=await context.newPage();page.setDefaultTimeout(22000);
  await context.addInitScript(()=>{window.toneNodes=0;const proto=globalThis.BaseAudioContext.prototype,create=proto.createOscillator;proto.createOscillator=function(...args){window.toneNodes++;return create.apply(this,args);};});
  page.on('pageerror',error=>errors.push(error.message));
  context.on('request',r=>{const u=new URL(r.url());if(['http:','https:'].includes(u.protocol)&&(u.origin!==origin||u.pathname.startsWith('/api/')))forbidden.push(u.origin+u.pathname);});
  page.on('dialog',d=>d.accept());
  const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
  const shot=async name=>{await page.screenshot({path:resolve(out,name+'.png')});report.screenshots.push(name+'.png');};
  async function readStore(){return page.evaluate(async(dbName)=>{
    const db=await new Promise((ok,fail)=>{const r=indexedDB.open(dbName);r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
    try{return await Promise.all(['player','economy'].map(s=>new Promise((ok,fail)=>{const r=db.transaction(s).objectStore(s).get('current');r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);})));}
    finally{db.close();}
  },EXPERT_DATABASE);}
  const runtime=()=>page.locator('#runtimeInspection').textContent().then(JSON.parse);
  const closeDialog=scope=>button('关闭',scope).click();
  const ready=async()=>{await page.locator('#bundledContentStatus[data-offline-ready=true]').waitFor({state:'attached',timeout:90000});await page.locator('#replayTutorial').waitFor({state:'attached',timeout:90000});assert.equal(await page.locator('#levelCards [data-level-id]').count(),100);};
  await page.goto(origin+report.entry);await ready();
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  assert.equal(await page.locator('#homeAnimal img').evaluate(async img=>{await img.decode();return img.naturalWidth;}),512);
  await shot('01-cold-start');
  await context.setOffline(true);await stop();await page.reload({waitUntil:'domcontentloaded'});await ready();
  assert.equal(await page.evaluate(()=>navigator.onLine),false);
  report.staticServerStopped=!server.running;report.navigatorOnline=false;
  const [beforePlayer,beforeEconomy]=await readStore();
  const tut=page.locator('#interactiveTutorial');
  const tap=async id=>tut.locator('[data-ball-id="'+id+'"]').click();
  await button('开始教学').click();
  await tap(1);await tap(2);await button('下一课',tut).click();
  await tap(1);await tap(2);await button('下一课',tut).click();
  for(const id of [1,2,3,4,5])await tap(id);
  assert.equal(await tut.getAttribute('data-outcome'),'lose');await button('再试一次',tut).click();
  for(const id of [6,1,2,3,4,5])await tap(id);
  await button('下一课',tut).click();
  await page.evaluate(()=>{window.offlineTutorialPeak=0;new MutationObserver(()=>{
    const active=new Set([...document.querySelectorAll('.tut-particle')].map(n=>n.dataset.ballId));
    window.offlineTutorialPeak=Math.max(window.offlineTutorialPeak,active.size);
  }).observe(document.querySelector('.tut-fx'),{childList:true});});
  for(const id of [1,2,3,4])await tap(id);
  report.tutorialPeak=await page.evaluate(()=>window.offlineTutorialPeak);
  await button('下一课',tut).click();for(const id of [1,3,4,5])await tap(id);
  await button('练习救援',tut).click();assert.equal(await tut.locator('[data-zone=rescue] .tut-face').count(),2);assert.doesNotMatch(await tut.locator('[data-zone=rescue]').innerText(),/等待/);report.rescueLabelsChecked=true;await button('练习随手拿',tut).click();await tap(7);await tap(6);
  await button('完成教学',tut).click();
  const [afterPlayer,afterEconomy]=await readStore();
  assert.deepEqual(afterPlayer,beforePlayer);assert.deepEqual(afterEconomy.inventory,beforeEconomy.inventory);
  assert.deepEqual(afterEconomy.sessions,beforeEconomy.sessions);assert.equal(afterEconomy.energy.value,beforeEconomy.energy.value);
  report.tutorialCompleted=await page.evaluate(()=>JSON.parse(localStorage.getItem('animal-catcher-tutorial-v1:official')).completed);
  assert.equal(report.tutorialCompleted.length,5);
  await page.locator('#frontSound').click();await page.locator('#frontMusic').click();
  const toggles=async()=>Promise.all(['#frontSound','#frontMusic'].map(id=>page.locator(id).getAttribute('aria-pressed')));
  const selected=await toggles();await page.reload({waitUntil:'domcontentloaded'});await ready();assert.deepEqual(await toggles(),selected);report.soundAndMusicPreferences=selected;
  await page.locator('#frontSound').click();await page.locator('#frontMusic').click();
  await page.waitForFunction(()=>{const a=document.getElementById('homeBgm');return !a.paused && a.currentTime>0.05;});
  report.offlineAudio=await page.locator('#homeBgm').evaluate(a=>({duration:a.duration,currentTime:a.currentTime,readyState:a.readyState}));
  await button('广告补充体力').click();await page.locator('.economy-home .economy-message').filter({hasText:'无网络'}).waitFor();assert.match(await page.locator('.economy-home .economy-message').innerText(),/无网络/);
  await button('道具背包').click();await button('广告获取 +1',page.locator('dialog[open]')).first().click();
  await page.locator('dialog[open]').filter({hasText:'无网络'}).waitFor();assert.match(await page.locator('dialog[open]').innerText(),/无网络/);await shot('02-offline-ad');await closeDialog(page.locator('dialog[open]'));
  assert.deepEqual((await readStore())[1].ads,beforeEconomy.ads);
  await button('每日签到').click();await button('领取今日签到').click();await page.getByRole('button',{name:'领取今日签到',disabled:true}).waitFor();assert.equal(await button('领取今日签到').isDisabled(),true);await closeDialog(page.locator('dialog[open]'));
  report.signInCount=(await readStore())[1].signIn.count;assert.equal(report.signInCount,1);
  async function openLevel(i){await page.locator('#frontLevels').click();await page.locator('[data-level-id="'+entries[i].levelId+'"]').click();await page.waitForSelector('body.screen-game');}
  async function selectColumn(col){
    const length=(await runtime()).queue.flat().length;
    await page.locator('#queue > *').nth(col).click();
    await page.waitForFunction(n=>{const s=JSON.parse(document.getElementById('runtimeInspection').textContent);
      return s.queue.flat().length<n&&!s.active&&!s.arrivals&&!document.querySelector('.flight,.pixel-flight');},length);
    assert.doesNotMatch(await page.locator('#slots').innerText(),/等待/);assert.doesNotMatch(await page.locator('#rescueSlots').textContent(),/等待/);
  }
  for(let i=0;i<challengeCount;i++){
    if(i===3)await page.emulateMedia({reducedMotion:'no-preference'});
    await openLevel(i);
    const row=entries[i],proof=row.proof.path;
    if(i===0){
      await selectColumn(proof[0]);const previous=await runtime();await page.reload({waitUntil:'domcontentloaded'});await ready();
      await button('继续未结束的挑战').click();await page.waitForSelector('body.screen-game');
      const restored=await runtime();for(const key of ['grid','queue','slots','rescueSlots'])assert.deepEqual(restored[key],previous[key]);
      assert.equal(restored.session.id,previous.session.id);report.resumedSession=true;
      for(const col of proof.slice(1))await selectColumn(col);
    }else{
      if(i===5){
        const old=(await readStore())[1];await selectColumn(proof[0]);await page.locator('#toolUndo').click();
        await page.waitForFunction(n=>JSON.parse(document.getElementById('runtimeInspection').textContent).queue.flat().length===n,row.level.queue.flat().length);
        await page.locator('#gameHome').click();await page.waitForSelector('body:not(.screen-game)');
        const next=(await readStore())[1];assert.equal(next.inventory.undo,old.inventory.undo-1);assert.equal(next.energy.value,old.energy.value-1);
        report.paidExit={energyBefore:old.energy.value,energyAfter:next.energy.value,undoBefore:old.inventory.undo,undoAfter:next.inventory.undo};
        await openLevel(i);
      }
      for(const col of proof){
        await selectColumn(col);
        if(i===3 && (await runtime()).animationAudit.peakBalls>=2)await page.emulateMedia({reducedMotion:'reduce'});
      }
    }
    await page.locator('.first-capture:not([hidden])').waitFor();const state=await runtime(),[player]=await readStore();
    assert.equal(state.session.status,'won');assert.ok(player.unlocked[row.animalId]);assert.ok(player.completed[row.levelId]);
    report.wins.push({levelId:row.levelId,animalId:row.animalId,steps:proof.length,tools:state.session.usedTools,revives:state.session.revives,parallelPeak:state.animationAudit?.peakBalls??state.animation?.peakBalls});
    if(i===3){assert.equal(state.animationAudit.duplicatePixels,0);assert.ok(state.animationAudit.peakBalls>=2);report.officialParallel={level:4,peakBalls:state.animationAudit.peakBalls,peakParticles:state.animationAudit.peakParticles,duplicatePixels:state.animationAudit.duplicatePixels};await page.emulateMedia({reducedMotion:'reduce'});}
    if(i===0)await shot('03-offline-first-capture');
    await page.locator('#endHome').click();
  }
  await page.locator('#frontCollection').click();await button('图鉴收集奖励').click();
  const claim=button('领取奖励',page.locator('dialog[open]'));assert.equal(await claim.count(),1);
  const old=(await readStore())[1].inventory.undo;await claim.click();await button('已领取').waitFor();
  assert.equal((await readStore())[1].inventory.undo,old+1);assert.equal(await button('已领取').count(),1);
  await shot('04-collection-reward');report.collected=Object.keys((await readStore())[0].unlocked).length;
  assert.equal(report.collected,challengeCount);
  assert.ok(report.tutorialPeak>=2||report.wins.some(w=>w.parallelPeak>=2),'real simultaneous animation was not observed');
  report.offlineAudio.oscillators=await page.evaluate(()=>window.toneNodes);assert.ok(report.offlineAudio.oscillators>0);assert.deepEqual(forbidden,[]);assert.deepEqual(errors,[]);report.passed=true;
} catch(error){report.passed=false;report.failure=error.message;throw error;}
finally{
  report.startedWithStaticFiles=[...paths].sort();report.finished=new Date().toISOString();
  await writeFile(resolve(out,'result.json'),JSON.stringify(report,null,2)+'\n');await browser?.close();await stop();
}
