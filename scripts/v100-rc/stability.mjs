// Measure the emitted native Canvas game inside an offline mobile viewport on Windows.
import assert from 'node:assert/strict';
import {mkdir, readdir, writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';

const directory=resolve(process.argv[2]??'wechat-minigame/dist');
const [{readReleaseEntries},{context,transition,legalOperations}]=await Promise.all([import('../../wechat-minigame/build.mjs'),import('../../packages/analysis/index.mjs')]);
const [first]=await readReleaseEntries();
const ctx=context(first.level);
let state=ctx.initial;const columns=[];
for(let n=0;n<3;n++){
  const next=legalOperations(ctx.rules,state).flatMap(op=>op.initiators).map(c=>({c,move:transition(ctx,state,c)})).sort((a,b)=>b.move.removed-a.move.removed)[0];
  columns.push(next.c);state=next.move.state;
}
const rounds=Number(process.argv[3]??50);
const output=resolve(process.env.AC_QA_OUTPUT??'docs/v100-rc/stability');
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
const report={browser:browser.version(),host:'Windows Chromium, local WeChat API host, offline, emulated touch; no physical phone',rounds:[],memory:[],viewports:[],errors:[],touches:[],screens:[]};
function instrument(){
  const p=window.rcPerf={boardFrames:[],audioCreates:0,audioDestroys:0};
  const make=wx.createInnerAudioContext.bind(wx);
  wx.createInnerAudioContext=()=>{
    const a=make();p.audioCreates++;
    const destroy=a.destroy.bind(a);
    a.destroy=()=>{p.audioDestroys++;return destroy();};return a;
  };
  const create=wx.createCanvas.bind(wx);
  wx.createCanvas=()=>{
    const canvas=create(),ctx=canvas.getContext('2d'),text=ctx.fillText.bind(ctx);
    ctx.fillText=(s,...args)=>{
      if(p.recording && s==='捕捉槽位')p.boardFrames.push(performance.now());
      return text(s,...args);
    };
    return canvas;
  };
}
let h, cdp;
async function heap(round){
  await cdp.send('HeapProfiler.collectGarbage');
  const heap=await cdp.send('Runtime.getHeapUsage');
  const usage=await h.page.evaluate(()=>({liveAudio:rcPerf.audioCreates-rcPerf.audioDestroys,
    lifecycleListeners:[testProbe.hide.length,testProbe.show.length]}));
  report.memory.push({round,used:heap.usedSize,total:heap.totalSize,...usage});
}
try{
  h=await openHost(browser,{output,report,directory,beforeGame:instrument});
  await h.label('开始捕捉');
  cdp=await h.ctx.newCDPSession(h.page);
  await heap(0);
  for(let n=1;n<=rounds;n++){
    await h.tap('开始捕捉');await h.label('捕捉槽位');
    const original=await h.session();
    await h.page.evaluate(()=>{rcPerf.recording=true;particleFrames.length=0;});
    for(const col of columns)await h.pick(col,0,{delay:40});
    const active=await h.session();
    assert(active.history.length>0);
    if(n===1){
      await h.page.evaluate(()=>testProbe.hide.forEach(fn=>fn()));
      await h.page.waitForTimeout(100);
      await h.page.evaluate(()=>testProbe.show.forEach(fn=>fn()));
      await h.label('捕捉槽位');assert.equal((await h.session()).id,active.id);
    }
    await h.page.waitForTimeout(n<3?650:80);
    const samples=await h.page.evaluate(()=>{
      rcPerf.recording=false;
      const frames=rcPerf.boardFrames.splice(0);
      const deltas=frames.slice(1).map((t,i)=>t-frames[i]).filter(v=>v>0);
      const particleSamples=particleFrames.splice(0);
      return {frames:frames.length,span:frames.length?frames.at(-1)-frames[0]:0,deltas,particles:particleSamples.length};
    });
    await h.tap('⌂ 首页');await h.tap('退出挑战');await h.label('开始捕捉');
    assert.equal((await h.saved()).economy.activeSessionId,null);
    report.rounds.push({round:n,id:original.id,moves:active.history.length,...samples});
    if(n%10===0||n===rounds)await heap(n);
  }
  assert.equal(new Set(report.rounds.map(v=>v.id)).size,rounds);
  assert(report.rounds.some(v=>v.particles));
  assert(report.rounds.every(v=>v.deltas.length>0));
  const raw=(await readdir(directory,{recursive:true})).filter(n=>n.endsWith('.png')&&n.includes('animal-')).map(n=>n.replaceAll('\\','/'));
  const decoded=await h.page.evaluate(async paths=>{
    const results=[];
    for(const path of paths){
      const image=new Image();image.src=new URL(path,document.baseURI).href;await image.decode();
      results.push({path,width:image.naturalWidth,height:image.naturalHeight});
    }return results;
  },raw);
  assert.equal(decoded.length,250);assert(decoded.every(img=>img.width===512&&img.height===512));
  report.gallery={decoded:decoded.length,animals:new Set(decoded.map(i=>i.path.split('/').at(-1).replace(/-(silhouette|collection)\.png$/,''))).size};
  assert.equal(report.gallery.animals,125);
  await h.close();h=null;
  for(const [width,height,top,bottom,capsuleBottom,dpr] of [[320,568,20,0,50,2],[360,640,22,12,58,2],[375,667,24,8,59,2],[390,844,44,34,85,3],[393,852,48,34,88,3],[430,932,50,34,92,3]]){
    h=await openHost(browser,{report,output,directory,size:{width,height},display:{top,bottom,capsuleBottom,dpr}});
    await h.tap('开始捕捉');const labels=['⌂ 首页','捕捉槽位','撤回','+1槽','随手拿','捕捉网','捕捉球','提示'];
    for(const name of labels){const l=await h.label(name);assert(l.x>=0&&l.x<=width&&l.y>=capsuleBottom&&l.y<=height-bottom,name);}
    assert.equal(await h.page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    report.viewports.push({width,height,top,bottom,capsuleBottom,dpr,visible:labels});await h.close();h=null;
  }
  assert.deepEqual(report.errors,[]);report.passed=true;
}finally{
  await h?.close();await browser.close();await writeFile(join(output,'canvas-stability.json'),JSON.stringify(report,null,2)+'\n');
}
console.log(report.rounds.length+' challenges, '+report.gallery.decoded+' images, '+report.viewports.length+' safe-area simulations passed');
