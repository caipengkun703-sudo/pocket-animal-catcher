import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdtemp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {installCanvasHost} from './canvas-host.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url)),old=resolve(process.argv[2]??join(root,'../v0261/wechat-minigame/dist'));
const target=join(root,'wechat-minigame/dist'),folder=await mkdtemp(join(tmpdir(),'wx-real-save-'));
const shell=join(folder,'game.html'),url=pathToFileURL(shell).href,key='animal-catcher.wechat.player.v1',tutorial='animal-catcher-tutorial-v1:wechat';
const hash=b=>createHash('sha256').update(b).digest('hex');
const report={environment:'Windows Chrome persistent profile, production JavaScript bundles, WeChat platform adapter and Canvas. Phone OS / storage / process lifecycle remain to be checked.',oldGameJsSha256:hash(await readFile(join(old,'game.js'))),newGameJsSha256:hash(await readFile(join(target,'game.js'))),errors:[],network:[],checks:[]};
assert.equal(report.oldGameJsSha256,'6f50f1bb3b6e199151c04fef1500de38f3d38e8527176d7e717c3ceda0b6c6a2');
const doc=join(root,'docs/v0261.1'),proof=JSON.parse(await readFile(join(root,'campaign/v0251/stage1/levels/001.json'),'utf8'));
let ctx,page;
async function serve(dir){
  await writeFile(shell,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="'+pathToFileURL(dir+'/').href+'"><style>*{margin:0}canvas{width:100vw;height:100vh;display:block;touch-action:none}</style><body><script src="game.js"></script>');
}
async function launch(dir,profile){
  const config=JSON.parse(await readFile(join(dir,'game.json'),'utf8'));
  await serve(dir);
  ctx=await chromium.launchPersistentContext(join(folder,profile),{channel:'chrome',headless:true,isMobile:true,hasTouch:true,offline:true,deviceScaleFactor:2,viewport:{width:390,height:844}});
  await ctx.addInitScript(installCanvasHost,{prefix:key,packages:config.subpackages.map(p=>p.name)});
  await ctx.addInitScript(()=>{
    const reads=window.watchedReads=[],old=Storage.prototype.getItem;
    Storage.prototype.getItem=function(k){reads.push(k);return old.call(this,k);};
    let ticks=0;const fills=CanvasRenderingContext2D.prototype.fill;
    window.countParticles=()=>ticks;
    CanvasRenderingContext2D.prototype.fill=function(...v){
      if(this.fillStyle===this.shadowColor&&this.shadowBlur===4)ticks++;
      return fills.apply(this,v);
    };
  });
  page=await ctx.newPage();report.browser=ctx.browser().version();
  page.on('pageerror',e=>report.errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))report.network.push(r.url());});
  await page.goto(url);
}
async function close(){if(ctx){await ctx.close();ctx=null;}}
const gate=s=>page.waitForFunction(s=>testProbe.labels.some(l=>l.t===s),s,{timeout:7000});
async function tap(s){await gate(s);const p=await page.evaluate(s=>testProbe.labels.find(l=>l.t===s),s);await page.touchscreen.tap(Math.round(p.x+(p.align==='left'?3:p.align==='right'?-3:0)),Math.round(p.y));}
const storage=()=>page.evaluate(()=>Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage[k]])));
const save=async()=>JSON.parse((await storage())[key]);
async function front(){
  const positions=await page.evaluate(()=>{
    const rows=[];
    for(const l of testProbe.labels.filter(t=>/^\d+$/.test(t.t)&&t.y>innerHeight*.42)){
      let row=rows.find(a=>Math.abs(a[0].y-l.y)<2);if(!row){row=[];rows.push(row);}
      if(!row.some(p=>Math.abs(p.x-l.x)<2))row.push(l);
    }
    return rows.filter(a=>a.length===4).sort((a,b)=>a[0].y-b[0].y)[0]?.sort((a,b)=>a.x-b.x)??[];
  });
  assert.equal(positions.length,4);return positions;
}
async function pick(centers,col){
  const n=(await save()).active.state.queue.flat().length,p=centers[col];
  await page.touchscreen.tap(Math.round(p.x),Math.round(p.y));
  await page.waitForFunction(({key,n})=>JSON.parse(localStorage[key]).active.state.queue.flat().length<n,{key,n});
}
const shot=async(s)=>{const all=await storage(),data=JSON.parse(all[key]);return {step:s,keys:Object.fromEntries(Object.entries(all).map(([k,v])=>[k,hash(v)])),levelId:data.active.levelId,fingerprint:data.active.fingerprint,historySteps:data.active.history.length,
  queueLength:data.active.state.queue.flat().length,remaining:data.active.state.grid.filter(c=>c>=0).length,inventory:data.stats.inventory,completed:data.stats.completed,collected:data.stats.collected};};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function activeParticles(){const count=await page.evaluate(()=>countParticles());await page.waitForFunction(n=>countParticles()>n,count,{timeout:3500});}
async function noParticles(){
  const at=await page.evaluate(()=>countParticles());await pause(420);
  assert.equal(await page.evaluate(()=>countParticles()),at);
}
try{
  await launch(old,'upgrade');await gate('新手教学');
  assert.deepEqual(await storage(),{});
  await tap('新手教学');await gate('跳过教学');
  const scale=390/360,top=69,h=(844-top-18)/scale;
  for(const c of [0,1])await page.touchscreen.tap(Math.round((54+c*84)*scale),Math.round(top+(h-114)*scale));
  await tap('下一课');await tap('跳过教学');await tap('设置');
  await tap('游戏音效　开');await tap('背景音乐　开');await gate('游戏音效　关');
  await page.touchscreen.tap(Math.round(32*scale),Math.round(top+24*scale));await tap('开始捕捉');await gate('捕捉区');
  const oldCoords=await front();
  await tap('加一槽');await pick(oldCoords,proof.proof.path[0]);await pick(oldCoords,proof.proof.path[1]);
  const original=await storage(),oldSave=await save();
  const lesson=JSON.parse(original[tutorial]);assert.ok(lesson.completed.includes('T01'));assert.equal(lesson.skipped,true);
  assert.equal(oldSave.stats.inventory.extra,2);assert.equal(oldSave.active.state.slots.length,6);
  assert.equal(original['animal-catcher.wechat.preferences.sound.v1'],'off');assert.equal(original['animal-catcher.wechat.preferences.music.v1'],'off');
  report.original=await shot('V0.26.1 教学记录、设置及首关进行中');report.previousTutorial=lesson;
  await close();
  await launch(target,'upgrade');await gate('继续上次挑战');
  assert.equal((await page.evaluate(()=>watchedReads)).filter(k=>k===tutorial).length,0);
  assert.deepEqual(await storage(),original);
  await tap('继续上次挑战');await gate('捕捉槽位');assert.deepEqual(await storage(),original);
  report.upgraded=await shot('V0.26.1.1 首次进入并续玩');
  const newCoords=await front();await pick(newCoords,proof.proof.path[2]);
  const progressed=await storage();assert.notEqual(progressed[key],original[key]);assert.equal(progressed[tutorial],original[tutorial]);
  await page.evaluate(()=>testProbe.hide.forEach(fn=>fn()));await pause(200);await page.evaluate(()=>testProbe.show.forEach(fn=>fn()));await gate('捕捉槽位');
  assert.deepEqual(await storage(),progressed);report.checks.push('后台及恢复：一次真实新选取后，全部本地字段和有效对局保持一致');
  await close();
  await launch(target,'upgrade');await tap('继续上次挑战');await gate('捕捉槽位');assert.deepEqual(await storage(),progressed);
  report.resumedAfterRestart=await shot('关闭整个浏览器后再次续玩');
  await tap('重开');await gate('捕捉槽位');
  let centers=await front(),s=await save();assert.deepEqual(s.active.state.grid,proof.level.board.cells);
  await pick(centers,2);await activeParticles();await tap('重开');await noParticles();
  s=await save();assert.deepEqual(s.active.state.grid,proof.level.board.cells);assert.deepEqual(s.active.state.queue,proof.level.queue);
  assert.ok(s.active.state.slots.every(b=>!b));assert.equal(s.active.history.length,0);report.checks.push('粒子正在飞行时重开，透过真实 Canvas 绘制确认旧飞行停止；初始棋盘/队列/空槽与原稿一致');
  centers=await front();await pick(centers,2);await activeParticles();await tap('⌂ 首页');await gate('继续上次挑战');await noParticles();
  const exited=await storage();await tap('继续上次挑战');await gate('捕捉槽位');await noParticles();
  assert.deepEqual(await storage(),exited);assert.equal((await save()).active.state.grid.filter(c=>c>=0).length,469);
  report.checks.push('飞行期间退出、再次续玩：旧轨迹未重现，存档保留已确认的7个像素，余469');
  assert.equal((await storage())[tutorial],original[tutorial]);assert.equal((await page.evaluate(()=>watchedReads)).filter(k=>k===tutorial).length,0);
  await close();await launch(target,'empty');await gate('开始捕捉');assert.deepEqual(await storage(),{});
  const home=await page.evaluate(()=>testProbe.labels.map(l=>l.t));assert.ok(!home.some(t=>t.includes('教学')));await tap('开始捕捉');await gate('捕捉槽位');
  s=await save();assert.equal(s.active.levelId,proof.levelId);assert.deepEqual(s.active.state.queue,proof.level.queue);assert.deepEqual(s.active.state.grid,proof.level.board.cells);
  assert.equal((await storage())[tutorial],undefined);report.checks.push('独立全新浏览器存档直接显示首页，一次点击进入正式001，无教学入口、读写或遮罩');
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.network,[]);report.passed=true;
  await mkdir(doc,{recursive:true});await writeFile(join(doc,'upgrade.json'),JSON.stringify(report,null,2)+'\n');
  console.log('Verified old primary/backup and all old preference/lesson keys byte-for-byte, actual upgrades and resets '+report.newGameJsSha256);
} finally{await close();await rm(folder,{recursive:true,force:true});}
