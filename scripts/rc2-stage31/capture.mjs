import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {installClubProbe} from '../../wechat-minigame/tests/game-club-host.mjs';
import {rescueInputs} from '../../wechat-minigame/tests/operations-route.mjs';
import {openStage} from '../../wechat-minigame/packed-level.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';

const [mode,dist,out]=process.argv.slice(2),after=mode==='after';
await mkdir(out,{recursive:true});
const rows=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json')).map(openStage);
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
const report={platform:'Windows Chrome; production game.js, local wx interface, isolated fixture saves. No physical device or real ad playback.',browser:browser.version(),mode,errors:[],screens:[],touches:[],movies:[],sizes:[]};
const instruments=Function('return function(){('+installClubProbe.toString()+')();('+function observe(){
  // A supported wx host may lack offscreen canvases. Exercise the display-only path.
  delete wx.createOffscreenCanvas;
  const p=CanvasRenderingContext2D.prototype,arc=p.arc,clip=p.clip,begin=p.beginPath;
  window.clips=[];window.transitions=[];
  p.beginPath=function(){this.inspectedCircle=null;return begin.call(this);};
  p.arc=function(x,y,r,...more){
    if(Math.abs(x-innerWidth/2)<.01&&Math.abs(y-innerHeight/2)<.01)
      this.inspectedCircle={r,x,y,at:performance.now()};
    return arc.call(this,x,y,r,...more);
  };
  p.clip=function(...args){
    if(this.inspectedCircle){
      const e=this.inspectedCircle;window.clips.push(e);
      queueMicrotask(()=>{
        const sw=this.canvas.width,sh=this.canvas.height;
        e.corner=[...this.getImageData(2,2,1,1).data];
        e.center=[...this.getImageData(Math.floor(sw/2),Math.floor(sh/2),1,1).data];
      });
    }
    return clip.apply(this,args);
  };
}.toString()+')();}')();
const sizes=[[360,640,64,16,'小鸡'],[375,667,68,20,'赤狐'],[390,844,88,34,'棕熊'],[393,852,95,34,'海豚'],[430,932,100,34,'鸭嘴兽'],[390,844,88,34,'狮子']];
let host;
async function open(size,card){
  await host?.close();
  const [width,height,capsuleBottom,bottom]=size;
  const seed={version:1,active:null,stats:{completed:[card.levelId],collected:[card.animalId],inventory:{undo:1,extra:1,grab:1,net:1}}};
  host=await openHost(browser,{size:{width,height},display:{top:28,capsuleBottom,bottom,dpr:1},directory:dist,output:out,report,seed,beforeGame:instruments});
  await host.label(card.name);await host.page.waitForTimeout(950);return host;
}
async function screenshot(h,name){await h.page.waitForTimeout(210);await h.page.screenshot({path:join(out,name+'.png')});report.screens.push({name});}
try{
  for(const size of after?sizes:[sizes[2]]){
    const [w,h,,,name]=size,card=rows.find(a=>a.name===name);assert.ok(card,name);
    const client=await open(size,card);await screenshot(client,'home-'+w+'x'+h+'-'+card.animalId);
    const layout=await client.labels();assert.ok(layout.some(l=>l.t==='已捕捉 1 / 125'));
    report.sizes.push({width:w,height:h,capsuleBottom:size[2],safeBottom:size[3],animal:name,category:card.categoryId,labels:layout});
  }
  const h=await open(sizes[2],rows.find(a=>a.name==='棕熊'));
  const old=await h.saved();assert(old);
  old.economy.energy.value=4;old.economy.clock=old.economy.energy.anchor=Date.now();
  await h.page.evaluate(({k,v})=>localStorage.setItem(k,JSON.stringify(v)),{k:h.key,v:old});
  await h.page.reload();await h.label('4/5');await h.tap('+');await h.label('稍后再说');
  if(after)assert.ok((await h.labels()).some(l=>l.t.endsWith('补充体力 +1')));
  await screenshot(h,'energy');await h.tap('稍后再说');
  const start=await h.label('开始捕捉');
  async function clips(){return h.page.evaluate(()=>window.clips);}
  async function touchStart(){
    await h.page.evaluate(()=>window.clips=[]);
    await h.page.touchscreen.tap(start.x,start.y);await h.page.touchscreen.tap(start.x,start.y);
    await h.page.waitForTimeout(1100);await h.label('捕捉进度');
    const c=await clips();report.enter=c;
    if(after){assert(c.length>=4);assert(c.every((e,i)=>i===0||e.r>=c[i-1].r));}
    return {samples:c.length};
  }
  async function exitToHome(){
    await h.page.touchscreen.tap(365,110);await h.tap('退出挑战');
    await h.label('退出当前挑战？');await h.page.evaluate(()=>window.clips=[]);
    await h.tap('退出挑战');await h.page.waitForTimeout(900);await h.label('开始捕捉');
    const c=await clips();report.leave=c;
    if(after){assert(c.length>=4);assert(c.every((e,i)=>i===0||e.r<=c[i-1].r));}
    return {samples:c.length};
  }
  if(after){await h.movie('expand',touchStart);await h.movie('contract',exitToHome);}
  else {await touchStart();await exitToHome();assert.equal(report.enter.length+report.leave.length,0);}
  const save=await h.saved();report.afterExit={sessions:Object.keys(save.economy.sessions).length,settlements:Object.keys(save.settlements).length,energy:save.economy.energy.value};
  assert.equal(save.economy.energy.value,4);
  const s=new Map(),g=new OperationsSession(rows,s,{catalogAnimals:rows});g.start(rows[0].levelId);
  const route=await rescueInputs();for(const c of route.prefix)assert(g.pick(c).ok);
  await h.page.evaluate(v=>{localStorage.clear();for(const [k,x] of v)localStorage.setItem(k,x);},[...s]);
  await h.page.reload();await h.tap('继续上次挑战');await h.label('还有机会！');await h.page.waitForTimeout(1000);
  await screenshot(h,'rescue');
  assert.deepEqual(report.errors,[]);assert.deepEqual(await h.page.evaluate(()=>testProbe.imageErrors),[]);
}finally{await writeFile(join(out,'capture.json'),JSON.stringify(report,null,2));await host?.close();await browser.close();}
