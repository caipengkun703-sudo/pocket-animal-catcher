// Drive both released clients through a real activation, refill and joint selection.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';
import {readReleaseEntries} from '../build.mjs';
import {replayPath} from '../../packages/analysis/index.mjs';
import {servePlayer} from '../../scripts/v0242/serve-player.mjs';
import {EXPERT_DATABASE} from '../../packages/operations/player-store.mjs';
import {emptyPlayer} from '../../packages/operations/model.mjs';
import {openHost} from './operations-host.mjs';

const entries=await readReleaseEntries();
function positions(queue,ids){
  return ids.map(id=>{
    for(const [column,balls] of queue.entries()){
      const row=balls.findIndex(b=>b.id===id);
      if(row>=0)return {column,row,mate:balls[row].bond??null};
    }
    return null;
  });
}
function witnessing(kind){
  let best;
  for(const [index,entry] of entries.entries()){
    if(entry.level.rules.bondPolicy!=='visible-diagonal-v1')continue;
    const {frames}=replayPath(entry.level,entry.proof.path);
    const presets=new Map(entry.level.queue.flat().map(b=>[b.id,b.bond]));
    for(const frame of frames){
      if(frame.selected.length!==2||frame.status!=='play'||best&&frame.step>=best.joint)continue;
      const ids=frame.selected.map(b=>b.id).sort((a,b)=>a-b);
      if((presets.get(ids[0])===ids[1])!==(kind==='static'))continue;
      const active=frames.slice(0,frame.step).map(f=>positions(f.state.q,ids));
      const start=active.findIndex(p=>p[0]?.mate===ids[1]&&p[1]?.mate===ids[0]);
      if(start<0)continue;
      const [a,b]=active[start];
      assert.equal(Math.abs(a.column-b.column),1);assert.deepEqual([a.row,b.row].sort(),[0,1]);
      const flat=active.findIndex((p,i)=>i>start&&p.every(ball=>ball?.row===0));
      if(flat<0)continue;
      best={entry,index,frames,ids,start,flat,joint:frame.step};
    }
  }
  assert(best,'Missing playable '+kind+' witness');
  return best;
}
const [platform,kind]=process.argv.slice(2);
assert(['wechat','web'].includes(platform)&&['static','dynamic'].includes(kind));
const {entry,index,frames,ids,start,flat,joint}=witnessing(kind);
const output=resolve(process.env.AC_QA_OUTPUT??'docs/v0262.1/diagonal','gameplay',platform+'-'+kind);
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
const report={platform,kind,level:entry.sortOrder,levelId:entry.levelId,fingerprint:entry.proof.fingerprint,ids,
  start,flat,joint,screens:[],touches:[],steps:[],errors:[],browser:browser.version(),
  environment:'Windows / Chrome, touch emulation. The prior level completions only unlock the chosen level.'};
const prior=entries.slice(0,index);
let close=async()=>{};
try{
  let pick,shot,checkpoint,page;
  if(platform==='wechat'){
    const seed={version:1,stats:{completed:prior.map(e=>e.levelId),collected:prior.map(e=>e.animalId),
      inventory:{undo:3,extra:3,grab:3,net:3}},active:null};
    const host=await openHost(browser,{seed,output,report});
    close=()=>host.close();page=host.page;await host.tap('开始捕捉');await host.label('捕捉槽位');
    pick=c=>host.pick(c);shot=n=>host.shot(n);
    checkpoint=async expected=>{
      await host.label('捕捉槽位');
      const until=Date.now()+7000;
      let saved;do{saved=await host.session();if(saved?.runtime.queue.flat().length===expected)break;
        await page.waitForTimeout(40);}while(Date.now()<until);
      assert.equal(saved.levelId,entry.levelId);assert.equal(saved.level.rules.bondPolicy,'visible-diagonal-v1');
      return saved.runtime;
    };
  }else{
    const server=await servePlayer({port:0});
    const ctx=await browser.newContext({viewport:{width:390,height:757},isMobile:true,hasTouch:true,serviceWorkers:'block'});
    close=async()=>{await ctx.close();await server.close();};
    page=await ctx.newPage();page.on('pageerror',e=>report.errors.push(e.message));page.setDefaultTimeout(12000);
    const home=async()=>{await page.goto(server.origin+'/play/?diagnostics=1');
      await page.locator('#replayTutorial').waitFor({state:'attached'});
      const skip=page.getByRole('button',{name:'跳过教学',exact:true});if(await skip.isVisible())await skip.tap();
      await page.locator('#frontStart:enabled').waitFor();};
    await home();
    const player=emptyPlayer(),firstAt=new Date(0).toISOString();
    for(const e of prior){player.completed[e.levelId]={animalId:e.animalId,version:e.version,usedTools:false,firstAt};player.unlocked[e.animalId]={levelId:e.levelId,firstAt};}
    await page.evaluate(async({name,player})=>{
      const db=await new Promise((ok,bad)=>{const q=indexedDB.open(name);q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error);});
      try{await new Promise((ok,bad)=>{const t=db.transaction('player','readwrite');t.objectStore('player').put(player,'current');t.oncomplete=ok;t.onabort=()=>bad(t.error);});}finally{db.close();}
    },{name:EXPERT_DATABASE,player});
    await home();await page.locator('#frontLevels').tap();await page.locator('[data-level-id="'+entry.levelId+'"]').tap();
    const src=await page.locator('script[type=module][src]').first().getAttribute('src');
    const file=new URL(src,page.url()).pathname.replace(/^\/play\//,'');
    report.binary={file,sha256:createHash('sha256').update(await readFile(join('player-dist',file))).digest('hex')};
    pick=async c=>{await page.locator('#queue > *').nth(c).tap();report.touches.push(c+1);};
    shot=async name=>{await page.screenshot({path:join(output,name+'.png')});report.screens.push(name);};
    checkpoint=async n=>{
      await page.waitForFunction(count=>{
        const s=JSON.parse(document.querySelector('#runtimeInspection')?.textContent||'null');
        return s?.queue.flat().length===count&&s.session?.runtime?.queue.flat().length===count&&!s.active&&!s.arrivals&&!document.querySelector('.flight,.pixel-flight,.departing');
      },n);
      return JSON.parse(await page.locator('#runtimeInspection').textContent());
    };
  }
  const encode=q=>q.map(lane=>lane.map(b=>[b.id,b.c,b.n,b.bond??null,b.pendingBond??null]));
  for(let i=0;i<=joint;i++){
    const frame=frames[i];
    if(i)await pick(entry.proof.path[i-1]);
    const actual=await checkpoint(frame.state.q.flat().length);
    assert.deepEqual(encode(actual.queue),encode(frame.state.q));assert.deepEqual(actual.grid,frame.state.a);
    const pair=positions(actual.queue,ids);
    if(platform==='web'){
      const stroke=page.locator('#queue path[data-from="'+ids[0]+'"][data-to="'+ids[1]+'"]');
      assert.equal(await stroke.count(),i>=start&&i<joint?1:0);
    }
    report.steps.push({turn:i,positions:pair,occupied:actual.slots.filter(Boolean).length,selected:frame.selected.map(b=>b.id)});
    if(i===start)await shot('01-diagonal');if(i===flat)await shot('02-horizontal');if(i===joint)await shot('03-joint-pick');
  }
  assert.deepEqual(report.errors,[]);report.passed=true;
  console.log(platform,kind,entry.levelId,'pair',ids.join('/'),'activated',start,'horizontal',flat,'joint pick',joint);
}finally{
  await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n');await close();await browser.close();
}
