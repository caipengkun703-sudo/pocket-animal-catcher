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
const rows=[];
try {
 for(const [i,[width,height,top,bottom]] of [[360,640,46,0],[375,667,46,8],[390,844,87,34],[393,852,89,34],[430,932,92,34]].entries()){
  const id='S0'+(i+1),{path}=JSON.parse(read('../data/'+id+'.proof.json'));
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
   ctx.fillText=(s,x,y,...a)=>{records.push({s,x,y});return fill(s,x,y,...a)};
   window.wx={createCanvas:()=>canvas,createOffscreenCanvas:()=>document.createElement('canvas'),
    getWindowInfo:()=>({windowWidth:width,windowHeight:height,pixelRatio:2,safeArea:{left:0,top:top-14,right:width,bottom:height-bottom}}),
    getMenuButtonBoundingClientRect:()=>({bottom:top-4}),
    onTouchStart:f=>calls.tap=f,onShow:f=>calls.show=f,onHide:f=>calls.hide=f,onWindowResize:f=>calls.resize=f};
   const advance=ms=>{now+=ms;if(raf){const f=raf;records=[];raf=null;f()}}
   const tap=(x,y)=>{calls.tap({touches:[{clientX:x,clientY:y}]});advance(1)};
   const button=s=>{const v=records.find(v=>v.s.startsWith(s));if(!v)throw Error('未绘制 '+s+' '+JSON.stringify(records));tap(v.x,v.y)};
   const pick=col=>{const q=Math.min(83,(height-bottom-14-top-10-72)*.104,(width-28)/4.8);tap(14+(col+.5)*(width-28)/4,height-bottom-14-40-2.5*q)};
   window.test={advance,button,pick,calls,labels:()=>records.map(v=>v.s)};
  },{width,height,top,bottom});
  await view.addScriptTag({content:gameJS});
  await view.evaluate(()=>test.advance(20));
  if(i===2)await view.screenshot({path:resolve(root,'menu-desktop.png')});
  await view.evaluate(id=>test.button(id),id);
  if(i===3||i===4)await view.screenshot({path:resolve(root,id+'-desktop.png')});
  const result=await view.evaluate(path=>{
   const {button,pick,advance,calls,labels}=test;
   button('本局记录');button('继续挑战');pick(path[0]);advance(50);
   calls.hide();advance(8000);calls.show();advance(20);advance(3000);
   button('重玩');
   for(const col of path){
    pick(col);advance(105);advance(150);advance(5000);
   }
   const won=labels().includes('捕捉成功！')&&labels().includes('100%');
   button('重新挑战');
   const reset=labels().includes('0%');
   button('选关');
   const returned=labels().filter(v=>/^S0[1-5]/.test(v)).length===5;
   return {won,reset,returned};
  },path);
  assert.deepEqual(errors,[]);assert(result.won&&result.reset&&result.returned);
  rows.push({id,width,height,top,bottom,steps:path.length,...result});
  await view.close();
 }
 const report={host:'Windows Chrome / offline wx substitute, controlled display clock, scripted touches on compiled game.js. Not device timing.',gameSha256:createHash('sha256').update(gameJS).digest('hex'),rows};
 writeFileSync(resolve(root,'desktop-checks.json'),JSON.stringify(report,null,2)+'\n');
 console.log(report);
} finally {await chrome.close()}

