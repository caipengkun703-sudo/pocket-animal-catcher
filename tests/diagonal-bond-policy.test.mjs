import test from 'node:test';
import assert from 'node:assert/strict';
import {canActivateDiagonal,DIAGONAL_BOND_POLICY,VISIBLE_BOND_POLICY,initialQueue,rulesForLevel} from '../packages/visible-bonds/index.mjs';
import {assertLevel} from '../packages/visible-bonds/protocol.mjs';
import {assertPresetQueue,assertPublicationBonds} from '../packages/visible-bonds/authoring.mjs';
import {context,replayPath,seededRandom} from '../packages/analysis/index.mjs';
import {assertQueueLineage} from '../packages/runtime-rescue/queue-bonds.mjs';
import {initialRuntime,settleRuntime} from '../packages/runtime-rescue/index.mjs';
import {editQueue} from '../editor/src/queue-edit.mjs';
import {bondPairs} from '../editor/src/rule-edit.mjs';
import {mutate} from '../scripts/v0251/design.mjs';

const ball=id=>({id,c:0,n:1});
const empty=()=>Array(5).fill(null);
function example(policy=DIAGONAL_BOND_POLICY){
  const queue=[[1,2,3],[4,5,6,7],[8],[9]].map(col=>col.map(ball));
  queue[0][2].bond=7;queue[1][3].bond=3;
  return {schemaVersion:'1.0.0',id:'diagonal',order:8,name:'diagonal fixture',emoji:'A',
    board:{width:3,height:3,cells:Array(9).fill(0)},palette:['#000000','#FF0000','#00FF00','#0000FF','#FFFF00','#FF00FF'],
    queue,rules:{ruleset:'animal-catcher-v0229',slotCapacity:5,queueColumns:4,visibleRows:3,legacyLevelIndex:7,bondMilestones:[],bondPolicy:policy},
    generation:{algorithm:'legacy-v0229',seed:17,difficulty:2}};
}
test('only 12 oriented pairs in the 3 × 4 window can activate; invalid coordinates are never admitted',()=>{
  let n=0;
  for(const column of [-1,0,.5,1,2,3,4])for(const row of [-1,0,.5,1,2,3,5]){
    for(const c of [-1,0,.5,1,2,3,4])for(const r of [-1,0,.5,1,2,3,5]){
      const valid=[0,1,2,3].includes(c)&&[0,1,2,3].includes(column)&&Math.abs(column-c)===1&&
        ((row===0&&r===1)||(row===1&&r===0));
      assert.equal(canActivateDiagonal({column,row},{column:c,row:r}),valid);if(valid)n++;
    }
  }
  assert.equal(n,12);assert.equal(canActivateDiagonal(null,{column:0,row:0}),false);
});
test('deep presets wait through a visible horizontal refill, activate only on first/second row, then stay horizontal',()=>{
  const level=example(),rules=rulesForLevel(level),start=context(level).initial;
  assertLevel(level);assertPublicationBonds(level);
  let state=rules.advanceRuntime(start,1);
  assert.equal(state.q[0][2].pendingBond,7);assert.equal(state.q[1][2].pendingBond,3);
  for(const c of [0,0])state=rules.advanceRuntime(state,c);
  assert.equal(state.q[0][0].pendingBond,7);
  state=rules.advanceRuntime(state,1);
  assert.equal(state.q[0][0].bond,7);assert.equal(state.q[1][1].bond,3);
  assert.equal(rules.selection(state.q,empty(),0),null);
  state=rules.advanceRuntime(state,1);
  assert.equal(state.q[0][0].bond,7);assert.equal(state.q[1][0].bond,3);
  assert.equal(rules.selection(state.q,[1,1,1,1,null],0),null);
  assert.deepEqual(rules.selection(state.q,empty(),0),[{c:0,row:0},{c:1,row:0}]);
  const next=rules.advanceRuntime(state,0);
  assert.equal(next.q.flat().some(b=>b.id===3||b.id===7),false);
  const old=example(VISIBLE_BOND_POLICY),archive=context(old);
  assert.equal(archive.rules.advanceRuntime(archive.initial,1).q[0][2].bond,7);
});
test('new presets cannot be authored, imported or published horizontally, vertically, or over an intervening ball',()=>{
  const q=[[1,2],[3,4],[5,6],[7,8]].map(l=>l.map(ball));
  for(const id of [2,3,6,7]){
    assert.throws(()=>editQueue(q,{type:'bind',id:1,other:id}));
    const level=example();level.queue=structuredClone(q);level.board.cells[8]=-1;
    const target=level.queue.flat().find(b=>b.id===id);target.bond=1;level.queue[0][0].bond=id;
    assert.throws(()=>assertLevel(level));assert.throws(()=>assertPublicationBonds(level));
  }
  const legal=editQueue(q,{type:'bind',id:1,other:4});
  assert.deepEqual(bondPairs(legal).map(p=>[p.valid,p.visible]),[[true,true],[true,true]]);
  const original=structuredClone(legal);
  assert.throws(()=>editQueue(legal,{type:'move',id:3,column:3,index:2}));
  assert.deepEqual(legal,original);
});
test('grab before activation cancels both endpoints; forged activation after refill is rejected on restoration',()=>{
  const l=example(),rules=rulesForLevel(l),state=initialRuntime(l),bad=structuredClone(state);
  assertQueueLineage(state,l);
  for(const lane of bad.queue)for(const b of lane)if(b.pendingBond){b.bond=b.pendingBond;delete b.pendingBond;}
  assert.throws(()=>assertQueueLineage(bad,l),/visible|激活/);
  const pick=rules.selection(state.queue,state.slots,0,2,true);assert.deepEqual(pick,[{c:0,row:2}]);
  state.slots[0]={...state.queue[0].splice(2,1)[0],serial:++state.serial};
  const next=settleRuntime(rules,state).state;
  assert.equal(next.queue[1][3].bond,undefined);assert.equal(next.queue[1][3].pendingBond,undefined);
  assertQueueLineage(next,l);
});
test('immutable optimizer proposals keep diagonal geometry, reciprocity, identities and capacities',()=>{
  const base=example(),original=structuredClone(base.queue),rng=seededRandom(2621);
  let q=base.queue;
  for(let i=0;i<300;i++){q=mutate(q,rng);assertPresetQueue(q);assert.deepEqual(q.flat().sort((a,b)=>a.id-b.id),original.flat().sort((a,b)=>a.id-b.id));}
  assert.deepEqual(base.queue,original);
});
test('five-slot solver and frame replay use the same marked initial queue without changing source data',()=>{
  const level=example(),old=structuredClone(level),ctx=context(level);
  assert.deepEqual(initialQueue(level),ctx.initial.q);
  const proof=ctx.rules.solveLevel(ctx.initial,{budget:300,capacity:5,total:9});
  assert.equal(proof.status,'solved');assert.ok(ctx.rules.validateSolution(ctx.initial,proof.path,{capacity:5,total:9}).valid);
  const replay=replayPath(level,proof.path);
  assert.equal(replay.frames.at(-1).remainingPixels,0);assert.deepEqual(level,old);
});

test('publishing rejects valid legacy proofs for unmarked static and dynamic content, while archived reads replay them',async()=>{
  const {createEntry,emptyLibrary,createProof,backupArchivedPackage,readArchivedPackage,gate,importPackage,exportPackage,importCatalog,exportCatalog}=await import('../packages/operations/model.mjs');
  for(const dynamicOnly of [false,true]){
    const level=example();delete level.rules.bondPolicy;
    if(dynamicOnly){for(const b of level.queue.flat())delete b.bond;level.rules.bondMilestones=[.25];}
    const library=emptyLibrary(),working=createEntry(library,level,{animalId:library.animals[0].animalId});
    assert.equal(working.level.rules.bondPolicy,DIAGONAL_BOND_POLICY);
    const rules=context(level),solution=rules.rules.solveLevel(rules.initial,{budget:500,capacity:5,total:9});
    const archived={...working,enabled:true,level,proof:await createProof(level,solution.path)};
    library.entries.push(archived);
    const frozen=await backupArchivedPackage(library);
    assert.deepEqual((await readArchivedPackage(frozen)).entries[0],archived);
    await assert.rejects(gate(library,archived),/斜向/);
    await assert.rejects(importPackage(frozen),/斜向/);
    await assert.rejects(exportPackage(library),/斜向/);
    await assert.rejects(importCatalog(emptyLibrary(),exportCatalog(library)),/斜向/);
    assert.deepEqual(working.level.queue,level.queue);
  }
});
