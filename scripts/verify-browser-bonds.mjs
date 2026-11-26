// Verifies recorded UI observations. This command does not drive a browser.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createRules} from '../packages/core/index.js';
import {assertLevel} from '../packages/level-format/index.js';
const dir=new URL('../examples/v0234-C/browser/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,dir),'utf8'));
const level=assertLevel(read('exported.level.json')),run=read('playthrough.json'),proof=read('solver.json');
const rules=createRules({size:level.board.width,levelIndex:level.rules.legacyLevelIndex,seed:level.generation.seed,bondMilestones:level.rules.bondMilestones});
const initial={a:level.board.cells,q:level.queue,ss:[]},opts={capacity:5,total:555};
const path=run.steps.map(s=>s.column-1);
assert.deepEqual(path,proof.path);assert.equal(path.length,57);assert.equal(run.slots,5);assert.equal(run.itemsUsed,0);
const replay=rules.validateSolution(initial,path,opts);
assert.equal(replay.valid,true);assert.equal(replay.reason,'win');
const states=path.map((_,i)=>rules.validateSolution(initial,path.slice(0,i),opts).state);
states.push(replay.state);
const signature=balls=>balls.filter(Boolean).map(b=>`${b.c}:${b.n}`).sort();
function check(ui,state,index){
 assert.deepEqual(ui.board,state.a,`board after ${index}`);
 assert.equal(ui.count,`${555-state.a.filter(c=>c!==-1).length} / 555 像素`);
 assert.equal(Number(ui.remaining.match(/\d+/)[0]),state.q.flat().length);
 assert.equal(ui.pressure.match(/\d+\/\d+/)[0],`${state.ss.length}/5`);
 assert.deepEqual(signature(ui.slots),signature(state.ss));
 assert.equal(ui.slots.length,5);assert.equal(ui.queue.length,12);
 for(let j=0;j<12;j++){
  const b=state.q[j%4][Math.floor(j/4)],observed=ui.queue[j];
  assert.deepEqual(observed?{c:observed.c,n:observed.n,bound:observed.bound}:null,b?{c:b.c,n:b.n,bound:b.bond!==undefined}:null,`visible queue ${j} after ${index}`);
  if(j<4&&observed)assert.equal(!observed.disabled,!!rules.topPairColumns(state,j,5));
 }
 // Undo starts with zero stock; the other three tools retain one throughout.
 assert.deepEqual(ui.tools.map(t=>Number(t.match(/库存 (\d+)/)[1])),[0,1,1,1]);
}
check(run.initial,states[0],0);
const staticSelections=[],staticIds=new Set(level.queue.flat().filter(b=>b.bond!==undefined).map(b=>b.id));
for(let i=0;i<path.length;i++){
 const step=run.steps[i];assert.equal(step.step,i+1);
 check(step.before,states[i],i);check(step.after,states[i+1],i+1);
 const cols=rules.topPairColumns(states[i],path[i],5),ids=cols.map(c=>states[i].q[c][0].id);
 if(ids.length===2&&ids.every(id=>staticIds.has(id))){
  assert.equal(states[i].q.flat().length-states[i+1].q.flat().length,2);
  staticSelections.push({step:i+1,ids});
 }
}
assert.equal(staticSelections.length,2);
const dynamicEvents=replay.events.map(event=>{
 const index=event.step+1,state=states[index],ui=run.steps[index-1].after;
 for(const id of event.ids){
  const col=state.q.findIndex(q=>q.some(b=>b.id===id)),row=state.q[col].findIndex(b=>b.id===id);
  assert.ok(row<3);assert.equal(ui.queue[row*4+col].fresh,true);assert.equal(ui.queue[row*4+col].bound,true);
 }
 return {browserStep:index,ids:event.ids};
});
assert.equal(dynamicEvents.length,3);assert.equal(run.steps.at(-1).after.status,'救援成功！');
const blocked=read('one-free-slot.json');assert.equal(blocked.afterStep,4);check(blocked.before,states[4],4);
assert.equal(blocked.before.pressure.match(/\d+\/\d+/)[0],'4/5');assert.equal(blocked.before.queue[0].bound,true);assert.equal(blocked.before.queue[0].disabled,true);assert.deepEqual(blocked.before,blocked.after);
const roundtrip=read('roundtrip.json');const identityFree=({id,order,...rest})=>rest;
assert.deepEqual(roundtrip.exported,level);assert.deepEqual(identityFree(roundtrip.reimported),identityFree(level));assert.notEqual(roundtrip.reimported.id,level.id);
const refresh=read('refresh.json');assert.deepEqual(refresh.before,refresh.after);
const original=JSON.parse(readFileSync(new URL('../examples/v0234-C/level.level.json',import.meta.url),'utf8'));
assert.deepEqual(identityFree(original),identityFree(level));
console.log(JSON.stringify({status:'passed',source:'Actual browser clicks and DOM observations; independently compared with shared engine',steps:path.length,pixels:555,slots:5,itemsUsed:0,staticSelections,dynamicEvents,fullBoardStates:58,oneFreeSlotBlocked:true,roundtrip:true,refresh:true},null,2));
