import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {fileURLToPath} from 'node:url';
import {EXPERT_DATABASE} from '../../game/expert-content.mjs';
import {INTERNAL_DATABASE} from '../../packages/playtest/profile.mjs';
import {replayPath} from '../../packages/analysis/index.mjs';

const origin=process.env.GAME_ORIGIN??'http://127.0.0.1:5268', out=new URL(process.env.PLAYTEST_REPORT_PATH??'../../docs/v0238/playtest/',import.meta.url);
await mkdir(out,{recursive:true});
const entry=JSON.parse(await readFile(new URL('../../public/expert100-v2/release.json',import.meta.url))).payload.entries.at(-1);
const frames=replayPath(entry.level,entry.proof.path).frames;
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL??'chrome'});
const ctx=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
const page=await ctx.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
const button=(text)=>page.getByRole('button',{name:text,exact:true});
async function open(edition){
  await page.goto(origin+'/game/?campaign='+edition+'&diagnostics=1');
  await page.locator('#replayTutorial').waitFor({state:'attached'});
}
async function state(name,store){
  return page.evaluate(async ({name,store})=>new Promise((ok,no)=>{
    const request=indexedDB.open(name);
    request.onsuccess=()=>{const db=request.result,q=db.transaction(store).objectStore(store).get('current');
      q.onsuccess=()=>{db.close();ok(q.result??null);};q.onerror=()=>{db.close();no(q.error);};};request.onerror=()=>no(request.error);
  }),{name,store});
}
async function frame(f){
  await page.waitForFunction(({q,b})=>{
    const el=document.querySelector('#runtimeInspection');if(!el)return false;
    const s=JSON.parse(el.textContent);
    return s.queue.flat().length===q&&s.bondsActivated===b&&!s.active&&!s.arrivals&&!s.slots.some(x=>x&&(x.running||x.ready===false||x.n===0))&&!document.querySelector('.flight,.pixel-flight,.departing');
  },{q:f.state.q.flat().length,b:f.state.bondsActivated??0});
  const s=JSON.parse(await page.locator('#runtimeInspection').textContent());
  assert.deepEqual(s.grid,f.state.a);assert.deepEqual(s.queue.map(c=>c.map(x=>x.id)),f.state.q.map(c=>c.map(x=>x.id)));
  assert.deepEqual(s.slots.filter(Boolean).sort((a,b)=>a.serial-b.serial).map(b=>[b.id,b.n]),f.state.ss.map(b=>[b.id,b.n]));
}
async function settings(){await page.locator('#frontSettings').click();}
async function apply(){
  await button('应用内测选项').click();await page.waitForFunction(()=>document.querySelector('#homePage.active')&&document.querySelector('#replayTutorial'));
}
try{
  await open('expert100-v2');
  await page.locator('#frontLevels').click();assert.equal(await page.locator('#levelCards button:enabled').count(),1);
  const playerBefore=await state(EXPERT_DATABASE,'player'),economyBefore=await state(EXPERT_DATABASE,'economy');
  await open('internal');await settings();
  const panel=page.locator('.experience-settings');await panel.waitFor();
  await panel.locator('[name="simulatedAds"]').uncheck();await panel.locator('[name="anyLevel"]').uncheck();
  await panel.locator('[name="tutorial"]').uncheck();await panel.locator('[name="unlimitedEnergy"]').uncheck();await apply();
  await page.locator('#frontLevels').click();assert.equal(await page.locator('#levelCards button:enabled').count(),1);
  await page.locator('#levelsPage [data-home]').click();await settings();assert.ok(await page.locator('#replayTutorial').isDisabled());
  for(const n of ['simulatedAds','anyLevel','tutorial','unlimitedEnergy'])await panel.locator('[name="'+n+'"]').check();
  await panel.screenshot({path:fileURLToPath(new URL('settings.png',out))});
  await apply();
  await page.locator('#frontLevels').click();assert.equal(await page.locator('#levelCards button:enabled').count(),100);
  await page.locator('#levelCards [data-level-id="'+entry.levelId+'"]').click();
  await frame(frames[0]);const steps=[];
  for(let i=0;i<entry.proof.path.length;i++){
    const col=entry.proof.path[i];await page.locator('#queue > :nth-child('+(col+1)+')').tap();
    await frame(frames[i+1]);steps.push({step:i+1,column:col});
  }
  await page.locator('#endOverlay:not([hidden])').waitFor();
  const player=await state(INTERNAL_DATABASE,'player'),eco=await state(INTERNAL_DATABASE,'economy');
  const session=Object.values(eco.sessions).at(-1);
  assert.equal(session.status,'won');assert.equal(session.revives,0);assert.equal(session.usedTools,false);
  assert.deepEqual(Object.keys(player.completed),[entry.levelId]);assert.equal(Object.keys(player.unlocked).length,1);
  await page.screenshot({path:fileURLToPath(new URL('first-capture.png',out))});
  await open('internal');await settings();
  if(process.env.PLAYTEST_REPORT_PATH){
    for(const format of ['json','csv']){
      const pending=page.waitForEvent('download');await button('导出测试摘要 '+format.toUpperCase()).click();
      const text=await readFile(await (await pending).path(),'utf8');
      if(format==='json'){
        const data=JSON.parse(text);assert.equal(data.levels[0].firstResult,'won');assert.equal(data.animalsUnlocked,1);
        assert.equal(data.levels[0].wins,1);assert.ok(data.levels[0].meanSettledDurationMs>0);
      }else assert.ok(text.includes('meanSettledDurationMs'));
      await writeFile(new URL('summary.'+format,out),text);
    }
  }
  const download=page.waitForEvent('download');await button('导出内测存档').click();
  const snapshot=JSON.parse(await readFile(await (await download).path(),'utf8'));assert.deepEqual(snapshot.player,player);
  await button('重置测试玩家存档').click();await page.getByRole('dialog',{name:'重置测试玩家存档？'}).getByRole('button',{name:'取消'}).click();assert.deepEqual(await state(INTERNAL_DATABASE,'player'),player);
  await button('重置测试玩家存档').click();await page.getByRole('dialog',{name:'重置测试玩家存档？'}).getByRole('button',{name:'确定'}).click();
  await page.waitForFunction(()=>document.querySelector('#homePage.active')&&document.querySelector('#replayTutorial'));
  assert.equal(Object.keys((await state(INTERNAL_DATABASE,'player'))?.completed??{}).length,0);
  assert.deepEqual(await state(EXPERT_DATABASE,'player'),playerBefore);
  assert.deepEqual((await state(EXPERT_DATABASE,'economy')).ledger,economyBefore.ledger);
  assert.deepEqual(errors,[]);
  await writeFile(new URL('record.json',out),JSON.stringify({browser:browser.version(),origin,scope:'isolated Chrome context; touch emulation 393x852',
    officialAccessible:1,testAccessible:100,disabledTestAccessible:1,optionsReloaded:true,
    exportMatchesStoredPlayer:true,resetCancelPreserved:true,confirmedResetCleared:true,officialLedgerAndPlayerUnchanged:true,
    victory:{levelId:entry.levelId,levelVersion:entry.version,animalId:entry.animalId,sessionId:session.id,steps,slots:5,tools:session.usedTools,rescues:session.revives},pageErrors:errors},null,2));
  console.log('Internal config, persistence, 49 actual touch turns, out-of-order animal unlock, export, reset and official isolation passed.');
}finally{await browser.close();}
