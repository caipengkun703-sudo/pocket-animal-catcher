import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {encodeCSV,EVENT_NAMES} from '../../packages/analytics/events.mjs';

const origin=process.env.GAME_ORIGIN??'http://127.0.0.1:5258';
const target=new URL('../../docs/v0238/analytics/',import.meta.url);
await mkdir(target,{recursive:true});
const fixture=await readFile(new URL('../../examples/v0237-acceptance/temporary-test-release.json',import.meta.url),'utf8');
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL??'chrome'});
const ctx=await browser.newContext({reducedMotion:'reduce',viewport:{width:1024,height:850},acceptDownloads:true});
const page=await ctx.newPage(), errors=[], operations=[];
page.on('pageerror',err=>errors.push(err.message));page.on('dialog',d=>d.accept());
page.setDefaultTimeout(18000);
const button=(name,root=page)=>root.getByRole('button',{name,exact:true});
const gameURL=origin+'/game/?campaign=expert100-v2&diagnostics=1';
await ctx.route('**/expert100-v2/release.json',r=>r.fulfill({contentType:'application/json',body:fixture}));
async function pick(col){
  const snapshot=()=>page.locator('#runtimeInspection').textContent().then(JSON.parse);
  const initial=await snapshot(), n=initial.session.runtime.queue.flat().length;
  await page.locator('#queue').locator(':scope > *').nth(col).click();
  await page.waitForFunction(n=>{
    const data=JSON.parse(document.getElementById('runtimeInspection').textContent);
    return data.session.runtime.queue.flat().length<n;
  },n);
}
async function win(){await page.locator('#endOverlay:not([hidden])').waitFor();assert.match(await page.locator('#endMessage').textContent(),/成功|通关/);}
async function goFixture(n){await page.waitForFunction(n=>{
  const snapshot=document.querySelector('#runtimeInspection')?.textContent;
  return document.body.classList.contains('screen-game')&&snapshot&&JSON.parse(snapshot).session?.levelId==='economy-acceptance-'+n&&
    ['playing','revived'].includes(JSON.parse(snapshot).session.status);
},n);}
try{
  await page.goto(gameURL);
  await button('开始教学').click();
  await page.locator('.tut-ball[data-ball-id="1"]').click();
  await page.locator('.tut-ball[data-ball-id="2"]').click();
  await button('下一课').click();
  await button('跳过教学', page.locator('#interactiveTutorial')).click();
  operations.push('Finished T01 with two real ball selections; started and skipped T02.');
  await page.locator('#frontStart').click();
  for(let n=1;n<=5;n++){
    await goFixture(n);
    if(n===1){await page.locator('#toolExtra').click();await page.waitForFunction(()=>JSON.parse(document.querySelector('#runtimeInspection').textContent).session.usedTools);}
    for(const c of [0,1,2])await pick(c);
    await win();await page.locator('#endRetry').click();
  }
  operations.push('Completed fixtures 1–5 through game buttons, including successful extra-slot use.');
  await goFixture(6);
  for(let i=0;i<5;i++)await pick(0);
  await button('放弃挑战').click();await page.locator('#endOverlay:not([hidden])').waitFor();
  await page.locator('#endHome').click();
  await button('广告补充体力').click();
  await page.getByRole('dialog').filter({hasText:'测试广告'}).last().waitFor({state:'hidden',timeout:12000});
  operations.push('Abandoned the first loss on fixture 6. Completed the simulated energy advertisement.');
  await button('道具背包').click();
  for(const terminal of ['提前关闭','模拟加载失败','模拟播放失败']){
    const inventory=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'道具背包'})});
    await button('测试广告获取 +1',inventory).first().click();await button(terminal).click();
  }
  await button('关闭',page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'道具背包'})})).click();
  await page.locator('#frontStart').click();await goFixture(6);
  for(let i=0;i<5;i++)await pick(0);
  await button('观看测试广告复活').click();
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#runtimeInspection').textContent).session.status==='revived');
  for(const c of [0,1,1,1]) await pick(c);
  await win();await page.locator('#endSecondary').click();await page.locator('#collectionPage.active').waitFor();
  operations.push('Closed one tool ad early, simulated one load failure and one playback failure. Retried fixture 6; completed rescue ad; selected remaining four balls; won and opened the album.');
  await page.reload();await page.locator('#frontSettings').click();
  const section=page.locator('.experience-settings');if(await section.getAttribute('open')===null)await section.locator('summary').click();
  const downloaded={};
  for(const format of ['json','csv']){
    const wait=page.waitForEvent('download');
    await button('导出行为 '+format.toUpperCase()).click();
    const file=await wait,destination=new URL('sample-events.'+format,target);
    await file.saveAs(fileURLToPath(destination));downloaded[format]=await readFile(destination,'utf8');
  }
  const data=JSON.parse(downloaded.json);assert.equal(data.scope,'official');
  assert.equal(new Set(data.events.map(e=>e.playerId)).size,1);
  assert.equal(new Set(data.events.map(e=>e.eventId)).size,data.events.length);
  assert.equal(downloaded.csv,encodeCSV(data.events));
  const counts=Object.fromEntries(EVENT_NAMES.map(e=>[e,data.events.filter(r=>r.type===e).length]));
  for(const [type,n] of Object.entries({tutorial_start:2,tutorial_complete:1,tutorial_skip:1,level_enter:7,level_retry:1,ball_select:29,tool_use:1,level_fail:2,revive:1,level_win:6,animal_unlock:6,
    ad_start:5,ad_complete:2,ad_cancel:1,ad_fail:2,energy_spend:1,energy_recover:1,album_visit:1,game_exit:1}))assert.equal(counts[type],n,type);
  for(const e of data.events.filter(e=>e.type.startsWith('ad_')))assert.equal(e.params.simulated,true);
  assert.deepEqual(errors,[]);
  await page.screenshot({path:fileURLToPath(new URL('settings-export.png',target))});
  await writeFile(new URL('browser.json',target),JSON.stringify({browser:browser.version(),origin,scope:data.scope,obtained:'Actual game clicks and downloaded JSON/CSV in disposable Playwright Chromium context. Only the existing six-level acceptance release response was supplied by a test route.', operations,counts,errors},null,2)+'\n');
  console.log('Browser verified',data.events.length,'events',counts);
}finally{await browser.close();}
