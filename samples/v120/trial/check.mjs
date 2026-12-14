// Standalone verification, not bundled into the interactive player. No overrides of timing or engine state.
import { chromium } from 'playwright-core';
import { readFileSync,writeFileSync,mkdirSync,existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { strict as assert } from 'node:assert';
import { platform,arch,cpus } from 'node:os';
const dir=new URL('.',import.meta.url);
const resume=process.argv.includes('--resume'),draft=!resume&&process.argv.length>2;
const report=new URL('./evidence/',dir);
const app=new URL(draft?'.draft-'+process.argv.slice(2).join('-')+'.html':'../index.html',dir);
const all=['S01','S02','S03','S04','S05'];
const ids=draft?process.argv.slice(2):all;
const write=(name,value)=>writeFileSync(new URL(name,report),JSON.stringify(value,null,2)+'\n');
const json=(path)=>JSON.parse(readFileSync(new URL(path,dir),'utf8'));
const hash=()=>createHash('sha256').update(readFileSync(app)).digest('hex');
// Exclude only unrelated sample rows from the identity. Reuse a measured run
// only when engine, animation, HTML, CSS, sounds and this sample are identical.
function identity(id){
 const page=readFileSync(app,'utf8');
 const code=page.replace(/(<script type="application\/json" id="pack">)(.*?)(<\/script>)/,(_,start,data,end)=>{
  const obj=JSON.parse(data);obj.samples=obj.samples.filter(s=>s.id===id);assert.equal(obj.samples.length,1);
  return start+JSON.stringify(obj)+end;
 });
 return createHash('sha256').update(code).digest('hex');
}
const session=await chromium.launch({channel:'chrome',headless:true,args:['--enable-precise-memory-info']});
const env={runtime:'Chrome headless, local file, offline. Windows browser mobile viewport simulation only. No phone or WeChat runtime.',browser:session.version(),os:platform()+' '+arch(),cpu:cpus()[0].model,
  hash:hash(),viewport:{width:390,height:844},dpr:2,
  procedure:'Only public column button clicks from official proof, at least 105ms between legal inputs; physical five-slot gate honored, no timer acceleration. Simulated phone geometry. Time from first pick through the last departure. No human timing claims.',
  performance:'Average rAF cadence during the replay, animation-only requestAnimationFrame intervals and synchronous game paint submissions. Air counts refer to different simultaneously flying ball targets. JS heap from Chrome DevTools Performance, forced GC before and after; excludes native/GPU allocations.',
  mobileWechat:'待 iOS / Android 真机确认'};
mkdirSync(report,{recursive:true});
const errors=[],calls=[];
async function boot(viewport,deviceScaleFactor){
 const context=await session.newContext({viewport,deviceScaleFactor,hasTouch:true,offline:true});
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',request=>{if(!['file:','data:'].includes(new URL(request.url()).protocol))calls.push(request.url().split('?')[0])});
 await page.goto(app.href);
 await page.waitForSelector('#field[data-level]');
 return page;
}
const thresholds={'S01':[400,500],'S02':[500,600],'S03':[600,750],'S04':[750,850],'S05':[850,1000]};
const samples={};
try{
 const page=await boot(env.viewport,env.dpr);
 const cdp=await page.context().newCDPSession(page);
 const heap=async(gc=false)=>{
  if(gc)await cdp.send('HeapProfiler.collectGarbage');
  return (await cdp.send('Runtime.getHeapUsage')).usedSize;
 };
 for(const id of ids){
  const level=json('../data/'+id+'.json'),proof=json('../data/'+id+'.proof.json'),stats=json('../data/'+id+'.stats.json');
  assert.equal(level.id,id);assert.equal(proof.fingerprint,stats.fingerprint);
  const pixels=level.board.cells.filter(c=>c>=0).length;
  assert.ok(pixels>=thresholds[id][0]&&pixels<=thresholds[id][1]);
  await page.locator('[data-id="'+id+'"]').tap();
  await page.locator('#restart').tap();
  await page.waitForTimeout(125);
  const field=page.locator('#field');
  const ready=await field.evaluate(el=>({...el.dataset}));
  assert.equal(ready.level,id);
  assert.equal(ready.flyMs,'180');
  assert.equal(+ready.remaining,pixels);
  const geometry=JSON.parse(ready.canvas);
  assert.ok(Math.abs(geometry.board.w/level.board.width-geometry.board.h/level.board.height)<1e-5);
  await page.screenshot({path:new URL(id+'-mobile.png',report).pathname.slice(process.platform==='win32'?1:0)});
  await page.locator('#journal-button').tap();
  for(const tab of ['art','difficulty','proof','record']){
    await page.locator('[data-tab="'+tab+'"]').tap();
    const txt=await page.locator('#panel').innerText();
    assert.ok(txt.length>8&&!/(undefined|NaN)/.test(txt));
    if(tab==='proof')assert.equal(await page.locator('.path span').count(),proof.path.length);
    if(tab==='difficulty')assert.ok(txt.includes(String(stats.score)));
    if(tab==='art')assert.deepEqual(await page.locator('#panel img').evaluateAll(imgs=>imgs.map(i=>[i.naturalWidth,i.naturalHeight])),[[512,512],[level.board.width,level.board.height],[512,512]]);
  }
  await page.locator('[data-tab="art"]').tap();
  await page.locator('#close').tap();
  // Validate actual touch coordinates, then discard these moves before timed replay.
  await page.locator('[data-column="'+proof.path[0]+'"]').tap();
  assert.equal(await field.getAttribute('data-step'),'1');
  await page.locator('#restart').tap();
  const initMs=await page.evaluate(()=>Array.from({length:7},()=>{
    document.querySelector('#restart').click();return Number(document.querySelector('#field').dataset.initMs);
  }));
  const identitySha256=identity(id);
  const earlier=new URL(id+'.json',report);
  if(resume&&existsSync(earlier)){
   const previous=JSON.parse(readFileSync(earlier,'utf8'));
   if(previous.identitySha256===identitySha256&&previous.checkedAgainstProof&&previous.outcome==='win'&&previous.fingerprint===proof.fingerprint){
    const {picks,...summary}=previous;
    samples[id]={...summary,measuredBeforeFinalBundle:previous.hash!==env.hash};
    console.log('Rechecked level, UI, media and runtime identity:',id);
    continue;
   }
  }
  await page.waitForTimeout(50);
  const before=await heap(true);
  const replay=await page.evaluate(async ({path,expected})=>new Promise((resolve,reject)=>{
    const field=document.querySelector('#field').dataset;
    const buttons=Array.from(document.querySelectorAll('[data-column]'));
    const t0=performance.now(),frames=[],elapsed=[],parallel=[],picks=[],draws=[];
    let lastPick=-500,last=0,blockedFrames=0,previousCount=-1,peakHeap=0;
    const percentile=(values,f)=>values.length?values.sort((a,b)=>a-b)[Math.max(0,Math.ceil(values.length*f)-1)]:null;
    const round=n=>Math.round(n*100)/100;
    const tick=ts=>{
      if(ts-t0>180000){reject(new Error('Replay timed out at '+field.step));return}
      if(last){
        elapsed.push(ts-last);
        if(field.active==='1'){
          frames.push(ts-last);
          if(+field.air>=2)parallel.push(ts-last);
        }
      }
      last=ts;
      if(previousCount!==+field.activeFrames&&+field.activeFrames>0){
        draws.push(+field.renderMs);previousCount=+field.activeFrames;
      }
      peakHeap=Math.max(peakHeap,performance.memory?.usedJSHeapSize||0);
      if(field.status!=='play'){
        const spent=+field.playMs;
        resolve({outcome:field.status,steps:+field.step,left:+field.remaining,percent:document.querySelector('#progress b').textContent,
          elapsedMs:spent,rafIntervals:elapsed.length,rafHz:round(1000*elapsed.length/elapsed.reduce((a,b)=>a+b,0)),
          activeRafCount:frames.length,activeP95Ms:percentile(frames,.95),submittedPaintP95Ms:percentile(draws,.95),
          parallelRafCount:parallel.length,parallelP95Ms:percentile(parallel,.95),maxSimultaneousTargets:+field.peak,
          parallelPaintCount:+field.parallel,framesWithFullSlots:blockedFrames,peakPageHeapApprox:peakHeap,picks});
        return;
      }
      if(!+field.free){blockedFrames++;
        if(buttons.some(b=>!b.disabled)){reject(new Error('Physical full gate'));return}
      }
      const c=path[+field.step];
      if(c!==undefined&&ts-lastPick>=105&&buttons[c].dataset.legal==='true'){
        const index=+field.step;
        buttons[c].click();
        lastPick=ts;
        const actual={step:+field.step,column:c+1,chosen:field.chosen,remaining:+field.remaining,free:+field.free,dispatchMs:+field.pickMs};
        const expectedTurn=expected[index];
        if(actual.step!==index+1||actual.chosen!==expectedTurn.chosen||actual.remaining!==expectedTurn.remaining||actual.free<0){
          reject(new Error(JSON.stringify({actual,expectedTurn})));return;
        }
        picks.push(actual);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }),{path:proof.path,expected:proof.frames.slice(1).map(row=>({chosen:row.selected.map(b=>b.id).sort((a,b)=>a-b).join(','),remaining:row.remainingPixels}))});
  assert.equal(replay.steps,proof.path.length);
  assert.equal(replay.outcome,'win');
  assert.equal(replay.left,0);
  assert.equal(replay.percent,'100%');
  assert.ok(replay.maxSimultaneousTargets>=2);
  const settled=await heap(),collected=await heap(true);
  const {picks,...summary}=replay;
  samples[id]={fingerprint:proof.fingerprint,identitySha256,geometry,pixels,ballCount:stats.balls,solverMs:stats.solverMs,initMs,initMedianMs:initMs.slice().sort((a,b)=>a-b)[3],
    ...summary,jsHeap:{before,settled,collected,delta:collected-before},checkedAgainstProof:true};
  console.log(id,JSON.stringify(samples[id]));
  await page.locator('#again').tap();
  assert.equal(await field.getAttribute('data-step'),'0');
  assert.equal(await field.getAttribute('data-free'),'5');
  assert.deepEqual(errors,[]);assert.deepEqual(calls,[]);assert.equal(hash(),env.hash);
  write(id+'.json',{...env,...samples[id],picks});
 }
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 await page.context().close();
 const ui=[];
 if(!draft)
 for(const [width,height] of [[360,640],[375,667],[393,852],[430,932],[820,900],[1366,768]]){
  const p=await boot({width,height},1);
  for(const id of ids){
    await p.locator('[data-id="'+id+'"]').tap();
    const layout=await p.evaluate(()=>{
      const sel=s=>document.querySelector(s).getBoundingClientRect();
      const sample=sel('#samples'),field=sel('#field'),name=sel('h1'),left=sel('#sound'),right=sel('#restart');
      return {bodyFits:document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight+1,
       headerClear:left.right<=name.left&&name.right<=right.left,canvasVisible:field.left>=0&&field.right<=innerWidth&&field.top>=0&&field.bottom<=innerHeight&&(field.left>=sample.right||field.top>=sample.bottom),
       art:JSON.parse(document.querySelector('#field').dataset.canvas)};
    });
    assert.ok(layout.bodyFits&&layout.headerClear&&layout.canvasVisible,JSON.stringify({width,height,id,layout}));
    ui.push({width,height,id,...layout});
  }
  if(width===1366){
    await p.locator('[data-id="'+ids[0]+'"]').tap();
    await p.screenshot({path:new URL('desktop.png',report).pathname.slice(process.platform==='win32'?1:0)});
  }
  await p.context().close();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(calls,[]);
 assert.equal(env.hash,hash());
 if(!draft)write('browser.json',{...env,samples,ui,calls,errors,passed:true});
 console.log('PASS',ids,ui.length,'layouts');
}finally{await session.close()}

