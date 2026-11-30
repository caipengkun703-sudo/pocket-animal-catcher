import assert from 'node:assert/strict';
import os from 'node:os';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {context as engine} from '../../packages/analysis/index.mjs';

const root=new URL('../../',import.meta.url), out=new URL(process.env.MOBILE_REPORT_PATH??'docs/v0238/mobile/',root);
const origin=process.env.GAME_ORIGIN??'http://127.0.0.1:5258';
const sizes=[...(process.env.MOBILE_SMALL==='1'?[[320,568]]:[]),[360,640],[375,667],[390,844],[393,852],[430,932]];
const read=async path=>JSON.parse(await readFile(new URL(path,root),'utf8'));
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL??'chrome',ignoreDefaultArgs:['--disable-back-forward-cache']});
const errors=[];
const environment={browser:browser.version(),os:os.platform()+' '+os.release()+' '+os.arch(),cpu:os.cpus()[0].model,
 logicalProcessors:os.cpus().length,memoryGiB:Math.round(os.totalmem()/2**30),device:'Desktop Chrome headless, mobile viewport, touch emulation, DPR 2; no physical phone or CPU throttling',origin};
async function open(size,level=null,diagnostics=true){
 const [width,height]=size;
 const profile=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:2,reducedMotion:'no-preference'});
 const page=await profile.newPage();
 page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 if(level)await page.addInitScript(data=>sessionStorage.setItem('animal-catcher-editor-preview',JSON.stringify(data)),level);
 await page.goto(origin+'/game/?'+(level?'preview=1':'campaign=expert100-v2')+(diagnostics?'&diagnostics=1':''));
 await page.locator('#frontStart:not(:disabled)').waitFor();
 return {page,profile};
}
const screen=async(page,name)=>writeFile(new URL(name+'.png',out),await page.screenshot());
const inspect=page=>page.locator('#runtimeInspection').textContent().then(JSON.parse);
const begin=async page=>{await page.locator('#frontStart').tap();await page.waitForSelector('body.screen-game');};
const tap=async(page,col)=>{
 const rect=await page.locator('#queue').evaluate((q,col)=>q.children[col]?.getBoundingClientRect().toJSON(),col);
 if(!rect?.width)throw Error('Queue position unavailable: '+JSON.stringify(await page.evaluate(()=>({body:document.body.className,url:location.href,status:document.querySelector('#status').textContent,title:document.querySelector('#endTitle').textContent,queue:document.querySelector('#queue').innerHTML.slice(0,180)}))));
 await page.touchscreen.tap(rect.x+rect.width/2,rect.y+rect.height/2);
};
async function stable(page,remaining){
 await page.waitForFunction(n=>{const t=document.querySelector('#runtimeInspection')?.textContent;if(!t)return false;
 const state=JSON.parse(t);return state.queue.flat().length===n&&!state.active&&!state.arrivals&&!document.querySelector('.flight,.pixel-flight');},remaining);
}
async function bounds(page){
 return page.evaluate(()=>{
  const groups=['#slots > div','#queue > button,.queue .empty','.tool-row button,.economy-gamebar button'];
  const rect=e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height,right:b.right,bottom:b.bottom};};
  const touchTargets=groups.map(g=>[...document.querySelectorAll(g)].map(rect));
  const covered=[];
  for(const node of document.querySelectorAll('#queue button,.tool-row button,.economy-gamebar button')){
   const b=rect(node),top=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
   if(!node.contains(top))covered.push(node.getAttribute('aria-label')??node.id);
  }
  const overlaps=[];
  touchTargets.forEach((group,index)=>group.forEach((a,i)=>group.slice(i+1).forEach(b=>{
   if(a.x<b.right-.6&&a.right>b.x+.6&&a.y<b.bottom-.6&&a.bottom>b.y+.6)overlaps.push(index);
  })));
  return {width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,
   board:rect(document.querySelector('#board')),slots:rect(document.querySelector('#slots')),tools:rect(document.querySelector('.tool-panel')),
   queue:rect(document.querySelector('#queue')),foot:rect(document.querySelector('.game-foot')),
   horizontalOverflow:document.documentElement.scrollWidth>innerWidth,overlaps,covered,
   viewportScale:visualViewport.scale,maxTouchPoints:navigator.maxTouchPoints,buttonTouchAction:getComputedStyle(document.querySelector('#queue button')).touchAction,
   waitingLabels:[...document.querySelectorAll('#slots .crate,#rescueSlots .crate')].filter(el=>/等待/.test(el.textContent)||/等待/.test(getComputedStyle(el,'::after').content)).length};
 });
}
function assertLayout(b){
 assert.equal(b.horizontalOverflow,false);assert.deepEqual(b.overlaps,[]);assert.deepEqual(b.covered,[]);
 for(const area of [b.board,b.tools,b.queue,b.slots]){assert.ok(area.y>=-.5&&area.bottom<=b.height+.5,JSON.stringify(b));}
 assert.equal(b.waitingLabels,0);assert.equal(b.viewportScale,1);assert.ok(b.maxTouchPoints>0);assert.equal(b.buttonTouchAction,'manipulation');
}
async function dialogButtons(page,selector){
 const buttons=await page.locator(selector).evaluate(panel=>{
  const dialog=panel.getBoundingClientRect();
  return [...panel.querySelectorAll('button')].filter(b=>!b.hidden&&b.getBoundingClientRect().width>0).map(b=>{
   const box=b.getBoundingClientRect(),top=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
   return {text:b.textContent,x:box.x,y:box.y,right:box.right,bottom:box.bottom,fullyVisible:box.left>=Math.max(0,dialog.left)&&box.right<=Math.min(innerWidth,dialog.right)+.5&&box.top>=Math.max(0,dialog.top)&&box.bottom<=Math.min(innerHeight,dialog.bottom)+.5&&b.contains(top)};
  });
 });
 assert.ok(buttons.length>=2&&buttons.every(b=>b.fullyVisible),JSON.stringify(buttons));
 for(const [i,a] of buttons.entries())for(const b of buttons.slice(i+1))assert.ok(a.right<=b.x+.5||b.right<=a.x+.5||a.bottom<=b.y+.5||b.bottom<=a.y+.5,'Overlapping dialog buttons');
 return buttons;
}
async function smallDialogLayouts(page,selector){
 const original=page.viewportSize(),result=[];
 for(const [width,height] of [sizes[0],sizes[2]]){
  await page.setViewportSize({width,height});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  result.push({width,height,buttons:await dialogButtons(page,selector)});
 }
 await page.setViewportSize(original);return result;
}
async function startProbe(page){
 await page.evaluate(()=>{
  const sample=window.captureTrace={frames:[],flights:[],ids:[],peak:0,peakParticles:0,mixed:false,ends:0,last:null,sampleCount:0};
  const all=new Set(),end=document.querySelector('#endOverlay');
  const observer=new MutationObserver(entries=>{
   for(const entry of entries){if(entry.target===end&&entry.oldValue!==null&&!end.hidden)sample.ends++;
    for(const node of entry.addedNodes){if(node.nodeType!==1||!node.matches('.pixel-flight'))continue;
     sample.flights.push(Number(node.dataset.pixel));all.add(Number(node.dataset.ballId));}}
   const live=[...document.querySelectorAll('.pixel-flight')],ids=new Set(live.map(n=>Number(n.dataset.ballId)));
   sample.peakParticles=Math.max(sample.peakParticles,live.length);sample.peak=Math.max(sample.peak,ids.size);sample.ids=[...all];
   const zones=new Set(live.map(node=>node.dataset.zone));if(zones.has('normal')&&zones.has('rescue'))sample.mixed=true;
  });
  observer.observe(document.body,{childList:true});observer.observe(end,{attributes:true,attributeFilter:['hidden'],attributeOldValue:true});
  let raf;function frame(t){if(sample.last!==null)sample.frames.push(t-sample.last);sample.last=t;sample.sampleCount++;raf=requestAnimationFrame(frame);}
  raf=requestAnimationFrame(frame);window.stopCaptureTrace=()=>{cancelAnimationFrame(raf);observer.disconnect();};
 });
}
async function finishProbe(page){
 return page.evaluate(()=>{
  window.stopCaptureTrace();const {frames,flights,...rest}=window.captureTrace;
  const ordered=[...frames].sort((a,b)=>a-b);
  const at=p=>Number((ordered[Math.min(ordered.length-1,Math.floor(ordered.length*p))]??0).toFixed(2));
  const elapsed=frames.reduce((s,t)=>s+t,0);
  return {...rest,last:undefined,sampledMs:Math.round(elapsed),frames:frames.length,meanFps:elapsed?Number((frames.length*1000/elapsed).toFixed(2)):null,
   p50FrameMs:at(.5),p95FrameMs:at(.95),maxFrameMs:at(1),over50ms:frames.filter(n=>n>50).length,
   visibleParticles:flights.length,distinctPixels:new Set(flights).size};
 });
}
async function layouts(){
 const proof=await read('campaign/expert100-v2/proofs/001.json'),level=await read('campaign/expert100-v2/levels/001.json');
 const results=[];
 for(const size of sizes){
  const {page,profile}=await open(size,null,false);
  if(size[0]===360){
   await screen(page,'home-360');
   Object.assign(environment,await page.evaluate(()=>{
    const gl=document.createElement('canvas').getContext('webgl'),info=gl?.getExtension('WEBGL_debug_renderer_info');
    const scripts=[...document.querySelectorAll('script[type=module][src]')].map(s=>new URL(s.src).pathname);
    return {bundle:scripts.find(s=>s.includes('/assets/game-'))??'development',userAgent:navigator.userAgent,devicePixelRatio,renderer:info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'Unavailable'};
   }));
  }
  await begin(page);const metrics=await bounds(page);assertLayout(metrics);
  await screen(page,'official-'+size.join('x'));
  const ctx=engine(level),state=ctx.rules.advanceRuntime(ctx.initial,proof.path[0]);
  const expected=ctx.total-state.a.filter(v=>v>=0).length;
  await startProbe(page);await tap(page,proof.path[0]);
  await page.waitForFunction(()=>!document.querySelector('.flight,.pixel-flight')&&document.querySelector('#remaining').textContent.includes('61'));
  await page.waitForFunction(n=>Number(document.querySelector('#count').textContent.split('/')[0])===n&&!document.querySelector('.flight,.pixel-flight,.departing'),expected);
  const trace=await finishProbe(page);
  const after=await bounds(page);assertLayout(after);
  const captured=Number((await page.locator('#count').textContent()).split('/')[0]);assert.equal(captured,expected);
  results.push({size,metrics,afterTouch:after,firstSelection:{column:proof.path[0],captured,expected},trace});
  await profile.close();
 }
 return results;
}
async function stress(){
 const level=await read('examples/v0236-acceptance/parallel-5.json'),{page,profile}=await open(sizes[0],level,false);
 await begin(page);await startProbe(page);
 const cells=Array.from({length:4},(_,i)=>page.locator('#queue > :nth-child('+(i+1)+')').boundingBox());
 const boxes=await Promise.all(cells);
 const t=Date.now();
 // Send four real touch taps without waiting for ball arrival, suction or queue animations.
 for(const rect of boxes)await page.touchscreen.tap(rect.x+rect.width/2,rect.y+rect.height/2);
 const burstMs=Date.now()-t;
 await page.waitForFunction(()=>document.querySelector('#remaining').textContent.includes('1 个')&&!document.querySelector('.flight'));
 await tap(page,0);await page.waitForFunction(()=>window.captureTrace.peak===5);
 await screen(page,'five-concurrent');await page.locator('#endOverlay:not([hidden])').waitFor();
 const trace=await finishProbe(page),path=[0,1,2,3,0],ctx=engine(level);
 assert.ok(ctx.rules.validateSolution(ctx.initial,path,{capacity:5,total:ctx.total}).valid);
 assert.equal(trace.peak,5);assert.equal(trace.mixed,false);assert.ok(trace.peakParticles<=12);assert.equal(trace.distinctPixels,trace.visibleParticles);
 assert.equal(trace.distinctPixels,ctx.total);assert.equal(trace.ends,1);
 const data={path,burstMs,trace,status:await page.locator('#endMessage').innerText()};
 await profile.close();return data;
}
async function rescue(){
 const level=await read('examples/v0237-acceptance/extended/binding-rescue.level.json');
 const expected=await read('examples/v0237-acceptance/extended/binding-rescue.proof.json');
 const {page,profile}=await open(sizes[0],level);await begin(page);
 let remaining=level.queue.flat().length;await page.locator('#queue svg path').waitFor({state:'attached'});
 for(const size of [sizes[4],sizes[2],sizes[0]]){await page.setViewportSize({width:size[0],height:size[1]});await page.waitForTimeout(60);assert.equal(await page.locator('#queue svg').count(),1);}
 await screen(page,'binding-pair');
 for(const [step,col] of expected.failurePathColumnsOneBased.entries()){await tap(page,col-1);remaining-=step===0?2:1;await stable(page,remaining);}
 await page.getByRole('button',{name:'观看测试广告复活'}).waitFor();await screen(page,'rescue-offer');const offerButtons=await smallDialogLayouts(page,'dialog[open]');
 await page.getByRole('button',{name:'观看测试广告复活'}).tap();await page.waitForSelector('#rescueZone:not([hidden])');
 const layout=await bounds(page);assertLayout(layout);await screen(page,'rescue-slots');
 await startProbe(page);
 for(const col of expected.postRescuePathColumnsOneBased){await tap(page,col-1);await stable(page,--remaining);}
 await page.locator('#endOverlay:not([hidden])').waitFor();const trace=await finishProbe(page),final=await inspect(page);
 assert.ok(trace.mixed);assert.equal(final.animationAudit.duplicatePixels,0);assert.equal(trace.ends,1);assert.ok(trace.peakParticles<=12);
 assert.deepEqual(final.grid,expected.finalRuntime.grid);assert.ok(final.rescueSlots.every(v=>!v));
 await screen(page,'rescue-win');const resultButtons=await smallDialogLayouts(page,'#endDialog');await profile.close();return {layout,trace,offerButtons,resultButtons,postRescue:expected.postRescuePathColumnsOneBased,revives:final.session.revives,usage:final.session.usedTools};
}
async function bufferedSlot(){
 const level=await read('examples/v0237-acceptance/level-6.json');
 level.id='v0238-buffered-final-slot';level.board.cells=[0,0,0,0,0,0,-1,-1,-1];level.rules.bondMilestones=[];
 level.queue=[[1,5,6],[2],[3],[4]].map(lane=>lane.map(id=>({id,c:0,n:1})));delete level.referenceSolution;
 const {page,profile}=await open(sizes[0],level);
 await page.evaluate(()=>{
  // Keep accepted input in flight long enough to reproduce the narrow release boundary.
  const animate=Element.prototype.animate;
  Element.prototype.animate=function(frames,options){
   return animate.call(this,frames,this.matches('.flight')?{...options,duration:750}:options);
  };
 });
 await begin(page);await startProbe(page);
 let left=6;
 for(const col of [0,1,2,3,0]){
  await tap(page,col);await page.waitForFunction(n=>document.querySelector('#remaining').textContent.includes(n+' 个'),--left);
 }
 const physical=await page.locator('#slots .arriving,#slots .crate').count();assert.equal(physical,5);
 const last=page.locator('#queue > :first-child');assert.equal(await last.isEnabled(),true);
 await tap(page,0);assert.equal((await page.locator('#remaining').textContent()).includes('1 个'),true);
 await page.locator('#endOverlay:not([hidden])').waitFor();const trace=await finishProbe(page),end=await inspect(page);
 assert.equal(end.animationAudit.events.length,6);assert.equal(trace.distinctPixels,6);assert.equal(trace.visibleParticles,6);assert.equal(trace.ends,1);
 await profile.close();return {physicalAtSixthTap:physical,engineConfirmedPixels:end.animationAudit.events.length,ends:trace.ends,extendedArrivalMs:750};
}
async function finalLoss(){
 const level=await read('examples/v0237-acceptance/extended/binding-rescue.level.json');
 const plan=await read('examples/v0237-acceptance/extended/binding-rescue.proof.json');
 const {page,profile}=await open(sizes[0],level);await page.emulateMedia({reducedMotion:'reduce'});await begin(page);
 let remaining=level.queue.flat().length;
 for(const [step,col] of plan.failurePathColumnsOneBased.entries()){
  await tap(page,col-1);remaining-=step===0?2:1;await stable(page,remaining);
 }
 await page.getByRole('button',{name:'放弃挑战'}).tap();await page.locator('#endDialog.lose').waitFor();
 await screen(page,'final-failure');const result={title:await page.locator('#endTitle').innerText(),buttons:await smallDialogLayouts(page,'#endDialog')};
 await profile.close();await writeFile(new URL('failure.json',out),JSON.stringify(result,null,2)+'\n');return result;
}
async function netCheckpoint(){
 const level=await read('examples/v0237-acceptance/level-6.json');
 level.id='v0238-net-threshold';level.rules.bondMilestones=[.10];level.board={width:5,height:5,cells:Array(25).fill(0)};
 level.queue=Array.from({length:4},()=>[]);for(let id=1;id<=25;id++)level.queue[(id-1)%4].push({id,c:0,n:1});delete level.referenceSolution;
 const {page,profile}=await open(sizes[1],level);
 await begin(page);await page.locator('#toolNet').tap();await page.locator('.net-effect').waitFor({state:'attached'});
 const early=await inspect(page),commit=early.economy.sessions[early.economy.activeSessionId].runtime;
 assert.equal(commit.bondsActivated,1);const bound=commit.queue.flat().filter(b=>b.bond).map(b=>[b.id,b.bond]);assert.equal(bound.length,2);
 await page.waitForFunction(()=>!document.querySelector('.net-effect'));await stable(page,commit.queue.flat().length);
 const after=await inspect(page);
 assert.equal(after.bondsActivated,1);assert.deepEqual(after.queue,commit.queue);assert.deepEqual(after.grid,commit.grid);
 assert.equal(after.session.usedTools,true);await profile.close();
 return {pixelsRemoved:25-commit.grid.filter(v=>v>=0).length,pairedBeforeAnimationEnded:bound,stableAndCheckpointMatch:true};
}
async function firstCapture(){
 const level=await read('campaign/expert100-v2/levels/001.json');
 const proof=await read('campaign/expert100-v2/proofs/001.json'),{page,profile}=await open(sizes[2]);
 await page.emulateMedia({reducedMotion:'reduce'});
 const music=page.locator('#frontMusic');
 assert.equal(await music.getAttribute('aria-pressed'),'true');
 await page.locator('#frontSound').tap();assert.equal(await music.getAttribute('aria-pressed'),'true');
 await music.tap();await page.locator('#frontSound').tap();assert.equal(await music.getAttribute('aria-pressed'),'false');
 await page.evaluate(()=>{
  // Observe scheduled frequencies on the actual Web Audio AudioParams.
  window.audioScheduled=[];
  const original=AudioParam.prototype.setValueAtTime;
  AudioParam.prototype.setValueAtTime=function(value,start){if(value>80)window.audioScheduled.push(value);return original.call(this,value,start);};
 });
 await begin(page);let left=level.queue.flat().length;
 for(const col of proof.path){await tap(page,col);await stable(page,--left);}
 await page.locator('#endOverlay:not([hidden]) .first-capture:not([hidden])').waitFor();await screen(page,'first-capture');
 assert.equal(await page.locator('#endTitle').innerText(),'新动物解锁！');
 const buttons=await smallDialogLayouts(page,'#endDialog');const state=await inspect(page),frequencies=await page.evaluate(()=>window.audioScheduled.slice(-20));
 for(const expected of [523,659,784,1047,880,1175,1480])assert.ok(frequencies.includes(expected),String(expected));
 const summary={levelId:level.id,steps:proof.path.length,pixels:state.animationAudit.events.length,revives:state.session.revives,
   tools:state.session.usedTools,buttons,musicSwitchIndependent:true,scheduledWinAndUnlockFrequencies:frequencies};
 await profile.close();return summary;
}
async function lifecycle(){
 const {page,profile}=await open(sizes[1]);const cdp=await profile.newCDPSession(page);
 await page.locator('#frontSettings').tap();await page.locator('#vibrationToggle').tap();assert.equal(await page.locator('#vibrationToggle').getAttribute('aria-pressed'),'true');
 await page.reload();await page.locator('#frontSettings').tap();assert.equal(await page.locator('#vibrationToggle').getAttribute('aria-pressed'),'true');
 await page.locator('#vibrationToggle').tap();await page.locator('#settingsPage [data-home]').tap();
 await begin(page);const initial=await inspect(page);await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:20,bottom:14,left:6,right:5}});
 const inset=await bounds(page);assertLayout(inset);
 const safePadding=await page.evaluate(()=>getComputedStyle(document.querySelector('main')).paddingTop);assert.equal(safePadding,'20px');
 await page.evaluate(()=>{window.life=[];for(const event of ['freeze','resume','visibilitychange','pagehide','pageshow'])window.addEventListener(event,e=>window.life.push({type:event,visibility:document.visibilityState,persisted:e.persisted}),true);});
 // Browser history traversal puts the actual game document into BFCache, delivering
 // real hidden/freeze/resume events. Synthetic dispatch would not test this lifecycle.
 await page.goto(origin+'/editor/');
 await page.goBack({waitUntil:'commit'});await page.waitForSelector('body.screen-game');
 await page.setViewportSize({width:430,height:932});const resized=await bounds(page);assertLayout(resized);
 const between=await inspect(page);assert.equal(between.session.id,initial.session.id);assert.deepEqual(between.grid,initial.grid);
 const proof=await read('campaign/expert100-v2/proofs/001.json');await tap(page,proof.path[0]);await stable(page,61);
 const lifecycleEvents=await page.evaluate(()=>window.life);assert.ok(lifecycleEvents.some(e=>e.type==='freeze'&&e.visibility==='hidden'));
 assert.ok(lifecycleEvents.some(e=>e.type==='resume')&&lifecycleEvents.some(e=>e.type==='pageshow'&&e.persisted));
 await profile.close();return {safePadding,inset,resized,lifecycleEvents,resumedSession:true,hapticPreferenceRestored:true};
}
try{
 if(process.argv.includes('--loss-only')){console.log(JSON.stringify(await finalLoss()));}
 else if(process.argv.includes('--first-only')){console.log(JSON.stringify(await firstCapture()));}
 else if(process.argv.includes('--net-only')){console.log(JSON.stringify(await netCheckpoint()));}
 else if(process.argv.includes('--buffer-only')){console.log(JSON.stringify(await bufferedSlot()));process.exitCode=0;}
 else {
 const report={environment,started:new Date().toISOString(),layouts:await layouts(),fiveBalls:await stress(),rescue:await rescue(),lifecycle:await lifecycle(),firstCapture:await firstCapture(),bufferedSlot:await bufferedSlot(),netCheckpoint:await netCheckpoint(),finalLoss:await finalLoss(),errors};
 report.finished=new Date().toISOString();assert.deepEqual(errors,[]);
 await writeFile(new URL('results.json',out),JSON.stringify(report,null,2)+'\n');
 if(!process.env.MOBILE_REPORT_PATH)await import('./mobile-report.mjs');
 console.log(JSON.stringify({browser:environment.browser,sizes:sizes.length,peak:report.fiveBalls.trace.peak,mixed:report.rescue.trace.mixed,freeze:report.lifecycle.lifecycleEvents}));
 }
}finally{await browser.close();}

