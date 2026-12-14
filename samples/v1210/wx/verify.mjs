// Offline Chrome Canvas test. No WeChat network, local storage, or live account.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright-core';
const root=dirname(fileURLToPath(import.meta.url));
const read=p=>readFileSync(resolve(root,p),'utf8');
const gameJS=read('dist/game.js');
const chrome=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const {importTypeScript}=await import('../../../scripts/v0300/difficulty-audit-save.mjs');
const {fitPage,PAGE_WIDTH}=await importTypeScript('wechat-minigame/src/layout.ts');
const {webBattleLayout}=await importTypeScript('wechat-minigame/src/web-layout.ts');
const roster=JSON.parse(read('../analysis/roster.json'));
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
   ctx.fillText=(s,x,y,...a)=>{const at=ctx.getTransform().transformPoint({x,y});records.push({s,x:at.x/2,y:at.y/2});return fill(s,x,y,...a)};
   window.wx={createCanvas:()=>canvas,createOffscreenCanvas:()=>document.createElement('canvas'),
    getWindowInfo:()=>({windowWidth:width,windowHeight:height,pixelRatio:2,safeArea:{left:0,top:top-14,right:width,bottom:height-bottom}}),
    getMenuButtonBoundingClientRect:()=>({bottom:top-4}),
    onTouchStart:f=>calls.tap=f,onShow:f=>calls.show=f,onHide:f=>calls.hide=f,onWindowResize:f=>calls.resize=f};
   const advance=ms=>{now+=ms;if(raf){const f=raf;records=[];raf=null;f()}}
   const tap=(x,y)=>{calls.tap({touches:[{clientX:x,clientY:y}]});advance(1)};
   const button=s=>{const v=records.find(v=>v.s.startsWith(s));if(!v)throw Error('未绘制 '+s+' '+JSON.stringify(records));tap(v.x,v.y)};
   const pick=(col,targets)=>tap(...targets[col]);
   window.test={advance,button,pick,calls,labels:()=>records.map(v=>v.s)};
  },{width,height,top,bottom});
  await view.addScriptTag({content:gameJS});
  await view.evaluate(()=>test.advance(20));
  if(i===2)await view.screenshot({path:resolve(root,'menu-desktop.png')});
  const checkBlind=async()=>{
   const labels=await view.evaluate(()=>test.labels());
   assert(!labels.some(l=>names.some(name=>l.includes(name))),JSON.stringify(labels));
  };
  await checkBlind();
  const revealed=await view.evaluate(()=>{
   test.button('显示名称');const names=test.labels();test.button('隐藏名称');return names;
  });
  assert(names.every(n=>revealed.includes(n)));
  const frame=fitPage({width,height,left:0,right:0,top,bottom});
  for(const version of ['new','old']){
   const text=version==='new'?'新版':'原版';
   await view.evaluate(label=>test.button(label),text);
   for(const [k,{id}] of roster.entries()){
    const prefix='../data/'+version+'/'+id;
    const {path}=JSON.parse(read(prefix+'.proof.json'));
    const level=JSON.parse(read(prefix+'.json'));
    const g=webBattleLayout(PAGE_WIDTH*frame.scale,frame.h*frame.scale,5,0,level.board.width,level.board.height);
    const targets=g.queue.map(([p])=>[frame.x+p.x+p.w/2,frame.y+p.y+p.h/2]);
    await view.evaluate(id=>test.button(id),id);
    await checkBlind();
    const labels=await view.evaluate(()=>test.labels());
    assert(labels.includes(id+' · '+text)&&labels.includes('0%'));
    if(i===2&&version==='new')await view.screenshot({path:resolve(root,id+'-desktop.png')});
    if(i===0&&version==='new'&&['R06','R07','R10'].includes(id))await view.screenshot({path:resolve(root,id+'-small-desktop.png')});
    const replay=i===k%5;
    const state=await view.evaluate(({path,targets,replay})=>{
     const {button,pick,advance,calls,labels}=test;
     if(replay){
      button('本局记录');button('继续挑战');pick(path[0],targets);advance(50);
      calls.hide();advance(8000);calls.show();advance(20);advance(3000);
      button('重玩');
      for(const col of path){pick(col,targets);advance(105);advance(150);advance(5000)}
      if(!labels().includes('捕捉成功！')||!labels().includes('100%'))throw Error(JSON.stringify(labels()));
      button('重新挑战');
      if(!labels().includes('0%'))throw Error('重玩未清零');
     }
     button('选关');
     return {returned:labels().filter(v=>/^R(0[1-9]|10)$/.test(v)).length===10};
    },{path,targets,replay});
    assert.deepEqual(errors,[]);assert(state.returned);
    rows.push({id,version,width,height,top,bottom,board:g.board,cell:g.board.w/level.board.width,replay,steps:replay?path.length:null,...state});
   }
  }
  await view.close();
 }
 const report={host:'Windows Chrome / offline wx substitute, controlled display clock, scripted touches on compiled game.js. Not device timing.',gameSha256:createHash('sha256').update(gameJS).digest('hex'),rows};
 writeFileSync(resolve(root,'desktop-checks.json'),JSON.stringify(report,null,2)+'\n');
 assert.equal(rows.length,100);assert.equal(rows.filter(r=>r.replay).length,20);
 console.log(report.gameSha256,rows.length,rows.filter(r=>r.replay).length);
} finally {await chrome.close()}
