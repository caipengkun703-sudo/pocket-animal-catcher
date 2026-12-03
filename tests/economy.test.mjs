import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {IDBFactory} from 'fake-indexeddb';
import {DEFAULT_CONFIG,copy,assertConfig} from '../packages/economy/config.mjs';
import {newEconomy,reduceEconomy,energyView,milestoneView,assertEconomy} from '../packages/economy/model.mjs';
import {openEconomy} from '../packages/economy/store.mjs';
import {createAdService} from '../packages/economy/ad-service.mjs';
import {openOperations} from '../packages/operations/store.mjs';
import {emptyPlayer,emptyLibrary} from '../packages/operations/model.mjs';
import {operatingFixture} from './operations-fixtures.mjs';
import {runtimeFor,initialRuntime,settleRuntime,assertRuntime} from '../packages/runtime-rescue/index.mjs';
const legacySave=JSON.parse(readFileSync(new URL('./fixtures/player-v0263-signin.json',import.meta.url),'utf8'));
const time=new Date(2026,10,28,12).getTime();
const library=await operatingFixture();
function setup(config=copy(DEFAULT_CONFIG),player=emptyPlayer()){
  const ctx={config,player,library:copy(library),now:time};let state=null;
  return {ctx,get state(){return state;},run(action){const r=reduceEconomy(state,action,ctx);state=r.state;ctx.player=r.player;return r;}};
}
function paid(){const c=copy(DEFAULT_CONFIG);c.energy.protectedLevels=0;return setup(c);}
function start(x,id='session-1'){return x.run({type:'begin',id,levelId:x.ctx.library.entries[0].levelId}).result.session;}
function completeAd(x,scene,id='advert-1',session){x.run({type:'ad-begin',scene,id,sessionId:session?.id,expectedRevision:session?.revision});x.run({type:'ad-state',id,state:'playing'});x.run({type:'ad-state',id,state:'completed'});return x.run({type:'ad-claim',id});}

test('economy: new player receives configured energy and three of each tool exactly once',()=>{const x=setup();x.run({type:'read'});const stock=copy(x.state.inventory);for(let i=0;i<4;i++)x.run({type:'read'});assert.deepEqual(stock,{undo:3,extra:3,grab:3,net:3});assert.deepEqual(x.state.inventory,stock);assert.equal(x.state.energy.value,5);assert.equal(x.state.ledger.filter(x=>x.kind==='initial-tools').length,1);});
test('economy: V0236 official tool stock migrates without resetting or another initial gift',()=>{const old={undo:0,extra:8,grab:2,net:1},s=newEconomy(DEFAULT_CONFIG,time,old);assert.deepEqual(s.inventory,old);assert.equal(s.ledger[0].kind,'migration');assert.throws(()=>newEconomy(DEFAULT_CONFIG,time,{...old,net:-1}));});
test('energy: entry and unstarted exit do not charge',()=>{const x=paid(),s=start(x);assert.equal(x.state.energy.value,5);x.run({type:'finish',sessionId:s.id,status:'exited'});assert.equal(x.state.energy.value,5);});
test('energy: started exit charges exactly once despite repeated final callback',()=>{const x=paid(),s=start(x);x.run({type:'checkpoint',sessionId:s.id,expectedRevision:0,runtime:s.runtime,started:true});for(let i=0;i<4;i++)x.run({type:'finish',sessionId:s.id,status:'exited'});assert.equal(x.state.energy.value,4);assert.equal(x.state.ledger.filter(x=>x.kind==='settlement').length,1);});
test('energy: natural and offline recovery use elapsed intervals and retain remainder',()=>{const x=paid(),s=start(x);x.run({type:'checkpoint',sessionId:s.id,runtime:s.runtime,started:true});x.run({type:'finish',sessionId:s.id,status:'exited'});x.ctx.now+=9*60000;x.run({type:'read'});assert.equal(x.state.energy.value,4);x.ctx.now+=60000;x.run({type:'read'});assert.equal(x.state.energy.value,5);x.ctx.now+=100*86400000;x.run({type:'read'});assert.equal(x.state.energy.value,5);});
test('energy: no banked full-energy time and no negative recovery on clock rollback',()=>{const x=paid();x.run({type:'read'});x.ctx.now+=86400000;const s=start(x);x.run({type:'checkpoint',sessionId:s.id,runtime:s.runtime,started:true});x.run({type:'finish',sessionId:s.id,status:'exited'});assert.equal(x.state.energy.value,4);x.ctx.now=time;x.run({type:'read'});assert.equal(x.state.energy.value,4);assert.equal(energyView(x.state,x.ctx.config,time).remainingMs,600000);});
test('energy: zero blocks chargeable level but free/replayed/disabled-energy levels work',()=>{const c=copy(DEFAULT_CONFIG);c.energy.initial=0;c.energy.protectedLevels=0;const x=setup(c);assert.throws(()=>start(x),/体力/);c.energy.protectedLevels=5;assert.equal(start(x).chargeable,false);const y=setup({...copy(c),energy:{...c.energy,protectedLevels:0,enabled:false}});assert.equal(start(y).chargeable,false);const p=emptyPlayer(),e=library.entries[0];p.completed[e.levelId]={animalId:e.animalId,version:1,firstAt:'2026-11-28'};const z=setup({...copy(c),energy:{...c.energy,protectedLevels:0}},p);assert.equal(start(z).chargeable,false);});
test('energy: first five protection uses enabled ordering, snapshots eligibility',()=>{const x=setup();const s=start(x);assert.equal(s.chargeable,false);x.ctx.config.energy.protectedLevels=0;x.run({type:'checkpoint',sessionId:s.id,runtime:s.runtime,started:true});x.run({type:'finish',sessionId:s.id,status:'exited'});assert.equal(x.state.energy.value,5);});
test('session: duplicate begin resumes the existing unique session',()=>{const x=paid(),a=start(x),b=start(x,'other');assert.equal(a.id,b.id);assert.equal(Object.keys(x.state.sessions).length,1);});
test('session: success is engine-validated, no energy cost, atomic collection and idempotent settlement',()=>{const x=paid(),s=start(x),rules=runtimeFor(s.level);assert.throws(()=>x.run({type:'finish',sessionId:s.id,status:'won'}),/引擎/);let r=s.runtime;for(let i=0;i<3;i++){r.slots[i]={...r.queue[i].shift(),serial:i+1,ready:true};}r=settleRuntime(rules,r).state;x.run({type:'checkpoint',sessionId:s.id,runtime:r,started:true});x.run({type:'finish',sessionId:s.id,status:'won'});x.run({type:'finish',sessionId:s.id,status:'won'});assert.equal(x.state.energy.value,5);assert.equal(Object.keys(x.ctx.player.unlocked).length,1);assert.equal(x.state.ledger.filter(l=>l.kind==='settlement').length,1);});
test('tools: successful checkpoint consumes once; invalid state and stale update consume nothing',()=>{const x=paid(),s=start(x);const bad=copy(s.runtime);bad.grid[0]=-1;assert.throws(()=>x.run({type:'checkpoint',sessionId:s.id,runtime:bad,tool:'net',operationId:'tool-1'}),/守恒/);assert.equal(x.state.inventory.net,3);const r=copy(s.runtime);r.slots.push(null);r.extraMode=1;x.run({type:'checkpoint',sessionId:s.id,expectedRevision:0,runtime:r,tool:'extra',operationId:'tool-2'});assert.equal(x.state.inventory.extra,2);assert.throws(()=>x.run({type:'checkpoint',sessionId:s.id,expectedRevision:0,runtime:r,tool:'extra',operationId:'tool-3'}),/更新/);assert.equal(x.state.inventory.extra,2);});
test('retired daily rewards cannot be claimed by new players on any day',()=>{
  const x=setup();x.run({type:'read'});const original=structuredClone(x.state);
  for(let day=0;day<8;day++){
    x.ctx.now=time+day*86400000;
    assert.throws(()=>x.run({type:'sign-in'}),/已停用/);
  }
  assert.deepEqual(x.state,original);
});
test('an eight-day legacy reward balance survives a clock rollback without another grant',()=>{
  const previous=legacySave.economy,ctx=setup().ctx;
  for(const date of [time,time-86400000,time+86400000]){
    const {state}=reduceEconomy(previous,{type:'read'},{...ctx,now:date});
    assert.deepEqual(state.signIn,previous.signIn);assert.deepEqual(state.ledger,previous.ledger);
    assert.deepEqual(state.inventory,{undo:5,extra:5,grab:5,net:5});
    assert.throws(()=>reduceEconomy(state,{type:'sign-in'},{...ctx,now:date}),/已停用/);
  }
});
test('milestone: counts unique animal IDs, blocks early and repeated claims, records badge',()=>{const x=setup();x.run({type:'read'});assert.throws(()=>x.run({type:'milestone',id:'forest-5'}));for(const a of library.animals.filter(a=>a.categoryId==='forest'))x.ctx.player.unlocked[a.animalId]={levelId:'acceptance-0',firstAt:'2026-11-28'};assert.equal(milestoneView(x.state,x.ctx.config,library,x.ctx.player).find(x=>x.id==='forest-5').collected,25);x.run({type:'milestone',id:'forest-5'});assert.throws(()=>x.run({type:'milestone',id:'forest-5'}));x.run({type:'milestone',id:'forest-25'});assert.deepEqual(x.state.badges,['forest-collector']);assert.equal(x.state.inventory.undo,5);});
test('ads: completed viewing grants once with immutable reward ID',()=>{const x=setup();completeAd(x,'net');assert.equal(x.state.inventory.net,4);x.run({type:'ad-claim',id:'advert-1'});assert.equal(x.state.inventory.net,4);assert.equal(x.state.ads['advert-1'].claimed,true);});
test('ads: closed, load failure, play failure never reward',()=>{for(const end of ['closed','load-failed','play-failed']){const x=setup();x.run({type:'ad-begin',scene:'undo',id:'ad-1'});if(end==='play-failed')x.run({type:'ad-state',id:'ad-1',state:'playing'});x.run({type:'ad-state',id:'ad-1',state:end});assert.throws(()=>x.run({type:'ad-claim',id:'ad-1'}));assert.equal(x.state.inventory.undo,3);}});
test('ads: skipping playing or unknown scene is rejected; disabled adapter cannot issue receipt',()=>{const x=setup();assert.throws(()=>x.run({type:'ad-begin',scene:'coins',id:'ad-1'}));x.run({type:'ad-begin',scene:'undo',id:'ad-1'});assert.throws(()=>x.run({type:'ad-state',id:'ad-1',state:'completed'}));x.ctx.config.simulatedAds=false;assert.throws(()=>x.run({type:'ad-begin',scene:'undo',id:'ad-2'}));});
test('ads: energy clamp, daily limit and cross-midnight receipt rejection',()=>{const c=copy(DEFAULT_CONFIG);c.energy.initial=0;c.energy.adDailyLimit=1;const x=setup(c);completeAd(x,'energy');assert.equal(x.state.energy.value,2);assert.throws(()=>x.run({type:'ad-begin',scene:'energy',id:'ad-2'}),/次数/);x.ctx.now+=86400000;x.run({type:'read'});assert.equal(x.state.energy.value,5);assert.throws(()=>x.run({type:'ad-begin',scene:'energy',id:'ad-3'}),/已满/);const y=setup(c);y.run({type:'ad-begin',scene:'energy',id:'ad-x'});y.run({type:'ad-state',id:'ad-x',state:'playing'});y.run({type:'ad-state',id:'ad-x',state:'completed'});y.ctx.now+=86400000;assert.throws(()=>y.run({type:'ad-claim',id:'ad-x'}),/跨日/);});
test('config: validates every configurable group and requires seven-day cycle',()=>{assertConfig(copy(DEFAULT_CONFIG));for(const change of [c=>c.energy.initial=-1,c=>c.energy.intervalMinutes=0,c=>c.signIn.pop(),c=>c.reviveLimit=2,c=>c.milestones[0].count=4,c=>c.initialTools.net=-1,c=>c.signIn[0].tools={bad:2}]){const c=copy(DEFAULT_CONFIG);change(c);assert.throws(()=>assertConfig(c));}});
test('store: inventory/config survive reopen; concurrent reward callbacks issue one reward',async()=>{const indexedDB=new IDBFactory(),a=await openEconomy({indexedDB,now:()=>time});await a.dispatch({type:'ad-begin',scene:'grab',id:'concurrent-ad'});await a.dispatch({type:'ad-state',id:'concurrent-ad',state:'playing'});await a.dispatch({type:'ad-state',id:'concurrent-ad',state:'completed'});const b=await openEconomy({indexedDB,now:()=>time});await Promise.all([a.dispatch({type:'ad-claim',id:'concurrent-ad'}),b.dispatch({type:'ad-claim',id:'concurrent-ad'})]);assert.equal((await b.read()).state.inventory.grab,4);a.close();b.close();const c=await openEconomy({indexedDB,now:()=>time});assert.equal((await c.read()).state.inventory.grab,4);c.close();});
test('store: configuration compare-and-swap and invalid configuration rollback',async()=>{const indexedDB=new IDBFactory(),a=await openEconomy({indexedDB,now:()=>time}),b=await openEconomy({indexedDB,now:()=>time}),c=copy(DEFAULT_CONFIG);c.energy.enabled=false;await a.saveConfig(c,0);await assert.rejects(b.saveConfig(c,0),/更新/);c.energy.maximum=-1;await assert.rejects(a.saveConfig(c,1));assert.equal((await b.read()).config.energy.maximum,5);assert.equal((await b.read()).config.energy.enabled,false);a.close();b.close();});
test('store: version 1 database migrates without deleting operating player/collection/catalog',async()=>{const indexedDB=new IDBFactory(),player=emptyPlayer();player.unlocked['animal-forest-001']={levelId:'acceptance-0',firstAt:'2026-11-28'};await new Promise((ok,no)=>{const q=indexedDB.open('migration',1);q.onupgradeneeded=()=>{for(const k of ['workspace','published','player'])q.result.createObjectStore(k);q.transaction.objectStore('player').put(player,'current');q.transaction.objectStore('published').put(library,'current');};q.onsuccess=()=>{q.result.close();ok();};q.onerror=()=>no(q.error);});const s=await openEconomy({indexedDB,name:'migration',now:()=>time});assert.deepEqual((await s.read()).player,player);const old=await openOperations({indexedDB,name:'migration'});assert.deepEqual(await old.readPublished(),library);old.close();s.close();});
test('store: failed action rolls back all writes including clock and reward ledger',async()=>{const s=await openEconomy({indexedDB:new IDBFactory(),now:()=>time});const before=(await s.read()).state;await assert.rejects(s.dispatch({type:'milestone',id:'forest-5'}));const after=(await s.read()).state;assert.deepEqual(after.ledger,before.ledger);assert.deepEqual(after.inventory,before.inventory);s.close();});
test('ad service: adapter completed callback only rewards after persistent playing/completed transitions',async()=>{const s=await openEconomy({indexedDB:new IDBFactory(),now:()=>time});const ad=createAdService(s,{async play({onState}){await onState('playing');await onState('playing');return 'completed';}});assert.equal((await ad.show('undo')).status,'rewarded');assert.equal((await s.read()).state.inventory.undo,4);s.close();});
test('save validation: unknown schema and invalid inventory are not silently reset',()=>{assert.throws(()=>assertEconomy({version:999}));const s=newEconomy(DEFAULT_CONFIG,time);s.inventory.undo=-1;assert.throws(()=>assertEconomy(s));});

export function lossState(){const level=JSON.parse(readFileSync(new URL('../examples/v0236-acceptance/loss.json',import.meta.url))),s=initialRuntime(level);for(let i=0;i<5;i++)s.slots[i]={...s.queue[0].shift(),serial:i+1,ready:true,running:false};assertRuntime(s);return {level,state:s};}

test('old energy anchor restores zero to five in fifty minutes including offline time',()=>{
 const config=copy(DEFAULT_CONFIG),s=newEconomy(config,time);
 s.energy={value:0,anchor:time};s.clock=time;
 for(let i=1;i<=5;i++){
   const boundary=time+i*600000;
   assert.equal(energyView(s,config,boundary-1).value,i-1);
   const restored=reduceEconomy(s,{type:'read'},{config,library,player:emptyPlayer(),now:boundary});
   assert.equal(restored.state.energy.value,i);
   assert.equal(energyView(restored.state,config,boundary).value,i);
 }
});

test('persisted legacy twenty-minute config migrates without replacing the anchor or operator settings',async()=>{
 const indexedDB=new IDBFactory(),name='legacy-energy-timing';
 const opts={indexedDB,name,now:()=>time+25*60000};
 const init=await openEconomy(opts);init.close();
 const old=copy(DEFAULT_CONFIG);old.energy.intervalMinutes=20;old.energy.adAmount=3;old.revision=4;
 const state=newEconomy(old,time);state.energy={value:0,anchor:time};
 await new Promise((resolve,reject)=>{
   const req=indexedDB.open(name);
   req.onsuccess=()=>{const db=req.result,tx=db.transaction(['economyConfig','economy'],'readwrite');
     tx.objectStore('economyConfig').put(old,'current');tx.objectStore('economy').put(state,'current');
     tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);
   };req.onerror=()=>reject(req.error);
 });
 const api=await openEconomy(opts);
 try{
   const updated=await api.read();assert.equal(updated.config.energy.intervalMinutes,10);
   assert.equal(updated.config.energy.adAmount,3);assert.equal(updated.state.energy.value,2);
   assert.equal(updated.state.energy.anchor,time+20*60000);assert.equal((await api.read()).state.energy.value,2);
   await api.saveConfig(old,4);assert.equal((await api.readConfig()).config.energy.intervalMinutes,20);
 }finally{api.close();}
});
