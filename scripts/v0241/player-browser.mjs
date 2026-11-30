// Browser acceptance for a disposable, initialized Compose deployment.
// Admin setup uses a separate HTTP client. The player's browser only sees public routes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium, request} from 'playwright-core';

const {PLAYER_ORIGIN, ADMIN_ORIGIN, QA_ACCOUNTS_FILE} = process.env;
if (!PLAYER_ORIGIN || !ADMIN_ORIGIN || !QA_ACCOUNTS_FILE) throw Error('Set PLAYER_ORIGIN, ADMIN_ORIGIN and QA_ACCOUNTS_FILE for the isolated acceptance deployment.');
const playerOrigin = new URL(PLAYER_ORIGIN).origin;
const adminOrigin = new URL(ADMIN_ORIGIN).origin;
const out = resolve(process.env.PLAYER_REPORT_DIR || 'docs/v0241/player');
const login = JSON.parse(await readFile(QA_ACCOUNTS_FILE,'utf8')).admin;
await mkdir(out,{recursive:true});
const browser = await chromium.launch(process.env.BROWSER_EXECUTABLE ? {executablePath:process.env.BROWSER_EXECUTABLE} : {channel:process.env.BROWSER_CHANNEL || 'chrome'});
const admin = await request.newContext({baseURL:adminOrigin,timeout:120000});
const context = await browser.newContext({viewport:{width:430,height:932},locale:'zh-CN',timezoneId:'Asia/Shanghai',reducedMotion:'reduce'});
const page = await context.newPage();
page.setDefaultTimeout(60000);
const evidence = {start:new Date().toISOString(),playerOrigin,adminOrigin,browser:browser.version(),platform:process.platform,viewport:'430×932',checks:[],screenshots:[],runtimeErrors:[]};
const requests = new Set();
page.on('pageerror',e=>evidence.runtimeErrors.push(e.message));
page.on('request',r=>requests.add(new URL(r.url()).pathname));
page.on('dialog',d=>d.accept());
const check = s=>{evidence.checks.push(s);console.log(s);};
const route = '/play/?diagnostics=1';
const dbName = 'animal-catcher-operations-v1-expert100';
let token='', original, changedOrder, changedName, published, originalWorkspace;
async function call(path, data) {
  const resp = data ? await admin.post('/api/'+path,{data,headers:{'X-CSRF-Token':token}}) : await admin.get('/api/'+path);
  if(!resp.ok())throw Error(path+' failed, HTTP '+resp.status()+' '+(await resp.text()).slice(0,240));
  return (await resp.json()).data;
}
async function edit(path,value) {
  const {revision}=await call('admin/content');
  return call('admin/'+path,{revision,...value});
}
const runtime = ()=>page.locator('#runtimeInspection').textContent().then(JSON.parse);
async function shot(name){await page.screenshot({path:resolve(out,name+'.png')});evidence.screenshots.push(name+'.png');}
async function ready(){
  await page.locator('#onlineReleaseStatus').waitFor({state:'attached',timeout:120000});
  await page.locator('#replayTutorial').waitFor({state:'attached'});
}
async function skip(){const b=page.getByRole('button',{name:'跳过教学',exact:true});if(await b.isVisible())await b.click();}
async function inGame(){await page.waitForSelector('body.screen-game');await page.locator('#runtimeInspection').waitFor({state:'attached'});}
async function select(column){
  const before=(await runtime()).queue.flat().length;
  await page.locator('#queue > *').nth(column).click();
  await page.waitForFunction(n=>{
    const s=JSON.parse(document.getElementById('runtimeInspection').textContent);
    return s.queue.flat().length<n && !s.active && !s.arrivals && !document.querySelector('.flight,.pixel-flight');
  },before);
}
function digest(s){return createHash('sha256').update(JSON.stringify({grid:s.grid,queue:s.queue,slots:s.slots,rescue:s.rescueSlots,bonds:s.bondsActivated})).digest('hex');}
async function progress(){
  return page.evaluate(db=>new Promise((res,rej)=>{
    const open=indexedDB.open(db);open.onerror=()=>rej(open.error);open.onsuccess=()=>{
      const d=open.result,r=d.transaction('player').objectStore('player').get('current');
      r.onsuccess=()=>{res(r.result);d.close();};r.onerror=()=>rej(r.error);
    };
  }),dbName);
}
try{
  token=(await call('auth/login',{username:login.username,password:login.password})).csrfToken;
  original = await call('public/current');
  originalWorkspace=await call('admin/content');
  const manifest=(await call('public/releases/'+original.releaseId)).manifest;
  assert.equal(manifest.levels.length,100);assert.equal(manifest.animals.length,100);
  const first=manifest.levels[0],animal=manifest.animals.find(a=>a.animalId===first.animalId);
  const prior=originalWorkspace.levels.find(l=>l.levelId===first.levelId);
  const path=(await call('admin/levels/'+first.levelId)).versions.find(r=>r.version===first.version).proof.path;
  evidence.initial={release:original.releaseId,version:first.version,level:first.levelId,animal:first.animalId,assets:manifest.assets.length};
  await page.goto(playerOrigin+route);await ready();await skip();
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  assert.equal(await page.locator('#onlineReleaseStatus').getAttribute('data-release-id'),String(original.releaseId));
  assert.equal(await page.locator('#levelCards [data-level-id]').count(),100);
  assert.equal(await page.locator('#homeAnimal img').evaluate(async i=>{await i.decode();return i.naturalWidth;}),512);
  evidence.fetched={boards:[...requests].filter(k=>k.includes('/levels/')).length,assets:[...requests].filter(k=>k.includes('/assets/')&&k.startsWith('/api/public/')).length};
  assert.equal(evidence.fetched.boards,100);assert.equal(evidence.fetched.assets,manifest.assets.length);
  await shot('01-online-home');check('线上首页实际载入了完整发布清单、100个关卡和全部图鉴素材');
  await page.locator('#frontStart').click();await inGame();await select(path[0]);
  const pinned=await runtime(),signature=digest(pinned);
  assert.equal(pinned.session.version,first.version);assert.equal(pinned.session.onlineRelease.releaseId,original.releaseId);
  await shot('02-challenge-before-update');
  await edit('levels/configure',{levelId:first.levelId,name:prior.name+' · 在线隔离验收'});changedName=prior;
  const order=originalWorkspace.levels.slice().sort((a,b)=>a.sortOrder-b.sortOrder).map(l=>l.levelId);
  const pos=order.indexOf(first.levelId),other=pos===0?1:0,changed=[...order];
  [changed[pos],changed[other]]=[changed[other],changed[pos]];
  await edit('levels/order',{levelIds:changed});changedOrder=order;
  await edit('releases/preview',{});
  await edit('releases/publish',{note:'本地 Docker 玩家验收：正式挑战跨发布版本与目录重排'});
  published=(await call('public/current')).releaseId;assert.notEqual(published,original.releaseId);
  const newManifest=(await call('public/releases/'+published)).manifest;
  const newer=newManifest.levels.find(l=>l.levelId===first.levelId);
  assert.ok(newer.version>first.version);assert.notEqual(newer.sortOrder,first.sortOrder);
  const still=await runtime();assert.equal(still.session.id,pinned.session.id);assert.equal(digest(still),signature);
  evidence.afterPublish={release:published,version:newer.version,oldIndex:first.sortOrder,newIndex:newer.sortOrder,oldRuntime:signature,liveRuntime:digest(still)};
  check('后台修改版本并重排后，已进行一步的挑战保留了原棋盘、队列、槽位和会话');
  await page.reload();await ready();
  assert.equal(await page.locator('#onlineReleaseStatus').getAttribute('data-release-id'),String(original.releaseId));
  await page.getByRole('button',{name:'继续未结束的挑战',exact:true}).click();await inGame();
  const resumed=await runtime();assert.equal(digest(resumed),signature);assert.equal(resumed.session.id,pinned.session.id);
  await shot('03-resumed-previous-release');check('刷新恢复原会话、关卡版本及已选球进度');
  for(const col of path.slice(1))await select(col);
  await page.locator('.first-capture:not([hidden])').waitFor();
  let p=await progress();assert.equal(p.completed[first.levelId].version,first.version);assert.ok(p.unlocked[animal.animalId]);
  const win=await runtime();assert.equal(win.session.status,'won');assert.equal(win.session.usedTools,false);
  evidence.win={moves:path.length,levelId:first.levelId,version:first.version,animalId:animal.animalId,usedTools:win.session.usedTools,revives:win.session.revives};
  await shot('04-first-capture');check('旧版挑战按证明逐次点击通关，并将首次收藏、通关记录写入本地稳定 ID');
  await page.locator('#endHome').click();await page.locator('#frontLevels').click();
  await page.locator('[data-level-id="'+first.levelId+'"]').click();await inGame();
  const next=await runtime();assert.notEqual(next.session.id,pinned.session.id);assert.equal(next.session.version,newer.version);
  assert.equal(next.session.onlineRelease.releaseId,published);
  p=await progress();assert.equal(p.completed[first.levelId].version,first.version);assert.ok(p.unlocked[animal.animalId]);
  await shot('05-new-version-challenge');check('下一局使用最新发布版本；重排后旧版通关与同一动物收藏继续有效');
  await page.locator('#gameHome').click();
  await page.waitForSelector('body:not(.screen-game)');
  await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});await ready();
  assert.match(await page.locator('#onlineReleaseStatus').textContent(),/缓存版本/);
  assert.equal(await page.locator('#onlineReleaseStatus').getAttribute('data-release-id'),String(published));
  await shot('06-offline-complete-cache');await page.locator('#frontStart').click();await inGame();
  assert.equal((await runtime()).session.onlineRelease.releaseId,published);
  check('Chromium 断开所有网络后重新载入游戏、显示缓存提示，并可开始完整缓存中的关卡');
  await context.setOffline(false);await page.locator('#gameHome').click();
  const fresh=await browser.newContext();const cold=await fresh.newPage();
  await cold.route('**/api/public/**',r=>r.abort('internetdisconnected'));
  await cold.goto(playerOrigin+'/play/');await cold.getByRole('button',{name:'重新连接'}).waitFor();
  assert.ok(await cold.getByText(/尚无完整缓存/).isVisible());await fresh.close();check('首次访问且无网络缓存时显示明确失败和重试入口');
  for(const privatePath of ['/api/admin/content','/expert100-v2/release.json','/editor/']){
    assert.ok([401,403,404].includes((await context.request.get(playerOrigin+privatePath)).status()),privatePath);
  }
  assert.ok(![...requests].some(p=>p.startsWith('/api/admin/')||p.startsWith('/api/auth/')));
  assert.deepEqual(evidence.runtimeErrors,[]);
  check('匿名玩家页面无管理端请求；玩家站点阻止管理端、编辑器和自带私有关卡包访问');
  evidence.passed=true;
} catch(error) {
  evidence.error=error.message;
  console.error(error.stack);
  process.exitCode=1;
} finally {
  try{
    if(changedOrder)await edit('levels/order',{levelIds:changedOrder});
    if(changedName)await edit('levels/configure',{levelId:changedName.levelId,name:changedName.name});
    if(published)await edit('releases/rollback',{releaseId:original.releaseId});
    if(original){const after=await call('public/current');assert.deepEqual(after,original);evidence.restoredRelease=after.releaseId;}
  }catch(error){evidence.cleanupError=error.message;evidence.passed=false;process.exitCode=1;}
  evidence.end=new Date().toISOString();
  await writeFile(resolve(out,'browser.json'),JSON.stringify(evidence,null,2)+'\n');
  await Promise.all([admin.dispose(),browser.close()]);
}
