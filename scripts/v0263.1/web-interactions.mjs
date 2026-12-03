// Upgrade at the same origin with the real old/new static distributions.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright-core';
import {servePlayer} from '../v0242/serve-player.mjs';
const [previous='../v0263/player-dist',current='player-dist']=process.argv.slice(2),output=resolve('docs/v0263.1/ui/after');
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome'}),report={browser:browser.version(),environment:'Windows Chrome mobile touch emulation; actual static before/after distributions; unchanged local HTTP origin with service worker disabled to force the build switch.',cases:[],errors:[]};
let site;
async function inspectSave(page){
  return page.evaluate(async()=>{
    const infos=await indexedDB.databases();
    for(const info of infos){
      const db=await new Promise((ok,no)=>{const r=indexedDB.open(info.name);r.onsuccess=()=>ok(r.result);r.onerror=no;});
      if(!db.objectStoreNames.contains('economy')){db.close();continue;}
      const e=await new Promise((ok,no)=>{const r=db.transaction('economy').objectStore('economy').get('current');r.onsuccess=()=>ok(r.result);r.onerror=no;});
      db.close();if(e?.signIn?.count)return {database:info.name,signIn:e.signIn,inventory:e.inventory,value:e.energy.value,ledger:e.ledger};
    }throw Error('Expected historical earned check-in');
  });
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1.5,`${a} vs ${b}`);
const invalid=/动物捕捉器|森林乐园|每日签到|道具背包|领取签到/;
const box=async (page,sel)=>{const r=await page.locator(sel).boundingBox();assert(r,sel);return r;};
async function capture(label,page){await page.screenshot({path:join(output,label+'.png'),scale:'css'});}
try{
  const first=await servePlayer({port:0,directory:resolve(previous)});site=first;const origin=first.origin,port=Number(new URL(origin).port);
  const profile={viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2,serviceWorkers:'block'};
  const context=await browser.newContext(profile),page=await context.newPage();page.on('pageerror',e=>report.errors.push(e.message));
  page.setDefaultTimeout(7000);await page.goto(origin+'/play/');
  await page.locator('#replayTutorial').waitFor({state:'attached'});
  const skip=page.getByRole('button',{name:'跳过教学',exact:true});if(await skip.isVisible())await skip.tap();
  await page.getByRole('button',{name:'每日签到',exact:true}).tap();await page.getByRole('button',{name:'领取今日签到',exact:true}).tap();
  await page.getByText(/累计签到 1 天/).waitFor();
  await page.locator('dialog[open]').getByRole('button',{name:'关闭',exact:true}).tap();
  await page.locator('#frontStart').tap();await page.locator('#toolExtra').tap();
  await page.waitForFunction(()=>document.querySelector('#toolExtra')?.innerText.includes('2'));
  const old=await inspectSave(page);assert.equal(old.inventory.extra,2);assert.equal(old.signIn.count,1);
  // Close only the static file server; keep the same browser tab, DB and origin.
  await site.close();site=await servePlayer({port,directory:resolve(current)});await page.reload();
  await page.locator('#frontSettings').waitFor();await page.waitForFunction(()=>document.getElementById('homeEnergy')?.disabled===false);
  const restored=await inspectSave(page);for(const key of ['signIn','inventory','value','ledger'])assert.deepEqual(restored[key],old[key]);
  report.migration={database:old.database,inventory:restored.inventory,signIn:restored.signIn,energy:restored.value,sameLedger:true};
  const hash=async d=>createHash('sha256').update(await readFile(join(d,'index.html'))).digest('hex');report.builds={before:await hash(previous),after:await hash(current)};
  for(const [width,height] of [[320,568],[390,844],[430,932]]){
    await page.setViewportSize({width,height});const item={width,height};
    const rules=await box(page,'#frontRules'),settings=await box(page,'#frontSettings'),energy=await box(page,'#homeEnergy');
    near(rules.width,rules.height);near(rules.width,settings.width);near(rules.y,settings.y);assert(rules.x>width/2&&settings.x>=rules.x+rules.width+3);assert(energy.x<width/2&&energy.y<height*.12);
    item.home={rules,settings,energy};assert(!invalid.test(await page.locator('body').innerText()));assert((await page.title()).includes('口袋动物捕捉'));
    await page.locator('#frontRules').tap();await page.locator('#rulesPage').getByText('三行四列',{exact:true}).waitFor();
    const closeRules=page.getByRole('button',{name:/^(返回|关闭|返回首页)$/}).filter({visible:true}).last();await closeRules.tap();
    await page.locator('#frontSettings').tap();const panel=await box(page,'#settingsPage'),title=await box(page,'#settingsPage h2'),close=await box(page,'#closeSettings');
    near(panel.x+panel.width/2,width/2);near(panel.y+panel.height/2,height/2);near(title.x+title.width/2,width/2);near(close.x+close.width/2,width/2);
    item.settings={panel,title,close};await page.locator('#closeSettings').tap();report.cases.push(item);
  }
  await page.setViewportSize({width:390,height:844});await page.locator('#frontSettings').tap();
  const music=page.locator('#frontMusic'),sound=page.locator('#sound');
  assert.equal(await music.getAttribute('aria-pressed'),'true');assert.equal(await sound.getAttribute('aria-pressed'),'true');
  await page.evaluate(()=>{window.audioTapLog=[];for(const name of ['touchstart','touchend','click'])document.addEventListener(name,e=>audioTapLog.push([name,e.target.id]),true);});await music.tap();assert.equal(await sound.getAttribute('aria-pressed'),'true');await sound.tap();
  report.justTapped=await page.evaluate(()=>({mu:document.querySelector('#frontMusic').outerHTML,so:document.querySelector('#sound').outerHTML,keys:Object.keys(localStorage).filter(k=>/music|sound/i.test(k)),events:window.audioTapLog}));await capture('web-settings',page);await page.reload();await page.locator('#frontSettings').tap();await page.locator('#settingsPage[open]').waitFor();
  report.restoredAudio=await page.evaluate(()=>({musicLocal:localStorage.getItem('animal-catcher-operations:captureHomeMusic'),soundLocal:localStorage.getItem('animal-catcher-operations:captureSound'),musicText:document.querySelector('#frontMusic').textContent,soundText:document.querySelector('#sound').textContent,music:document.querySelector('#frontMusic').getAttribute('aria-pressed'),sound:document.querySelector('#sound').getAttribute('aria-pressed')}));
  for(const b of [music,sound])assert.equal(await b.getAttribute('aria-pressed'),'false');
  await music.tap();await page.waitForFunction(()=>[...document.querySelectorAll('audio')].some(a=>!a.paused&&a.currentTime>0));
  await sound.tap();report.backgroundMusicSeconds=await page.locator('audio').evaluateAll(nodes=>Math.max(...nodes.map(n=>n.currentTime)));
  await page.locator('#closeSettings').tap();await page.locator('#frontStart').tap();await page.locator('#board .pixel').first().waitFor();
  const stage=(await page.locator('body').innerText());assert(!invalid.test(stage));assert(!await sound.isVisible());assert(!await music.isVisible());
  await page.locator('#gameSettings').tap();assert(await sound.isVisible()&&await music.isVisible());
  await page.locator('#closeSettings').tap();assert(await page.locator('#gameEnergy').isVisible());assert.deepEqual((await inspectSave(page)).signIn,old.signIn);
  assert.deepEqual(report.errors,[]);report.passed=true;await context.close();
}catch(e){report.failure=String(e?.stack??e);throw e;}finally{await writeFile(join(output,'web-actions.json'),JSON.stringify(report,null,2)+'\n');await browser.close();await site?.close();}
