// Exercise the shipped IIFE without source changes, a game server, or developer-only runtime controls.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,mkdtemp,unlink,rmdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {readReleaseEntries} from '../build.mjs';
import {installCanvasHost} from './canvas-host.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url)),dist=join(root,'wechat-minigame/dist');
const docs=join(root,'docs/v0261/browser');await mkdir(docs,{recursive:true});
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const cards=await json(join(root,'wechat-minigame/generated/campaign.json'));
const entries=await readReleaseEntries(), config=await json(join(dist,'game.json'));
assert.equal(cards.length,100);
const tests=[1,5,10,25,50,75,100];
const dir=await mkdtemp(join(tmpdir(),'wx100-touch-')),shell=join(dir,'index.html');
const source=pathToFileURL(dist+'/').href;
await writeFile(shell,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><base href="'+source+'"><style>*{margin:0}canvas{width:100vw;height:100vh;display:block;touch-action:none}</style><body><script src="game.js"></script>');
const KEY='animal-catcher.wechat.player.v1';

const browser=await chromium.launch({channel:'chrome'});
const record={environment:'Windows Chrome / 390×844 or 320×568 / native Canvas, WeChat API shim, offline local installed packages. Not a phone.',browser:browser.version(),
  scriptSha256:createHash('sha256').update(await readFile(join(dist,'game.js'))).digest('hex'),checks:[],stages:[],errors:[],network:[]};
const gate=(page,text)=>page.waitForFunction(t=>testProbe.labels.some(l=>l.t===t),text,{timeout:7500});
async function label(page,t) {
  await gate(page,t);
  const pos=await page.evaluate(t=>testProbe.labels.find(l=>l.t===t),t);
  await page.touchscreen.tap(Math.round(pos.x+(pos.align==='left'?3:pos.align==='right'?-3:0)),Math.round(pos.y));
}
const capture=(page,name)=>page.screenshot({path:join(docs,name+'.png'),scale:'css'});
async function hostReady(page){
  await page.waitForFunction(()=>testProbe.labels.some(l=>['选择关卡','跳过教学'].includes(l.t)));
  if(await page.evaluate(()=>testProbe.labels.some(l=>l.t==='跳过教学')))await label(page,'跳过教学');
  await gate(page,'选择关卡');
}
async function swipe(client,height) {
  const pos=(y)=>[{x:179,y,radiusX:4,radiusY:4,id:3}];
  await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pos(height*.78)});
  for(let i=1;i<=7;i++)await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pos(height*(.78-i*.065))});
  await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
}
async function run(order) {
  const stage=cards[order-1],proof=entries[order-1].proof;
  const h=order===100?568:844,w=order===100?320:390;
  const ctx=await browser.newContext({hasTouch:true,isMobile:true,deviceScaleFactor:2,viewport:{width:w,height:h},offline:true});
  const prior=cards.slice(0,order-1);
  const seed={version:1,stats:{completed:prior.map(a=>a.levelId),collected:prior.map(a=>a.animalId),inventory:{undo:3,extra:3,grab:3,net:3}},active:null};
  try{
    const page=await ctx.newPage();page.setDefaultTimeout(7500);
    page.on('pageerror',e=>record.errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))record.network.push(r.url());});
    await page.addInitScript(installCanvasHost,{prefix:KEY,practiceStatus:'completed',packages:(config.subPackages??config.subpackages??[]).map(p=>p.name??p.root),seed:order===1?null:seed});
    await page.goto(pathToFileURL(shell).href);await hostReady(page);
    const saved=()=>page.evaluate(k=>JSON.parse(wx.getStorageSync(k)),KEY);
    if(order===1){
      await gate(page,'新手教学');await page.waitForFunction(p=>testProbe.art.includes(p),cards[0].collection);await capture(page,'home');
      await label(page,'每日签到');await gate(page,'七日奖励预览');
    }
    async function back(){
      // All screen headers share the left-pointing arrow drawn at 32,24.
      const width=page.viewportSize().width,height=page.viewportSize().height;
      const top=69,bottom=18,scale=Math.min(width/360,(height-top-bottom)/550,1.55),pageH=Math.min(815,(height-top-bottom)/scale);
      await page.touchscreen.tap(Math.round((width-360*scale)/2+32*scale),Math.round(top+(height-top-bottom-pageH*scale)/2+24*scale));
    }
    if(order===1){
      await back();await label(page,'设置');await gate(page,'重新体验教学');await capture(page,'settings');await back();
    }
    await label(page,'选择关卡');await gate(page,'定位当前关');
    if(order===1){
      const client=await ctx.newCDPSession(page);
      await swipe(client,h);
      await page.waitForFunction(n=>!testProbe.labels.some(l=>l.t===n),stage.name);
      await label(page,'定位当前关');
      await gate(page,stage.name);
      await capture(page,'level-selection');
      await label(page,cards[1].name);await gate(page,'请先完成上一关。');
      record.checks.push('Touched daily sign-in preview, settings, scrolled the stage grid, returned to current stage, checked locked level');
    }
    await label(page,stage.name);await gate(page,'捕捉区');
    const coords=await page.evaluate(()=>{
      const list=testProbe.labels;const start=list.findIndex(l=>/^共 \d+ 颗$/.test(l.t)),end=list.findIndex(l=>l.t==='撤销');
      const numbers=list.slice(start+1,end).filter(l=>/^\d+$/.test(l.t)),y=Math.min(...numbers.map(l=>l.y));
      return numbers.filter(l=>Math.abs(l.y-y)<.1).sort((a,b)=>a.x-b.x).map(l=>({x:l.x,y:l.y}));
    });
    assert.equal(coords.length,4);
    const initial=await saved();assert.equal(initial.active.levelId,stage.levelId);assert.equal(initial.active.fingerprint,stage.fingerprint);
    assert.deepEqual(initial.active.state.grid,stage.level.board.cells);assert.deepEqual(initial.active.state.queue,stage.level.queue);
    let joined=0,highestActivation=initial.active.state.bondsActivated,bondShot=false,admitted=0,remaining=stage.level.queue.flat().length;
    await capture(page,'stage-'+String(order).padStart(3,'0'));
    if(order===1){
      const p=coords[0];
      for(let turn=0;turn<5;turn++)await page.touchscreen.tap(Math.round(p.x),Math.round(p.y));
      await gate(page,'槽位已满');assert.equal((await saved()).active,null);
      assert.equal((await saved()).stats.collected.length,0);await capture(page,'failure');
      await label(page,'再试一次');await gate(page,'捕捉区');
      assert.deepEqual((await saved()).active.state,initial.active.state);
      record.checks.push('Five rapid first-column taps filled all slots, displayed the defeat dialog, then retry restored the initial board with zero collections');
    }
    for(const [step,col] of proof.path.entries()){
      const pos=coords[col];await page.touchscreen.tap(Math.round(pos.x),Math.round(pos.y));
      await page.waitForFunction(({key,n})=>{const v=JSON.parse(wx.getStorageSync(key));return !v.active||v.active.state.queue.flat().length<n;},{key:KEY,n:remaining});
      const data=await saved(),n=data.active?data.active.state.queue.flat().length:0;
      const count=remaining-n;assert.ok(count===1||count===2);if(count===2)joined++;
      highestActivation=Math.max(highestActivation,data.active?.state.bondsActivated??0);remaining=n;admitted+=count;
      if(!bondShot&&highestActivation>0&&(order===75||order===100)){await capture(page,'dynamic-'+order);bondShot=true;}
      if(order===1&&step===2){
        const before=JSON.stringify(data);
        await page.evaluate(()=>{testProbe.hide.forEach(f=>f());testProbe.show.forEach(f=>f());});
        await page.reload();await label(page,'继续上次挑战');await gate(page,'捕捉区');
        assert.equal(JSON.stringify(await saved()),before);record.checks.push('Hide/show and offline process reload restored the exact active stage');
      }
    }
    await gate(page,'新动物解锁');await page.waitForFunction(p=>testProbe.art.includes(p),stage.collection);
    if(order===1||order===100)await capture(page,'capture-'+order);
    const data=await saved();assert.equal(data.active,null);assert.equal(data.stats.completed.length,order);
    assert.equal(data.stats.collected.length,order);assert.ok(data.stats.collected.includes(stage.animalId));assert.deepEqual(data.stats.inventory,seed.stats.inventory);
    assert.equal(admitted,stage.level.queue.flat().length);
    if(order===1){
      await label(page,'查看动物图鉴');await gate(page,'1 / 100 已收集');
      await page.waitForFunction(p=>testProbe.art.includes(p),cards[1].silhouette);
      await capture(page,'album');
      await label(page,cards[1].name);await gate(page,'图鉴详情');
      await page.waitForFunction(p=>testProbe.art.includes(p),cards[1].silhouette);
      await label(page,'返回图鉴');await label(page,stage.name);
      await page.waitForFunction(p=>testProbe.art.includes(p),stage.collection);
      await capture(page,'album-detail');record.checks.push('Album renders the newly collected portrait and actual locked silhouette; their details open');
    }
    const report=await page.evaluate(()=>({packages:testProbe.loaded,imageErrors:testProbe.imageErrors,modals:testProbe.modals}));
    assert.deepEqual(report.imageErrors,[]);assert.deepEqual(report.modals,[]);
    record.stages.push({order,levelId:stage.levelId,name:stage.name,seededPriorCompleted:order-1,actualWin:true,actualQueueTaps:proof.path.length,
      admittedBalls:admitted,jointSelections:joined,dynamicActivationsObserved:highestActivation,packagedPortraitRendered:true,loadedPackages:report.packages});
    console.log('第 '+order+' 关 '+stage.name+' · '+proof.path.length+' 次真实画布取球');
  } finally {await ctx.close();}
}
try{
  for(const order of tests)await run(order);
  assert.ok(record.stages.some(s=>s.jointSelections>0));assert.ok(record.stages.some(s=>s.dynamicActivationsObserved>0));
  assert.deepEqual(record.errors,[]);assert.deepEqual(record.network,[]);record.passed=true;
} catch(error){record.failure=String(error);throw error;}
finally{
  await writeFile(join(docs,'results.json'),JSON.stringify(record,null,2)+'\n');
  await browser.close();await unlink(shell);await rmdir(dir);
}
