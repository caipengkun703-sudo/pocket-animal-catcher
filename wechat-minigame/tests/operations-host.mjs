import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {installCanvasHost} from './canvas-host.mjs';
const viewport={width:390,height:844};
export const crop={x:0,y:69,width:390,height:757};
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const bundle=await build({stdin:{contents:"export {webBattleLayout} from './wechat-minigame/src/web-layout';export {fitPage} from './wechat-minigame/src/layout';",resolveDir:process.cwd()},bundle:true,format:'esm',write:false});
const {webBattleLayout,fitPage}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

function observeParticles(){
  const proto=CanvasRenderingContext2D.prototype,move=proto.moveTo,fill=proto.fill;
  let previous;window.particleFrames=[];
  proto.moveTo=function(x,y){this.lastParticlePoint=[x,y];return move.call(this,x,y);};
  proto.fill=function(...args){
    if(this.shadowBlur===4&&this.shadowColor===this.fillStyle&&this.lastParticlePoint&&window.testProbe){
      if(previous!==testProbe.labels){window.particleFrames.push({at:performance.now(),colors:[],points:[]});previous=testProbe.labels;}
      const frame=window.particleFrames.at(-1),color=this.fillStyle;
      if(!frame.colors.includes(color))frame.colors.push(color);
      frame.points.push([color,...this.lastParticlePoint]);
    }
    return fill.apply(this,args);
  };
}
export async function openHost(browser,{dev=false,seed,output,report,directory,size=viewport,display,storagePrefix,beforeGame,practiceStatus='completed'}){
  const dist=resolve(directory??('wechat-minigame/'+(dev?'dist-test':'dist'))),prefix=dev?'test-0262:':'';
  const config=JSON.parse(await readFile(join(dist,'game.json')));
  const dir=await mkdtemp(join(tmpdir(),'ac-operations-'));
  const shell=join(dir,'host.html');
  await writeFile(shell,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="'+pathToFileURL(dist+'/').href+'"><style>*{margin:0}canvas{width:100vw;height:100vh;display:block;touch-action:none}</style><body>'+(beforeGame?'<script>('+beforeGame.toString()+')()</script>':'')+'<script src="game.js"></script>');
  const frame=fitPage({...size,left:0,right:0,top:Math.max(display?.top??28,(display?.capsuleBottom??65)+4),bottom:display?.bottom??18});
  const area={x:frame.x,y:frame.y,width:360*frame.scale,height:frame.h*frame.scale};
  const ctx=await browser.newContext({viewport:size,isMobile:true,hasTouch:true,deviceScaleFactor:display?.dpr??1,offline:true});
  await ctx.addInitScript(installCanvasHost,{prefix:prefix+'animal-catcher.wechat.player.v1',packages:config.subpackages.map(p=>p.name),seed,display,practiceStatus});
  await ctx.addInitScript(()=>{wx.createOffscreenCanvas=({width,height})=>new OffscreenCanvas(width,height);});
  await ctx.addInitScript(observeParticles);
  const page=await ctx.newPage();
  report.binary={file:dist+'/game.js',sha256:digest(await readFile(join(dist,'game.js')))};
  page.on('pageerror',e=>report.errors.push(e.message));page.setDefaultTimeout(9000);
  await page.goto(pathToFileURL(shell).href);
  const key=(storagePrefix??prefix)+'animal-catcher.wechat.player.v2';
  async function labels(){return page.evaluate(()=>testProbe.labels);}
  async function label(text,{first=false}={}){
    try{
      const handle=await page.waitForFunction(({text,first})=>{
        const all=testProbe.labels.filter(l=>l.t===text);
        return (first?all[0]:all.at(-1))??null;
      },{text,first});
      return await handle.jsonValue();
    }catch(error){throw Error('Canvas label missing "'+text+'" rendered '+JSON.stringify((await labels()).map(l=>l.t).slice(-60)),{cause:error});}
  }
  async function tap(text,opts){
    const l=await label(text,opts);await page.touchscreen.tap(Math.round(l.x)+(l.align==='left'?4:0),Math.round(l.y));
    report.touches.push(text);await page.waitForTimeout(80);
  }
  async function saved(){
    return page.evaluate(k=>{
      const raw=JSON.parse(localStorage.getItem(k)||'null');
      if(raw?.type==='wx-chunks'){
        return JSON.parse(Array.from({length:raw.count},(_,i)=>localStorage.getItem(k+'.'+raw.bank+'.'+i)).join(''));
      }return raw;
    },key);
  }
  const session=async()=>{const s=await saved();return s?.economy.sessions[s.economy.activeSessionId];};
  async function pick(column,row=0,{delay=85}={}){
    const active=await session();assert.ok(active,'Active game');
    const runtime=active.runtime;
    const rescueCount=active.revives||runtime.rescueSlots.some(Boolean)?2:0;
    const r=webBattleLayout(area.width,area.height,runtime.slots.length,rescueCount,active.level.board.width,active.level.board.height).queue[column][row];
    const x=Math.round(area.x+r.x+r.w/2),y=Math.round(area.y+r.y+r.h/2);
    await page.touchscreen.tap(x,y);report.touches.push({column,row,x,y});await page.waitForTimeout(delay);
  }
  async function shot(name){
    await page.waitForTimeout(180);
    const bytes=await page.screenshot({path:join(output,name+'.png'),clip:area});
    report.screens.push({name,sha256:digest(bytes)});console.log('captured',name);
  }
  async function movie(name,fn){
    const work=await mkdtemp(join(tmpdir(),'ac-ops-movie-')),cdp=await ctx.newCDPSession(page);
    const frames=[],writes=[];
    cdp.on('Page.screencastFrame',f=>{
      const file='frame-'+String(frames.length).padStart(6,'0')+'.jpg';
      frames.push({file,time:f.metadata.timestamp});writes.push(writeFile(join(work,file),Buffer.from(f.data,'base64')));
      void cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId}).catch(()=>{});
    });
    try{
      await cdp.send('Page.startScreencast',{format:'jpeg',quality:92,maxWidth:390,maxHeight:844,everyNthFrame:1});
      await page.waitForTimeout(250);const observations=await fn();await page.waitForTimeout(320);
      await cdp.send('Page.stopScreencast');await Promise.all(writes);assert.ok(frames.length>=10);
      const parts=frames.flatMap((f,i)=>['file '+f.file,'duration '+Math.max(.001,(frames[i+1]?.time??f.time+.3)-f.time).toFixed(6)]);
      await writeFile(join(work,'frames.txt'),[...parts,'file '+frames.at(-1).file].join('\n')+'\n');
      const path=join(output,name+'.mp4');
      const ff=spawnSync('ffmpeg',['-v','error','-y','-f','concat','-safe','0','-i',join(work,'frames.txt'),'-vf','fps=30,format=yuv420p','-c:v','libx264','-crf','19','-movflags','+faststart',path],{encoding:'utf8'});assert.equal(ff.status,0,ff.stderr||ff.error?.message);
      report.movies.push({name,frames:frames.length,durationSeconds:frames.at(-1).time-frames[0].time+.3,sha256:digest(await readFile(path)),observations});console.log('recorded',name);
    }finally{await cdp.detach();await rm(work,{recursive:true,force:true});}
  }
  return {page,key,ctx,label,tap,shot,pick,saved,session,movie,labels,async close(){await ctx.close();await rm(dir,{recursive:true,force:true});}};
}

