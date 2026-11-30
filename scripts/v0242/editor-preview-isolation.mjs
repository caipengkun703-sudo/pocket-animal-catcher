// Two local Vite static/development surfaces share an origin through the Vite dev proxy.
// A fresh Chrome context owns all DBs. Only the real editor UI creates the preview.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {createServer,preview} from 'vite';

const root=fileURLToPath(new URL('../../',import.meta.url)), out=resolve(root,process.env.ISOLATION_REPORT_DIR||'docs/v0242/editor-isolation');
await mkdir(out,{recursive:true});
const playerServer=await preview({configFile:false,root,base:'/play/',build:{outDir:resolve(root,'player-dist')},preview:{host:'127.0.0.1',port:0},logLevel:'error'});
const editorServer=await createServer({configFile:resolve(root,'vite.config.ts'),root,logLevel:'error',
  server:{host:'127.0.0.1',port:0,strictPort:false,proxy:{'/play':{target:'http://127.0.0.1:'+playerServer.httpServer.address().port}}}});
await editorServer.listen();
const origin='http://127.0.0.1:'+editorServer.httpServer.address().port;
const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{channel:'chrome'});
const context=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',reducedMotion:'reduce',viewport:{width:1280,height:800}});
const result={started:new Date().toISOString(),platform:process.platform,browser:browser.version(),origin,checks:[],pageErrors:[],backendRequests:[]};
context.on('page',page=>page.on('pageerror',error=>result.pageErrors.push(error.message)));
context.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))result.backendRequests.push(new URL(r.url()).pathname);});
const readJson=async path=>JSON.parse(await readFile(resolve(root,path),'utf8'));
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const runtime=page=>page.locator('#runtimeInspection').textContent().then(JSON.parse);
async function select(page,col) {
  const n=(await runtime(page)).queue.flat().length;
  await page.locator('#queue > *').nth(col).click();
  await page.waitForFunction(n=>{
    const s=JSON.parse(document.getElementById('runtimeInspection').textContent);
    return s.queue.flat().length<n && !s.active && !s.arrivals && !document.querySelector('.flight,.pixel-flight');
  },n);
}
async function formalRecords(page) {
  return page.evaluate(()=>new Promise((ok,no)=>{
    const req=indexedDB.open('animal-catcher-operations-v1-expert100',2);
    req.onerror=()=>no(req.error);req.onsuccess=()=>{
      const db=req.result,tx=db.transaction(['player','economy']),rec={};
      for(const name of ['player','economy']){
        const q=tx.objectStore(name).get('current');q.onsuccess=()=>rec[name]=q.result;
      }
      tx.oncomplete=()=>{
        db.close();rec.preferences=Object.fromEntries(['animal-catcher-tutorial-v1:official',...['captureSound','captureHomeMusic','captureVibration'].map(k=>'animal-catcher-operations:'+k)]
          .map(k=>[k,localStorage.getItem(k)]));ok(rec);
      };tx.onabort=()=>no(tx.error);
    };
  }));
}
function summarize(r) {
  const state=r.economy;
  return {completed:Object.keys(r.player.completed),collection:Object.keys(r.player.unlocked),energy:state.energy.value,inventory:state.inventory,
    signInCount:state.signIn.count,sessionCount:Object.keys(state.sessions).length,activeSession:state.activeSessionId,
    playerSHA256:digest(r.player),economySHA256:digest(state),preferencesSHA256:digest(r.preferences)};
}
try {
  const official=await context.newPage();
  await official.goto(origin+'/play/?diagnostics=1');
  await official.locator('#replayTutorial').waitFor({state:'attached'});
  const skip=official.getByRole('button',{name:'跳过教学',exact:true});if(await skip.isVisible())await skip.click();
  await official.locator('#frontSound').click();
  await official.getByRole('button',{name:'每日签到',exact:true}).click();
  await official.getByRole('button',{name:'领取今日签到',exact:true}).click();await official.getByRole('button',{name:'关闭',exact:true}).click();
  await official.locator('#frontStart').click();await official.waitForSelector('body.screen-game');
  const {path}=await readJson('campaign/expert100-v2/proofs/001.json');
  for(const col of path)await select(official,col);
  await official.locator('.first-capture:not([hidden])').waitFor();
  await official.locator('#endHome').click();await official.locator('#frontStart').click();
  await official.waitForSelector('body.screen-game');
  await official.locator('#toolExtra').click();
  await official.waitForFunction(()=>JSON.parse(document.getElementById('runtimeInspection').textContent).session.usedTools);
  const before=await formalRecords(official);
  assert.equal(Object.keys(before.player.completed).length,1);assert.equal(Object.keys(before.player.unlocked).length,1);
  assert.equal(before.economy.signIn.count,1);assert.equal(before.economy.inventory.extra,2);assert.ok(before.economy.activeSessionId);
  result.formalBefore=summarize(before);result.checks.push('在正式单机游戏通过首关并首次收藏，签到、调整音效并在下一局实际消耗道具；当前运行中的挑战纳入对照。');
  const editor=await context.newPage();await editor.goto(origin+'/editor/');
  const fixture='examples/v0236-acceptance/level-1.json',input=await readJson(fixture);
  await editor.getByLabel('导入草稿或正式关卡').setInputFiles(resolve(root,fixture));
  await editor.getByText('已导入为新的独立草稿，重复编号已避让。',{exact:true}).waitFor();
  const opening=editor.waitForEvent('popup');
  await editor.locator('button.play').click();const game=await opening;
  await game.waitForLoadState('domcontentloaded');
  const popupURL=new URL(game.url());
  assert.equal(popupURL.origin,origin);assert.equal(popupURL.pathname,'/game/');assert.equal(popupURL.searchParams.get('preview'),'1');
  await game.waitForFunction(()=>!!sessionStorage.getItem('animal-catcher-editor-preview'));
  const board=await game.evaluate(()=>JSON.parse(sessionStorage.getItem('animal-catcher-editor-preview')));
  assert.deepEqual(board.board,input.board);assert.deepEqual(board.queue,input.queue);
  result.editor={fixture,name:board.name,levelId:board.id,actualPopup:popupURL.pathname+'?preview=1',boardSHA256:digest(board.board),queueSHA256:digest(board.queue)};
  await editor.screenshot({path:resolve(out,'01-editor-draft.png')});
  // Enable the game's existing observation panel on the real popup; its sessionStorage and origin stay unchanged.
  popupURL.searchParams.set('diagnostics','1');await game.goto(popupURL.href);
  await game.locator('#frontStart:not(:disabled)').click();await game.waitForSelector('body.screen-game');
  const initial=await runtime(game);assert.equal(initial.scope,'preview');
  await game.locator('#toolExtra').click();
  await game.waitForFunction(()=>JSON.parse(document.getElementById('runtimeInspection').textContent).session.usedTools);
  for(const col of input.referenceSolution.path)await select(game,col);
  await game.waitForFunction(()=>JSON.parse(document.getElementById('runtimeInspection').textContent).session.status==='won');
  const win=await runtime(game);assert.equal(win.scope,'preview');assert.equal(win.economy.inventory.extra,2);
  assert.equal(win.session.usedTools,true);result.preview={steps:input.referenceSolution.path.length,scope:win.scope,
    outcome:win.session.status,spentExtra:initial.economy.inventory.extra-win.economy.inventory.extra,id:win.session.id};
  await game.screenshot({path:resolve(out,'02-preview-won.png')});
  result.checks.push('在真实编辑器导入验收草稿并点击试玩；独立窗口载入相同棋盘及队列。在临时库存消耗一次增加槽位，三次选择后通关。');
  const after=await formalRecords(editor);assert.deepEqual(after,before);result.formalAfter=summarize(after);
  assert.equal(after.economy.sessions[win.session.id],undefined);
  result.checks.push('通关、收藏、体力、道具、签到、奖励流水、运行会话及四个偏好键前后全字段相同，正式库中无试玩会话。');
  assert.deepEqual(result.pageErrors,[]);assert.deepEqual(result.backendRequests,[]);result.passed=true;
} finally{
  result.finished=new Date().toISOString();await writeFile(resolve(out,'browser.json'),JSON.stringify(result,null,2)+'\n');
  await browser.close();await editorServer.close();await new Promise(r=>playerServer.httpServer.close(r));
}
console.log(JSON.stringify({passed:result.passed,checks:result.checks.length,steps:result.preview.steps}));
