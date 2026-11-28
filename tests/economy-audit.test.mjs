import test from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {DEFAULT_CONFIG,copy,assertConfig} from '../packages/economy/config.mjs';
import {newEconomy,assertEconomy,reduceEconomy} from '../packages/economy/model.mjs';
import {openEconomy} from '../packages/economy/store.mjs';
import {createAdService} from '../packages/economy/ad-service.mjs';
import {openOperations,DATABASE} from '../packages/operations/store.mjs';
import {emptyLibrary,emptyPlayer} from '../packages/operations/model.mjs';
import {runtimeFor,settleRuntime} from '../packages/runtime-rescue/index.mjs';
import {operatingFixture} from './operations-fixtures.mjs';

const now=new Date(2026,10,28,12).getTime();
async function raw(indexedDB,storeName){return new Promise((ok,no)=>{const q=indexedDB.open(DATABASE,2);q.onerror=()=>no(q.error);q.onsuccess=()=>{const db=q.result,r=db.transaction(storeName).objectStore(storeName).get('current');r.onerror=()=>{db.close();no(r.error);};r.onsuccess=()=>{db.close();ok(r.result);};};});}
async function adReceipt(store,id,scene='net'){await store.dispatch({type:'ad-begin',id,scene});await store.dispatch({type:'ad-state',id,state:'playing'});await store.dispatch({type:'ad-state',id,state:'completed'});}
async function fixture(indexedDB){const ops=await openOperations({indexedDB});const w=await operatingFixture();const saved=await ops.saveWorkspace(w,0);await ops.publish(saved.revision);ops.close();return w;}

test('audit: configuring operations before first play does not create any player or starter grant',async()=>{
  const indexedDB=new IDBFactory();let migratedReads=0;
  const store=await openEconomy({indexedDB,now:()=>now,legacy:()=>{migratedReads++;return null;}});
  assert.equal((await store.readConfig()).config.revision,0);
  const config=copy(DEFAULT_CONFIG);config.energy.initial=2;config.initialTools={undo:7,extra:8,grab:9,net:10};
  await store.saveConfig(config,0);await store.readConfig();
  assert.equal(await raw(indexedDB,'economy'),undefined);assert.equal(await raw(indexedDB,'player'),undefined);assert.equal(migratedReads,0);
  const first=await store.read();assert.equal(first.state.energy.value,2);assert.deepEqual(first.state.inventory,config.initialTools);assert.equal(migratedReads,1);store.close();
});
test('audit: configuration editing leaves existing runtime, rewards and collection byte-equivalent',async()=>{
  const indexedDB=new IDBFactory(),store=await openEconomy({indexedDB,now:()=>now});await store.read();const before=await raw(indexedDB,'economy');
  const config=copy(DEFAULT_CONFIG);config.energy.maximum=7;await store.saveConfig(config,0);await store.readConfig();
  assert.deepEqual(await raw(indexedDB,'economy'),before);assert.equal(await raw(indexedDB,'player'),undefined);store.close();
});
test('audit: legacy migration remains lazy after config editing and executes once after reopen',async()=>{
  const indexedDB=new IDBFactory(),legacy={undo:0,extra:8,grab:2,net:11};let calls=0;
  const store=await openEconomy({indexedDB,now:()=>now,legacy:()=>{calls++;return legacy;}});await store.readConfig();await store.saveConfig(copy(DEFAULT_CONFIG),0);
  assert.deepEqual((await store.read()).state.inventory,legacy);await store.read();assert.equal(calls,1);store.close();
  const reopened=await openEconomy({indexedDB,now:()=>now,legacy:()=>{throw Error('old corrupted JSON must be ignored after migration');}});
  assert.deepEqual((await reopened.read()).state.inventory,legacy);reopened.close();
});
test('audit: invalid old JSON fails first initialization atomically and never overwrites the old raw source',async()=>{
  const indexedDB=new IDBFactory(),store=await openEconomy({indexedDB,now:()=>now,legacy:()=>JSON.parse('{')});
  await assert.rejects(store.read(),/旧版正式道具库存无法解析/);assert.equal(await raw(indexedDB,'economy'),undefined);store.close();
});
test('audit: legacy stock missing later-introduced tools uses the historical one-item default',()=>{
  assert.deepEqual(newEconomy(DEFAULT_CONFIG,now,{undo:0,extra:4}).inventory,{undo:0,extra:4,grab:1,net:1});
  for(const invalid of [0,false,[],{undo:0,extra:4,grab:null}])assert.throws(()=>newEconomy(DEFAULT_CONFIG,now,invalid));
});
test('audit: reward config rejects arrays, sparse cycles and unsupported sign-in badges',()=>{
  for(const patch of [c=>c.signIn[0].tools=[],c=>delete c.signIn[2],c=>delete c.milestones[2],c=>c.signIn[0].badge=true,c=>c.initialTools.bad=3]){
    const c=copy(DEFAULT_CONFIG);patch(c);assert.throws(()=>assertConfig(c));
  }
});
test('audit: malformed dates, future anchors, duplicate ledger rows and impossible counters are rejected',()=>{
  for(const patch of [s=>s.signIn.lastDay=20260230,s=>s.energy.anchor=now+1,s=>s.ledger.push(copy(s.ledger[0])),s=>s.adDays['20261128']=2,s=>s.milestones['forest-5']={at:now,count:5},s=>s.badges=['x','x']]){
    const s=newEconomy(DEFAULT_CONFIG,now);patch(s);assert.throws(()=>assertEconomy(s));
  }
});
test('audit: a confirmed but not yet claimed ad recovers once from persisted state after a reload',async()=>{
  const indexedDB=new IDBFactory(),first=await openEconomy({indexedDB,now:()=>now});await adReceipt(first,'crash-window');first.close();
  const next=await openEconomy({indexedDB,now:()=>now});const recovered=await next.read();assert.deepEqual(recovered.result.recoveredRewards,['crash-window']);assert.equal(recovered.state.inventory.net,4);
  await next.dispatch({type:'ad-claim',id:'crash-window'});assert.equal((await next.read()).state.inventory.net,4);next.close();
});
test('audit: expired completed energy ad is reported on recovery without a grant',async()=>{
  const indexedDB=new IDBFactory();let clock=now;const store=await openEconomy({indexedDB,now:()=>clock});const c=copy(DEFAULT_CONFIG);c.energy.initial=0;await store.saveConfig(c,0);
  await adReceipt(store,'expired','energy');clock+=86400000;const r=await store.read();assert.equal(r.state.ads.expired.claimed,false);assert.match(r.state.ads.expired.rewardError,/跨日/);assert.equal(r.result.unavailableRewards.length,1);assert.ok(!r.state.ledger.some(l=>l.id==='expired'));store.close();
});
test('audit: recovering an overflowing reward leaves inventory and energy untouched',async()=>{
  const indexedDB=new IDBFactory(),store=await openEconomy({indexedDB,now:()=>now,legacy:{undo:1,extra:1,grab:1,net:1000000}});await adReceipt(store,'overflow');const before=await raw(indexedDB,'economy');const after=await store.read();
  assert.deepEqual(after.state.inventory,before.inventory);assert.deepEqual(after.state.energy,before.energy);assert.match(after.state.ads.overflow.rewardError,/上限/);assert.deepEqual(after.state.ledger,before.ledger);store.close();
});
test('audit: duplicate persistent playing/completed callbacks are harmless before and after grant',async()=>{
  const store=await openEconomy({indexedDB:new IDBFactory(),now:()=>now});await store.dispatch({type:'ad-begin',id:'duplicates',scene:'undo'});
  await Promise.all([1,2,3].map(()=>store.dispatch({type:'ad-state',id:'duplicates',state:'playing'})));
  await Promise.all([1,2].map(()=>store.dispatch({type:'ad-state',id:'duplicates',state:'completed'})));
  await store.dispatch({type:'ad-claim',id:'duplicates'});await store.dispatch({type:'ad-state',id:'duplicates',state:'completed'});
  assert.equal((await store.read()).state.inventory.undo,4);store.close();
});
test('audit: parallel adapter playing callbacks share one transaction and produce one reward',async()=>{
  const store=await openEconomy({indexedDB:new IDBFactory(),now:()=>now});
  const service=createAdService(store,{async play({onState}){await Promise.all([onState('playing'),onState('playing'),onState('playing')]);return 'completed';}});
  assert.equal((await service.show('extra')).status,'rewarded');assert.equal((await store.read()).state.inventory.extra,4);store.close();
});
test('audit: thrown loading/playing adapters persist failures and cannot strand a rewardable receipt',async()=>{
  for(const playing of [false,true]){
    const store=await openEconomy({indexedDB:new IDBFactory(),now:()=>now}),service=createAdService(store,{async play({onState}){if(playing)await onState('playing');throw Error('adapter failed');}});
    const result=await service.show('grab');assert.equal(result.status,playing?'play-failed':'load-failed');const r=await store.read();assert.equal(r.state.ads[result.id].state,result.status);assert.equal(r.state.inventory.grab,3);assert.equal(service.busy,false);store.close();
  }
});
test('audit: adapter claiming completion without entering playback fails without issuing a reward',async()=>{
  const store=await openEconomy({indexedDB:new IDBFactory(),now:()=>now}),service=createAdService(store,{async play(){return 'completed';}});
  const result=await service.show('net');assert.equal(result.status,'load-failed');assert.equal((await store.read()).state.inventory.net,3);store.close();
});
test('audit: cancel resolves even when an adapter ignores AbortSignal; late callbacks cannot reward',{timeout:2000},async()=>{
  const store=await openEconomy({indexedDB:new IDBFactory(),now:()=>now});let ready,complete,onState;
  const entered=new Promise(resolve=>ready=resolve),service=createAdService(store,{play(args){onState=args.onState;ready();return new Promise(resolve=>complete=resolve);}});
  const running=service.show('undo');await entered;await assert.rejects(service.show('net'),/已有广告/);service.cancel();const result=await running;assert.equal(result.status,'closed');assert.equal(service.busy,false);
  await onState('playing');complete('completed');await Promise.resolve();assert.equal((await store.read()).state.inventory.undo,3);store.close();
});
test('audit: concurrent terminal settlement from separate connections charges only once',async()=>{
  const indexedDB=new IDBFactory(),w=await fixture(indexedDB),a=await openEconomy({indexedDB,now:()=>now}),b=await openEconomy({indexedDB,now:()=>now});const c=copy(DEFAULT_CONFIG);c.energy.protectedLevels=0;await a.saveConfig(c,0);
  const begin=await a.dispatch({type:'begin',id:'concurrent-session',levelId:w.entries[0].levelId});await a.dispatch({type:'checkpoint',sessionId:'concurrent-session',expectedRevision:0,runtime:begin.result.session.runtime,started:true});
  await Promise.all([a,b].map(s=>s.dispatch({type:'finish',sessionId:'concurrent-session',expectedRevision:1,status:'exited'})));
  const final=await a.read();assert.equal(final.state.energy.value,4);assert.equal(final.state.ledger.filter(l=>l.kind==='settlement').length,1);a.close();b.close();
});
test('audit: exiting after logical win but before visual completion records a free win',async()=>{
  const w=await operatingFixture(),c=copy(DEFAULT_CONFIG);c.energy.protectedLevels=0;let player=emptyPlayer(),state=null;
  function run(action){const r=reduceEconomy(state,action,{config:c,library:w,player,now});state=r.state;player=r.player;return r;}
  const begin=run({type:'begin',id:'visual-win',levelId:w.entries[0].levelId}),s=begin.result.session;let runtime=s.runtime;
  for(let i=0;i<3;i++)runtime.slots[i]={...runtime.queue[i].shift(),serial:i+1,ready:true};runtime=settleRuntime(runtimeFor(s.level),runtime).state;
  run({type:'checkpoint',sessionId:s.id,runtime,started:true});const final=run({type:'finish',sessionId:s.id,status:'exited'});
  assert.equal(final.result.status,'won');assert.equal(state.energy.value,5);assert.equal(state.sessions[s.id].energyCharged,0);assert.equal(Object.keys(player.unlocked).length,1);
});
test('audit: invalid active-session links and mismatched saved level identities fail validation',async()=>{
  const w=await operatingFixture(),ctx={library:w,player:emptyPlayer(),now},r=reduceEconomy(null,{type:'begin',id:'valid-session',levelId:w.entries[0].levelId},ctx);
  for(const patch of [s=>s.activeSessionId=null,s=>s.sessions['valid-session'].levelId='different-level',s=>s.sessions['valid-session'].history=[{}],s=>s.sessions['valid-session'].reviveLimit=-1]){const s=copy(r.state);patch(s);assert.throws(()=>assertEconomy(s));}
});
