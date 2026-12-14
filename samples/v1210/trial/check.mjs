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
const all=Array.from({length:10},(_,i)=>'R'+String(i+1).padStart(2,'0'));
const shard=process.env.TRIAL_SHARD;
const ids=shard?shard.split(','):draft?process.argv.slice(2):all;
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
const comparisons=[];
const samples={};
try{
 const page=await boot(env.viewport,env.dpr);
 const cdp=await page.context().newCDPSession(page);
 const heap=async(gc=false)=>{
  if(gc)await cdp.send('HeapProfiler.collectGarbage');
  return (await cdp.send('Runtime.getHeapUsage')).usedSize;
 };
 for(const id of ids){
  const level=json('../data/new/'+id+'.json'),proof=json('../data/new/'+id+'.proof.json'),stats=json('../data/new/'+id+'.stats.json');
  assert.equal(stats.id,id);assert.equal(level.id,stats.levelId);assert.equal(proof.fingerprint,stats.fingerprint);
  const pixels=level.board.cells.filter(c=>c>=0).length;
  assert.equal(pixels,stats.pixels);
  await page.locator('[data-id="'+id+'"]').tap();
  await page.locator('#restart').tap();
  await page.waitForTimeout(125);
  const field=page.locator('#field');
  const old=json('../data/old/'+id+'.json'),beforeProof=json('../data/old/'+id+'.proof.json');
  assert.equal(old.id,level.id);assert.notEqual(beforeProof.fingerprint,proof.fingerprint);
  await page.locator('#blind').tap();
  const blindCheck=await page.evaluate(()=>({
   label:document.querySelector('#title').textContent,
   thumbnails:document.querySelectorAll('.sample img').length,
   refs:document.querySelectorAll('.compare img:not(.pixel)').length,
   spoiler:/小鸡|奶牛|赤狐|大熊猫|狮子|长颈鹿|海豚|小丑鱼|水豚|火烈鸟/.test(document.body.innerText)
  }));
  assert.deepEqual(blindCheck,{label:'猜猜是谁',thumbnails:0,refs:0,spoiler:false});
  if(!draft&&id==='R06'){
    await page.screenshot({path:new URL('blind.png',report).pathname.slice(process.platform==='win32'?1:0)});
  }
  await page.locator('[data-mode="old"]').tap();
  assert.equal(await field.getAttribute('data-mode'),'old');
  assert.equal(await field.getAttribute('data-remaining'),String(beforeProof.frames[0].remainingPixels));
  await page.locator('[data-column="'+beforeProof.path[0]+'"]').tap();
  assert.equal(await field.getAttribute('data-step'),'1');
  assert.equal(await field.getAttribute('data-remaining'),String(beforeProof.frames[1].remainingPixels));
  await page.locator('[data-mode="new"]').tap();
  assert.equal(await field.getAttribute('data-mode'),'new');
  assert.equal(await field.getAttribute('data-step'),'0');
  await page.locator('#blind').tap();
  assert.equal(await page.locator('#title').textContent(),stats.name);
  const ready=await field.evaluate(el=>({...el.dataset}));
  assert.equal(ready.level,id);
  assert.equal(ready.flyMs,'180');
  assert.equal(+ready.remaining,pixels);
  const geometry=JSON.parse(ready.canvas);
  assert.ok(Math.abs(geometry.board.w/level.board.width-geometry.board.h/level.board.height)<1e-5);
  await page.waitForTimeout(190);
  await page.screenshot({path:new URL(id+'-mobile.png',report).pathname.slice(process.platform==='win32'?1:0)});
  await page.locator('#journal-button').tap();
  for(const tab of ['art','difficulty','proof','record']){
    await page.locator('[data-tab="'+tab+'"]').tap();
    const txt=await page.locator('#panel').innerText();
    assert.ok(txt.length>8&&!/(undefined|NaN)/.test(txt));
    if(tab==='proof')assert.equal(await page.locator('.path span').count(),proof.path.length);
    if(tab==='difficulty')assert.ok(txt.includes(String(stats.score)));
    if(tab==='art'){
      const dimensions=await page.locator('#panel img').evaluateAll(async imgs=>{await Promise.all(imgs.map(i=>i.decode()));return imgs.map(i=>[i.naturalWidth,i.naturalHeight])});
      assert.deepEqual(dimensions.slice(0,2),[[old.board.width,old.board.height],[level.board.width,level.board.height]]);
      assert.ok(dimensions.slice(2).length===2&&dimensions.slice(2).every(([w,h])=>w>0&&h>0));
      await page.locator('#inspect').tap();
      await page.locator('[data-size="phone"]').tap();
      await page.locator('#device').selectOption('0');
      if(!draft&&['R06','R07','R08','R10'].includes(id)){
        await page.waitForTimeout(190);
        await page.screenshot({path:new URL(id+'-fit.png',report).pathname.slice(process.platform==='win32'?1:0),fullPage:true});
        await page.locator('#viewer').evaluate(el=>el.scrollTop=el.scrollHeight);
        await page.waitForTimeout(90);
        await page.screenshot({path:new URL(id+'-fit-new.png',report).pathname.slice(process.platform==='win32'?1:0)});
      }
      const phone=await page.evaluate(()=>{
        const rows=[];
        const d=document.querySelector('#device');
        for(const o of d.options){
          d.value=o.value;d.dispatchEvent(new Event('change'));
          const boards=Array.from(document.querySelectorAll('#gallery canvas')).map(c=>({
            logical:[parseFloat(c.style.width),parseFloat(c.style.height)],unit:+c.dataset.unit,bitmap:[c.width,c.height]
          }));
          rows.push({size:o.textContent,boards});
        }
        return rows;
      });
      assert.equal(phone.length,4);
      for(const row of phone)for(const [i,sz] of row.boards.entries()){
        const {width,height}=[old,level][i].board;
        assert.ok(sz.unit>0&&Math.abs(sz.logical[0]/width-sz.logical[1]/height)<.0001);
      }
      await page.locator('[data-size="native"]').tap();
      const native=await page.locator('#gallery canvas').evaluateAll(nodes=>nodes.map(c=>[c.width,c.height]));
      assert.deepEqual(native,dimensions.slice(0,2));
      const nativeStats=await page.locator('#gallery canvas').evaluateAll(nodes=>nodes.map((canvas,i)=>{
        const {width:w,height:h}=canvas;
        const copy=document.createElement('canvas');copy.width=w;copy.height=h;
        const g=copy.getContext('2d');g.drawImage(document.querySelectorAll('#panel .pixel')[i],0,0);
        const art=g.getImageData(0,0,w,h).data;
        const grid=canvas.getContext('2d').getImageData(0,0,w,h).data;
        const colors=new Set();
        let mismatch=0,filled=0,invalid=0;
        for(let n=0;n<grid.length;n+=4){
          if(art[n+3]!==grid[n+3]||art[n]!==grid[n]||art[n+1]!==grid[n+1]||art[n+2]!==grid[n+2])mismatch++;
          if(!grid[n+3])continue;
          if(grid[n+3]!==255)invalid++;
          colors.add(grid[n]*65536+grid[n+1]*256+grid[n+2]);
          filled++;
        }
        return {filled,colors:colors.size,invalid,mismatch};
      }));
      assert.deepEqual(nativeStats,[old,level].map(l=>({filled:l.board.cells.filter(v=>v>=0).length,colors:6,invalid:0,mismatch:0})));
      await page.locator('[data-size="hd"]').tap();
      assert.equal(await page.locator('#gallery img').count(),2);
      await page.locator('#done').tap();
      comparisons.push({id,oldSmoke:true,blindCheck,oldFirstMove:beforeProof.path[0],dimensions,native,nativeStats,phone});
    }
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
  if((resume||draft)&&existsSync(earlier)){
   const previous=JSON.parse(readFileSync(earlier,'utf8'));
    if(previous.identitySha256===identitySha256&&JSON.stringify(geometry)===JSON.stringify(previous.geometry)&&previous.checkedAgainstProof&&previous.outcome==='win'&&previous.fingerprint===proof.fingerprint){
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
 if(!draft&&!shard)
 for(const [width,height] of [[360,640],[375,667],[393,852],[430,932],[820,900],[1366,768]]){
  const p=await boot({width,height},1);
  for(const id of ids){
    await p.locator('[data-id="'+id+'"]').tap();
    await p.waitForTimeout(35);const layout=await p.evaluate(()=>{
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
    await p.locator('[data-id="'+ids[0]+'"]').tap();await p.waitForTimeout(220);
    await p.screenshot({path:new URL('desktop.png',report).pathname.slice(process.platform==='win32'?1:0)});
    await p.goto(app.href+'?entry=direct#blind');
    await p.waitForSelector('#field[data-level]');
    assert.equal(await p.locator('#title').textContent(),'猜猜是谁');
    assert.equal(await p.locator('.sample img').count(),0);
    await p.locator('[data-id="R08"]').tap();
    await p.locator('#inspect').tap();
    assert.equal(await p.locator('[data-size="hd"]').isVisible(),false);
    await p.locator('#done').tap();
    assert.equal(await p.locator('#title').textContent(),'猜猜是谁');
    await p.waitForTimeout(190);
    await p.screenshot({path:new URL('blind-desktop.png',report).pathname.slice(process.platform==='win32'?1:0)});
  }
  await p.context().close();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(calls,[]);
 assert.equal(env.hash,hash());
 if(!draft&&!shard)write('browser.json',{...env,samples,comparisons,ui,calls,errors,passed:true});
 console.log('PASS',ids,ui.length,'layouts');
}finally{await session.close()}
