// Runs the unmodified release game.js on a real Canvas in offline Chrome.
// Only this test supplies the host API and observes draw calls. No test hooks ship in the game.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';

const root=fileURLToPath(new URL('../../',import.meta.url));
const distribution=join(root,'wechat-minigame/dist');
const docs=join(root,'docs/v0260');
await mkdir(docs,{recursive:true});
const readJson=async path=>JSON.parse(await readFile(path,'utf8'));
const stages=await readJson(join(root,'wechat-minigame/generated/catalog.json'));
const proofs=await Promise.all(stages.map((_,i)=>readJson(join(root,'campaign/v0251/stage1/levels','00'+(i+1)+'.json'))));
const script=await readFile(join(distribution,'game.js'));
const folder=await mkdtemp(join(tmpdir(),'animal-wx-browser-'));
const shell=join(folder,'index.html');
await writeFile(shell,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><style>*{margin:0}canvas{width:100vw;height:100vh;display:block;touch-action:none}</style><body><script src="'+pathToFileURL(join(distribution,'game.js')).href+'"></script>');
const images=Object.fromEntries(await Promise.all(stages.flatMap(a=>[a.collection,a.silhouette]).map(async name=>[name,(await readFile(join(distribution,name))).toString('base64')])));
const key='animal-catcher.wechat.player.v1';

// Coordinates come from the executed game's Canvas transform, including host pixel ratio.
function installHost({images}) {
  const probe=window.hostProbe={labels:[],drawn:[],imageErrors:[],hide:[],show:[]};
  const canvas=document.createElement('canvas'), pendingTouches={};
  const ctx=canvas.getContext('2d');
  const fill=ctx.fillRect.bind(ctx),text=ctx.fillText.bind(ctx),draw=ctx.drawImage.bind(ctx);
  ctx.fillRect=function(x,y,w,h){
    if(x===0&&y===0&&w>=window.innerWidth-.1&&h>=window.innerHeight-.1){probe.labels=[];probe.drawn=[];}
    return fill(x,y,w,h);
  };
  ctx.fillText=function(value,x,y,...rest){
    const m=ctx.getTransform(),bb=canvas.getBoundingClientRect();
    const xf=bb.width/canvas.width,yf=bb.height/canvas.height;
    probe.labels.push({text:String(value),x:(m.a*x+m.c*y+m.e)*xf+bb.left,y:(m.b*x+m.d*y+m.f)*yf+bb.top,align:ctx.textAlign});
    return text(value,x,y,...rest);
  };
  ctx.drawImage=function(image,...args){if(image.dataset?.asset)probe.drawn.push(image.dataset.asset);return draw(image,...args);};
  const info=()=>({windowWidth:innerWidth,windowHeight:innerHeight,screenWidth:innerWidth,screenHeight:innerHeight,pixelRatio:devicePixelRatio,statusBarHeight:28,safeArea:{left:0,right:innerWidth,top:28,bottom:innerHeight-18,width:innerWidth,height:innerHeight-46}});
  canvas.requestAnimationFrame=requestAnimationFrame.bind(window);
  canvas.cancelAnimationFrame=cancelAnimationFrame.bind(window);
  window.GameGlobal=window;
  window.wx={
    getWindowInfo:info,getSystemInfoSync:info,createWebAudioContext:()=>new AudioContext(),
    getMenuButtonBoundingClientRect:()=>({left:innerWidth-92,right:innerWidth-8,top:32,bottom:64,width:84,height:32}),
    createCanvas(){document.body.appendChild(canvas);return canvas;},
    createImage(){const im=new Image();const setter=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src').set;
      Object.defineProperty(im,'src',{set(raw){const path=raw.replace(/^\.\//,'');if(!Object.hasOwn(images,path)){probe.imageErrors.push(path);throw Error('Missing packaged art '+path);}
        im.dataset.asset=path;setter.call(im,'data:image/png;base64,'+images[path]);}});
      im.addEventListener('error',()=>probe.imageErrors.push(im.dataset.asset));return im;},
    getStorageSync(k){const raw=localStorage.getItem(k);return raw===null?'':JSON.parse(raw);},
    setStorageSync(k,v){localStorage.setItem(k,JSON.stringify(v));},
    onHide(fn){probe.hide.push(fn);},onShow(fn){probe.show.push(fn);},
    offHide(fn){probe.hide=probe.hide.filter(f=>f!==fn);},offShow(fn){probe.show=probe.show.filter(f=>f!==fn);},
    onWindowResize(fn){addEventListener('resize',()=>fn({windowWidth:innerWidth,windowHeight:innerHeight}));},
  };
  for(const action of ['Start','Move','End','Cancel']){
    const name='touch'+action.toLowerCase();pendingTouches[name]=[];
    window.wx['onTouch'+action]=fn=>pendingTouches[name].push(fn);
    window.wx['offTouch'+action]=fn=>pendingTouches[name]=pendingTouches[name].filter(f=>f!==fn);
    canvas.addEventListener(name,e=>{
      e.preventDefault();
      const asWx=t=>({identifier:t.identifier,clientX:t.clientX,clientY:t.clientY,pageX:t.pageX,pageY:t.pageY});
      const event={touches:Array.from(e.touches,asWx),changedTouches:Array.from(e.changedTouches,asWx),timeStamp:e.timeStamp};
      for(const f of pendingTouches[name])f(event);
    },{passive:false});
  }
}

const browser=await chromium.launch({channel:'chrome'});
const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true,offline:true});
const report={environment:'Windows Chrome, offline local file, simulated touch and WeChat host API; not WeChat or a phone',browser:browser.version(),viewport:[390,844],gameJsSha256:createHash('sha256').update(script).digest('hex'),steps:[],checks:[],httpRequests:[],errors:[]};
const page=await context.newPage();
page.setDefaultTimeout(8000);
page.on('pageerror',e=>report.errors.push(e.message));
page.on('request',r=>{if(/^https?:/.test(r.url()))report.httpRequests.push(r.url());});
await page.addInitScript(installHost,{images});
const saved=()=>page.evaluate(k=>JSON.parse(wx.getStorageSync(k)),key);
const waitLabel=t=>page.waitForFunction(t=>hostProbe.labels.some(l=>l.text===t),t,{timeout:8000});
async function tapLabel(t){
  await waitLabel(t);
  const p=await page.evaluate(t=>hostProbe.labels.find(l=>l.text===t),t);
  await page.touchscreen.tap(Math.round(p.x+(p.align==='left'?3:p.align==='right'?-3:0)),Math.round(p.y));
}
const waitArt=asset=>page.waitForFunction(a=>hostProbe.drawn.includes(a),asset);
const capture=name=>page.screenshot({path:join(docs,name+'.png'),scale:'css'});
async function queueCenters(){
  await waitLabel('捕捉区');
  const balls=await page.evaluate(()=>{
    const labels=hostProbe.labels, i=labels.findIndex(l=>/^共 \d+ 颗$/.test(l.text)), end=labels.findIndex(l=>l.text==='撤销');
    const numeric=labels.slice(i+1,end).filter(l=>/^\d+$/.test(l.text));
    const firstY=Math.min(...numeric.map(l=>l.y));
    return numeric.filter(l=>Math.abs(l.y-firstY)<1).sort((a,b)=>a.x-b.x).map(({x,y})=>({x,y}));
  });
  assert.equal(balls.length,4,'four front row balls');
  return balls;
}
async function pick(coords,column){
  const before=(await saved()).active.state.queue.flat().length;
  const {x,y}=coords[column];
  await page.touchscreen.tap(Math.round(x),Math.round(y));
  await page.waitForFunction(({key,before})=>{const s=JSON.parse(wx.getStorageSync(key));return !s.active || s.active.state.queue.flat().length<before;},{key,before});
}

try{
  await page.goto(pathToFileURL(shell).href);
  await waitLabel('开始捕捉'); await waitArt(stages[0].collection);await capture('home-canvas');
  await tapLabel('声音 开');await waitLabel('声音 关');
  await tapLabel('动物图鉴');await waitLabel('0 / 3 已收集');
  for(const a of stages) {
    await waitArt(a.silhouette);await tapLabel(a.name);await waitLabel('图鉴详情');
    await waitArt(a.silhouette);await tapLabel('返回图鉴');
  }
  await capture('locked-album-canvas');
  await page.reload();await tapLabel('声音 关');await waitLabel('声音 开');
  report.checks.push('all three locked cards and details use bundled silhouettes; sound setting survives reload');
  await tapLabel('选择关卡');await waitLabel('通关上一关后开放');
  await tapLabel(stages[0].name);await waitLabel('捕捉区');
  let coords=await queueCenters();
  await capture('battle-canvas');
  for(let i=0;i<5;i++)await pick(coords,0);
  await waitLabel('槽位已满');report.checks.push('five occupied slots cause defeat, no initial animal unlock');
  assert.deepEqual((await saved()).stats.collected,[]);
  await capture('failure-canvas');await tapLabel('再试一次');
  for(const [i,stage] of stages.entries()){
    await waitLabel('捕捉区');coords=await queueCenters();
    const path=proofs[i].proof.path;
    for(const [j,col] of path.entries()){
      await pick(coords,col);
      if(i===0 && j===2){
        const before=await saved();
        await page.evaluate(()=>{for(const f of hostProbe.hide)f();for(const f of hostProbe.show)f();});
        await page.reload();await tapLabel('继续上次挑战');await waitLabel('捕捉区');
        assert.deepEqual((await saved()).active.state,before.active.state);
        report.checks.push('hide/show and full offline host reload followed by touch resume preserve the exact challenge');
      }
    }
    await waitLabel('新动物解锁');await waitArt(stage.collection);
    const after=await saved();
    assert.ok(after.stats.completed.includes(stage.levelId));assert.ok(after.stats.collected.includes(stage.animalId));assert.equal(after.active,null);
    report.steps.push({levelId:stage.levelId,animalId:stage.animalId,name:stage.name,queueTouches:path.length,firstCapture:true});
    if(i===0)await capture('first-capture-canvas');
    if(i<stages.length-1)await tapLabel('下一关');
  }
  await tapLabel('查看动物图鉴');await waitLabel('3 / 3 已收集');
  for(const a of stages)await waitArt(a.collection);
  await capture('album-canvas');await tapLabel(stages[2].name);await waitLabel('图鉴详情');await waitArt(stages[2].collection);
  await page.reload();await waitLabel('选择关卡');await tapLabel('选择关卡');await tapLabel(stages[0].name);
  coords=await queueCenters();for(const col of proofs[0].proof.path)await pick(coords,col);
  await waitLabel('捕捉成功');assert.equal((await saved()).stats.collected.length,3);
  report.checks.push('three captured portraits and their details rendered from local packaged art; repeat win gives ordinary settlement');
  await page.reload();await tapLabel('选择关卡');await tapLabel(stages[0].name);
  const initial=await saved();
  await tapLabel('撤销');assert.deepEqual((await saved()).stats.inventory,initial.stats.inventory);
  await tapLabel('加一槽');assert.equal((await saved()).active.state.slots.length,6);
  await tapLabel('随手拿');await waitLabel('随手拿 · 选择任意可见球');
  const secondRow=await page.evaluate(()=>{
    const labels=hostProbe.labels,i=labels.findIndex(e=>/^共 \d+ 颗$/.test(e.text));
    return labels.slice(i+1).filter(l=>/^\d+$/.test(l.text))[1];
  });
  await page.touchscreen.tap(Math.round(secondRow.x),Math.round(secondRow.y));
  assert.equal((await saved()).stats.inventory.grab,initial.stats.inventory.grab-1);
  await tapLabel('撤销');assert.equal((await saved()).stats.inventory.undo,initial.stats.inventory.undo-1);
  assert.deepEqual((await saved()).active.state.grid,initial.active.state.grid);
  await tapLabel('捕捉网');assert.equal((await saved()).stats.inventory.net,initial.stats.inventory.net-1);
  assert.ok((await saved()).active.state.grid.filter(c=>c>=0).length<initial.active.state.grid.filter(c=>c>=0).length);
  report.checks.push('touched all four inventory tools including second-row grab, successful undo, temporary sixth slot and balancing net');
  await page.setViewportSize({width:320,height:568});await waitLabel('捕捉区');
  assert.deepEqual(await page.evaluate(()=>hostProbe.imageErrors),[]);
  assert.deepEqual(report.httpRequests,[]);assert.deepEqual(report.errors,[]);
  report.accepted=true;
} catch(error){
  report.failure=String(error);report.lastFrame=await page.evaluate(()=>window.hostProbe?.labels?.map(l=>l.text)).catch(()=>[]);
  throw error;
} finally {
  await writeFile(join(docs,'chrome-host.json'),JSON.stringify(report,null,2)+'\n');
  await context.close();await browser.close();await rm(folder,{recursive:true,force:true});
}
