import test from 'node:test';
import assert from 'node:assert/strict';
import {smallLevel} from './operations-fixtures.mjs';
import {runtimeFor,initialRuntime} from '../packages/runtime-rescue/index.mjs';
import {confirmSelection,playableSlots} from '../game/capture-turn.mjs';

function fixture(){
 const level=smallLevel();level.board.cells.fill(0);
 level.rules.legacyLevelIndex=3;level.rules.bondMilestones=[.1];level.generation.seed=20261124;
 level.queue=[[1,2,3],[4,5,6],[7,8],[9]].map(lane=>lane.map(id=>({id,c:0,n:1})));
 return level;
}
function insert(state,col){
 const next=structuredClone(state),ball=next.queue[col].shift();
 next.slots[next.slots.findIndex(b=>!b)]={...ball,ready:false,running:false,display:ball.n,serial:++next.serial};
 return next;
}
test('rapid input: the certified turn and durable checkpoint include threshold activation before presentation',()=>{
 const level=fixture(),rules=runtimeFor(level),before=insert(initialRuntime(level),0);
 const {state,events,freshBondIds}=confirmSelection(rules,before,9);
 assert.equal(events.length,1);assert.equal(events[0].pixel,6);assert.equal(events[0].ballId,1);
 assert.deepEqual(new Set(freshBondIds),new Set([2,5]));assert.equal(state.bondsActivated,1);
 assert.equal(rules.selection(state.queue,state.slots,0),null);assert.equal(before.grid[6],0);assert.equal(before.queue[0][0].bond,undefined);
});
test('rapid input: per-click ownership follows the selection sequence when visual arrivals are reversed',()=>{
 const level=fixture();level.rules.bondMilestones=[];const rules=runtimeFor(level);
 const a=confirmSelection(rules,insert(initialRuntime(level),0),9);
 const b=confirmSelection(rules,insert(a.state,1),9);
 assert.deepEqual([...a.events,...b.events].map(e=>[e.ballId,e.pixel]),[[1,6],[4,7]]);
});
test('rapid input: presentation-only departures expose legal choices and respect the sixth-slot reclaim rule',()=>{
 const slot={id:1,c:0,n:0},waiting={id:2,c:1,n:3};
 const display=[slot,waiting,null,null,null,slot];
 assert.deepEqual(playableSlots(display,2),[null,waiting,null,null,null]);assert.equal(display.length,6);
 assert.equal(playableSlots(display,1).length,6);
});

