// A disposable Chrome profile exercises the actual production UI. Fault injection is restricted to this profile.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {preview} from 'vite';
import {chromium} from 'playwright-core';

const root=fileURLToPath(new URL('../../',import.meta.url)), out=resolve(root,process.env.SAVE_REPORT_DIR||'docs/v0242/save');
await mkdir(out,{recursive:true});
const server=await preview({configFile:false,root,base:'/play/',build:{outDir:resolve(root,'player-dist')},
  preview:{host:'127.0.0.1',port:0},logLevel:'error'});
const origin='http://127.0.0.1:'+server.httpServer.address().port;
const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{channel:'chrome'});
const ctx=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN',timezoneId:'Asia/Shanghai',reducedMotion:'reduce'});
const page=await ctx.newPage();
const result={started:new Date().toISOString(),origin,browser:browser.version(),platform:process.platform,
  scope:'Isolated browser profile; standalone production files with no API routes',checks:[],screenshots:[],unexpected:[],pageErrors:[]};
const ok=name=>result.checks.push(name);
page.on('pageerror',e=>result.pageErrors.push(e.message));
ctx.on('request',r=>{const url=new URL(r.url());if(url.protocol.startsWith('http')&&(url.origin!==origin||url.pathname.startsWith('/api')))result.unexpected.push(url.pathname);});
const btn=label=>page.getByRole('button',{name:label,exact:true});
const shot=async name=>{await page.screenshot({path:resolve(out,name+'.png')});result.screenshots.push(name+'.png');};
async function ready(){
  await page.locator('#replayTutorial').waitFor({state:'attached'});
  await page.locator('#bundledContentStatus[data-offline-ready=true]').waitFor({state:'attached'});
}
async function settings(){
  await page.locator('#frontSettings').click();
  if(!await page.locator('details.player-save-panel').evaluate(e=>e.open))await page.locator('.player-save-panel summary').click();
}
async function backup(name='导出完整存档'){
  const pending=page.waitForEvent('download');await btn(name).click();
  const download=await pending;
  return JSON.parse(await readFile(await download.path(),'utf8'));
}
async function upload(file,decision){
  await page.getByLabel('完整存档文件').setInputFiles({
    name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(file)),
  });
  if(decision!==undefined)await page.getByRole('dialog',{name:'恢复本地存档？'}).getByRole('button',{name:decision?'确定':'取消',exact:true}).click();
}
async function raw(store){
  return page.evaluate(store=>new Promise((ok,no)=>{
    const q=indexedDB.open('animal-catcher-operations-v1-expert100',2);
    q.onerror=()=>no(q.error);q.onsuccess=()=>{
      const db=q.result,r=db.transaction(store).objectStore(store).get('current');
      r.onsuccess=()=>{db.close();ok(r.result);};r.onerror=()=>no(r.error);
    };
  }),store);
}
try{
  await page.goto(origin+'/play/?diagnostics=1');await ready();
  const skip=btn('跳过教学');if(await skip.isVisible())await skip.click();
  await page.locator('#frontMusic').click();await page.locator('#frontSound').click();
  await btn('每日签到').click();await btn('领取今日签到').click();await btn('关闭').click();
  await settings();const file=await backup();
  assert.equal(file.version,2);assert.equal(file.sha256,createHash('sha256').update(JSON.stringify(file.data)).digest('hex'));
  assert.equal(file.data.economy.signIn.count,1);assert.equal(file.data.preferences.sound,'off');assert.equal(file.data.preferences.music,'off');
  assert.equal(JSON.parse(file.data.preferences.tutorial).skipped,true);
  ok('实际领取签到、跳过教学并调整音效和音乐，导出完整正式存档；文件内各字段及 SHA-256 核验通过');
  await shot('01-backup');
  await page.locator('#frontMusic').click();
  const bad=structuredClone(file);bad.data.economy.inventory.undo+=100;
  await upload(bad);await page.getByText('备份 SHA-256 校验失败',{exact:true}).waitFor();
  assert.equal((await raw('economy')).inventory.undo,file.data.economy.inventory.undo);
  await upload(file,false);
  assert.equal(await page.evaluate(()=>localStorage.getItem('animal-catcher-operations:captureHomeMusic')),'on');
  ok('损坏备份和取消覆盖均保留当前正式数据');
  await ctx.setOffline(true);
  const reload=page.waitForEvent('load');await upload(file,true);await reload;await ready();
  assert.equal(await page.evaluate(()=>localStorage.getItem('animal-catcher-operations:captureHomeMusic')),'off');
  const restored=await raw('economy');
  assert.equal(restored.signIn.count,1);assert.deepEqual(restored.inventory,file.data.economy.inventory);
  assert.equal(await page.evaluate(()=>localStorage.getItem('animal-catcher-tutorial-v1:official')),file.data.preferences.tutorial);
  ok('断网导入后自动重载，签到、道具、教程和设置可读');
  await page.locator('#frontStart').click();await page.waitForSelector('body.screen-game');
  await page.locator('#queue > *').nth(1).click();
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#runtimeInspection').textContent).session.started);
  const played=await raw('economy'),sid=played.activeSessionId;
  const frozen=played.sessions[sid];assert.ok(frozen.bundledRelease);
  await page.reload();await ready();await btn('继续未结束的挑战').click();await page.waitForSelector('body.screen-game');
  const resumed=(await raw('economy')).sessions[sid];assert.deepEqual(resumed.runtime,frozen.runtime);
  ok('完全断网刷新后可恢复相同挑战 ID、开局资源版本和已操作的棋盘及队列');
  // Deliberate, documented storage fault. No shared server or existing user profile is involved.
  await page.evaluate(()=>new Promise((ok,no)=>{
    const req=indexedDB.open('animal-catcher-operations-v1-expert100',2);
    req.onsuccess=()=>{const db=req.result,tx=db.transaction('economy','readwrite');
      tx.objectStore('economy').put({fault:'deliberate-acceptance-corruption'},'current');
      tx.oncomplete=()=>{db.close();ok();};tx.onabort=()=>no(tx.error);};
    req.onerror=()=>no(req.error);
  }));
  await page.reload();await page.getByRole('heading',{name:'本地存档需要恢复'}).waitFor();
  assert.equal((await backup('导出损坏数据')).data.economy.fault,'deliberate-acceptance-corruption');
  await shot('02-recovery');
  const recovered=page.waitForEvent('load');await btn('恢复上一次自动存档').click();await page.getByRole('dialog',{name:'恢复本地存档？'}).getByRole('button',{name:'确定',exact:true}).click();await recovered;await ready();
  const state=await raw('economy');assert.equal(state.signIn.count,1);assert.equal(state.format,'animal-catcher-economy');
  ok('人工损坏专用测试档后，界面保留异常原值并可导出诊断；用户确认后从上一自动快照恢复');
  assert.deepEqual(result.pageErrors,[]);assert.deepEqual(result.unexpected,[]);
  result.passed=true;
}finally{
  result.finished=new Date().toISOString();
  await writeFile(resolve(out,'browser.json'),JSON.stringify(result,null,2)+'\n');
  await browser.close();await new Promise(r=>server.httpServer.close(r));
}
console.log(JSON.stringify({passed:result.passed,checks:result.checks.length,unexpected:result.unexpected.length}));
