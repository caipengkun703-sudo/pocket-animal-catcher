import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createSessionCommands,createRuntimeSession,rewardRecoveryMessage} from '../game/session-commands.mjs';
import {DEFAULT_CONFIG,TOOLS,TOOL_NAMES,copy,rewardText} from '../packages/economy/config.mjs';
import {FINAL,reduceEconomy,energyView,dayKey,milestoneView} from '../packages/economy/model.mjs';
import {createAdService} from '../packages/economy/ad-service.mjs';
import {emptyLibrary,emptyPlayer,createEntry,createProof} from '../packages/operations/model.mjs';
import {planRescue,runtimeFor,settleRuntime} from '../packages/runtime-rescue/index.mjs';
import {assertLevel} from '../packages/level-format/index.js';
import {smallLevel} from './operations-fixtures.mjs';

// Run the real economy UI orchestration with minimal DOM ports. These are unit
// integration tests, separate from the recorded browser acceptance evidence.
const source=readFileSync(new URL('../game/economy-ui.mjs',import.meta.url),'utf8').replace(/^import .*;\r?$/gm,'').replace(/^export /gm,'');
const loss=JSON.parse(readFileSync(new URL('../examples/v0237-acceptance/extended/binding-rescue.level.json',import.meta.url)));
const archivedRescue=JSON.parse(readFileSync(new URL('../examples/v0237-acceptance/extended/temporary-extended-release.json',import.meta.url))).payload.entries.find(e=>e.levelId===loss.id);
function dom(){
  const all=[],ids=new Map();
  function node(tag){const n={tag,dataset:{},children:[],classList:{add(value){n.className+=' '+value;}},textContent:'',className:'',open:false,hidden:false,disabled:false,append(...v){this.children.push(...v);},prepend(...v){this.children.unshift(...v);},before(){},after(){},setAttribute(){},showModal(){this.open=true;},close(){this.open=false;},remove(){this.removed=true;},replaceChildren(...v){this.children=v;},click(){return this.onclick?.();}};all.push(n);return n;}
  const get=id=>{if(!ids.has(id))ids.set(id,node('div'));return ids.get(id);};
  return {all,document:{createElement:node,getElementById:get,querySelector:get,body:node('body')},button:label=>all.findLast(n=>n.tag==='button'&&n.textContent===label),messages:()=>all.filter(n=>n.className==='economy-message').map(n=>n.textContent).join(' ')};
}
async function harness({level=smallLevel(),prepare,afterClaim}={}){
  const library=emptyLibrary();
  // Reopen the frozen V0.23.7 rescue release, just as a pinned player session does.
  const entry=level===loss?copy(archivedRescue):createEntry(library,level);
  if(level===loss)assert.deepEqual(entry.level,loss);
  else {entry.enabled=true;entry.animalId='animal-forest-001';entry.proof=await createProof(level,level.referenceSolution?.path??[0,1,2]);}
  library.entries.push(entry);
  const config=copy(DEFAULT_CONFIG);config.energy.protectedLevels=0;let state=null,player=emptyPlayer(),clock=Date.now(),hook=afterClaim;
  const calls={resume:[],revive:[],abandon:0},d=dom();
  function dispatch(action){const r=reduceEconomy(state,action,{config,library,player,now:clock});state=r.state;player=r.player;return {...r,config};}
  const store={async dispatch(action){const r=dispatch(action);if(action.type==='ad-claim'&&hook){const fn=hook;hook=null;await fn({dispatch,state});}return r;},async read(){return dispatch({type:'read'});},close(){}};
  if(prepare)await prepare({dispatch,get state(){return state;},advance(ms){clock+=ms;}});
  const sandbox=vm.createContext({console,structuredClone,crypto,Date,Math,Set,URL,Blob,confirm:()=>true,setInterval:()=>1,clearInterval(){},setTimeout:()=>1,clearTimeout(){},document:d.document,
    createSessionCommands,createRuntimeSession,rewardRecoveryMessage,DEFAULT_CONFIG,TOOLS,TOOL_NAMES,copy,rewardText,FINAL,reduceEconomy,energyView,dayKey,milestoneView,emptyLibrary,emptyPlayer,planRescue,runtimeFor,assertLevel,
    openEconomy:async()=>store,createAdService:s=>createAdService(s,{async play({onState}){await onState('playing');return 'completed';}})});
  vm.runInContext(source,sandbox);
  // The modal and its actions are exercised in real Chrome; this port tests settlement.
  sandbox.confirmChallenge=async()=>true;
  const ui=await sandbox.createEconomyUI({campaign:{library,acceptPlayer(){}},levels:[level],scope:'official',legacyStorage:{getItem:()=>null},onResume:s=>calls.resume.push(copy(s)),onRevive:s=>calls.revive.push(copy(s)),onAbandon:()=>calls.abandon++});
  return {ui,calls,d,dispatch,store,get state(){return state;},setHook(fn){hook=fn;}};
}
function expanded(s){const runtime=copy(s.runtime);runtime.slots.push(null);runtime.extraMode=1;return runtime;}
async function pending(h){
  await h.ui.begin(0);let runtime=copy(h.ui.session.runtime),rules=runtimeFor(h.ui.session.level);
  for(let i=0;i<4;i++){
    const picks=rules.selection(runtime.queue,runtime.slots,0);
    for(const p of picks)runtime.slots[runtime.slots.findIndex(b=>!b)]={...runtime.queue[p.c].shift(),serial:++runtime.serial,ready:true,running:false};
    runtime=settleRuntime(rules,runtime).state;
  }
  await h.ui.checkpoint(runtime,[],undefined,true);assert.equal(await h.ui.fail(),'pending');return copy(h.ui.session);
}

test('economy UI: read after another page changes a board cannot lend its revision to the old board',async()=>{
  const h=await harness();await h.ui.begin(0);const old=copy(h.ui.session);
  h.dispatch({type:'checkpoint',sessionId:old.id,expectedRevision:0,runtime:expanded(old),started:true});await h.ui.reload();
  assert.equal(h.ui.view.state.sessions[old.id].revision,1);assert.equal(h.ui.session.revision,0);
  await assert.rejects(h.ui.checkpoint(old.runtime,[]),/恢复最新进度/);assert.equal(h.state.sessions[old.id].runtime.slots.length,6);
  await h.ui.resumeLatest();assert.equal(h.calls.resume[0].revision,1);assert.equal(h.ui.session.revision,1);
  await h.ui.checkpoint(h.ui.session.runtime,[]);assert.equal(h.state.sessions[old.id].revision,2);h.ui.close();
});
test('economy UI: an old sign-in and its inventory survive while new claims and stale board writes are blocked',async()=>{
  const h=await harness({prepare(initial){
    initial.dispatch({type:'read'});const saved=initial.state;
    saved.signIn={count:2,lastDay:20261202};saved.inventory.undo++;
    saved.ledger.push({id:'legacy-day-2',kind:'sign-in',at:saved.clock,tools:{undo:1}});
  }});
  await h.ui.begin(0);const old=copy(h.ui.session);
  h.dispatch({type:'checkpoint',sessionId:old.id,expectedRevision:0,runtime:expanded(old)});
  assert.equal(h.d.button('每日签到'),undefined);assert.equal(h.d.button('领取今日签到'),undefined);
  assert.throws(()=>h.dispatch({type:'sign-in'}));
  await h.ui.reload();
  assert.deepEqual(h.state.signIn,{count:2,lastDay:20261202});assert.equal(h.state.inventory.undo,4);
  assert.equal(h.state.ledger.filter(e=>e.kind==='sign-in').length,1);
  assert.equal(h.ui.session.revision,0);await assert.rejects(h.ui.checkpoint(old.runtime,[]),/恢复最新进度/);
  assert.equal(h.state.sessions[old.id].runtime.slots.length,6);h.ui.close();
});
test('economy UI: inventory ad refresh never advances the loaded board revision',async()=>{
  const h=await harness();await h.ui.begin(0);const old=copy(h.ui.session);
  h.dispatch({type:'checkpoint',sessionId:old.id,expectedRevision:0,runtime:expanded(old)});
  assert.equal((await h.ui.advert('net')).status,'rewarded');assert.equal(h.state.inventory.net,4);assert.equal(h.ui.session.revision,0);
  await assert.rejects(h.ui.checkpoint(old.runtime,[]),/恢复最新进度/);assert.match(h.d.messages(),/其他页面更新/);h.ui.close();
});
test('economy UI: stale home abandon fails safely and explicit restoration permits a single settlement',async()=>{
  const h=await harness();await h.ui.begin(0);const old=copy(h.ui.session);
  h.dispatch({type:'checkpoint',sessionId:old.id,expectedRevision:0,runtime:expanded(old),started:true});await h.ui.reload();
  await h.d.button('放弃未结束挑战').click();assert.equal(h.state.activeSessionId,old.id);assert.equal(h.state.energy.value,5);
  await h.ui.resumeLatest();await h.d.button('放弃未结束挑战').click();assert.equal(h.state.activeSessionId,null);assert.equal(h.state.energy.value,4);assert.equal(h.state.ledger.filter(r=>r.kind==='settlement').length,1);h.ui.close();
});
test('economy UI: serialized local writes advance only their committed board revisions',async()=>{
  const h=await harness();await h.ui.begin(0);const runtime=copy(h.ui.session.runtime);
  await Promise.all([h.ui.checkpoint(runtime,[]),h.ui.checkpoint(runtime,[]),h.ui.finish('exited')]);assert.equal(h.ui.session.revision,3);assert.equal(h.ui.session.status,'exited');h.ui.close();
});
test('economy UI: bound rescue callback receives the exact advertised session and committed rescue board',async()=>{
  const h=await harness({level:loss});const before=await pending(h);assert.equal((await h.ui.advert('revive')).status,'rewarded');
  assert.equal(h.calls.revive.length,1);const restored=h.calls.revive[0];assert.equal(restored.id,before.id);assert.equal(restored.revision,before.revision+1);assert.equal(restored.revives,1);
  assert.deepEqual(restored.runtime.rescueSlots.map(b=>b.id),[1,2]);assert.equal(h.ui.session.revision,restored.revision);
  // Undo can restore a previous board, never the per-session revive allowance.
  await h.ui.checkpoint(before.runtime,[],'undo',true);assert.equal(h.ui.session.revives,1);assert.equal(await h.ui.fail(),'lost');assert.equal(h.state.energy.value,4);h.ui.close();
});
test('economy UI: another page settling during an ad cannot apply the old rescue callback',async()=>{
  const h=await harness({level:loss});const before=await pending(h);
  h.setHook(({dispatch,state})=>dispatch({type:'finish',sessionId:before.id,expectedRevision:state.sessions[before.id].revision,status:'exited'}));
  assert.equal(await h.ui.advert('revive'),undefined);assert.equal(h.calls.revive.length,0);assert.match(h.d.messages(),/其他页面更新|复活结果已过期/);assert.equal(h.state.sessions[before.id].status,'exited');h.ui.close();
});
test('economy UI: persisted completed reward recovery is visible on initial load',async()=>{
  const h=await harness({prepare({dispatch}){dispatch({type:'ad-begin',id:'resume-ad',scene:'net'});dispatch({type:'ad-state',id:'resume-ad',state:'playing'});dispatch({type:'ad-state',id:'resume-ad',state:'completed'});}});
  assert.match(h.d.messages(),/已恢复 1 笔/);assert.equal(h.state.inventory.net,4);h.ui.close();
});
test('economy UI: expired persisted reward explains its unavailability without a silent grant',async()=>{
  const h=await harness({prepare({dispatch,advance}){
    // A completed receipt can outlive its eligible day across a crash.
    dispatch({type:'begin',id:'charge',levelId:'acceptance-fox'});const r=dispatch({type:'read'});dispatch({type:'checkpoint',sessionId:'charge',runtime:r.state.sessions.charge.runtime,started:true});dispatch({type:'finish',sessionId:'charge',status:'exited'});
    dispatch({type:'ad-begin',id:'expired-ad',scene:'energy'});dispatch({type:'ad-state',id:'expired-ad',state:'playing'});dispatch({type:'ad-state',id:'expired-ad',state:'completed'});advance(86400000);
  }});
  assert.match(h.d.messages(),/无法恢复/);assert.match(h.d.messages(),/跨日/);assert.equal(h.state.ads['expired-ad'].claimed,false);h.ui.close();
});
