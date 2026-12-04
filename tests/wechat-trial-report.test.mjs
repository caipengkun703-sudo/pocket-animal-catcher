import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {videoAnalytics} from '../wechat-minigame/src/ad-analytics.mjs';
const bundle=await build({entryPoints:['wechat-minigame/src/trial-report.ts'],bundle:true,format:'esm',write:false});
const {trialClock,trialHistory}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
test('体验前台计时跨重启，排除后台和广告，重复通知不增加时长',()=>{
  const storage=new Map();let tick=5;
  const clock=trialClock(storage,()=>100,()=>tick);
  clock.setRunning(true);tick+=530;clock.setRunning(true);clock.setRunning(false);
  tick+=9000;clock.setRunning(false);clock.setRunning(true);tick+=40;
  assert.deepEqual(clock.snapshot(),{since:100,launches:1,foregroundMs:570,saved:true});
  const again=trialClock(storage,()=>22000,()=>tick);
  assert.deepEqual(again.snapshot(),{since:100,launches:2,foregroundMs:570,saved:true});
});
test('损坏的计时记录保留；临时写入异常可在下次恢复',()=>{
  const map=new Map();let fail=true;
  const storage={get:k=>map.get(k),set:(k,v)=>{if(fail)throw Error();map.set(k,v);}};
  const c=trialClock(storage,()=>10,()=>7);
  assert.equal(c.snapshot().saved,false);fail=false;assert.equal(c.snapshot().saved,true);
  const [key]=map.keys();map.set(key,'broken');
  assert.equal(trialClock(storage).snapshot().saved,false);assert.equal(map.get(key),'broken');
});
test('按观察窗口统计首次挑战、失败重试、重玩、道具、救援和收藏，导出不暴露局面',()=>{
  const row=(id,createdAt,status,extra={})=>({id,levelId:'six',version:3,createdAt,status,revives:0,...extra});
  const data={player:{unlocked:{a:{levelId:'six',firstAt:new Date(30).toISOString()}}},
    settlements:{old:row('old',5,'won'),one:row('one',11,'lost',{settledAt:17,energyCharged:1}),
      two:row('two',20,'won',{settledAt:30,revives:1})},
    economy:{sessions:{three:row('three',35,'active',{runtime:{cells:[1]}})},ledger:[
      {kind:'tool-use',tool:'undo',sessionId:'old',at:6},{kind:'tool-use',tool:'net',sessionId:'two',at:25}]}};
  const r=trialHistory(data,10);
  assert.deepEqual(r.firstObservedResults,{six:'lost'});
  assert.deepEqual(r.totals,{entries:3,wins:1,losses:1,exits:0,retries:1,rescues:1});
  assert.deepEqual(r.toolUses,[{challengeId:'two',tool:'net',at:25}]);assert.equal(r.newCollections[0].animalId,'a');
  assert.equal(r.attempts[2].replay,true);assert.equal(r.attempts[2].endedAt,null);
  assert.equal(r.attempts[0].energyCharged,1);assert(!JSON.stringify(r).includes('runtime'));
});
test('正式体验版匿名启动、前后台和客户端异常记录可导出',async()=>{
  let id=0;const data=new Map(), service=videoAnalytics(data,false,()=>'anonymous-'+(++id),'0.28.0');
  for(const type of ['game_launch','game_background','game_foreground'])assert(service.event(type));
  assert(service.event('client_error',{kind:'promise'}));
  const {events}=await service.exportData('json');
  assert.deepEqual(events.map(e=>e.type),['game_launch','game_background','game_foreground','client_error']);
  assert(events.every(e=>e.gameVersion==='0.28.0'&&e.playerId===events[0].playerId));
});
