import test from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {INTERNAL_DATABASE,readProfile,DEFAULT_PROFILE,internalAdmin} from '../packages/playtest/profile.mjs';
import {DATABASE,openOperations} from '../packages/operations/store.mjs';
import {openEconomy} from '../packages/economy/store.mjs';
import {operatingFixture} from './operations-fixtures.mjs';
import {runtimeFor,settleRuntime} from '../packages/runtime-rescue/index.mjs';

async function fixture(){
  const indexedDB=new IDBFactory();
  const lib=await operatingFixture();
  for(const name of [DATABASE,INTERNAL_DATABASE]){
    const o=await openOperations({indexedDB,name});
    const w=await o.saveWorkspace(lib,0); await o.publish(w.revision);o.close();
  }
  const formal=await openEconomy({indexedDB,name:DATABASE});
  const internal=await openEconomy({indexedDB,name:INTERNAL_DATABASE});
  return {formal,internal,id:lib.entries[1].levelId};
}

test('internal profile validates flags, prohibits administrators for normal DBs',()=>{
  assert.deepEqual(readProfile(undefined),DEFAULT_PROFILE);
  assert.throws(()=>internalAdmin({name:DATABASE}));
  for(const name of ['anyLevel','unlimitedEnergy','tutorial','simulatedAds'])assert.throws(()=>readProfile({...DEFAULT_PROFILE,[name]:1}));
});
test('individual switches persist with stale updates rejected',async()=>{
  const {internal,formal}=await fixture(),p=internal.playtest;
  const config=await p.readProfile();
  const next=await p.saveProfile({...config,tutorial:false,unlimitedEnergy:false,simulatedAds:false,anyLevel:false});
  assert.deepEqual(await p.readProfile(),next);
  await assert.rejects(p.saveProfile(config),/刷新/);
  const internalState=await internal.read(),formalState=await formal.read();
  assert.equal(internalState.config.energy.enabled,true);assert.equal(internalState.config.simulatedAds,false);
  assert.equal(formalState.config.simulatedAds,true);assert.equal(formal.playtest,undefined);
  await assert.rejects(internal.dispatch({type:'ad-begin',scene:'undo',id:'ad-test'}));
  formal.close();internal.close();
});
test('free selection grants access without pre-seeding any completions; win survives toggling the option',async()=>{
  const {formal,internal,id}=await fixture();
  await assert.rejects(formal.dispatch({type:'begin',id:'official-round',levelId:id}),/未开放/);
  const now=await internal.dispatch({type:'begin',id:'internal-round',levelId:id});
  const s=now.result.session;
  assert.equal(s.chargeable,false);assert.equal(now.config.energy.enabled,false);assert.deepEqual(now.player.completed,{});
  const config=await internal.playtest.readProfile();await internal.playtest.saveProfile({...config,anyLevel:false});
  const state=structuredClone(s.runtime);
  for(const col of [0,1,2])state.slots[col]={...state.queue[col].shift(),serial:col+1};
  const resolved=settleRuntime(runtimeFor(s.level),state).state;
  await internal.dispatch({type:'checkpoint',sessionId:s.id,runtime:resolved,started:true});
  const win=await internal.dispatch({type:'finish',sessionId:s.id,status:'won'});
  assert.deepEqual(Object.keys(win.player.completed),[id]);assert.equal(Object.keys(win.player.unlocked).length,1);
  assert.deepEqual((await formal.read()).player.completed,{});
  formal.close();internal.close();
});
test('reset and backup target only the internal player, preserving profile and official inventory',async()=>{
  const {formal,internal,id}=await fixture();
  await formal.dispatch({type:'ad-begin',id:'backup-check',scene:'net',provider:'platform'});const before=await formal.read();
  await internal.dispatch({type:'begin',id:'internal-round',levelId:id});
  const admin=internal.playtest,profile=await admin.saveProfile({...await admin.readProfile(),tutorial:false});
  const data=await admin.backup();assert.equal(data.economy.activeSessionId,'internal-round');assert.equal(data.settings.tutorial,false);
  await admin.resetPlayer();const cleared=await admin.backup();
  assert.equal(cleared.economy,null);assert.equal(cleared.player,null);assert.deepEqual(cleared.settings,profile);
  assert.deepEqual((await formal.read()).state.ledger,before.state.ledger);
  assert.equal((await internal.read()).state.signIn.count,0);
  formal.close();internal.close();
});
