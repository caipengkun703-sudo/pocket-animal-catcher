import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright-core';
import {servePlayer} from '../v0242/serve-player.mjs';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {readReleaseEntries} from '../../wechat-minigame/build.mjs';
import {initialRuntime,runtimeFor,runtimeOutcome} from '../../packages/runtime-rescue/index.mjs';
import {confirmSelection} from '../../game/capture-turn.mjs';
import {EXPERT_DATABASE} from '../../packages/operations/player-store.mjs';
import {emptyPlayer} from '../../packages/operations/model.mjs';

const [phase,project,only,onlyWidth]=process.argv.slice(2);
assert(['before','after'].includes(phase)&&project);
const root=resolve(project),output=resolve(process.env.AC_QA_OUTPUT??'docs/v0263.1/supplement','ui',phase);
const entries=await readReleaseEntries(),prior=entries.slice(0,5),six=entries[5];
const inventory={undo:3,extra:3,grab:3,net:3};
const wxSeed={version:1,active:null,stats:{completed:prior.map(e=>e.levelId),collected:prior.map(e=>e.animalId),inventory}};
const webSeed=emptyPlayer();
for(const [i,e] of prior.entries()){
  const firstAt=new Date(Date.UTC(2026,10,i+1)).toISOString();
  webSeed.completed[e.levelId]={animalId:e.animalId,version:e.version,firstAt};
  webSeed.unlocked[e.animalId]={levelId:e.levelId,firstAt};
}
const {level}=six,rules=runtimeFor(level),total=level.board.cells.filter(c=>c>=0).length;
function pathToLoss(s,depth=0){
  if(runtimeOutcome(rules,s)==='lose')return [];
  if(depth===10)return null;
  const options=[];
  for(let c=0;c<4;c++){
    const choice=rules.selection(s.queue,s.slots,c);if(!choice?.length)continue;
    const copy=structuredClone(s);
    for(const {c:col,row} of choice){
      const b=copy.queue[col].splice(row,1)[0];delete b.pendingBond;
      copy.slots[copy.slots.indexOf(null)]={...b,ready:false,running:false,display:b.n,serial:++copy.serial};
    }
    const next=confirmSelection(rules,copy,total).state;
    options.push({c,next,fill:next.slots.filter(Boolean).length});
  }
  for(const {c,next} of options.sort((a,b)=>b.fill-a.fill)){
    const path=pathToLoss(next,depth+1);if(path)return [c,...path];
  }
  return null;
}
const lossPath=pathToLoss(initialRuntime(level));assert(lossPath);
const sizes=[[320,568],[390,844],[430,932]].filter(([w])=>!onlyWidth||Number(onlyWidth)===w);
const sha=b=>createHash('sha256').update(b).digest('hex');
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--allow-file-access-from-files']});
const near=(a,b,tol=1.2)=>assert.ok(Math.abs(a-b)<=tol,JSON.stringify({a,b,tol}));
async function shot(page,r,screen){
  const name=r.platform+'-'+screen+'-'+r.size.width+'.png';
  const bytes=await page.screenshot({path:join(output,name),scale:'css'});
  r.images.push({name,sha256:sha(bytes),bytes:bytes.length});
}
function equalButtons(a,b,w){
  near(a.w,b.w);near(a.h,b.h);near(a.y,b.y);near(a.x+b.x+b.w,w);
  assert.ok(b.x>a.x+a.w);
}
function homeGeometry(g,w){
  const {hero,start,levels,album}=g;
  assert.ok(hero.y+hero.h+2<=start.y);
  assert.ok(start.y+start.h<=levels.y);
  near(start.x,levels.x);near(start.x+start.w,album.x+album.w);
  near(start.x+start.w/2,w/2);equalButtons(levels,album,w);
}
function receipt(e,id,expected){
  const rows=e.ledger.filter(row=>row.kind==='settlement'&&row.sessionId===id);
  assert.equal(rows.length,1);assert.equal(rows[0].status,'lost');assert.equal(rows[0].energy,-1);
  assert.equal(e.energy.value,expected);
  return {session:id,count:rows.length,status:rows[0].status,charge:rows[0].energy,balance:e.energy.value};
}
// Read rendered Canvas paths, after applying the actual backing-store and CSS transforms.
function observeRects(){
  const p=CanvasRenderingContext2D.prototype,begin=p.beginPath,arc=p.arcTo,fill=p.fill,bg=p.fillRect;
  const points=new WeakMap();window.qaRects=[];
  p.fillRect=function(x,y,w,h){if(this.canvas instanceof HTMLCanvasElement&&x===0&&y===0&&w>=innerWidth-1&&h>=innerHeight-1)window.qaRects=[];return bg.call(this,x,y,w,h);};
  p.beginPath=function(){points.set(this,[]);return begin.call(this);};
  p.arcTo=function(x,y,...rest){points.get(this)?.push(new DOMPoint(x,y).matrixTransform(this.getTransform()));return arc.call(this,x,y,...rest);};
  p.fill=function(...a){
    const pts=points.get(this),canvas=this.canvas;
    if(pts?.length===4&&canvas instanceof HTMLCanvasElement){
      const css=canvas.getBoundingClientRect(),xs=pts.map(pt=>css.x+pt.x*css.width/canvas.width),ys=pts.map(pt=>css.y+pt.y*css.height/canvas.height);
      const w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);
      if(w>20&&h>18)window.qaRects.push({color:String(this.fillStyle),x:Math.min(...xs),y:Math.min(...ys),w,h});
    }
    return fill.apply(this,a);
  };
}
async function runWx(r){
  const {size}=r,display={dpr:2,top:47,bottom:34,capsuleBottom:75};r.display=display;
  const h=await openHost(browser,{seed:wxSeed,report:r,size,display,directory:join(root,'wechat-minigame/dist'),output});
  try{
    await h.ctx.addInitScript(observeRects);await h.page.reload();await h.label('开始捕捉');
    await h.page.waitForFunction(()=>testProbe.art.some(p=>p.includes('forest-003')&&!p.includes('silhouette')));
    r.bear=await h.page.evaluate(()=>testProbe.art);
    const rects=await h.page.evaluate(()=>qaRects);
    const rect=color=>{const obj=rects.find(o=>o.color===color);assert(obj,color);return obj;};
    r.home={hero:rect('#fffdf2'),start:rect('#70bf89'),levels:rect('#ffdf9b'),album:rect('#f4dded'),
      header:rects.filter(o=>o.color==='#fffaf2').slice(0,3)};
    assert.equal(r.home.header.length,3);
    if(phase==='after')homeGeometry(r.home,size.width);
    await shot(h.page,r,'home');await h.tap('开始捕捉');await h.label('捕捉槽位');await shot(h.page,r,'battle');
    for(let i=0;i<(size.width===390?2:1);i++){
      const s=await h.session();assert.equal(s.levelId,six.levelId);assert(s.chargeable);assert(!s.started);
      for(const c of lossPath){
        const head=(await h.session()).runtime.queue[c][0].id;
        const limit=Date.now()+9000;
        // A rejected contact while a shell is leaving is dropped. Send a fresh tap after release.
        do{
          await h.pick(c,0,{delay:270});
          if((await h.session()).runtime.queue[c][0]?.id!==head)break;
          assert(Date.now()<limit,'Queue head did not become selectable');
        }while(true);
      }
      await h.label('放弃挑战');assert.equal((await h.session()).status,'rescue-pending');
      const balance=(await h.saved()).economy.energy.value;assert.equal(balance,5-i);
      await h.tap('放弃挑战');await h.label('挑战失败！');await h.page.waitForTimeout(120);
      const texts=(await h.labels()).map(l=>l.t),index=texts.lastIndexOf('挑战失败！'),labels=texts.slice(index);
      assert(labels.includes('重新挑战')&&labels.includes('返回首页'));assert.equal(labels.includes('换一局'),phase==='before');
      const detail=await h.page.evaluate(()=>qaRects);const panelIndex=detail.findLastIndex(x=>x.color==='#fffdf4');
      const boxes=detail.slice(panelIndex+1);const retry=boxes.find(o=>o.color==='#bd6256'),home=boxes.find(o=>o.color==='#e6e8df');
      assert(retry&&home);
      if(phase==='after'){assert.deepEqual(labels.slice(-2),['重新挑战','返回首页']);equalButtons(retry,home,size.width);}
      if(!i){r.loss={labels,buttons:boxes,card:detail[panelIndex]};await shot(h.page,r,'loss');}
      const settled=receipt((await h.saved()).economy,s.id,balance-1);
      if(!i&&size.width===390){
        await h.tap('重新挑战');await h.label('捕捉槽位');const next=await h.session();assert.notEqual(next.id,s.id);assert(!next.started);
        settled.restarted=next.id;
      }else{
        await h.tap('返回首页');await h.label('开始捕捉');await h.page.reload();await h.label('开始捕捉');
        const saved=await h.saved();assert.equal(saved.economy.activeSessionId,null);receipt(saved.economy,s.id,balance-1);
        assert.equal(Object.keys(saved.player.completed).length,5);settled.homeAndReload=true;
      }
      r.settlements.push(settled);
    }
  }finally{await h.close();}
}
async function browserDB({name,player}){
  const db=await new Promise((ok,no)=>{const q=indexedDB.open(name);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
  try{
    if(player){
      await new Promise((ok,no)=>{const tx=db.transaction('player','readwrite');tx.objectStore('player').put(player,'current');tx.oncomplete=ok;tx.onerror=()=>no(tx.error);});
    }else return await new Promise((ok,no)=>{const q=db.transaction('economy').objectStore('economy').get('current');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
  }finally{db.close();}
}
async function runWeb(r){
  const {size}=r,directory=join(root,'player-dist'),site=await servePlayer({port:0,directory});
  r.binary={file:join(directory,'index.html'),sha256:sha(await readFile(join(directory,'index.html')))};
  const ctx=await browser.newContext({viewport:size,isMobile:true,hasTouch:true,deviceScaleFactor:2,serviceWorkers:'block'});
  try{
    const page=await ctx.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>r.errors.push(e.message));
    const select=s=>page.locator(s),tap=async s=>{await select(s).tap();r.touches.push(s);};
    const balance=()=>page.evaluate(browserDB,{name:EXPERT_DATABASE});
    const boxes=async mapping=>page.evaluate(mapping=>Object.fromEntries(Object.entries(mapping).map(([k,s])=>{
      const e=document.querySelector(s),b=e.getBoundingClientRect();return [k,{x:b.x,y:b.y,w:b.width,h:b.height}];
    })),mapping);
    await page.goto(site.origin+'/play/');await page.waitForFunction(()=>document.querySelector('#homeEnergy')?.disabled===false);
    await page.evaluate(browserDB,{name:EXPERT_DATABASE,player:webSeed});await page.reload();
    await page.waitForFunction(()=>document.querySelector('#homeAnimal img')?.alt==='黑熊'&&document.querySelector('#homeAnimal img').naturalWidth>0&&!document.querySelector('#homeEnergy').disabled);
    r.bear=await select('#homeAnimal img').getAttribute('alt');
    r.home=await boxes({hero:'.hero',start:'#frontStart',levels:'#frontLevels',album:'#frontCollection',energy:'#homeEnergy',rules:'#frontRules',settings:'#frontSettings'});
    if(phase==='after'){homeGeometry(r.home,size.width);assert.equal(await select('.hero button').count(),0);}
    await shot(page,r,'home');await tap('#frontStart');await select('#board .pixel').first().waitFor();await shot(page,r,'battle');
    for(let i=0;i<(size.width===390?2:1);i++){
      const e=await balance(),s=e.sessions[e.activeSessionId];assert.equal(s.levelId,six.levelId);assert(s.chargeable);assert(!s.started);
      for(const c of lossPath){
        const node=page.locator('#queue').locator(':scope > *').nth(c),id=await node.getAttribute('data-pick');
        await node.tap();r.touches.push({column:c,id});
        try{await page.waitForFunction(({c,id})=>document.querySelector('#queue').children[c]?.dataset.pick!==id,{c,id},{timeout:3000});}
        catch(error){const latest=await balance();const game=latest.sessions[latest.activeSessionId];throw Error('Unconsumed touch '+JSON.stringify({c,id,session:game?.levelId,revision:game?.revision,main:await select('main').innerText(),dialogs:await page.locator('dialog[open]').allInnerTexts()}),{cause:error});}
        await page.waitForTimeout(330);
      }
      const abandon=page.getByRole('button',{name:'放弃挑战',exact:true});await abandon.waitFor();
      const pending=await balance();assert.equal(pending.sessions[s.id].status,'rescue-pending');assert.equal(pending.energy.value,5-i);
      await abandon.tap();r.touches.push('放弃挑战');await select('#endDialog.lose').waitFor();
      await select('#endOverlay').evaluate(async overlay=>{
        const finite=overlay.getAnimations({subtree:true}).filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime));
        await Promise.all(finite.map(a=>a.finished.catch(()=>{})));
      });
      const buttons=await select('#endDialog button:visible').allTextContents();
      assert.deepEqual(buttons,phase==='before'?['重新挑战','换一局','回到首页']:['重新挑战','返回首页']);
      const geom=await boxes({retry:'#endRetry',home:'#endHome',card:'#endDialog'});if(phase==='after')equalButtons(geom.retry,geom.home,size.width);
      if(!i){r.loss={buttons,...geom,text:await select('#endDialog').innerText()};await shot(page,r,'loss');}
      const settled=receipt(await balance(),s.id,4-i);
      if(!i&&size.width===390){
        await tap('#endRetry');await select('#endOverlay').waitFor({state:'hidden'});
        const e2=await balance(),next=e2.sessions[e2.activeSessionId];assert.notEqual(next.id,s.id);assert(!next.started);settled.restarted=next.id;
      }else{
        await tap('#endHome');await select('#frontStart').waitFor();await page.reload();await page.waitForFunction(()=>document.querySelector('#homeEnergy')?.disabled===false);
        const e=await balance();assert.equal(e.activeSessionId,null);receipt(e,s.id,4-i);assert.equal(await select('#homeAnimal img').getAttribute('alt'),'黑熊');settled.homeAndReload=true;
      }
      r.settlements.push(settled);
    }
  }finally{await ctx.close();await site.close();}
}
try{
  const jobs=[];
  for(const [platform,fn] of [['web',runWeb],['wechat',runWx]]){
    if(only&&platform!==only)continue;
    for(const [width,height] of sizes)jobs.push(async()=>{
      const r={phase,platform,browser:browser.version(),environment:'Windows Chrome mobile touch emulation; Web HTTP production assets, WeChat production game.js on offline Canvas API host; no physical phone involved.',
        historyFixture:'Isolated local progress for first five released animals with black bear last. Level 6 has no recorded attempt, checkpoint or settlement. All gameplay here uses touch.',level:six.levelId,
        size:{width,height},columnsZeroBased:lossPath,images:[],errors:[],touches:[],settlements:[]};
      const path=join(output,platform+'-'+width+'.json');
      try{await fn(r);assert.deepEqual(r.errors,[]);r.passed=true;console.log(phase,platform,width,'passed');}
      catch(e){r.failure=String(e.stack||e);console.error(phase,platform,width,r.failure);throw e;}
      finally{await writeFile(path,JSON.stringify(r,null,2)+'\n');}
    });
  }
  // Run one case per platform in parallel to avoid simultaneous CPU-heavy initial installs.
  const failed=[];
  for(let i=0;i<Math.ceil(jobs.length/2);i++){for(const res of await Promise.allSettled([jobs[i](),...(jobs[i+Math.ceil(jobs.length/2)]?[jobs[i+Math.ceil(jobs.length/2)]()]:[])]))if(res.status==='rejected')failed.push(res.reason);}
  if(failed.length)throw failed[0];
}finally{await browser.close();}
