import test,{beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {openCampaignContent} from '../game/expert-content.mjs';
import {openEconomy} from '../packages/economy/store.mjs';
import {emptyLibrary,createEntry,createProof,exportPackage} from '../packages/operations/model.mjs';
import {initialRuntime,runtimeFor,settleRuntime} from '../packages/runtime-rescue/index.mjs';
import {smallLevel} from './operations-fixtures.mjs';

beforeEach(()=>{globalThis.indexedDB=new IDBFactory();});
const v1='expert100',v2='expert100-v2';
async function packageFor(edition){
  const library=emptyLibrary(),level=smallLevel('edition-fixture');
  if(edition===v2)[level.queue[0],level.queue[1]]=[level.queue[1],level.queue[0]];
  const entry=createEntry(library,level,{animalId:library.animals[0].animalId});
  entry.version=edition===v2?2:1;
  entry.enabled=true;
  entry.proof=await createProof(level,[0,1,2]);
  library.entries.push(entry);
  return exportPackage(library);
}
const economy=content=>openEconomy({name:content.databaseName,catalogKey:content.catalogKey,otherCatalogKey:content.otherCatalogKey,now:()=>1770000000000});
function pick(level,state,column){
  const next=structuredClone(state),ball=next.queue[column].shift();
  next.slots[next.slots.indexOf(null)]={...ball,serial:++next.serial,ready:true,running:false,display:ball.n};
  return settleRuntime(runtimeFor(level),next).state;
}
test('V2 installation preserves the original published data, editor workspace and ordinary database',async()=>{
  const old=await openCampaignContent(v1,packageFor);
  const snapshot=await old.store.readPublished(),workspace=await old.store.readWorkspace();
  const [a,b]=await Promise.all([openCampaignContent(v2,packageFor),openCampaignContent(v2,packageFor)]);
  assert.equal(a.library.entries[0].version,2);assert.deepEqual(b.library,a.library);
  assert.deepEqual(await old.store.readPublished(),snapshot);assert.deepEqual(await old.store.readWorkspace(),workspace);
  assert.equal(old.library.entries[0].version,1);
  const editor=await openCampaignContent(null);assert.equal(editor.library.entries.length,0);
  for(const game of [old,a,b,editor])game.store.close();
});
test('a bad V2 package cannot change the original catalog or player',async()=>{
  const old=await openCampaignContent(v1,packageFor),pkg=await packageFor(v2);
  const e=old.library.entries[0];await old.store.recordResult(e,{result:'win'});
  const before=await old.store.readPlayer();pkg.payload.entries[0].version++;
  await assert.rejects(openCampaignContent(v2,async()=>pkg),/完整性/);
  assert.deepEqual(await old.store.readPlayer(),before);assert.deepEqual(await old.store.readPublished(),old.library);
  const next=await openCampaignContent(v2,packageFor);assert.deepEqual(await next.store.readPlayer(),before);
  next.store.close();old.store.close();
});
for(const [start,other] of [[v1,v2],[v2,v1]])test('frozen '+start+' session resumes and unlocks through '+other,async()=>{
  const source=await openCampaignContent(start,packageFor),from=await economy(source);
  const e=source.library.entries[0],id='edition-active';
  await assert.rejects(from.dispatch({type:'sign-in'}),/已停用/);
  await from.dispatch({type:'begin',id,levelId:e.levelId});
  const one=pick(e.level,initialRuntime(e.level),0);
  await from.dispatch({type:'checkpoint',sessionId:id,expectedRevision:0,runtime:one,started:true});
  const prior=await from.read(),target=await openCampaignContent(other,packageFor),to=await economy(target);
  const after=await to.read();assert.deepEqual(after.state.sessions[id],prior.state.sessions[id]);
  assert.deepEqual(after.state.inventory,prior.state.inventory);assert.deepEqual(after.state.signIn,prior.state.signIn);
  const restored=after.state.sessions[id];
  assert.notDeepEqual(restored.level.queue,target.library.entries[0].level.queue);
  const final=pick(restored.level,pick(restored.level,restored.runtime,1),2);
  await to.dispatch({type:'checkpoint',sessionId:id,expectedRevision:1,runtime:final});
  const won=await to.dispatch({type:'finish',sessionId:id,expectedRevision:2,status:'won'});
  assert.equal(won.result.recorded,true);assert.equal(won.result.newAnimal,true);
  assert.equal(won.player.completed[e.levelId].version,e.version);
  assert.deepEqual((await from.read()).player,won.player);assert.deepEqual(await target.store.readPlayer(),won.player);
  const next=await to.dispatch({type:'begin',id:'alternate-session',levelId:e.levelId});
  assert.equal(next.result.session.version,target.library.entries[0].version);assert.equal(next.result.session.chargeable,false);
  for(const connection of [source.store,target.store,from,to])connection.close();
});
