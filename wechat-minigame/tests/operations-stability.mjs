// Run against finished distribution bytes. Discard each browser profile after the scenario.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from './operations-host.mjs';
import {readReleaseEntries} from '../build.mjs';
import {rescueInputs} from './operations-route.mjs';

const [mode='after',project='.']=process.argv.slice(2);
assert(['before','after'].includes(mode));
const output=resolve('docs/v0263/stability');
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
const report={mode,environment:'Windows desktop Chrome '+browser.version()+'; offline native Canvas/API host with real HTML audio and touch input; no physical device',checks:{},errors:[]};
const [first]=await readReleaseEntries();
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function scenario(name,dev,fn){
  const item={touches:[],errors:[],screens:[]};
  report.checks[name]=item;
  const h=await openHost(browser,{dev,output,report:item,directory:resolve(project,'wechat-minigame',dev?'dist-test':'dist')});
  try{await fn(h,item);assert.deepEqual(item.errors,[]);item.finished=true;}finally{await h.close();}
}
function observe(){
  const play=HTMLMediaElement.prototype.play;
  window.mediaSeen=[];
  HTMLMediaElement.prototype.play=function(...args){if(!mediaSeen.includes(this))mediaSeen.push(this);return play.apply(this,args);};
  const nativeRead=Storage.prototype.getItem;
  Storage.prototype.getItem=function(key){
    const value=nativeRead.call(this,key);
    return value==='__intentional_wrong_wx_type__'?{invalid:true}:value;
  };
}
async function instrument(h){
  await h.ctx.addInitScript(observe);await h.page.reload();await h.label('开始捕捉');
}
async function reopen(h,label='开始捕捉'){
  await h.page.reload();await h.label(label);
}
async function waitMusic(h,paused){
  await h.page.waitForFunction(paused=>mediaSeen.some(p=>p.src.endsWith('/home.mp3')&&p.paused===paused),paused);
}
try{
  await scenario('testVideo',true,async(h,s)=>{
    await instrument(h);await h.tap('道具背包');await waitMusic(h,false);
    await h.tap('测试广告获取 +1',{first:true});await h.label('测试广告播放中');
    s.musicPausedDuringAdvert=await h.page.evaluate(()=>mediaSeen.find(m=>m.src.endsWith('/home.mp3')).paused);
    if(mode==='after')assert.equal(s.musicPausedDuringAdvert,true);
    await h.page.evaluate(()=>testProbe.hide.forEach(hide=>hide()));await waitMusic(h,true);
    await delay(100);
    s.receiptAfterHide=Object.values((await h.saved()).economy.ads).at(-1).state;
    assert.equal(s.receiptAfterHide,'closed');
    await h.page.evaluate(()=>testProbe.show.forEach(show=>show()));await waitMusic(h,false);
    assert.equal((await h.saved()).economy.inventory.undo,3);
    await h.tap('测试广告获取 +1',{first:true});await h.label('测试广告播放中');await h.tap('模拟失败');
    await h.label('撤销 × 3');s.afterFailure=(await h.saved()).economy.inventory.undo;assert.equal(s.afterFailure,3);
    await h.tap('测试广告获取 +1',{first:true});await h.label('测试广告播放中');await h.page.waitForTimeout(4250);
    await h.tap('完整观看');await h.label('撤销 × 4');await waitMusic(h,false);
    await reopen(h);const economy=(await h.saved()).economy;
    s.adReceipts=Object.values(economy.ads).map(a=>({state:a.state,claimed:a.claimed}));
    assert.equal(economy.inventory.undo,4);assert.equal(economy.ledger.filter(r=>r.kind==='ad-tool').length,1);
  });
  await scenario('wrongBackupType',false,async(h,s)=>{
    await instrument(h);await h.tap('每日签到');await h.tap('领取今日签到');
    const durable=await h.saved();assert.equal(durable.economy.signIn.count,1);
    await h.page.evaluate(key=>localStorage.setItem(key+'.previous','__intentional_wrong_wx_type__'),h.key);
    await reopen(h);await h.tap('开始捕捉');await delay(100);
    const restored=await h.saved();s.signIns=restored.economy.signIn.count;
    s.playable=Boolean(restored.economy.activeSessionId);
    s.labels=(await h.labels()).map(x=>x.t).slice(-8);
    if(mode==='after')assert(s.playable,'Valid primary should open even after a backup type fault');
    assert.equal(s.signIns,1);
  });
  if(mode==='after'){
    await scenario('captureDuringVideo',true,async(h,s)=>{
      const tapNow=async(text,options)=>{
        const p=await h.label(text,options);await h.page.touchscreen.tap(Math.round(p.x),Math.round(p.y));
        s.touches.push(text);
      };
      await h.tap('开始捕捉');await h.pick(2,0,{delay:0});
      await tapNow('背包');await tapNow('测试广告获取 +1',{first:true});
      await h.label('测试广告播放中');
      const active='捕捉中 · 可继续选择',idle='选择合适颜色的捕捉球';
      const board=await h.session();await h.label(active);
      // The simulator redraws when its complete button becomes enabled after four seconds.
      // A running presentation clock would finish this catch well before the second draw.
      await h.page.waitForTimeout(4300);await h.label(active);
      await tapNow('提前关闭');await tapNow('关闭');await h.label(idle);
      const restored=await h.session();assert.deepEqual(restored.runtime,board.runtime);
      s.boardRevision=restored.revision;s.resumedAfterCancel=true;
      s.finalPixelFlights=await h.page.evaluate(()=>particleFrames.length);
      assert.ok(s.finalPixelFlights>0);
    });
    await scenario('atomicActions',false,async(h,s)=>{
      await h.tap('每日签到');await h.tap('领取今日签到');await reopen(h);await h.tap('每日签到');
      await h.tap('今天已领取');s.signIns=(await h.saved()).economy.signIn.count;assert.equal(s.signIns,1);
      await h.tap('关闭');await h.tap('开始捕捉');await h.tap('+1槽');const saved=await h.session();
      await reopen(h,'继续上次挑战');await h.tap('继续上次挑战');
      assert.deepEqual((await h.session()).runtime,saved.runtime);
      assert.equal((await h.saved()).economy.inventory.extra,2);
      await h.page.evaluate(()=>{testProbe.hide.forEach(fn=>fn());testProbe.show.forEach(fn=>fn());});
      assert.deepEqual((await h.session()).runtime,saved.runtime);
      await h.tap('⌂ 首页');await h.tap('退出挑战');await reopen(h);
      let state=await h.saved();assert.equal(state.economy.activeSessionId,null);
      s.settlement=state.settlements[saved.id].status;s.remainingEnergy=state.economy.energy.value;
      s.extraToolLedger=state.economy.ledger.filter(x=>x.kind==='tool-use'&&x.sessionId===saved.id).length;
      assert.equal(s.extraToolLedger,1);assert.equal(s.settlement,'exited');
      await h.tap('开始捕捉');
      for(const col of first.proof.path)await h.pick(col,0,{delay:25});
      // The result animation intentionally has not completed when the renderer reloads.
      const winning=await h.saved();assert.equal(winning.economy.activeSessionId,null);
      await reopen(h);state=await h.saved();s.win=state.player.completed[first.levelId];s.unlocked=state.player.unlocked[first.animalId];
      assert.deepEqual(s.win,winning.player.completed[first.levelId]);assert.ok(s.unlocked);
      assert.equal(Object.values(state.settlements).filter(x=>x.status==='won').length,1);
    });
    await scenario('rescueAndForcedRestart',true,async(h,s)=>{
      const recipe=await rescueInputs();await h.tap('开始捕捉');
      for(const col of recipe.prefix)await h.pick(col);
      await h.label('观看测试广告复活');const failed=await h.session();
      await reopen(h,'继续上次挑战');await h.tap('继续上次挑战');await h.label('观看测试广告复活');
      assert.deepEqual((await h.session()).runtime,failed.runtime);
      await h.tap('观看测试广告复活');await h.label('测试广告播放中');
      await reopen(h,'继续上次挑战');await h.tap('继续上次挑战');await h.label('观看测试广告复活');
      assert.equal((await h.session()).revives,0);
      await h.tap('观看测试广告复活');await h.label('测试广告播放中');await h.page.waitForTimeout(4250);await h.tap('完整观看');
      await h.label('捕捉槽位');const revived=await h.session();assert.equal(revived.revives,1);
      await reopen(h,'继续上次挑战');await h.tap('继续上次挑战');assert.deepEqual((await h.session()).runtime,revived.runtime);
      const state=await h.saved();s.remaining=revived.runtime.rescueSlots.filter(Boolean).map(b=>({id:b.id,n:b.n}));
      s.reviveTransactions=state.economy.ledger.filter(x=>x.kind==='revive'&&x.sessionId===failed.id).length;
      assert.equal(s.remaining.length,2);assert.equal(s.reviveTransactions,1);
    });
    await scenario('productionAds',false,async(h,s)=>{
      await h.tap('道具背包');await h.tap('广告获取 +1',{first:true});const state=await h.saved();
      s.ads=Object.keys(state.economy.ads).length;s.balance=state.economy.inventory.undo;
      s.feedback=(await h.labels()).map(x=>x.t).filter(t=>/不可用|未接入|未开放/.test(t));
      assert.equal(s.ads,0);assert.equal(s.balance,3);assert.ok(s.feedback.length);
    });
  }
  report.passed=true;
}catch(e){report.errors.push(String(e?.stack??e));throw e;}finally{
  await browser.close();await writeFile(join(output,mode+'-canvas.json'),JSON.stringify(report,null,2)+'\n');
}
