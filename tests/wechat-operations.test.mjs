import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {DEFAULT_CONFIG} from '../packages/economy/config.mjs';
import {assertEconomy} from '../packages/economy/model.mjs';
import {createAdService} from '../packages/economy/ad-service.mjs';
const bundle=async file=>{
  const {outputFiles}=await build({entryPoints:[fileURLToPath(new URL(file,import.meta.url))],bundle:true,platform:'node',format:'esm',write:false});
  return import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
};
const {OperationsSession}=await bundle('../wechat-minigame/src/operations-session.ts');
const {GameSession,SAVE_KEY}=await bundle('../wechat-minigame/src/session.ts');
const {OPERATIONS_KEY}=await bundle('../wechat-minigame/src/operations-save.ts');
const read=file=>JSON.parse(readFileSync(new URL(file,import.meta.url),'utf8'));
const first=read('../campaign/v0251/stage1/levels/001.json');
const loss=read('../examples/v0236-acceptance/loss.json');
const levels=Array.from({length:7},(_,i)=>({
  levelId:'wx-ops-fixture-'+i,animalId:'animal-domestic-'+String(i+1).padStart(3,'0'),version:1,
  level:{...loss,id:'wx-ops-fixture-'+i,order:i+1}
}));
const winPath=[0,0,0,0,0];
const ok=result=>assert.equal(result.ok,true,result.message);
const paid=levels[5],fixed=new Date(2026,8,19,12).getTime();
const memory=(done=0)=>{
  const data=new Map();
  if(done)data.set(SAVE_KEY,JSON.stringify({version:1,stats:{completed:levels.slice(0,done).map(e=>e.levelId),
    collected:levels.slice(0,done).map(e=>e.animalId),inventory:{...DEFAULT_CONFIG.initialTools}},active:null}));
  return data;
};
function fail(s,e=levels[0]){
  ok(s.start(e.levelId));for(const c of winPath)ok(s.pick(c));
  assert.equal(s.outcome,'lose');assert.equal(s.rescuePending,true);
}
function make(data=memory(),now=()=>fixed,config=DEFAULT_CONFIG){return new OperationsSession(levels,data,{now,config});}
const mock=terminal=>({kind:'simulated',async play({onState}){if(terminal!=='load-failed')await onState('playing');return terminal;}});

test('微信运营：V1活动棋盘、撤销历史、库存迁移一次且源档保留',()=>{
  const store=memory(),old=new GameSession([first],store);
  ok(old.start(first.levelId));ok(old.tool('extra'));ok(old.pick(first.proof.path[0]));
  const v1=store.get(SAVE_KEY),expected=structuredClone(old.runtime);
  const migrated=new OperationsSession([first],store);
  ok(migrated.resume());assert.deepEqual(migrated.runtime,expected);assert.deepEqual(migrated.stats.inventory,old.stats.inventory);
  ok(migrated.tool('undo'));assert.equal(migrated.stats.inventory.undo,2);
  const reopened=new OperationsSession([first],store);
  ok(reopened.resume());assert.deepEqual(reopened.stats,migrated.stats);assert.deepEqual(reopened.runtime,migrated.runtime);
  assert.equal(store.get(SAVE_KEY),v1);assert.equal(reopened.economy.ledger.filter(x=>x.kind==='migration').length,1);
});

test('微信运营：当前挑战仅在有效退出时扣一次，离线恢复、上限和倒计时引用正式配置',()=>{
  const store=memory(5);let time=fixed,s=make(store,()=>time);
  assert.equal(s.getEnergy().value,5);ok(s.start(paid.levelId));ok(s.exitChallenge());assert.equal(s.getEnergy().value,5);
  ok(s.start(paid.levelId));ok(s.pick(0));const id=s.challenge.id;
  s=make(store,()=>time);ok(s.resume());assert.equal(s.challenge.id,id);ok(s.exitChallenge());ok(s.exitChallenge());assert.equal(s.getEnergy().value,4);
  time+=5*60000;assert.equal(s.getEnergy().remainingMs,5*60000);time+=90*60000;s=make(store,()=>time);assert.equal(s.getEnergy().value,5);
  assert.equal(s.economy.ledger.filter(r=>r.id==='settle-'+id).length,1);
});

test('微信运营：零体力拦截、前五关保护、免费重玩与关闭体力系统',()=>{
  const config=structuredClone(DEFAULT_CONFIG);config.energy.initial=0;
  const store=memory(5),s=make(store,()=>fixed,config);
  assert.equal(s.start(paid.levelId).ok,false);fail(s,levels[4]);ok(s.abandonRescue());assert.equal(s.getEnergy().value,0);
  const f=make(memory(),()=>fixed,config);fail(f);ok(f.abandonRescue());assert.equal(f.economy.ledger.at(-1).energy,0);
  const replay=make(memory(6),()=>fixed,config);ok(replay.start(paid.levelId));assert.equal(replay.challenge.chargeable,false);
  const free=make(store,()=>fixed,{...config,energy:{...config.energy,enabled:false}});ok(free.start(paid.levelId));assert.equal(free.challenge.chargeable,false);
});

test('历史七日周期领取记录跨重启与日期回拨保留，新版不提供签到奖励',async()=>{
  const historical=read('./fixtures/player-v0263-signin.json'),data=memory();
  data.set(OPERATIONS_KEY,JSON.stringify(historical));
  for(const time of [fixed,fixed+86400000,fixed-86400000]){
    const s=make(data,()=>time);
    assert.equal(s.signIn,undefined);
    assert.equal(Object.hasOwn(s.presentation(),'signIn'),false);
    await assert.rejects(s.adStore.dispatch({type:'sign-in'}));
    assert.deepEqual(s.economy.signIn,historical.economy.signIn);
    assert.deepEqual(s.economy.ledger,historical.economy.ledger);
    assert.deepEqual(s.stats.inventory,{undo:5,extra:5,grab:5,net:5});
  }
});

test('微信运营：图鉴唯一动物计数，分分类按次领取，旧收藏保留',()=>{
  const store=memory(5),s=make(store);
  assert.equal(s.getMilestones('forest')[0].status,'locked');assert.equal(s.getMilestones('domestic')[0].status,'available');
  ok(s.claimMilestone('domestic-5'));assert.equal(s.stats.inventory.undo,4);
  assert.equal(s.claimMilestone('domestic-5').ok,false);assert.equal(make(store).claimMilestone('domestic-5').ok,false);
  assert.equal(make(store).getMilestones('domestic')[0].status,'claimed');assert.equal(make(store).stats.collected.length,5);
});

test('微信运营：四种道具和真实捕捉网像素，取消、无效操作、重复操作不扣库存',()=>{
  const store=memory(),s=new OperationsSession([first],store);
  ok(s.start(first.levelId));assert.equal(s.tool('undo').ok,false);const before=structuredClone(s.runtime);
  ok(s.tool('grab'));ok(s.tool('grab'));assert.equal(s.stats.inventory.grab,3);ok(s.tool('grab'));ok(s.pick(0,2));
  ok(s.tool('undo'));assert.deepEqual(s.runtime,before);ok(s.tool('extra'));assert.equal(s.tool('extra').ok,false);
  const turn=s.tool('net');ok(turn);assert.ok(turn.net.pixels.length>0);
  for(const i of turn.net.pixels){assert.equal(before.grid[i],turn.net.color);assert.equal(s.runtime.grid[i],-1);}
  assert.deepEqual(s.stats.inventory,{grab:2,extra:2,undo:2,net:2});
  assert.deepEqual(new OperationsSession([first],store).stats.inventory,s.stats.inventory);
});

test('微信运营：救援转移两个真实槽，双区并行、像素归属及复活通关结算',async()=>{
  const store=memory(5),s=make(store);
  fail(s,paid);const id=s.challenge.id,inventory={...s.stats.inventory};assert.equal(s.getEnergy().value,5);
  const ad=createAdService(s.adStore,mock('completed'));const r=await ad.show('revive',s.challenge);
  assert.equal(r.status,'rewarded');assert.equal(s.outcome,'play');assert.equal(s.challenge.revives,1);
  assert.equal((await s.adStore.dispatch({type:'ad-claim',id:r.id})).result.alreadyClaimed,true);
  assert.deepEqual(s.runtime.rescueSlots.map(b=>b.id),[1,2]);assert.equal(s.runtime.slots.filter(Boolean).length,3);
  const e=[];
  for(const col of [0,1,1,1]){const result=s.pick(col);ok(result);e.push(...result.events);}
  assert.equal(new Set(e.map(x=>x.pixel)).size,e.length);assert.deepEqual(new Set(e.map(x=>x.zone)),new Set(['normal','rescue']));
  assert.equal(s.firstCatch,true);assert.equal(s.outcome,'win');assert.ok(s.stats.collected.includes(paid.animalId));assert.equal(s.getEnergy().value,5);
  assert.deepEqual(s.stats.inventory,inventory);assert.equal((await make(store).adStore.dispatch({type:'ad-claim',id:r.id})).result.alreadyClaimed,true);
  const persisted=JSON.parse(store.get(OPERATIONS_KEY));
  assert.equal(persisted.settlements[id].status,'won');assert.equal(persisted.settlements[id].revives,1);assertEconomy(persisted.economy);
  // Repeat using shared proof with a tool on an already captured animal.
  ok(s.start(paid.levelId));ok(s.tool('extra'));for(const c of [1,1,1,0,0,0,0,0,0])ok(s.pick(c));
  assert.equal(s.outcome,'win');assert.equal(s.firstCatch,false);
});

test('微信运营：待救援重启、拒绝广告后放弃、同一会话唯一最终扣费',async()=>{
  const store=memory(5),s=make(store);fail(s,paid);
  const resumed=make(store);ok(resumed.resume());assert.equal(resumed.rescuePending,true);
  for(const terminal of ['closed','load-failed','play-failed']){
    const r=await createAdService(resumed.adStore,mock(terminal)).show('revive',resumed.challenge);
    assert.equal(r.status,terminal);assert.equal(resumed.rescuePending,true);assert.equal(resumed.challenge.revives,0);
  }
  ok(resumed.abandonRescue());assert.equal(resumed.abandonRescue().ok,false);assert.equal(resumed.getEnergy().value,4);
  const reloaded=make(store);assert.equal(reloaded.resumable,false);assert.equal(reloaded.getEnergy().value,4);
});

test('微信运营：广告完整观看后补充道具与体力，回调幂等，生产默认禁止模拟',async()=>{
  const store=memory(5),s=make(store);ok(s.start(paid.levelId));ok(s.pick(0));ok(s.exitChallenge());
  assert.equal((await createAdService(s.adStore,mock('completed')).show('energy')).status,'rewarded');
  assert.equal(s.getEnergy().value,5);assert.equal(s.presentation().energy.adUsed,1);
  const ad=await createAdService(s.adStore,mock('completed')).show('net');assert.equal(s.stats.inventory.net,4);
  await s.adStore.dispatch({type:'ad-claim',id:ad.id});assert.equal(s.stats.inventory.net,4);
  const prod=new OperationsSession(levels,memory());
  await assert.rejects(createAdService(prod.adStore,mock('completed')).show('undo'),/关闭/);
  assert.equal(prod.stats.inventory.undo,3);
});

test('微信运营：写入失败回滚棋盘及库存，主档损坏回退，双份损坏保留原件',()=>{
  const data=memory();let reject=false;
  const storage={get:k=>data.get(k),set:(k,v)=>{if(reject&&k===OPERATIONS_KEY)throw Error('quota');data.set(k,v);}};
  const s=new OperationsSession([first],storage);ok(s.start(first.levelId));
  const before=structuredClone(s.runtime);reject=true;assert.equal(s.tool('extra').ok,false);
  assert.deepEqual(s.runtime,before);assert.equal(s.stats.inventory.extra,3);
  reject=false;ok(s.tool('extra'));data.set(OPERATIONS_KEY,'broken');const r=new OperationsSession([first],storage);
  assert.match(r.notice,/恢复/);ok(r.resume());assert.deepEqual(r.runtime,before);assert.equal(r.stats.inventory.extra,3);
  data.set(OPERATIONS_KEY,'broken');data.set(OPERATIONS_KEY+'.previous','also broken');
  const broken=new OperationsSession([first],storage);assert.equal(broken.start(first.levelId).ok,false);assert.equal(broken.claimMilestone('domestic-5').ok,false);
  assert.equal(data.get(OPERATIONS_KEY),'broken');assert.equal(data.get(OPERATIONS_KEY+'.previous'),'also broken');
});


test('微信运营：已完整播放但奖励未提交时再启动只补发一次，未完成观看绝不补发',async()=>{
  const store=memory(),s=make(store);
  await s.adStore.dispatch({type:'ad-begin',id:'complete',scene:'net',provider:'simulated'});
  await s.adStore.dispatch({type:'ad-state',id:'complete',state:'playing'});
  await s.adStore.dispatch({type:'ad-state',id:'complete',state:'completed'});
  await s.adStore.dispatch({type:'ad-begin',id:'interrupted',scene:'net',provider:'simulated'});
  await s.adStore.dispatch({type:'ad-state',id:'interrupted',state:'playing'});
  assert.equal(s.stats.inventory.net,3);
  const restored=make(store);assert.equal(restored.stats.inventory.net,4);
  assert.equal(restored.economy.ads.complete.claimed,true);assert.equal(restored.economy.ads.interrupted.claimed,false);
  assert.equal(make(store).stats.inventory.net,4);
});

test('微信运营：新旧存档分键且支持超过单键容量的分块记录，中途中断不破坏可恢复代际',async()=>{
  const {SaveJournal}=await bundle('../wechat-minigame/src/operations-save.ts');
  const data=memory(5),live=make(data);ok(live.start(paid.levelId));
  const snapshot=JSON.parse(data.get(OPERATIONS_KEY));
  snapshot.legacyCollected=Array.from({length:4000},(_,i)=>'older-release-animal-'+i+'-art-preserved-in-intact-player-ledger');
  let limit=Infinity,writes=0;
  const storage={get:k=>data.get(k),set:(k,v)=>{if(++writes===limit)throw Error('interrupted');assert.ok(v.length<=160000);data.set(k,v);}};
  const journal=new SaveJournal(storage);journal.read();journal.write(snapshot);
  assert.equal(JSON.parse(data.get(OPERATIONS_KEY)).type,'wx-chunks');
  const stored=new SaveJournal(storage).read();assert.deepEqual(stored,snapshot);
  const changed=structuredClone(snapshot);changed.legacyCollected.push('new-id');
  writes=0;limit=2;assert.throws(()=>journal.write(changed),/interrupted/);
  assert.deepEqual(new SaveJournal(storage).read(),snapshot);limit=Infinity;
  journal.write(changed);const primary=data.get(OPERATIONS_KEY);data.set(OPERATIONS_KEY,'invalid');
  const restored=new SaveJournal(storage);assert.deepEqual(restored.read(),snapshot);assert.ok(restored.recovered);
  data.set(OPERATIONS_KEY,primary);assert.deepEqual(new SaveJournal(storage).read(),changed);
});

test('微信运营：体力广告第五次后限制、下一自然日恢复且不跨日期补领',async()=>{
  const config=structuredClone(DEFAULT_CONFIG);config.energy.initial=0;config.energy.maximum=100;config.energy.intervalMinutes=60;
  const store=memory();let at=fixed;const s=make(store,()=>at,config),ad=createAdService(s.adStore,mock('completed'));
  for(let i=0;i<5;i++)assert.equal((await ad.show('energy')).status,'rewarded');
  assert.equal(s.getEnergy().value,10);await assert.rejects(ad.show('energy'),/额度|次数/);
  assert.equal(make(store,()=>at,config).presentation().energy.adUsed,5);
  at+=86400000;assert.equal(s.presentation().energy.adUsed,0);assert.equal((await ad.show('energy')).status,'rewarded');
});

test('微信运营：每个图鉴分类到25种可领徽章和四项道具，重启仍为已领取',()=>{
  const entries=Array.from({length:25},(_,i)=>({...levels[0],animalId:'animal-domestic-'+String(i+1).padStart(3,'0'),levelId:'wx-all-'+i,level:{...loss,id:'wx-all-'+i,order:i+1}}));
  const store=memory();store.set(SAVE_KEY,JSON.stringify({version:1,active:null,stats:{completed:entries.map(e=>e.levelId),collected:entries.map(e=>e.animalId),inventory:{...DEFAULT_CONFIG.initialTools}}}));
  const player=new OperationsSession(entries,store);
  for(const count of [5,10,15,20,25])ok(player.claimMilestone('domestic-'+count));
  assert.deepEqual(player.economy.badges,['domestic-collector']);assert.deepEqual(player.stats.inventory,{undo:5,extra:5,grab:5,net:5});
  const reloaded=new OperationsSession(entries,store);assert.equal(reloaded.claimMilestone('domestic-25').ok,false);
  assert.equal(reloaded.getMilestones('domestic').every(m=>m.status==='claimed'),true);
});
test('rescue is persisted independently of presentation and a restarted session settles once',()=>{
 for(const restart of [false,true]){
  const store=memory(5),options={now:()=>fixed};
  let s=new OperationsSession(levels,store,options);
  ok(s.start(paid.levelId));for(const c of winPath)ok(s.pick(c));
  assert.equal(s.rescuePending,true);assert.equal(s.outcome,'lose');assert.equal(s.getEnergy().value,5);
  if(restart){s=new OperationsSession(levels,store,options);ok(s.resume());}
  assert.equal(s.rescuePending,true);
  ok(s.abandonRescue());assert.equal(s.getEnergy().value,4);
 }
});

test('paid terminal move and debit survive immediate close without any animation callback',()=>{
 const cfg=structuredClone(DEFAULT_CONFIG);cfg.reviveLimit=0;
 const storage=memory(5),s=make(storage,()=>fixed,cfg);
 ok(s.start(paid.levelId));const id=s.challenge.id;
 for(const c of winPath)ok(s.pick(c));
 const receipt=s.economy.ledger.find(e=>e.id==='settle-'+id);
 assert.deepEqual([receipt.status,receipt.energy,receipt.energyBefore,receipt.energyAfter,receipt.policy],['lost',-1,5,4,'chargeable']);
 const relaunched=make(storage,()=>fixed,cfg);
 assert.equal(relaunched.challenge,null);assert.equal(relaunched.presentation().energy.value,4);
 ok(relaunched.start(paid.levelId));ok(relaunched.abandonRescue(id));
 assert.notEqual(relaunched.challenge.id,id);assert.equal(relaunched.getEnergy().value,4);
});
test('a silently dropped or failed final save never publishes a false failure screen or double debit',()=>{
 const backing=memory(5);let mode='ok',dropped=0;
 const storage={get:k=>backing.get(k),set:(k,v)=>{
   if(k===OPERATIONS_KEY && mode!=='ok'){
     dropped++;if(mode==='once')mode='ok';
     return;
   }
   backing.set(k,v);
 }};
 const s=make(storage);fail(s,paid);const id=s.challenge.id;
 mode='always';assert.equal(s.abandonRescue(id).ok,false);
 assert.equal(s.rescuePending,true);assert.equal(s.getEnergy().value,5);assert(dropped>=2);
 const reopened=make(storage);ok(reopened.resume());mode='once';ok(reopened.abandonRescue(id));ok(reopened.abandonRescue(id));
 const final=make(storage);assert.equal(final.getEnergy().value,4);
 assert.equal(final.economy.ledger.filter(e=>e.id==='settle-'+id).length,1);
});

for(const chunked of [false,true])test('收费挑战结算后主档损坏，单键与分块均须保留已扣体力和唯一流水 '+chunked,()=>{
  const storage=memory(5);
  if(chunked){
    make(storage);
    const snapshot=JSON.parse(storage.get(OPERATIONS_KEY));
    snapshot.legacyCollected=Array.from({length:7000},(_,i)=>'archived-animal-from-migrated-save-'+i);
    storage.set(OPERATIONS_KEY,JSON.stringify(snapshot));
  }
  const session=make(storage);fail(session,paid);
  const id=session.challenge.id;ok(session.abandonRescue(id));
  assert.equal(session.getEnergy().value,4);
  if(chunked){
    const pointer=JSON.parse(storage.get(OPERATIONS_KEY));assert.equal(pointer.type,'wx-chunks');
    storage.delete(OPERATIONS_KEY+'.'+pointer.bank+'.0');
  }else storage.set(OPERATIONS_KEY,'truncated');
  for(let boot=0;boot<2;boot++){
    const restored=make(storage);
    assert.equal(restored.getEnergy().value,4);
    assert.equal(restored.challenge,null);
    assert.equal(restored.economy.ledger.filter(r=>r.id==='settle-'+id).length,1);
  }
});
