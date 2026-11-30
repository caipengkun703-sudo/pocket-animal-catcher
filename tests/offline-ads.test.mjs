import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {createRewardedPlatform} from '../packages/economy/rewarded-platform.mjs';
import {createAdService} from '../packages/economy/ad-service.mjs';
import {openEconomy} from '../packages/economy/store.mjs';

test('offline or missing rewarded platform creates no receipt, inventory grant, or blocked session',async()=>{
  const store=await openEconomy({indexedDB:new IDBFactory(),now:()=>1700000000000});
  try {
    const before=(await store.read()).state;
    for (const platform of [createRewardedPlatform(), createRewardedPlatform({online:()=>false,adapter:{play(){assert.fail('offline');}}})]) {
      const service=createAdService(store,platform);
      for(const scene of ['energy','revive','net','undo','extra','grab']) {
        const result=await service.show(scene);
        assert.equal(result.status,'unavailable');assert.ok(result.message);assert.equal(service.busy,false);
      }
    }
    const after=(await store.read()).state;
    assert.deepEqual(after.inventory,before.inventory);
    assert.deepEqual(after.energy,before.energy);
    assert.deepEqual(after.ads,before.ads);
    assert.deepEqual(after.ledger,before.ledger);
  } finally {store.close();}
});

test('connection lost while playing wins over delayed adapter completion and permits the next attempt',async()=>{
  const store=await openEconomy({indexedDB:new IDBFactory(),now:()=>1700000000000});
  let online=true, finish, started;
  const playing=new Promise(resolve=>{started=resolve;});
  const connectivity=new EventTarget();
  const adapter={kind:'platform',async play({onState}){
    await onState('playing');started();return new Promise(resolve=>{finish=resolve;});
  }};
  try {
    const ad=createAdService(store,createRewardedPlatform({adapter,online:()=>online,connectivity}));
    const pending=ad.show('undo');await playing;
    online=false;connectivity.dispatchEvent(new Event('offline'));finish('completed');
    const failed=await pending;
    assert.equal(failed.status,'play-failed');
    const {state}=await store.read();
    assert.equal(state.inventory.undo,3);assert.equal(state.ads[failed.id].claimed,false);
    assert.equal(ad.busy,false);
    assert.equal((await ad.show('undo')).status,'unavailable');
  } finally {store.close();}
});

test('provider requires confirmed playback, cancellation beats late callbacks, one confirmation grants once',async()=>{
  const store=await openEconomy({indexedDB:new IDBFactory(),now:()=>1700000000000});
  try {
    let resolveReady,finish;
    const ready=new Promise(resolve=>{resolveReady=resolve;});
    const ad=createAdService(store,createRewardedPlatform({adapter:{kind:'platform',async play({onState}){
      await onState('playing');resolveReady();return new Promise(resolve=>{finish=resolve;});
    }}}));
    const pending=ad.show('net');await ready;ad.cancel();finish('completed');
    assert.equal((await pending).status,'closed');
    const noPlay=createAdService(store,createRewardedPlatform({adapter:{kind:'platform',play:async()=> 'completed'}}));
    assert.equal((await noPlay.show('net')).status,'load-failed');
    const valid=createAdService(store,createRewardedPlatform({adapter:{kind:'platform',async play({onState}){
      await onState('playing');return 'completed';
    }}}));
    const {id,status}=await valid.show('net');assert.equal(status,'rewarded');
    await store.dispatch({type:'ad-claim',id});
    const {state}=await store.read();assert.equal(state.inventory.net,4);
    assert.equal(state.ads[id].provider,'platform');assert.equal(state.ads[id].claimed,true);
  } finally {store.close();}
});