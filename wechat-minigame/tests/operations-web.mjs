// Capture production reference screens through real touch input in disposable Chrome profiles.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {EXPERT_DATABASE} from '../../packages/operations/player-store.mjs';
import {emptyPlayer} from '../../packages/operations/model.mjs';
import {newEconomy} from '../../packages/economy/model.mjs';
import {validateRecords} from '../../packages/player-save/model.mjs';
import {servePlayer} from '../../scripts/v0242/serve-player.mjs';

const dir=resolve('docs/v0262/comparison/web');
await mkdir(dir,{recursive:true});
const entries=JSON.parse(await readFile('public/expert100-v2/release.json','utf8')).payload.entries.sort((a,b)=>a.sortOrder-b.sortOrder);
const server=await servePlayer({port:0});
const browser=await chromium.launch({channel:'chrome'});
const ctx=await browser.newContext({viewport:{width:390,height:757},deviceScaleFactor:1,hasTouch:true,isMobile:true,serviceWorkers:'block'});
const page=await ctx.newPage();
const report={environment:'Windows desktop Chrome '+browser.version()+', real production web build over loopback, emulated touch, 390×757 CSS px',release:'player-dist',screens:[],errors:[],inputs:[],fixtures:[]};
page.on('pageerror',e=>report.errors.push(e.message));page.on('dialog',d=>d.accept());page.setDefaultTimeout(10000);
const button=name=>page.getByRole('button',{name,exact:true});
const dialog=()=>page.locator('dialog[open]');
async function capture(name){
  await page.waitForTimeout(180);
  const bytes=await page.screenshot({path:resolve(dir,name+'.png')});
  report.screens.push({name,sha256:createHash('sha256').update(bytes).digest('hex')});
  console.log('captured',name);
}
async function home(){
  await page.goto(server.origin+'/play/?diagnostics=1');
  await page.locator('#replayTutorial').waitFor({state:'attached'});
  if(await button('跳过教学').isVisible())await button('跳过教学').tap();
  await page.locator('#frontStart:enabled').waitFor();
}
async function level(index){
  await page.locator('#frontLevels').tap();
  await page.locator('[data-level-id="'+entries[index].levelId+'"]').tap();
}
async function pick(col){
  const queueCount=()=>page.locator('#runtimeInspection').textContent().then(s=>JSON.parse(s).queue.flat().length);
  const old=await queueCount();await page.locator('#queue > *').nth(col).tap();
  await page.waitForFunction(n=>JSON.parse(document.querySelector('#runtimeInspection').textContent).queue.flat().length<n,old);
  await page.waitForFunction(()=>{const s=JSON.parse(document.querySelector('#runtimeInspection').textContent);return !s.active&&!s.arrivals&&!document.querySelector('.flight,.pixel-flight,.departing');});
}
try{
  await home();
  await button('每日签到').tap();await capture('signin');
  await button('领取今日签到').tap();await page.waitForFunction(()=>document.querySelector('dialog[open] button')?.disabled);
  await button('关闭').tap();await button('道具背包').tap();await capture('inventory');
  await button('广告获取 +1').first().tap();
  await dialog().getByText(/无法|不可|未接入|暂|不可用|未发放/).first().waitFor();
  report.productionAd=await dialog().textContent();await capture('ad-unavailable');await button('关闭').tap();
  await page.locator('#frontCollection').tap();
  assert.equal(await page.locator('#animalCards > button').count(),100);
  await page.locator('#animalCards img').first().evaluate(img=>img.decode());await capture('album');
  await page.locator('#animalCards > button').first().tap();
  await dialog().locator('img').evaluate(img=>img.decode());await capture('detail');await button('关闭').tap();
  await button('图鉴收集奖励').tap();await capture('milestones');await button('关闭').tap();await page.locator('#collectionPage [data-home]').tap();
  await level(0);await page.locator('#board .pixel').first().waitFor();
  for(const c of entries[0].proof.path)await pick(c);
  await page.locator('#endOverlay:not([hidden])').waitFor();
  await page.locator('.first-capture img').evaluate(img=>img.decode());await page.waitForTimeout(650);await capture('first-win');
  report.inputs.push({levelId:entries[0].levelId,case:'first win',columns:entries[0].proof.path});
  await page.locator('#endHome').tap();await level(0);await page.locator('#board .pixel').first().waitFor();
  const loss=[0,0,0,0,2];for(const c of loss)await pick(c);
  await button('放弃挑战').waitFor();await capture('rescue');await button('放弃挑战').tap();
  await page.locator('#endOverlay:not([hidden])').waitFor();await page.waitForTimeout(550);await capture('loss');
  report.inputs.push({levelId:entries[0].levelId,case:'rescue offered, abandon, loss',columns:loss});
  await page.locator('#endHome').tap();
  const player=emptyPlayer(),economy=newEconomy(),firstAt=new Date(0).toISOString();economy.energy.value=0;
  for(const e of entries.slice(0,5)){
    player.completed[e.levelId]={animalId:e.animalId,version:e.version,usedTools:false,firstAt};
    player.unlocked[e.animalId]={levelId:e.levelId,firstAt};
  }
  validateRecords({player,economy});
  await page.evaluate(async({name,player,economy})=>{
    const db=await new Promise((ok,no)=>{const q=indexedDB.open(name);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
    try{await new Promise((ok,no)=>{const tx=db.transaction(['player','economy'],'readwrite');tx.objectStore('player').put(player,'current');tx.objectStore('economy').put(economy,'current');tx.oncomplete=ok;tx.onabort=()=>no(tx.error);});}finally{db.close();}
  },{name:EXPERT_DATABASE,player,economy});
  report.fixtures.push({screen:'energy',description:'Isolated validated snapshot, levels 1–5 completed with matching collections, energy 0. Dialog opened by tapping level 6.'});
  await home();await level(5);await dialog().getByText('体力不足',{exact:true}).waitFor();await capture('energy');
  assert.deepEqual(report.errors,[]);report.passed=true;
}finally{await writeFile(resolve(dir,'record.json'),JSON.stringify(report,null,2));await browser.close();await server.close();}

