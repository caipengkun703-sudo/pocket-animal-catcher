// Usage: node wechat-minigame/tests/performance.mjs before|after path/to/compiled/wechat-project
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {mkdtemp,readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {tmpdir,cpus,release,totalmem} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {readReleaseEntries} from '../build.mjs';
import {installPerformanceHost} from './performance-host.mjs';
import {build} from 'esbuild';

const [phase,directory]=process.argv.slice(2);
assert(['before','after','trial'].includes(phase)&&directory);
const dist=resolve(directory),out=resolve('docs/v0263/performance');
await mkdir(out,{recursive:true});
const temp=await mkdtemp(join(tmpdir(),'wx263-benchmark-')),shell=join(temp,'host.html');
const base=pathToFileURL(dist+'/').href,asset=pathToFileURL(join(dist,'game.js')).href;
await writeFile(shell,'<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><base href="'+base+'"><style>*{margin:0}canvas{display:block;width:100vw;height:100vh;touch-action:none}</style><body><script>performance.mark("before-bundle");</script><script src="'+asset+'"></script><script>performance.mark("after-bundle");</script>');
const packs=JSON.parse(await readFile(join(dist,'game.json'))).subpackages.map(s=>s.name);
const [entry]=await readReleaseEntries();
const layoutSource=await build({entryPoints:['wechat-minigame/src/web-layout.ts'],bundle:true,format:'esm',write:false});
const {webBattleLayout}=await import('data:text/javascript;base64,'+Buffer.from(layoutSource.outputFiles[0].text).toString('base64'));
const layout=webBattleLayout(390,757);
const sha=b=>createHash('sha256').update(b).digest('hex');
const result={phase,scriptSha256:sha(await readFile(join(dist,'game.js'))),levelFingerprint:entry.proof.fingerprint,
  environment:{os:process.platform+' '+release(),cpu:cpus()[0].model,logicalProcessors:cpus().length,systemRAM:totalmem(),browser:'',
    viewport:[390,844],dpr:2,source:'preinstalled local files with network disabled',throttle:'none',physicalPhone:false},
  started:new Date().toISOString(),startups:[],animation:[],endurance:[],heap:[],errors:[]};
const launch=()=>chromium.launch({channel:'chrome',headless:true});
async function open(browser) {
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,offline:true});
  await installPerformanceHost(ctx,packs);
  const page=await ctx.newPage();
  page.on('pageerror',e=>result.errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))result.errors.push('Unexpected network '+r.url());});
  page.setDefaultTimeout(12000);await page.goto(pathToFileURL(shell).href);
  return {page,ctx};
}
async function tap(page,text) {
  const loc=await page.evaluate(t=>perfProbe.labels.get(t),text);
  assert(loc,'Missing '+text);await page.touchscreen.tap(Math.round(loc.x),Math.round(loc.y));
}
async function idle(page){await page.waitForFunction(()=>perfProbe.pending===0,null,{polling:10});}
async function startup(page) {
  await page.waitForFunction(()=>perfProbe.homeReady!==null&&performance.getEntriesByName('after-bundle').length===1);
  await idle(page);
  return page.evaluate(()=>{
    const p=perfProbe,start=performance.getEntriesByName('before-bundle')[0].startTime,end=performance.getEntriesByName('after-bundle')[0].startTime;
    return {htmlToHomeMs:p.homeReady,scriptToHomeMs:p.homeReady-start,bundleAndInitMs:end-start,initialPaints:p.paints,firstArtMs:p.firstArt,
      imageObjects:p.images,subpackages:testProbe.loaded.slice(),audioContexts:p.audios,storageReads:p.reads,storageWrites:p.writes,storageReadMs:p.readMs,storageWriteMs:p.writeMs};
  });
}
async function board(page){
  const r=await page.evaluate(()=>{const s=readPerformanceSave(),id=s.economy.activeSessionId,v=s.economy.sessions[id];return {id,balls:v.runtime.queue.flat().length,serial:v.runtime.serial,steps:v.history.length};});
  assert(r.id);return r;
}
async function pick(page,column) {
  const rect=layout.queue[column][0];await page.touchscreen.tap(Math.round(rect.x+rect.w/2),Math.round(69+rect.y+rect.h/2));
}
async function leave(page) {
  await tap(page,'⌂ 首页');await tap(page,'退出挑战');
  await page.waitForFunction(()=>perfProbe.labels.has('开始捕捉')&&readPerformanceSave().economy.activeSessionId==null);
}
async function memory(page,client,round){
  const before=await client.send('Runtime.getHeapUsage');
  await client.send('HeapProfiler.collectGarbage');
  const after=await client.send('Runtime.getHeapUsage'),dom=await client.send('Memory.getDOMCounters');
  const counters=await page.evaluate(()=>{
    const p=perfProbe,s=readPerformanceSave();
    return {imagesCreated:p.images,audioCreated:p.audios,audioDestroyed:p.destroyedAudio,offscreenSurfacesCreated:p.layers,
      platformSubscriptions:p.listeners,framePending:p.pending,storageKeys:localStorage.length,storedUTF16Chars:Object.values(localStorage).join('').length,
      settlements:Object.keys(s.settlements).length,activeSession:s.economy.activeSessionId};
  });
  return {round,before,after,dom,counters};
}
let browser;
try{
  for(let sample=0;sample<7;sample++){
    browser=await launch();result.environment.browser=browser.version();
    const {page,ctx}=await open(browser);
    const cold=await startup(page);
    await page.reload();const warm=await startup(page);
    const resume=await page.evaluate(async()=>{
      testProbe.hide.forEach(fn=>fn());const t=performance.now(),count=perfProbe.paints;testProbe.show.forEach(fn=>fn());
      while(perfProbe.paints<=count)await new Promise(ok=>setTimeout(ok,1));return performance.now()-t;
    });
    result.startups.push({sample:sample+1,cold,warm,resumeMs:resume});
    await ctx.close();await browser.close();browser=null;
  }
  browser=await launch();const {page,ctx}=await open(browser);await startup(page);
  const cdp=await ctx.newCDPSession(page),firstCols=entry.proof.path.slice(0,7),ids=new Set();
  await idle(page);result.heap.push(await memory(page,cdp,0));
  for(let round=1;round<=50;round++){
    const t=performance.now();
    await tap(page,'开始捕捉');const initial=await board(page);assert(!ids.has(initial.id));ids.add(initial.id);
    if(round<=5){
      await page.evaluate(()=>{perfProbe.recordFrames=true;perfProbe.frames=[];perfProbe.touches=[];});
      for(const col of firstCols)await pick(page,col);
      await idle(page);
      const ended=await board(page);assert.equal(initial.balls-ended.balls,7);
      const samples=await page.evaluate(()=>{
        const p=perfProbe;p.recordFrames=false;
        const frames=p.frames.splice(0),touches=p.touches.splice(0);
        return {frames,touches};
      });
      result.animation.push({round,columns:firstCols,board:ended,stableCanvasSha256:sha(await page.locator('canvas').screenshot()),...samples});
    }else{
      for(const col of firstCols.slice(0,2))await pick(page,col);
      assert.equal(initial.balls-(await board(page)).balls,2);
    }
    await leave(page);await idle(page);
    const settled=await page.evaluate(()=>{const s=readPerformanceSave();return {count:Object.keys(s.settlements).length,energy:s.economy.energy.value};});
    assert.equal(settled.count,round);assert.equal(settled.energy,5);
    result.endurance.push({round,session:initial.id,picks:round<=5?7:2,durationMs:performance.now()-t,...settled});
    if(round%5===0)result.heap.push(await memory(page,cdp,round));
  }
  await page.waitForTimeout(1550);
  const idleDraws=await page.evaluate(async()=>{const before=perfProbe.paints;await new Promise(r=>setTimeout(r,350));return perfProbe.paints-before;});
  assert.equal(idleDraws,0);result.idleDraws=idleDraws;
  assert.deepEqual(result.errors,[]);
  await ctx.close();result.passed=true;
}finally{
  if(browser)await browser.close();await rm(temp,{recursive:true,force:true});
  result.ended=new Date().toISOString();
  await writeFile(join(out,phase+'.json'),JSON.stringify(result,null,2)+'\n');
}
console.log(phase,'verified',result.startups.length,'cold/warm pairs,',result.animation.length,'capture traces,',result.endurance.length,'sessions');
