// Capture actual rendered frames from a running Chrome tab, keeping CDP presentation timestamps.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {servePlayer} from '../../scripts/v0242/serve-player.mjs';
import {installCanvasHost} from './canvas-host.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const mode=process.argv[2]??'wechat';
assert.ok(['wechat','web','baseline'].includes(mode));
const dist=resolve(process.argv[3]??join(root,mode==='web'?'player-dist':'wechat-minigame/dist'));
const output=join(root,'docs/v0261.1/motion');
const workspace=await mkdtemp(join(tmpdir(),'animal-frame-recorder-'));
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
let server;
const key='animal-catcher.wechat.player.v1';
const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true,serviceWorkers:'block'});
const page=await context.newPage();page.setDefaultTimeout(8000);
const errors=[];page.on('pageerror',error=>errors.push(String(error)));
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function capture(name,operate){
  const cdp=await context.newCDPSession(page);
  const frames=[],writes=[];
  cdp.on('Page.screencastFrame',frame=>{
    const index=frames.length;
    const path='frame-'+String(index).padStart(5,'0')+'.jpg';
    frames.push({path,time:frame.metadata.timestamp});
    writes.push(writeFile(join(workspace,path),Buffer.from(frame.data,'base64')));
    void cdp.send('Page.screencastFrameAck',{sessionId:frame.sessionId}).catch(()=>{});
  });
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:92,maxWidth:390,maxHeight:844,everyNthFrame:1});
  await delay(180);const observation=await operate();await delay(300);
  await cdp.send('Page.stopScreencast');await Promise.all(writes);
  assert.ok(frames.length>=10,'Too few actual frames '+frames.length);
  const lines=frames.flatMap((frame,i)=>['file '+frame.path,'duration '+Math.max(.001,(frames[i+1]?.time??frame.time+.3)-frame.time).toFixed(6)]);
  lines.push('file '+frames.at(-1).path);
  const concat=join(workspace,'frames.txt');await writeFile(concat,lines.join('\n')+'\n');
  const movie=join(output,name+'.mp4');
  const ff=spawnSync('ffmpeg',['-v','error','-y','-f','concat','-safe','0','-i',concat,'-vf','fps=30,format=yuv420p','-c:v','libx264','-crf','19','-movflags','+faststart',movie],{encoding:'utf8'});
  assert.equal(ff.status,0,ff.stderr||ff.error?.message);
  const posters={'wechat-parallel':['0.85','parallel-frame.png'],'wechat-single':['0.55','single-frame.png'],'web-capture':['0.81','web-frame.png']};
  if(posters[name]){
    const [time,file]=posters[name];
    const still=spawnSync('ffmpeg',['-v','error','-y','-ss',time,'-i',movie,'-frames:v','1',join(output,file)],{encoding:'utf8'});
    assert.equal(still.status,0,still.stderr||still.error?.message);
  }
  await cdp.detach();
  return {name,frames:frames.length,viewport:'390x844',durationSeconds:frames.at(-1).time-frames[0].time+.3,sha256:createHash('sha256').update(await readFile(movie)).digest('hex'),...observation};
}
async function tapLabel(names){
  const pos=await page.waitForFunction(options=>window.testProbe?.labels.find(i=>options.includes(i.t)),names);
  const v=await pos.jsonValue();await page.touchscreen.tap(Math.round(v.x+(v.align==='left'?4:v.align==='right'?-4:0)),Math.round(v.y));
}
async function ballPositions(){
  const result=await page.evaluate(()=>{
    const rows=[];
    for(const l of testProbe.labels.filter(t=>/^\d+$/.test(t.t)&&t.y>innerHeight*.42)){
      let row=rows.find(a=>Math.abs(a[0].y-l.y)<2);if(!row){row=[];rows.push(row);}
      if(!row.some(a=>Math.abs(a.x-l.x)<2))row.push(l);
    }
    return rows.filter(r=>r.length===4).sort((a,b)=>a[0].y-b[0].y)[0]?.sort((a,b)=>a.x-b.x)??[];
  });
  assert.equal(result.length,4,'Four ball hit targets required');return result;
}
async function nativeBoard(){
  await page.goto(pathToFileURL(join(workspace,'host.html')).href);
  await page.waitForFunction(()=>testProbe.labels.some(l=>/跳过教学|开始捕/.test(l.t)||l.t==='开始游戏'));
  if(await page.evaluate(()=>testProbe.labels.some(l=>l.t==='跳过教学')))await tapLabel(['跳过教学']);
  await tapLabel(['开始捕捉','开始游戏','开始挑战','继续上次挑战','继续游戏']);
  await page.waitForFunction(k=>!!JSON.parse(wx.getStorageSync(k)||'{}').active,key);
  await page.waitForFunction(()=>testProbe.labels.filter(l=>/^\d+$/.test(l.t)).length>=10);
}
const report={engine:mode,source:dist,environment:'Windows desktop Chrome; touch emulation; native game.js uses Canvas WeChat API host. Videos are real captured frames. No physical phone.',browser:browser.version(),videos:[]};
try{
  if(mode==='web'){
    server=await servePlayer({directory:dist,port:0});
    await page.goto(server.origin+'/play/?diagnostics=1');
    await page.locator('#front:not([inert])').waitFor();
    const skip=page.getByRole('button',{name:'跳过教学',exact:true});if(await skip.isVisible())await skip.click();
    await page.locator('#frontStart').click();await page.waitForSelector('body.screen-game #queue button');
    report.videos.push(await capture('web-capture',async()=>{
      for(let i=0;i<4;i++){const b=page.locator('#queue button').nth(i);if(await b.isEnabled())await b.tap();await delay(125);}
      await delay(2700);
      const s=await page.locator('#runtimeInspection').textContent().then(JSON.parse);
      return {pixelEvents:s.animationAudit.events.length,peakBalls:s.animationAudit.peakBalls,peakParticles:s.animationAudit.peakParticles};
    }));
  }else{
    const config=JSON.parse(await readFile(join(dist,'game.json'),'utf8'));
    const base=pathToFileURL(dist+'/').href;
    await writeFile(join(workspace,'host.html'),'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="'+base+'"><style>*{margin:0}canvas{width:100vw;height:100vh;display:block;touch-action:none}</style><body><script src="game.js"></script>');
    await page.addInitScript(installCanvasHost,{prefix:key,packages:config.subpackages.map(p=>p.name)});
    // Read actual draw calls for cell-sized particles. This host observes the rendered
    // Canvas; it does not supply positions, colors, clocks, clicks or source pixels.
    await page.addInitScript(()=>{
      const p=CanvasRenderingContext2D.prototype,orig=p.fill,origMove=p.moveTo;
      const frames=window.motionSamples=[];
      let frameNumber=0,currentLabels=null;window.renderTimes=[];window.slotHistory=[];
      const next=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=fn=>next(time=>{
        const start=performance.now();
        try{return fn(time);}finally{
          window.renderTimes.push({at:time,cost:performance.now()-start});
          const labels=window.testProbe?.labels??[],first=labels.findIndex(l=>l.t==='捕捉槽位');
          const end=labels.findIndex((l,i)=>i>first&&['道具','撤回','撤销','背包'].includes(l.t));
          if(first>=0&&end>first){
            const values=labels.slice(first+1,end).filter(l=>/^\d+$/.test(l.t)).sort((a,b)=>a.x-b.x).map(l=>Number(l.t));
            if(String(values)!==String(window.slotHistory.at(-1)))window.slotHistory.push(values);
          }
        }
      });
      p.moveTo=function(x,y){this._movingPixel=[x,y];return origMove.call(this,x,y);};
      p.fill=function(...args){
        if(this.shadowBlur===4&&this._movingPixel&&this.fillStyle===this.shadowColor){
          if(currentLabels!==testProbe.labels){currentLabels=testProbe.labels;frameNumber++;}
          const t=performance.now(),c=this.fillStyle,r=frames.at(-1);
          const f=r&&r.frame===frameNumber?r:{at:t,frame:frameNumber,colors:[],byColor:{},count:0};
          if(r!==f)frames.push(f);f.count++;f.byColor[c]=(f.byColor[c]??0)+1;if(!f.colors.includes(c))f.colors.push(c);
        }
        return orig.apply(this,args);
      };
    });
    report.gameJsSha256=createHash('sha256').update(await readFile(join(dist,'game.js'))).digest('hex');
    for(const [name,columns] of [['single',[2]],['parallel',[2,0,1,3]]]){
      if(name==='parallel')await page.evaluate(()=>localStorage.clear()); // isolated temporary Chrome profile
      await nativeBoard();const buttons=await ballPositions();
      const initial=await page.evaluate(k=>JSON.parse(wx.getStorageSync(k)).active.state,key);
      report.videos.push(await capture(mode+'-'+name,async()=>{
        await page.evaluate(()=>{renderTimes.length=0;motionSamples.length=0;slotHistory.length=0;});
        for(const i of columns){
          await page.touchscreen.tap(Math.round(buttons[i].x),Math.round(buttons[i].y));await delay(85);
        }
        await delay(2750);
        const final=await page.evaluate(k=>JSON.parse(wx.getStorageSync(k)).active?.state,key);
        assert.ok(final);
        const removed=initial.grid.filter(v=>v>=0).length-final.grid.filter(v=>v>=0).length;
        const stats=await page.evaluate(()=>{
          const diffs=motionSamples.slice(1).map((f,i)=>f.at-motionSamples[i].at).sort((a,b)=>a-b);
          return {observedFrames:motionSamples.length,peakVisibleParticles:Math.max(0,...motionSamples.map(f=>f.count)),peakColors:Math.max(0,...motionSamples.map(f=>f.colors.length)),
            peakSameColorParticles:Math.max(0,...motionSamples.flatMap(f=>Object.values(f.byColor))),visibleCapacities:slotHistory,
            observedParticleFrameMedianMs:diffs[Math.floor(diffs.length*.5)]??null,observedParticleFrameP95Ms:diffs[Math.floor(diffs.length*.95)]??null};
        });
        const render=await page.evaluate(()=>{
          const cost=renderTimes.map(f=>f.cost).sort((a,b)=>a-b),gap=renderTimes.slice(1).map((f,i)=>f.at-renderTimes[i].at).filter(t=>t>0).sort((a,b)=>a-b);
          return {sampledCallbacks:cost.length,cpuMedianMs:cost[Math.floor(cost.length*.5)]??null,cpuP95Ms:cost[Math.floor(cost.length*.95)]??null,
            frameGapMedianMs:gap[Math.floor(gap.length*.5)]??null,frameGapP95Ms:gap[Math.floor(gap.length*.95)]??null};
        });
        assert.ok(removed>0,'A real selection must remove pixels');
        if(mode==='wechat'){
          assert.ok(stats.peakVisibleParticles>=2&&stats.peakVisibleParticles<=12,JSON.stringify(stats));
          if(name==='parallel'){
            assert.ok(stats.peakColors>=2,'Different colors must be visibly airborne at once');
            assert.ok(stats.peakSameColorParticles>2,'Two same-color balls must each have actual particles in flight');
          }
          else {
            const numbers=stats.visibleCapacities.flat();assert.ok(numbers.includes(7)&&numbers.includes(0));
            assert.deepEqual(stats.visibleCapacities.at(-1),[],'Completed shell must vacate its visual slot');
          }
        }
        return {columns:columns.map(c=>c+1),removed,render,...(mode==='wechat'?stats:{})};
      }));
    }
  }
  report.errors=errors;assert.deepEqual(errors,[]);
  await writeFile(join(output,mode+'.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
} finally {await browser.close();await server?.close();await rm(workspace,{recursive:true,force:true});}
