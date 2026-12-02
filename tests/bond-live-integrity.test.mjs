import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {runtimeFor,initialRuntime,assertRuntime,activateRuntimeBonds} from '../packages/runtime-rescue/index.mjs';
import {checkedActivation,indexQueueBonds,assertQueueLineage} from '../packages/runtime-rescue/queue-bonds.mjs';
import {readAcceptedEntries as readReleaseEntries} from '../scripts/visible-bonds/release-entries.mjs';

const stages=await readReleaseEntries();
const blackBear=stages[4],level=blackBear.level;
const {outputFiles}=await build({entryPoints:[fileURLToPath(new URL('../wechat-minigame/src/operations-session.ts',import.meta.url))],platform:'node',bundle:true,format:'esm',write:false});
const {OperationsSession}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const saveKey='animal-catcher.wechat.player.v2';
function breakBear(queue){
  const balls=new Map(queue.flat().map(ball=>[ball.id,ball]));
  delete balls.get(25).bond;delete balls.get(33).bond;
  balls.get(26).bond=34;balls.get(34).bond=26;
}
const synthetic=()=>[[{id:1,c:0,n:1},{id:2,c:0,n:1}],[{id:3,c:0,n:1},{id:4,c:0,n:1}],[],[{id:5,c:0,n:1},{id:6,c:0,n:1}]];
// This injected proposal deliberately exercises the adapter independently of the
// legacy generator, which already enumerates diagonals in its legal inputs.
function proposed(ids,change=()=>{}) {
  return {milestones:[.25],activateBonds({queue}){
    const all=new Map(queue.flat().map(b=>[b.id,b]));
    for(const id of ids)all.get(id).bond=ids.find(value=>value!==id)??id;
    change(queue);
    return {activated:true,bondsActivated:1,bondTrySignature:'',freshBondIds:ids,probeVisits:2,proof:null};
  }};
}

test('black bear uses three cross-column static pairs and has no dynamic triggers',()=>{
  assert.equal(blackBear.levelId,'expert-animal-forest-003');
  assert.deepEqual(level.rules.bondMilestones,[]);
  const index=indexQueueBonds(level.queue);
  assert.deepEqual([26,34].map(id=>[id,index.get(id).column,index.get(id).ball.bond]),[[26,1,25],[34,1,33]]);
  const malformed=initialRuntime(level);breakBear(malformed.queue);
  assert.throws(()=>assertRuntime(malformed),/26.*34.*同在第 2 列/);
});
for(const [name,pair] of [['vertical',[1,2]],['horizontal',[1,3]],['distant',[1,6]],['self',[3,3]]]){
  test('new dynamic '+name+' proposal cannot reach live data',()=>{
    const queue=synthetic(),before=structuredClone(queue);
    assert.throws(()=>checkedActivation(proposed(pair),{queue,bondsActivated:0}),/动态绑定/);
    assert.deepEqual(queue,before);
  });
}
test('tentative dynamic candidate cannot change an unrelated pair',()=>{
  const queue=synthetic();
  assert.throws(()=>checkedActivation(proposed([1,4],q=>{q[0][1].bond=3;q[1][0].bond=2;}),{queue,bondsActivated:0}),/其他球/);
  assert.deepEqual(queue,synthetic());
});
test('post-activation audit rejects nonreciprocal references without committing the other half',()=>{
  const queue=synthetic();
  assert.throws(()=>checkedActivation(proposed([1,4],q=>{delete q[1][1].bond;}),{queue,bondsActivated:0}),/双向/);
  assert.deepEqual(queue,synthetic());
});
test('correct diagonal can advance to both fronts; two free ordinary slots are required',()=>{
  const q=synthetic();
  checkedActivation(proposed([4,1]),{queue:q,bondsActivated:0});
  const rules=runtimeFor(level),slots=Array(5).fill(null);
  assert.equal(rules.selection(q,slots,0),null);
  assert.equal(rules.selection(q,slots,1,1,true),null);
  q[1].shift();
  assert.doesNotThrow(()=>indexQueueBonds(q));
  assert.deepEqual(rules.selection(q,slots,0),[{c:0,row:0},{c:1,row:0}]);
  assert.equal(rules.selection(q,[{}, {}, {}, {}, null],0),null);
});
test('source-column and relative order survive a grab or net; corrupt reorder is rejected',()=>{
  const state=initialRuntime(level);
  state.queue[2].splice(1,1);
  state.queue[3].splice(3,1);
  assert.doesNotThrow(()=>assertQueueLineage(state,level));
  const sameColumn=structuredClone(state);
  [sameColumn.queue[2][0],sameColumn.queue[2][1]]=[sameColumn.queue[2][1],sameColumn.queue[2][0]];
  assert.throws(()=>assertQueueLineage(sameColumn,level),/位置/);
  const moved=structuredClone(state);moved.queue[0].push(moved.queue[3].shift());
  assert.throws(()=>assertQueueLineage(moved,level),/位置/);
});
test('malformed v2 snapshot or undo history restores previous valid checkpoint',()=>{
  for(const inHistory of [false,true]){
    const disk=new Map(),s=new OperationsSession([blackBear],disk);
    assert.equal(s.start(blackBear.levelId).ok,true);
    assert.equal(s.pick(1).ok,true);
    const primary=JSON.parse(disk.get(saveKey)),v=primary.economy.sessions[primary.economy.activeSessionId];
    const backup=disk.get(saveKey);disk.set(saveKey+'.previous',backup);
    breakBear((inHistory?v.history[0]:v.runtime).queue);
    disk.set(saveKey,JSON.stringify(primary));
    const restored=new OperationsSession([blackBear],disk);
    assert.match(restored.notice,/上一份有效/);
    assert.equal(restored.resume().ok,true);
    assert.deepEqual(restored.runtime,s.runtime);
  }
});
test('unavailable diagonal leaves queue and milestone count intact and retains original retry signature',()=>{
  const rules=runtimeFor({...level,rules:{...level.rules,bondMilestones:[.1]}});
  const s=initialRuntime(level);s.queue=[[{c:0,n:1,id:1}],[{c:0,n:1,id:2}],[],[]];
  const before=structuredClone(s.queue),expected=rules.activateBonds({queue:structuredClone(before),grid:s.grid,slots:s.slots,total:9999,bondsActivated:0,bondTrySignature:''});
  const actual=activateRuntimeBonds(rules,s,9999);
  assert.deepEqual(actual,expected);assert.equal(actual.activated,false);assert.equal(s.bondsActivated,0);assert.deepEqual(s.queue,before);
});
