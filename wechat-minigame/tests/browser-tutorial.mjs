// Drive actual touches through the compiled IIFE on an offline, 320px Chrome canvas.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,readFile,writeFile,unlink,rmdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {installCanvasHost} from './canvas-host.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url)),dist=join(root,'wechat-minigame/dist'),docs=join(root,'docs/v0261/tutorial');
await mkdir(docs,{recursive:true});
const out={environment:'Windows Chrome · 320×568 · DPR 2 · local WeChat API adapter · offline; not a phone',steps:[],pageErrors:[],network:[]};
out.gameJsSha256=createHash('sha256').update(await readFile(join(dist,'game.js'))).digest('hex');
const config=JSON.parse(await readFile(join(dist,'game.json'),'utf8'));
const folder=await mkdtemp(join(tmpdir(),'animal-wechat-lesson-')),shell=join(folder,'index.html');
await writeFile(shell,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><base href="'+pathToFileURL(dist+'/').href+'"><style>*{margin:0}canvas{width:100vw;height:100vh;display:block;touch-action:none}</style><body><script src="game.js"></script>');
const browser=await chromium.launch({channel:'chrome'});out.browser=browser.version();
try{
  const context=await browser.newContext({viewport:{width:320,height:568},deviceScaleFactor:2,isMobile:true,hasTouch:true,offline:true});
  await context.addInitScript(installCanvasHost,{packages:(config.subpackages??[]).map(p=>p.name??p.root)});
  await context.addInitScript(()=>{
    // Observe the native media objects behind wx.createInnerAudioContext in this test host.
    window.audioPlayers=[];
    window.Audio=new Proxy(Audio,{construct(ctor,args){const player=new ctor(...args);audioPlayers.push(player);return player;}});
  });
  const page=await context.newPage();page.setDefaultTimeout(6000);
  page.on('pageerror',e=>out.pageErrors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))out.network.push(r.url());});
  const shown=t=>page.evaluate(t=>testProbe.labels.some(l=>l.t===t),t);
  const wait=t=>page.waitForFunction(t=>testProbe.labels.some(l=>l.t===t),t,{timeout:6000});
  async function tapLabel(t){
    await wait(t);
    const at=await page.evaluate(t=>testProbe.labels.find(l=>l.t===t),t);
    await page.touchscreen.tap(Math.round(at.x+(at.align==='left'?4:at.align==='right'?-4:0)),Math.round(at.y));
  }
  const pick=async(c,row=0)=>{
    const width=320,height=568,top=69,bottom=18;
    const scale=Math.min(width/360,(height-top-bottom)/550,1.55);
    const h=Math.min(815,(height-top-bottom)/scale);
    const x=(width-360*scale)/2+(54+c*84)*scale, y=top+(height-top-bottom-h*scale)/2+(h-114+row*39)*scale;
    await page.touchscreen.tap(Math.round(x),Math.round(y));
  };
  const snap=name=>page.screenshot({path:join(docs,name+'.png'),scale:'css'});
  const official=()=>page.evaluate(()=>localStorage.getItem('animal-catcher.wechat.player.v1'));
  const bgm=(name)=>page.waitForFunction(n=>audioPlayers.some(p=>p.src.endsWith('/'+n+'.mp3')&&!p.paused&&p.readyState>=2),name,{timeout:6000});
  const courses=async()=>{await tapLabel('设置');await wait('重新体验教学');await tapLabel('重新体验教学');await wait('互动教学');};
  await page.goto(pathToFileURL(shell).href);
  await page.waitForFunction(()=>testProbe.labels.some(l=>l.t==='设置'||l.t==='跳过教学'));
  const initial=await official();
  if(await shown('跳过教学')) await tapLabel('跳过教学');
  else if(await shown('新手教学')) {await tapLabel('新手教学');await tapLabel('跳过教学');}
  else {await courses();await tapLabel('颜色匹配');await tapLabel('跳过教学');}
  await page.reload();
  await wait('设置');assert.ok(!await shown('跳过教学'));
  await tapLabel('设置');await bgm('home');await tapLabel('背景音乐　开');
  assert.ok(await page.evaluate(()=>audioPlayers.every(a=>a.paused)));
  await tapLabel('游戏音效　开');await tapLabel('背景音乐　关');await bgm('home');
  assert.ok(await shown('游戏音效　关'));await tapLabel('游戏音效　关');
  await tapLabel('重新体验教学');await wait('互动教学');await tapLabel('颜色匹配');await bgm('battle');
  await snap('t01');
  await page.evaluate(()=>testProbe.hide.forEach(f=>f()));
  assert.ok(await page.evaluate(()=>audioPlayers.every(p=>p.paused)));
  await page.evaluate(()=>testProbe.show.forEach(f=>f()));await bgm('battle');
  await pick(0);await pick(1);await tapLabel('下一课');out.steps.push('T01 颜色匹配');
  await pick(0);await pick(1);await tapLabel('下一课');out.steps.push('T02 外层清除后完成内层球');
  for(const c of [0,1,2,0,1])await pick(c);await wait('再试一次');await snap('t03-loss');
  await tapLabel('再试一次');for(const c of [3,0,1,2,0,1])await pick(c);await tapLabel('下一课');out.steps.push('T03 五槽失败、再试并完成');
  for(const c of [0,1,2,3])await pick(c);await tapLabel('下一课');out.steps.push('T04 连点与三球吸附');
  await snap('t05-bond');for(const c of [0,0,1,2])await pick(c);
  await tapLabel('练习救援');await wait('救援区');await snap('t05-rescue');
  await tapLabel('练习随手拿');await pick(3,1);await pick(3);await tapLabel('完成教学');out.steps.push('T05 联合选取、救援区、随手拿及混合捕捉');
  const progress=await page.evaluate(()=>JSON.parse(localStorage.getItem('animal-catcher-tutorial-v1:wechat')));
  assert.deepEqual(progress.completed,['T01','T02','T03','T04','T05']);
  assert.equal(progress.skipped,true);
  assert.equal(await official(),initial);
  await page.reload();await wait('设置');await courses();
  assert.equal(await page.evaluate(()=>testProbe.labels.filter(l=>l.t==='重玩').length),5);
  await wait('5 / 5 已完成');await snap('completed');assert.equal(await official(),initial);
  assert.deepEqual(out.network,[]);assert.deepEqual(out.pageErrors,[]);assert.deepEqual(await page.evaluate(()=>testProbe.modals),[]);
  out.verified=['跳过后重开','五课全部完成后重开','从设置重玩','正式库存/收藏/通关快照未写入','原版首页与战斗 MP3 实际解码播放','音乐/音效独立','后台暂停、前台继续'];
  out.accepted=true;
}finally{
  await writeFile(join(docs,'record.json'),JSON.stringify(out,null,2)+'\n');
  await browser.close();await unlink(shell);await rmdir(folder);
}
