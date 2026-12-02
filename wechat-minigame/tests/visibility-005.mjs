// Actual touch input against built clients; the unlock fixture contains only four previous wins.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {preview} from 'vite';
import {servePlayer} from '../../scripts/v0242/serve-player.mjs';
import {readAcceptedEntries,readVisibleEntries} from '../../scripts/visible-bonds/content.mjs';
import {context,transition} from '../../packages/analysis/index.mjs';
import {emptyPlayer} from '../../packages/operations/model.mjs';
import {EXPERT_DATABASE} from '../../packages/operations/player-store.mjs';
import {queueBondDisplay} from '../../game/bond-display.mjs';
import {openHost} from './operations-host.mjs';

const [mode,platform,directory]=process.argv.slice(2);
assert.ok(['historical','visible'].includes(mode)&&['web','wechat','preview'].includes(platform)&&directory,
  'usage: visibility-005.mjs historical|visible web|wechat|preview <build directory>');
const isNew=mode==='visible',isPreview=platform==='preview';
const entries=await (isNew?readVisibleEntries():readAcceptedEntries());
const level=entries[4],first=entries.slice(0,4);
const columns=[2,2,1,2,1,3,3,4,3,2].map(n=>n-1),ctx=context(level.level),states=[ctx.initial];
for(const col of columns)states.push(transition(ctx,states.at(-1),col).state);
if(isNew)states.push(transition(ctx,states.at(-1),1).state);
const output=resolve('docs/v0262.1/visibility/clients',mode,platform);
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
const report={mode,platform,levelId:level.levelId,version:level.version,levelFingerprint:level.proof.fingerprint,started:new Date().toISOString(),
  browser:'Windows Chrome '+browser.version(),device:'390 logical pixels, emulated touch; no physical device',
  fixture:'Only the first four completions/collections are seeded to unlock level 005. All 005 choices use touchscreen taps.',touches:[],screens:[],steps:[],errors:[]};
const measure=queue=>queue.map(c=>c.map(b=>[b.id,b.c,b.n,b.bond??null,b.pendingBond??null]));
function check(runtime,i){
  const expected=states[i],q=runtime.queue;
  assert.deepEqual(measure(q),measure(expected.q));assert.deepEqual(runtime.grid,expected.a);
  assert.deepEqual(runtime.slots.filter(Boolean).sort((a,b)=>a.serial-b.serial).map(b=>[b.id,b.n]),expected.ss.map(b=>[b.id,b.n]));
  const {pairs,hidden}=queueBondDisplay(q);
  if(isNew)assert.equal(hidden.length,0);
  const fold=({from,to})=>[from.ball.id,from.column+1,from.row+1,to.ball.id,to.column+1,to.row+1];
  const step={turn:i,selectedColumn:i?(columns[i-1]??1)+1:null,confirmed:488-expected.a.filter(v=>v>=0).length,
    queueCount:q.flat().length,occupied:runtime.slots.filter(Boolean).length,visibleLinks:pairs.map(fold),hiddenLinks:hidden.map(fold),
    secondColumn:q[1].slice(0,3).map(b=>({id:b.id,active:b.bond??null,pending:b.pendingBond??null}))};
  report.steps.push(step);return step;
}
function assertPoster(s){
  assert.equal(s.confirmed,74);assert.equal(s.queueCount,33);assert.equal(s.occupied,4);
  assert.deepEqual(s.secondColumn.map(b=>[b.id,b.active,b.pending]),isNew?[[26,null,25],[34,null,33]]:[[26,25,null],[34,33,null]]);
}
let close=async()=>{};
try{
  if(platform==='wechat'){
    const seed={version:1,stats:{completed:first.map(s=>s.levelId),collected:first.map(s=>s.animalId),inventory:{undo:3,extra:3,grab:2,net:0}},active:null};
    const h=await openHost(browser,{seed,output,report,directory});close=()=>h.close();
    await h.tap('开始捕捉');await h.label('捕捉槽位');check((await h.session()).runtime,0);await h.shot('opening');
    for(const [i,col] of columns.entries()){
      await h.pick(col);await h.page.waitForFunction(()=>testProbe.labels.some(l=>l.t==='选择合适颜色的捕捉球'));
      check((await h.session()).runtime,i+1);
      if(isNew&&i===1){await h.page.waitForTimeout(300);await h.shot('top-row-pair');}
    }
    assertPoster(report.steps.at(-1));await h.shot('74-of-488');
    const expect=measure((await h.session()).runtime.queue);
    await h.page.reload();await h.tap('继续上次挑战');await h.label('捕捉槽位');
    assert.deepEqual(measure((await h.session()).runtime.queue),expect);
    await h.pick(1);await h.page.waitForTimeout(800);
    if(isNew){check((await h.session()).runtime,11);await h.shot('26-selected');
      await h.tap('撤回');await h.page.waitForTimeout(400);assert.deepEqual(measure((await h.session()).runtime.queue),expect);await h.shot('undo');}
    else{assert.deepEqual(measure((await h.session()).runtime.queue),expect);await h.label('伙伴在第3列第11排，需双列首位及两空槽');}
    report.resume=true;report.finalLabels=(await h.labels()).map(x=>x.t);
  }else{
    let server;
    if(isPreview){const host=await preview({logLevel:'error',build:{outDir:resolve(directory)},preview:{host:'127.0.0.1',port:0,open:false}});
      server={origin:'http://127.0.0.1:'+host.httpServer.address().port,close:()=>host.close()};}
    else server=await servePlayer({directory:resolve(directory),port:0});
    const b=await browser.newContext({viewport:{width:390,height:757},isMobile:true,hasTouch:true,serviceWorkers:'block'});
    close=async()=>{await b.close();await server.close();};
    const page=await b.newPage();page.on('pageerror',e=>report.errors.push(e.message));page.setDefaultTimeout(12000);
    const route=server.origin+(isPreview?'/game/?preview=1&diagnostics=1':'/play/?diagnostics=1');
    if(isPreview)await page.addInitScript(v=>sessionStorage.setItem('animal-catcher-editor-preview',JSON.stringify(v)),level.level);
    async function home(){
      await page.goto(route);
      if(!isPreview){await page.locator('#replayTutorial').waitFor({state:'attached'});const skip=page.getByRole('button',{name:'跳过教学',exact:true});if(await skip.isVisible())await skip.tap();}
      await page.locator('#frontStart:enabled').waitFor();
    }
    await home();
    if(!isPreview){
      const fixture=emptyPlayer(),firstAt=new Date(0).toISOString();
      for(const e of first){fixture.completed[e.levelId]={animalId:e.animalId,version:e.version,usedTools:false,firstAt};fixture.unlocked[e.animalId]={levelId:e.levelId,firstAt};}
      await page.evaluate(async({fixture,dbName})=>{
        const db=await new Promise((ok,no)=>{const r=indexedDB.open(dbName);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
        try{await new Promise((ok,no)=>{const t=db.transaction('player','readwrite');t.objectStore('player').put(fixture,'current');t.oncomplete=ok;t.onabort=()=>no(t.error);});}finally{db.close();}
      },{fixture,dbName:EXPERT_DATABASE});await home();
      await page.locator('#frontLevels').tap();await page.locator('[data-level-id="'+level.levelId+'"]').tap();
    }else{await page.locator('#frontStart').tap();}
    async function state(){return JSON.parse(await page.locator('#runtimeInspection').textContent());}
    const script=await page.locator('script[type="module"][src]').first().getAttribute('src');
    const scriptPath=new URL(script,route).pathname.replace(/^\/play\//,'/').slice(1);
    report.binary={file:scriptPath,sha256:createHash('sha256').update(await readFile(join(directory,scriptPath))).digest('hex')};
    async function settled(n){await page.waitForFunction(n=>{const t=document.querySelector('#runtimeInspection');if(!t?.textContent)return false;
      const s=JSON.parse(t.textContent),saved=s.session?.runtime;if(!saved||saved.queue.flat().length!==n||!s.grid.every((v,i)=>saved.grid[i]===v))return false;
      return s.queue.flat().length===n&&!s.active&&!s.arrivals&&!document.querySelector('.flight,.pixel-flight,.departing');},n);}
    async function capture(name){await page.screenshot({path:join(output,name+'.png')});report.screens.push(name);}
    async function checked(i){
      await settled(states[i].q.flat().length);
      const s=await state();assert.equal(s.scope,isPreview?'preview':'official');const step=check(s,i);
      if(isNew){
        const svg=await page.locator('#queue .bond-lines path').evaluateAll(paths=>paths.map(p=>[+p.dataset.from,+p.dataset.to]));
        assert.deepEqual(svg,step.visibleLinks.map(link=>[link[0],link[3]]));assert.equal(await page.locator('[data-bond-hint]').count(),0);
      }
      return step;
    }
    await checked(0);await capture('opening');
    for(const [i,col] of columns.entries()){
      await page.locator('#queue > *').nth(col).tap();report.touches.push(col+1);await checked(i+1);
      if(isNew&&i===1){await page.waitForTimeout(320);const sameRow=page.locator('#queue path[data-from="4"][data-to="5"]');
        const path=await sameRow.getAttribute('d');assert.equal(path.match(/Q/g)?.length,2);report.sameRowPath=path;await capture('top-row-pair');}
    }
    assertPoster(report.steps.at(-1));await capture('74-of-488');
    if(!isPreview){await home();await page.getByRole('button',{name:'继续未结束的挑战'}).tap();await checked(10);report.resume=true;}
    const target=page.locator('#queue button[data-pick="26"]');
    assert.equal(await target.isEnabled(),isNew);
    if(isNew){await target.tap();await checked(11);await capture('26-selected');await page.locator('#toolUndo').tap();await checked(10);await capture('undo');}
  }
  assert.deepEqual(report.errors,[]);report.passed=true;
}finally{
  report.finished=new Date().toISOString();await writeFile(join(output,'record.json'),JSON.stringify(report,null,2)+'\n');await close();await browser.close();
}
