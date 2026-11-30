import test from 'node:test';
import assert from 'node:assert/strict';
import {context} from '../packages/analysis/index.mjs';
import {importPackage} from '../packages/operations/model.mjs';
import {initialRuntime,runtimeFor,settleRuntime} from '../packages/runtime-rescue/index.mjs';
import {rapidFixture,oracle,temporaryPack} from './rapid-bonds-fixture.mjs';

test('rapid taps: original rule at 10% pairs the new column head with a buried partner before its next selection',async()=>{
  const level=rapidFixture(true),state=oracle(level,[0]),ctx=context(level);
  assert.equal(state.bondsActivated,1);
  assert.equal(state.q[0][0].id,2);
  assert.equal(state.q[0][0].bond,5);
  assert.equal(state.q[1][1].bond,2);
  assert.equal(ctx.rules.topPairColumns(state,0,5),null);
  const decoded=await importPackage(await temporaryPack(level));
  assert.equal(decoded.entries[0].proof.capacity,5);
});
test('rapid taps: two same-color balls have serially confirmed pixel ownership at each checkpoint',()=>{
  const level=rapidFixture(false),rules=runtimeFor(level);
  let state=initialRuntime(level);
  const captures=[];
  for(const [i,column] of [0,1].entries()){
    const ball=state.queue[column].shift();
    state.slots[state.slots.indexOf(null)]={...ball,serial:++state.serial,ready:true};
    const settled=settleRuntime(rules,state);
    state=settled.state;captures.push(...settled.events.map(e=>[e.ballId,e.pixel]));
    assert.deepEqual(state.grid,oracle(level,[0,1].slice(0,i+1)).a);
  }
  assert.deepEqual(captures,[[1,6],[4,7]]);
});
