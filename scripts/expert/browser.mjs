import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import {parallelLevel,smallLevel} from '../../tests/operations-fixtures.mjs';
import {context} from '../../packages/analysis/index.mjs';
import {root,read,write} from './art.mjs';
const url=process.env.GAME_URL??'http://127.0.0.1:5211/game/';
const dir=new URL('docs/expert100/browser/',root);
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
const errors=[],cases=[];
async function pageFor(level,reduced=false){
  const context=await browser.newContext({viewport:{width:1080,height:900},reducedMotion:reduced?'reduce':'no-preference'});
  const p=await context.newPage();
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(20000);
  if(level)await p.addInitScript(l=>sessionStorage.setItem('animal-catcher-editor-preview',JSON.stringify(l)),level);
  await p.goto(url+(level?'?preview=1':'?campaign=expert100')+'&diagnostics=1');
  await p.waitForSelector('#frontStart:not(:disabled)');
  await p.evaluate(()=>{
    window.realEnds=0;
    new MutationObserver(entries=>{
      window.realEnds+=entries.filter(e=>e.oldValue!==null&&!e.target.hidden).length;
    }).observe(document.querySelector('#endOverlay'),{attributes:true,attributeFilter:['hidden'],attributeOldValue:true});
  });
  await p.locator('#frontStart').click();
  await p.waitForSelector('body.screen-game');
  return p;
}
const inspect=p=>p.locator('#runtimeInspection').textContent().then(JSON.parse);
const click=(p,col)=>p.locator('#queue > :nth-child('+(col+1)+')').click({force:true});
async function waitStable(p,remaining){
  await p.waitForFunction(left=>{const t=document.querySelector('#runtimeInspection')?.textContent;if(!t)return false;
    const s=JSON.parse(t);return s.queue.flat().length===left&&!s.active&&!s.arrivals&&!document.querySelector('.flight,.pixel-flight');},remaining);
}
async function capture(p,file){await writeFile(new URL(file,dir),await p.screenshot());}
async function checkFinal(p,l,path,won){
  const ctx=context(l),proof=ctx.rules.validateSolution(ctx.initial,path,{capacity:5,total:ctx.total});
  const expected=ctx.rules.outcome(proof.state,5);assert.equal(expected,won?'win':'lose');
  if(won)await p.locator('#endOverlay:not([hidden])').waitFor();
  else await p.getByRole('button',{name:'放弃挑战'}).waitFor();
  const s=await inspect(p),events=s.animationAudit.events;
  assert.equal(s.active,0);assert.equal(s.arrivals,0);
  assert.deepEqual(s.grid,proof.state.a);assert.deepEqual(s.queue,proof.state.q);
  assert.deepEqual(s.slots.filter(Boolean).sort((a,b)=>a.serial-b.serial).map(b=>[b.id,b.n]),proof.state.ss.map(b=>[b.id,b.n]));
  assert.equal(new Set(events.map(e=>e.pixel)).size,events.length);
  assert.equal(s.animationAudit.duplicatePixels,0);
  if(won){assert.equal(events.length,ctx.total);assert.equal(await p.evaluate(()=>window.realEnds),1);}
  return {level:l.id,proof:path,expected,scope:s.scope,uniqueCapturedPixels:events.length,peakAnimatedBalls:s.animationAudit.peakBalls,peakParticles:s.animationAudit.peakParticles,
    winOverlays:await p.evaluate(()=>window.realEnds),endText:won?await p.locator('#endMessage').innerText():'挑战受阻 · 失败救援'};
}
async function fixtures(){
  {
    const l=parallelLevel(5),path=[0,1,2,3,0],p=await pageFor(l);
    for(let i=0;i<4;i++){await click(p,path[i]);await waitStable(p,4-i);}
    await click(p,0);
    await p.waitForFunction(()=>new Set([...document.querySelectorAll('.pixel-flight')].map(n=>n.dataset.ballId)).size===5);
    const occupied=await p.locator('#slots .crate').count();assert.equal(occupied,5);
    await capture(p,'five-balls.png');
    const result=await checkFinal(p,l,path,true);assert.equal(result.peakAnimatedBalls,5);
    cases.push({...result,occupiedDuringFlights:occupied});await p.context().close();
  }
  {
    const l=smallLevel('same-color-content-fixture');l.board={width:3,height:3,cells:Array(9).fill(0)};
    l.queue=[[{id:1,c:0,n:5,bond:2}],[{id:2,c:0,n:4,bond:1}],[],[]];l.rules.legacyLevelIndex=3;
    const p=await pageFor(l);await click(p,0);const r=await checkFinal(p,l,[0],true);assert.equal(r.peakAnimatedBalls,2);
    cases.push(r);await p.context().close();
  }
  {
    const l=smallLevel('bond-during-capture');l.rules.legacyLevelIndex=3;
    l.board={width:4,height:4,cells:Array.from({length:16},(_,i)=>[0,0,1,2][i%4])};
    l.queue=[[{id:1,c:0,n:8}],[{id:2,c:1,n:4,bond:3}],[{id:3,c:2,n:4,bond:2}],[]];
    const p=await pageFor(l);await click(p,0);await p.waitForSelector('.pixel-flight[data-ball-id="1"]');await click(p,1);
    await p.waitForFunction(()=>new Set([...document.querySelectorAll('.pixel-flight')].map(n=>n.dataset.ballId)).size===3);
    await capture(p,'bound-overlap.png');const r=await checkFinal(p,l,[0,1],true);assert.equal(r.peakAnimatedBalls,3);
    cases.push({...r,pairJoinedDuringFirstFlight:true});await p.context().close();
  }
  {
    const l=smallLevel('loss-after-flight');l.rules.legacyLevelIndex=3;
    l.board={width:5,height:5,cells:[0,0,0,0,1,...Array(10).fill(-1),2,-1,-1,-1,-1,1,2,2,2,2]};
    l.queue=[[{id:1,c:0,n:1},{id:5,c:1,n:2},{id:6,c:2,n:5}],...Array.from({length:3},(_,i)=>[{id:i+2,c:0,n:1}])];
    const p=await pageFor(l),path=[0,1,2,3,0];for(let i=0;i<4;i++){await click(p,path[i]);await waitStable(p,5-i);}
    await p.evaluate(()=>{window.lossFlight=null;new MutationObserver(()=>{
      if(!window.lossFlight&&document.querySelector('.pixel-flight'))window.lossFlight={openRescue:!!document.querySelector('dialog[open]'),occupied:document.querySelectorAll('#slots .crate').length};
    }).observe(document.body,{childList:true});});
    await click(p,0);
    try{await p.waitForFunction(()=>window.lossFlight!==null,null,{timeout:5000});}
    catch(e){console.error('loss attempt',JSON.stringify(await inspect(p)),await p.locator('#status').innerText(),await p.locator('dialog[open]').allTextContents());throw e;}
    assert.deepEqual(await p.evaluate(()=>window.lossFlight),{openRescue:false,occupied:5});
    const r=await checkFinal(p,l,path,false);cases.push({...r,rescueAfterAnimation:true});await p.context().close();
  }
  write('docs/expert100/browser/parallel.json',{browser:browser.version(),cases,errors});assert.deepEqual(errors,[]);
}
async function official(){
  const l=read('campaign/expert100/levels/001.json'),r=read('campaign/expert100/reports/001.json'),p=await pageFor(null,true);
  let remaining=l.queue.flat().length;
  for(const col of r.proof.path){await click(p,col);await waitStable(p,--remaining);}
  const result=await checkFinal(p,l,r.proof.path,true);assert.equal(result.scope,'official');
  await p.getByText('新动物解锁！',{exact:true}).waitFor();
  await capture(p,'first-official-win.png');
  await p.locator('#endSecondary').click();
  assert.equal(await p.locator('#animalCards [data-state="unlocked"]').count(),1);
  assert.equal(await p.locator('#animalCards .animal-card').count(),100);
  await capture(p,'official-album.png');
  await p.reload();await p.locator('#frontLevels').click();
  const second=read('campaign/expert100/levels/002.json');
  await p.waitForSelector('#levelCards button[data-level-id="'+second.id+'"]:not(:disabled)');
  assert.equal(await p.locator('#levelCards button').count(),100);await capture(p,'official-levels.png');
  await p.goto(url);await p.getByRole('button',{name:'新关卡准备中'}).waitFor();
  write('docs/expert100/browser/campaign.json',{browser:browser.version(),result,levelCount:100,albumCount:100,unlocksAfterFirstWin:1,levelTwoOpenAfterRefresh:true,separateDefaultCatalogEmpty:true,errors});
  assert.deepEqual(errors,[]);await p.context().close();
}
async function editorImport(){
  const p=await browser.newPage({viewport:{width:1440,height:900}});
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(new URL('/editor/',url).href);
  await p.getByRole('button',{name:'正式关卡管理',exact:true}).first().click();
  await p.getByRole('heading',{name:'正式关卡与动物资料'}).waitFor();
  const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.getByRole('button',{name:'导入关卡 / 目录 / 发布包'}).click()]);
  await chooser.setFiles('public/expert100/release.json');
  const replace=p.getByRole('dialog',{name:'确认操作',exact:true}).filter({hasText:'以导入内容替换工作目录'});
  await replace.getByRole('button',{name:'确定',exact:true}).click();
  try{await p.waitForFunction(()=>document.querySelectorAll('.ops-row[aria-label^="选择正式关卡"]').length===100,null,{timeout:20000});}
  catch(error){console.error('Importer status',await p.locator('[role=status],[role=alert]').allTextContents());throw error;}
  await p.locator('.ops-row').first().click();
  await p.getByText(/评分.*覆盖率.*v1\.0\.0/).first().waitFor();
  await capture(p,'editor-package.png');
  write('docs/expert100/browser/editor.json',{browser:browser.version(),importedOfficialEntries:100,validAnalysisSummary:true,errors});assert.deepEqual(errors,[]);
  await p.close();
}
try{
  const args=process.argv.slice(2);
  if(!args.length||args.includes('--fixtures-only'))await fixtures();
  if(!args.length||args.includes('--official-only'))await official();
  if(!args.length||args.includes('--editor-only'))await editorImport();
}
finally{await browser.close();}
