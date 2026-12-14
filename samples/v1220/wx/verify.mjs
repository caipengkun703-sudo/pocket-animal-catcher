// Offline Chrome Canvas test. No WeChat network, local storage, or live account.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright-core';
const root=dirname(fileURLToPath(import.meta.url));
const read=p=>readFileSync(resolve(root,p),'utf8');
const count=Number(process.env.WX_SUBSET||125);
assert([25,50,75,100,125].includes(count),'subset boundary');
const out=count===125?'dist':'../../../node_modules/.wx-stage22-'+count;
const dest=count===125?root:resolve(root,out);
const gameJS=read(out+'/game.js');
const chrome=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const {importTypeScript}=await import('../../../scripts/v0300/difficulty-audit-save.mjs');
const {fitPage,PAGE_WIDTH}=await importTypeScript('wechat-minigame/src/layout.ts');
const {webBattleLayout}=await importTypeScript('wechat-minigame/src/web-layout.ts');
const roster=JSON.parse(read('../analysis/roster.json')).slice(0,count);
const names=roster.map(a=>a.name),rows=[];
try {
 for(const [i,[width,height,top,bottom]] of [[360,640,46,0],[375,667,46,8],[390,844,87,34],[393,852,89,34],[430,932,92,34]].entries()){
  const view=await chrome.newPage({viewport:{width,height},offline:true});
  const errors=[];
  view.on('pageerror',e=>errors.push(String(e)));
  await view.evaluate(({width,height,top,bottom})=>{
   const calls={},canvas=document.body.appendChild(document.createElement('canvas')),ctx=canvas.getContext('2d');
   document.body.style.margin=0;
   canvas.style.cssText='display:block;width:100%;height:auto';
   let records=[],now=0,raf;
   window.requestAnimationFrame=cb=>raf=cb;
   Date.now=()=>now;
   const fill=ctx.fillText.bind(ctx);
   ctx.fillText=(s,x,y,...a)=>{const at=ctx.getTransform().transformPoint({x,y});records.push({s:String(s),x:at.x/2,y:at.y/2});return fill(s,x,y,...a)};
   window.wx={createCanvas:()=>canvas,createOffscreenCanvas:()=>document.createElement('canvas'),
    getWindowInfo:()=>({windowWidth:width,windowHeight:height,pixelRatio:2,safeArea:{left:0,top:top-14,right:width,bottom:height-bottom}}),
    getMenuButtonBoundingClientRect:()=>({bottom:top-4}),
    onTouchStart:f=>calls.tap=f,onShow:f=>calls.show=f,onHide:f=>calls.hide=f,onWindowResize:f=>calls.resize=f};
   const advance=ms=>{now+=ms;if(raf){const f=raf;records=[];raf=null;f()}}
   const tap=(x,y)=>{calls.tap({touches:[{clientX:x,clientY:y}]});advance(1)};
   const button=s=>{const v=records.find(v=>v.s===s)??records.find(v=>v.s.startsWith(s));if(!v)throw Error('未绘制 '+s+' '+JSON.stringify(records));tap(v.x,v.y)};
   const pick=(col,targets)=>tap(...targets[col]);
   window.test={advance,button,pick,calls,labels:()=>records.map(v=>v.s)};
  },{width,height,top,bottom});
  await view.addScriptTag({content:gameJS});
  await view.evaluate(()=>test.advance(20));
  if(i===2)await view.screenshot({path:resolve(dest,'menu-desktop.png')});
  const checkBlind=async()=>{
   const labels=await view.evaluate(()=>test.labels());
   assert(!labels.some(l=>names.some(name=>l.includes(name))),JSON.stringify(labels));
  };
  await checkBlind();
  const click=label=>view.evaluate(label=>test.button(label),label);
  const labels=()=>view.evaluate(()=>test.labels());
  // Jump to the last 25-level sheet, open a revealed animal, return to the
  // corresponding list page and confirm that wrapping preserves the mode.
  await click('显示名称');await click('直选');await click((count-24)+'–'+count);
  if(i===2)await view.screenshot({path:resolve(dest,'jump-desktop.png')});
  await click(String(count).padStart(3,'0'));
  assert((await labels()).some(t=>t.includes(names.at(-1))));
  await click('选关');assert((await labels()).includes(names.at(-1)));
  await click('隐藏名称');await click('下一页');await checkBlind();
  assert((await labels()).includes('R001'));
  await click('上一页');assert((await labels()).includes(roster.at(-1).id));await click('下一页');
  const frame=fitPage({width,height,left:0,right:0,top,bottom});
  for(const version of ['new','old']){
   const text=version==='new'?'新版':'原版';
   await click(text);
   for(const [k,{id}] of roster.entries()){
    const prefix='../data/'+version+'/'+id;
    const {path}=JSON.parse(read(prefix+'.proof.json'));
    const level=JSON.parse(read(prefix+'.json'));
    const g=webBattleLayout(PAGE_WIDTH*frame.scale,frame.h*frame.scale,5,0,level.board.width,level.board.height);
    const targets=g.queue.map(([p])=>[frame.x+p.x+p.w/2,frame.y+p.y+p.h/2]);
    if(k%10===0){
     if(k>0)await click('下一页');
     await checkBlind();
     await click('显示名称');const revealed=await labels();
     assert(names.slice(k,k+10).every(n=>revealed.includes(n)),JSON.stringify(revealed));
     await click('隐藏名称');
    }
    if(k%25===0){
     await click('直选');
     await click((k+1)+'–'+(k+25));
     await click(id.slice(1));
    }else await click(id);
    await checkBlind();
    const stateLabels=await labels();
    assert(stateLabels.includes(id+' · '+text)&&stateLabels.includes('0%'),JSON.stringify(stateLabels));
    if(i===2&&version==='new'&&[1,6,32,51,75,103,118,124,125].includes(k+1))
     await view.screenshot({path:resolve(dest,id+'-desktop.png')});
    if(i===0&&version==='new'&&[51,81,118,124,125].includes(k+1))
     await view.screenshot({path:resolve(dest,id+'-small-desktop.png')});
    const replay=i===k%5;
    const state=await view.evaluate(({path,targets,replay,id})=>{
     const {button,pick,advance,calls,labels}=test;
     let peakObserved=null;
     if(replay){
      button('本局记录');button('继续挑战');pick(path[0],targets);advance(50);
      calls.hide();advance(8000);calls.show();advance(20);advance(3000);
      button('重玩');
      for(const col of path){pick(col,targets);advance(105);advance(150);advance(5000)}
      if(!labels().includes('捕捉成功！')||!labels().includes('100%'))throw Error(id+' '+JSON.stringify(labels()));
      if(!labels().some(s=>s.includes('飞行 180 ms'))||!labels().some(s=>s.includes(' '+path.length+' 步')))
       throw Error('时间参数或通关步数不一致 '+id+' '+JSON.stringify(labels()));
      peakObserved=Number(labels().join('|').match(/最多 (\d+) 球并行/)?.[1]);
      if(!(peakObserved>=1&&peakObserved<=5))throw Error('动效采样异常 '+id+' '+JSON.stringify(labels()));
      button('重新挑战');
      if(!labels().includes('0%'))throw Error('重玩未清零');
     }
     button('选关');
     return {peakObserved,returned:labels().includes(id)&&labels().includes('显示名称')};
    },{path,targets,replay,id});
    assert.deepEqual(errors,[]);assert(state.returned);
    assert(Math.abs(g.board.w/level.board.width-g.board.h/level.board.height)<1e-6);
    rows.push({id,version,width,height,top,bottom,board:g.board,cell:g.board.w/level.board.width,replay,steps:replay?path.length:null,...state});
   }
   await click('下一页');
   console.log(width,height,version,rows.length);
  }
  await view.close();
 }
 const report={host:'Windows Chrome / offline wx substitute, controlled display clock, scripted touches on compiled game.js. Not device timing.',gameSha256:createHash('sha256').update(gameJS).digest('hex'),rows};
 writeFileSync(resolve(dest,'desktop-checks.json'),JSON.stringify(report,null,1)+'\n');
 for(const v of ['new','old']){
  const played=rows.filter(r=>r.version===v&&r.replay);
  assert.equal(new Set(played.map(r=>r.id)).size,count);
  assert(played.some(r=>r.peakObserved>=2),'至少一关同时观察到两球飞行');
  console.log(v,played.reduce((sum,r)=>sum+r.steps,0),'steps, peak',Math.max(...played.map(r=>r.peakObserved)),'balls');
 }
 assert.equal(rows.length,count*10);assert.equal(rows.filter(r=>r.replay).length,count*2);
 console.log(report.gameSha256,rows.length,rows.filter(r=>r.replay).length);
} finally {await chrome.close()}
