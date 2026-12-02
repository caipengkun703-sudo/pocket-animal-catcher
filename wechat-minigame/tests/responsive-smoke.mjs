import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,unlink,rmdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import {staticHost} from '../../scripts/v0250/static-host.mjs';
import {installCanvasHost} from './canvas-host.mjs';

const out=resolve('docs/v0261.1/screen-checks'),dist=resolve('wechat-minigame/dist');
await mkdir(out,{recursive:true});
const tmp=await mkdtemp(join(tmpdir(),'wechat-screen-smoke-')),html=join(tmp,'game.html');
const cards=JSON.parse(await readFile('wechat-minigame/generated/campaign.json','utf8'));
const packs=JSON.parse(await readFile(join(dist,'game.json'),'utf8')).subpackages.map(s=>s.name);
const key='animal-catcher.wechat.player.v1';
const geometry=await build({stdin:{contents:"export {webBattleLayout} from './wechat-minigame/src/web-layout';export {fitPage} from './wechat-minigame/src/layout';",resolveDir:process.cwd()},bundle:true,format:'esm',write:false});
const {webBattleLayout,fitPage}=await import('data:text/javascript;base64,'+Buffer.from(geometry.outputFiles[0].contents).toString('base64'));
await writeFile(html,'<!doctype html><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><base href="'+pathToFileURL(dist+'/').href+'"><style>*{margin:0}canvas{display:block;width:100vw;height:100vh;touch-action:none}</style><body><script src=game.js></script>');
const browser=await chromium.launch({channel:'chrome'}),server=await staticHost({directory:'dist'});
const report={environment:'Windows / Chrome '+browser.version()+' / real production game.js / simulated WeChat safe areas, touch and offline local assets / not a physical phone',gameJsSha256:createHash('sha256').update(await readFile(join(dist,'game.js'))).digest('hex'),screens:[],editor:null,errors:[],passed:false};
async function find(p,label){
  await p.waitForFunction(t=>testProbe.labels.some(l=>l.t===t),label);
  return p.evaluate(t=>testProbe.labels.find(l=>l.t===t),label);
}
async function tap(p,label){
  const {x,y}=await find(p,label);await p.touchscreen.tap(Math.round(x),Math.round(y));return {x,y};
}
const screenCases=[[320,568,66,16],[360,640,70,18],[375,667,76,24],[390,844,91,34],[393,852,94,34],[430,932,95,34]];
async function runSize(w,h,top,bottom){
  const ctx=await browser.newContext({viewport:{width:w,height:h},hasTouch:true,isMobile:true,offline:true,deviceScaleFactor:2});
  try{
    await ctx.addInitScript(installCanvasHost,{prefix:key,packages:packs});
    await ctx.addInitScript(({w,h,top,bottom})=>{
      const info=()=>({windowWidth:w,windowHeight:h,pixelRatio:devicePixelRatio,safeArea:{left:0,right:w,top:top-28,bottom:h-bottom}});
      wx.getWindowInfo=wx.getSystemInfoSync=info;wx.getMenuButtonBoundingClientRect=()=>({left:w-94,right:w-10,top:top-35,bottom:top-4});
      wx.createOffscreenCanvas=({width,height})=>new OffscreenCanvas(width,height);
    },{w,h,top,bottom});
    const p=await ctx.newPage();p.setDefaultTimeout(6500);p.on('pageerror',e=>report.errors.push(e.message));
    await p.goto(pathToFileURL(html).href);await tap(p,'设置');await tap(p,'背景音乐：开');await find(p,'背景音乐：关');await tap(p,'返回');
    await tap(p,'关卡选择');await find(p,'可以挑战');await tap(p,'返回');await tap(p,'开始捕捉');await find(p,'捕捉槽位');
    const frame=fitPage({width:w,height:h,left:0,right:0,top,bottom}),g=webBattleLayout(360*frame.scale,frame.h*frame.scale);
    const rectangles=[...g.queue.flat(),...g.tools,g.inventory,{x:360*frame.scale-64,y:g.footer,w:56,h:30}].map(r=>({...r,x:r.x+frame.x,y:r.y+frame.y}));
    for(const r of rectangles)assert.ok(r.x>=-.01&&r.x+r.w<=w+.01&&r.y>=top-.01&&r.y+r.h<=h-bottom+.01);
    const intersect=(a,b)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>.01&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>.01;
    for(let i=0;i<rectangles.length;i++)for(let j=i+1;j<rectangles.length;j++)assert.equal(intersect(rectangles[i],rectangles[j]),false);
    const actual=await p.evaluate(()=>({backingCanvas:[document.querySelector('canvas').width,document.querySelector('canvas').height],horizontalOverflow:document.documentElement.scrollWidth>innerWidth,labels:testProbe.labels.map(l=>l.t)}));assert.equal(actual.horizontalOverflow,false);
    assert.ok(!actual.labels.some(s=>s.includes('等待')||s.includes('教学')));
    const img=w+'x'+h+'.png';await p.screenshot({path:join(out,img),scale:'css'});
    await tap(p,'提示');await find(p,'金框标出当前可选的球');await tap(p,'背包');await find(p,'道具背包');await tap(p,'返回');await find(p,'捕捉槽位');
    await tap(p,'+1槽');await p.waitForFunction(k=>JSON.parse(wx.getStorageSync(k)).active.state.slots.length===6,key);
    const q=webBattleLayout(360*frame.scale,frame.h*frame.scale,6).queue[2][0],remaining=()=>p.evaluate(k=>JSON.parse(wx.getStorageSync(k)).active.state.queue.flat().length,key);
    const n=await remaining();await p.touchscreen.tap(Math.round(frame.x+q.x+q.w/2),Math.round(frame.y+q.y+q.h/2));await p.waitForFunction(({k,n})=>JSON.parse(wx.getStorageSync(k)).active.state.queue.flat().length===n-1,{k:key,n});
    const stored=await p.evaluate(k=>JSON.parse(wx.getStorageSync(k)),key);assert.equal(stored.active.levelId,cards[0].levelId);assert.equal(stored.stats.inventory.extra,2);
    report.screens.push({width:w,height:h,topInset:top,bottomInset:bottom,canvas:actual.backingCanvas,overlapCount:0,horizontalOverflow:false,checkedPlayRegions:rectangles.length,footerBottom:Math.round(rectangles.at(-1).y+30),boardSize:Math.round(g.boardRim.w),minBottomClearancePx:Math.round(h-bottom-Math.max(...rectangles.map(r=>r.y+r.h))),tapped:['设置','音乐开关','返回','关卡选择','返回','开始捕捉','提示','背包','返回','加一槽','首排第三列'],picture:img,afterPickBallCount:await remaining(),afterExtraSlots:stored.active.state.slots.length});
  }finally{await ctx.close();}
}
try{
  const ctx=await browser.newContext({viewport:{width:1280,height:800}});
  const p=await ctx.newPage();p.on('pageerror',e=>report.errors.push(e.message));await p.goto(server.url+'editor/index.html');
  const full=p.getByRole('button',{name:'新建',exact:true});await full.waitFor();await full.click();
  const cancel=p.getByRole('button',{name:'取消',exact:true});await cancel.waitFor();await p.screenshot({path:join(out,'editor-new-draft.png')});await cancel.click();await cancel.waitFor({state:'hidden'});
  assert.ok(await full.isVisible());report.editor={productionPath:'dist/editor/index.html',pageTitle:await p.title(),opened:true,newDraftDialog:true,cancelReturnedToEditor:true,screenshot:'editor-new-draft.png'};await ctx.close();
  for(const args of screenCases)await runSize(...args);
  assert.equal(report.screens.length,6);assert.deepEqual(report.errors,[]);report.passed=true;
}catch(error){
  report.errors.push(error.stack??String(error));throw error;
}finally{
  await writeFile(join(out,'record.json'),JSON.stringify(report,null,2)+'\n');await server.close();await browser.close();await unlink(html);await rmdir(tmp);
}
