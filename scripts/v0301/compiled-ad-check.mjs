// Exercise the emitted commercial bundle through actual Canvas touches, with a local SDK double.
// Chromium is forced offline. No live ad vendor, impression, click or revenue is involved.
import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {rescueInputs} from '../../wechat-minigame/tests/operations-route.mjs';
import {productionAdUnits} from '../../wechat-minigame/production-ads.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';

const out = resolve('docs/v0301/qa');
await mkdir(out, {recursive:true});
const units = await productionAdUnits();
const {OperationsSession} = await importTypeScript('wechat-minigame/src/operations-session.ts');
const levels = JSON.parse(await readFile('wechat-minigame/generated/campaign.json','utf8'));
const fixture = new Map();
const config = structuredClone(DEFAULT_CONFIG);
config.energy.initial = 2;
config.initialTools = {undo:0, extra:0, grab:0, net:0};
new OperationsSession(levels,fixture,{config});
const browser = await chromium.launch({channel:'chrome'});
const report = {environment:'Windows Chrome '+browser.version()+' / offline WeChat Canvas host and rewarded-video SDK double',
  physicalDevice:false, liveAds:false, screens:[], errors:[], touches:[], results:{}};

function installAdDouble() {
  const state = window.adProbe = {shows:[], objects:[], emitted:[], nextFailure:null};
  wx.getAppBaseInfo=()=>({SDKVersion:'3.9.0'});
  wx.getAccountInfoSync=()=>({miniProgram:{envVersion:'develop'}});
  wx.createRewardedVideoAd=(options)=>{
    const native = {options, closes:new Set(), errors:new Set(), loads:new Set(), destroyed:false};
    state.objects.push(native);
    return {
      async load(){
        if(state.nextFailure==='no-fill'){
          state.nextFailure=null;const e={errCode:1004,errMsg:'no fill (offline test double)'};
          native.errors.forEach(cb=>cb(e));throw e;
        }
        native.loads.forEach(cb=>cb());
      },
      async show(){
        state.shows.push(options.adUnitId);state.active=native;
        if(state.nextFailure==='show'){state.nextFailure=null;throw {errCode:1003};}
      },
      onClose:fn=>native.closes.add(fn),offClose:fn=>native.closes.delete(fn),
      onError:fn=>native.errors.add(fn),offError:fn=>native.errors.delete(fn),
      onLoad:fn=>native.loads.add(fn),offLoad:fn=>native.loads.delete(fn),
      destroy(){native.destroyed=true;}
    };
  };
  state.close=(ended)=>{
    const callbacks=[...state.active.closes];state.emitted.push({ended,callbacks:callbacks.length});
    for (const cb of callbacks) {cb({isEnded:ended});cb({isEnded:ended});}
  };
}
async function hostFor(practice=false){
  const h=await openHost(browser,{output:out,report,practiceStatus:practice?null:'completed',beforeGame:installAdDouble});
  if(!practice){
    await h.page.evaluate(rows=>{for(const [k,v] of rows)localStorage.setItem(k,v);},[...fixture]);
    await h.page.reload();
  }
  await h.label('开始捕捉');
  return h;
}
const count=h=>h.page.evaluate(()=>adProbe.shows.length);
async function see(h,scene,button,ended) {
  const n=await count(h);
  await h.tap(button);
  await h.page.waitForFunction(i=>adProbe.shows.length===i+1,n);
  assert.equal(await h.page.evaluate(()=>adProbe.shows.at(-1)),units[scene]);
  await h.page.evaluate(complete=>adProbe.close(complete),ended);
  const limit=Date.now()+5000;
  while(Date.now()<limit){
    const {economy}=await h.saved();
    const receipt=Object.values(economy.ads).at(-1);
    if(receipt?.scene===scene&&(ended?receipt.claimed:receipt.state==='closed')){
      assert.equal(!!receipt.claimed,ended);
      await h.page.waitForTimeout(100);
      return receipt.id;
    }
    await h.page.waitForTimeout(50);
  }
  throw Error('Missing durable terminal receipt for '+scene);
}
const assets=h=>h.saved().then(save=>({inventory:save.economy.inventory,energy:save.economy.energy.value,
  rewards:Object.values(save.economy.ads).filter(a=>a.claimed).map(a=>a.id).sort()}));
let h;
try {
  h=await hostFor();
  assert.equal(await count(h),0);
  await h.tap('+');
  await h.label('▷ 视频补充体力');
  assert.equal(await count(h),0);
  const before=await assets(h);
  assert.equal(before.energy,2);
  const early=await see(h,'energy','▷ 视频补充体力',false);
  assert.deepEqual(await assets(h),before);
  report.failures = [];
  for (const [fault, expected] of [['no-fill','load-failed'], ['show','play-failed']]) {
    const starts = await count(h);
    await h.page.evaluate(kind=>{
      const existing=adProbe.objects.findLast(ad=>!ad.destroyed);
      if(kind==='no-fill' && existing) {
        for(const notify of existing.errors) notify({errCode:1004,errMsg:'no fill (offline test double)'});
      } else {
        adProbe.nextFailure=kind;
      }
    },fault);
    await h.tap('▷ 视频补充体力');
    let failure;
    const deadline = Date.now()+5000;
    while (Date.now()<deadline) {
      failure = Object.values((await h.saved()).economy.ads).at(-1);
      if (failure?.scene==='energy' && failure.state===expected) break;
      await h.page.waitForTimeout(40);
    }
    assert.equal(failure?.state,expected);
    assert.equal(failure.claimed,false);
    assert.deepEqual(await assets(h),before);
    assert.equal(await count(h),starts+(fault==='show'?1:0));
    report.failures.push({fault,state:failure.state,rewarded:failure.claimed});
    await h.page.waitForTimeout(100);
  }
  const completed=await see(h,'energy','▷ 视频补充体力',true);
  assert.notEqual(early,completed);
  assert.equal((await assets(h)).energy,4);
  report.results.energy={early,completed,from:2,to:4};
  await h.tap('关闭');await h.tap('开始捕捉');await h.label('捕捉槽位');
  const names={undo:'撤回',extra:'+1槽',grab:'随手拿',net:'捕捉网'};
  for(const [tool,label] of Object.entries(names)){
    await h.tap(label);await h.label('▷ 视频获取 +1');
    const prior=await assets(h);
    assert.equal(prior.inventory[tool],0);
    const id=await see(h,tool,'▷ 视频获取 +1',true);
    await h.label('捕捉槽位');
    assert.deepEqual((await assets(h)).inventory,{...prior.inventory,[tool]:1});
    report.results[tool]={id,from:0,to:1,unit:units[tool]};
  }
  const earned=await assets(h);
  await h.page.reload();await h.label('继续上次挑战');assert.deepEqual(await assets(h),earned);
  await h.tap('继续上次挑战');await h.label('捕捉槽位');
  const route=await rescueInputs();
  async function pickWhenLegal(col){
    const before=(await h.session()).runtime.queue[col][0].id;
    const limit=Date.now()+12000;
    do {
      await h.pick(col,0,{delay:120});
      if((await h.session())?.runtime.queue[col][0]?.id!==before)return;
    }while(Date.now()<limit);
    throw Error('Timed out waiting for a free slot');
  }
  for(const col of route.prefix)await pickWhenLegal(col);
  const watch='观看▷ 视频复活';
  await h.label(watch);
  assert.equal((await h.session()).revives,0);
  const id=await see(h,'revive',watch,true);
  await h.label('捕捉槽位');
  const rescued=await h.session();
  assert.equal(rescued.revives,1);assert.deepEqual(rescued.runtime.rescueSlots.map(b=>b?.id),route.plan.ids);
  await h.page.evaluate(()=>{particleFrames.length=0;});
  for(const col of route.path)await pickWhenLegal(col);
  const palette=levels[0].level.palette;
  const colors=zone=>[...new Set(route.events.filter(e=>zone==='rescue'?e.zone==='rescue':e.zone!=='rescue').map(e=>palette[e.color].toLowerCase()))];
  const mixed=await h.page.waitForFunction(({normal,rescue})=>particleFrames.filter(f=>normal.some(c=>f.colors.includes(c))&&rescue.some(c=>f.colors.includes(c)&&!normal.includes(c))).length||null,
    {normal:colors('capture'),rescue:colors('rescue')},{timeout:8000});
  report.results.revive={id,revives:rescued.revives,rescueIds:route.plan.ids,mixedZoneFrames:await mixed.jsonValue()};
  assert.equal((await assets(h)).rewards.length,6);
  await h.shot('post-rescue');
  await h.close();h=await hostFor(true);await h.tap('开始捕捉');await h.label('跳过试玩');
  assert.equal(await h.page.evaluate(()=>adProbe.objects.length),0);
  assert.equal(await count(h),0);
  report.results.practice={objects:0,shows:0};
  assert.deepEqual(report.errors,[]);
  report.passed=true;
}finally{
  if(!report.passed&&h)console.log('Visible labels:',(await h.labels()).map(l=>l.t).slice(-45));
  await writeFile(join(out,'compiled-ad-check.json'),JSON.stringify(report,null,2)+'\n');
  await h?.close();await browser.close();
}
console.log('Compiled commercial package: six scenarios, duplicate/early close, relaunch, mixed-zone capture and isolated trial passed in offline SDK test.');
