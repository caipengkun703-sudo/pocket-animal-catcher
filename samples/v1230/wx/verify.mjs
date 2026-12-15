// Offline Chrome Canvas test. No WeChat network, local storage, or live account.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright-core';
const root=dirname(fileURLToPath(import.meta.url));
const read=p=>readFileSync(resolve(root,p),'utf8');
const count=125,out='dist',dest=root;
const base='../remaster-125-v2-candidate/';
const load=f=>JSON.parse(read(f));
const proposalFiles=readdirSync(resolve(root,'../proposals/data')).filter(k=>/^R\d{3}\.json$/.test(k));
const gameJS=read(out+'/game.js');
const chrome=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const {importTypeScript}=await import('../../../scripts/v0300/difficulty-audit-save.mjs');
const {fitPage,PAGE_WIDTH}=await importTypeScript('wechat-minigame/src/layout.ts');
const {webBattleLayout}=await importTypeScript('wechat-minigame/src/web-layout.ts');
const roster=load(base+'manifest.json').levels,rows=[];
const comparisons=roster.filter(r=>proposalFiles.includes(r.id+'.json'));
assert.equal(comparisons.length,proposalFiles.length);assert(comparisons.length>0);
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
  const click=label=>view.evaluate(label=>test.button(label),label);
  const labels=()=>view.evaluate(()=>test.labels());
  await click('直选');await click((count-24)+'–'+count);
  if(i===2)await view.screenshot({path:resolve(dest,'jump-desktop.png')});
  await click(String(count).padStart(3,'0'));
  assert((await labels()).includes('R125 · 当前 · '+roster.at(-1).name));
  await click('选关');assert((await labels()).includes(roster.at(-1).name));
  await click('下一页');assert((await labels()).includes('R001'));
  await click('上一页');assert((await labels()).includes(roster.at(-1).id));await click('下一页');
  const frame=fitPage({width,height,left:0,right:0,top,bottom});
  for(const version of ['current','proposal']){
   const current=version==='current',text=current?'当前':'建议';
   const list=current?roster:comparisons;
   if(!current){
    await click('对照·当前');
    assert((await labels()).some(s=>s.includes('正在试 当前配置')));
    await click(comparisons[0].id);
    assert((await labels()).includes(comparisons[0].id+' · 当前 · '+comparisons[0].name));
    await click('选关');await click('切换');
    assert((await labels()).some(s=>s.includes('正在试 建议配置')));
    await click('对照·建议');
    if(i===2)await view.screenshot({path:resolve(dest,'compare-desktop.png')});
   }
   for(const [k,{id,name}] of list.entries()){
    const {path}=load((current?base+'proofs/':'../proposals/data/')+id+'.proof.json');
    const level=load((current?base+'levels/':'../proposals/data/')+id+'.json');
    const g=webBattleLayout(PAGE_WIDTH*frame.scale,frame.h*frame.scale,5,0,level.board.width,level.board.height);
    const targets=g.queue.map(([p])=>[frame.x+p.x+p.w/2,frame.y+p.y+p.h/2]);
    if(k%10===0){
     if(k>0)await click('下一页');
     const shown=await labels();
     assert.deepEqual(shown.filter(s=>/^R\d{3}$/.test(s)),list.slice(k,k+10).map(x=>x.id));
     assert(list.slice(k,k+10).every(r=>shown.includes(r.name)),JSON.stringify(shown));
    }
    if(current&&k%25===0){
     await click('直选');await click((k+1)+'–'+(k+25));await click(id.slice(1));
    }else await click(id);
    const stateLabels=await labels();
    assert(stateLabels.includes(id+' · '+text+' · '+name)&&stateLabels.includes('0%'),JSON.stringify(stateLabels));
    if((!current&&k===0||current&&[11,50,122].includes(k+1))&&[0,2].includes(i))
     await view.screenshot({path:resolve(dest,id+'-'+version+'-'+width+'.png')});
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
     return {peakObserved,returned:labels().includes(id)&&labels().includes('对照·建议')};
    },{path,targets,replay,id});
    assert.deepEqual(errors,[]);assert(state.returned);
    assert(Math.abs(g.board.w/level.board.width-g.board.h/level.board.height)<1e-6);
    rows.push({id,version,width,height,top,bottom,board:g.board,cell:g.board.w/level.board.width,replay,steps:replay?path.length:null,...state});
   }
   if(list.length>10)await click('下一页');
   console.log(width,height,version,rows.length);
  }
  await click('全部当前');assert((await labels()).some(s=>s.includes('125 关当前配置')));
  assert.deepEqual(errors,[]);await view.close();
 }
 const report={host:'Windows Chrome / offline wx substitute, controlled display clock, scripted touches on compiled game.js. Not device timing.',gameSha256:createHash('sha256').update(gameJS).digest('hex'),rows};
 writeFileSync(resolve(dest,'desktop-checks.json'),JSON.stringify(report,null,1)+'\n');
 for(const v of ['current','proposal']){
  const played=rows.filter(r=>r.version===v&&r.replay);
  assert.equal(new Set(played.map(r=>r.id)).size,v==='current'?count:comparisons.length);
  assert(played.some(r=>r.peakObserved>=2),'至少一关同时观察到两球飞行');
  console.log(v,played.reduce((sum,r)=>sum+r.steps,0),'steps, peak',Math.max(...played.map(r=>r.peakObserved)),'balls');
 }
 assert.equal(rows.length,(count+comparisons.length)*5);assert.equal(rows.filter(r=>r.replay).length,count+comparisons.length);
 console.log(report.gameSha256,rows.length,rows.filter(r=>r.replay).length);
} finally {await chrome.close()}
