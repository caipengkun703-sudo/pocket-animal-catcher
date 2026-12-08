import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {parseAdUnits} from '../wechat-minigame/ad-config.mjs';
import {DEFAULT_CONFIG} from '../packages/economy/config.mjs';
import {videoAnalytics} from '../wechat-minigame/src/ad-analytics.mjs';

const {outputFiles}=await build({stdin:{contents:
  "export {wechatVideo} from './wechat-minigame/src/wechat-video.ts';export {rewardedAds} from './wechat-minigame/src/rewarded-ads.ts';export {OperationsSession} from './wechat-minigame/src/operations-session.ts';",
  resolveDir:process.cwd()},format:'esm',bundle:true,platform:'node',write:false});
const {wechatVideo,rewardedAds,OperationsSession}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const level=JSON.parse(readFileSync(new URL('../examples/v0236-acceptance/loss.json',import.meta.url)));
const entry={levelId:level.id,animalId:'animal-domestic-001',version:1,level};
const scenes=['revive','energy','undo','extra','grab','net'];
const units=Object.fromEntries(scenes.map(scene=>[scene,'test-double-'+scene]));
function fixture(scene){
  const storage=new Map(),config=structuredClone(DEFAULT_CONFIG);
  config.energy.initial=2;config.simulatedAds=false;
  const game=new OperationsSession([entry],storage,{config});
  assert(game.start(entry.levelId).ok);
  if(scene==='revive')for(const column of [0,0,0,0,0])assert(game.pick(column).ok);
  const closes=new Set(),errors=new Set(),calls=[];
  let onShow=async()=>{},onLoad=async()=>{};
  const host={getAppBaseInfo:()=>({SDKVersion:'3.0.0'}),createRewardedVideoAd(options){
    calls.push(options);
    return {load:()=>onLoad(),show:()=>onShow(),destroy:()=>calls.push('destroy'),onClose:f=>closes.add(f),
      offClose:f=>closes.delete(f),onError:f=>errors.add(f),offError:f=>errors.delete(f)};
  }};
  const native=wechatVideo(host,units),service=rewardedAds(game.adStore,native.adapter);
  return {native,game,service,storage,config,calls,closes,errors,show:f=>onShow=f,load:f=>onLoad=f,
    close:e=>{for(const f of closes)f(e);},error:e=>{for(const f of errors)f(e);}};
}
const turn=()=>new Promise(r=>setImmediate(r));
for(const scene of scenes)test('官方接口替身完整观看＋重复关闭＋重启 / '+scene,async()=>{
  const f=fixture(scene),id=f.game.challenge.id;
  f.native.preload(scene);
  const promise=f.service.show(scene,f.game.challenge);
  await assert.rejects(f.service.show(scene,f.game.challenge),/已有广告/);
  await turn();
  assert.equal(f.native.nativeOverlay,true);
  const callback=[...f.closes][0];
  callback({isEnded:true});callback({isEnded:true});
  const result=await promise;
  assert.equal(result.status,'rewarded');
  assert.deepEqual(f.calls,[{adUnitId:units[scene],multiton:true},'destroy']);
  assert.equal(f.closes.size+f.errors.size,0);
  const restored=new OperationsSession([entry],f.storage,{config:f.config});
  assert.equal(restored.economy.ads[result.id].challengeId,id);
  assert.equal(restored.economy.ads[result.id].provider,'platform');
  assert.equal(restored.economy.ledger.filter(x=>x.id===result.id).length,1);
  if(scene==='energy')assert.equal(restored.getEnergy().value,4);
  else if(scene==='revive'){assert.equal(restored.challenge.revives,1);assert.equal(restored.challenge.runtime.rescueSlots.filter(Boolean).length,2);}
  else assert.equal(restored.stats.inventory[scene],4);
});
for(const [key,status] of [['early','closed'],['missing','closed'],['no-fill','load-failed'],['network','load-failed'],['show','play-failed'],['cancel','closed']]){
  test('官方接口替身异常不领奖 / '+key,async()=>{
    const f=fixture('energy');
    if(key==='no-fill'||key==='network')f.load(async()=>{throw {errCode:key==='no-fill'?1004:1000};});
    if(key==='show')f.show(async()=>{throw Error('show rejected');});
    const promise=f.service.show('energy',f.game.challenge);
    if(key==='cancel')f.service.cancel();
    await turn();
    if(key==='early'||key==='missing')f.close(key==='early'?{isEnded:false}:undefined);
    const r=await promise;assert.equal(r.status,status);assert.equal(f.game.getEnergy().value,2);
    assert.equal(f.game.economy.ledger.filter(x=>x.kind==='ad-energy').length,0);
    assert.deepEqual(f.game.economy.adDays,{});
    if(key==='no-fill')assert.match(f.native.failure,/暂无/);
  });
}
test('关闭早于 show Promise 完成必须等到展示成功且明确完整观看',async()=>{
  const f=fixture('undo');
  f.show(async()=>f.close({isEnded:true}));
  assert.equal((await f.service.show('undo',f.game.challenge)).status,'rewarded');
});
test('缺广告位、旧基础库、API 缺失及配置错误安全降级',()=>{
  for(const host of [{},{createRewardedVideoAd(){throw Error('unexpected');},getAppBaseInfo:()=>({SDKVersion:'2.7.9'})}]){
    assert(wechatVideo(host,units).adapter.unavailable('energy'));
  }
  assert(wechatVideo({createRewardedVideoAd(){},getAppBaseInfo:()=>({SDKVersion:'3.0.0'})},{}).adapter.unavailable('energy'));
  assert.deepEqual(parseAdUnits('{"energy":""}'),{});assert.throws(()=>parseAdUnits('{"energy":true}'));
});
test('独立统计空间区分模拟与平台，自愿本地导出，重复事件去重',async()=>{
  let seq=0;const storage=new Map(),analytics=videoAnalytics(storage,false,()=>String(++seq));
  analytics.record('rewarded','energy','example',null,'platform');analytics.record('rewarded','energy','example',null,'platform');
  const data=await analytics.exportData();assert.equal(data.events.length,1);assert.equal(data.events[0].params.provider,'platform');
  assert.equal(data.events[0].gameVersion,'0.27.0');assert.match(await analytics.exportData('csv'),/reward_video/);
});
test('系统广告遮罩保持独立于前后台变化，取消加载会释放资源并忽略迟到回调',async()=>{
  const f=fixture('undo');let releaseLoad;
  f.load(()=>new Promise(resolve=>{releaseLoad=resolve;}));
  const outcome=f.service.show('undo',f.game.challenge);await turn();
  assert.equal(f.native.nativeOverlay,false);f.service.cancel();assert.equal((await outcome).status,'closed');
  releaseLoad();await turn();assert.equal(f.game.stats.inventory.undo,3);assert.equal(f.closes.size,0);
});
test('请求中强制重开只关闭未确认流水，不发放道具',async()=>{
  const f=fixture('net');
  const shown=f.service.show('net',f.game.challenge);await turn();
  const restored=new OperationsSession([entry],f.storage,{config:f.config});
  assert.equal(Object.values(restored.economy.ads)[0].state,'closed');assert.equal(restored.stats.inventory.net,3);
  f.service.cancel();await shown;
});
test('增加槽位的使用次数跟随当前挑战流水，撤销棋盘后也不会再次扣除库存',()=>{
  const f=fixture('extra');
  assert(f.game.pick(0).ok);assert(f.game.tool('extra').ok);assert(f.game.tool('undo').ok);
  assert.equal(f.game.runtime.extraMode,0);
  assert.equal(f.game.tool('extra').ok,false);assert.equal(f.game.stats.inventory.extra,2);
});

for (const scene of scenes) {
  for (const [fault,expected] of [['early','closed'],['load','load-failed'],['no-fill','load-failed'],['show','play-failed']]) {
    test('Stage4 / '+scene+' / '+fault+' never credits any asset',async()=>{
      const f=fixture(scene);
      const assets=()=>structuredClone([f.game.stats.inventory,f.game.getEnergy().value,f.game.challenge.revives,f.game.economy.adDays]);
      const before=assets();
      if(fault==='load'||fault==='no-fill')f.load(async()=>{throw {errCode:fault==='load'?1000:1004};});
      if(fault==='show')f.show(async()=>{throw {errCode:1003};});
      const pending=f.service.show(scene,f.game.challenge);
      await turn();
      if(fault==='early')f.close({isEnded:false});
      const result=await pending;
      assert.equal(result.status,expected);
      assert.deepEqual(assets(),before);
      assert.equal(f.game.economy.ads[result.id].scene,scene);
      assert.equal(f.game.economy.ads[result.id].claimed,false);
      assert.equal(f.game.economy.ledger.some(row=>row.id===result.id),false);
      assert.equal(f.native.nativeOverlay,false);
      if(fault==='no-fill')assert.match(f.native.failure,/暂无可用视频/);
    });
  }
}
