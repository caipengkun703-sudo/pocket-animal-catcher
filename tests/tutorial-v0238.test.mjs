import test from 'node:test';
import assert from 'node:assert/strict';
import { assertLevel } from '../packages/level-format/index.js';
import { assertRuntime, runtimeOutcome } from '../packages/runtime-rescue/index.mjs';
import { LESSONS, createLesson, tutorialProgress } from '../game/tutorial-model.mjs';

const pick=(scene,c,row=0)=>{
  const result=scene.select(c,row);
  assert.ok(result,'Expected a guided, legal choice');
  assertRuntime(scene.state);
  assert.equal(scene.outcome,runtimeOutcome(scene.rules,scene.state));
  return result;
};
test('tutorial scenes use separate T01–T05 identities and strict five-slot level data',()=>{
  assert.deepEqual(LESSONS.map(l=>l.id),['T01','T02','T03','T04','T05']);
  for(const level of LESSONS){assertLevel(level);const scene=createLesson(level.id);
    assert.equal(scene.state.slots.length,5);assertRuntime(scene.state);
    assert.ok(!Object.hasOwn(level,'animalId'));
  }
});
test('T01 matches exact pixels and leaves the other color for a second choice',()=>{
  const s=createLesson('T01'); const first=pick(s,0);
  assert.equal(first.events.length,7); assert.ok(first.events.every(e=>e.color===0));
  assert.equal(pick(s,1).outcome,'win');
});
test('T02 inner ball waits for exposed bottom layer then both complete',()=>{
  const s=createLesson('T02');assert.equal(pick(s,0).events.length,0);
  assert.equal(s.state.slots[0].n,8);const r=pick(s,1);assert.equal(r.outcome,'win');
  assert.deepEqual(r.events.map(e=>e.color),[...Array(8).fill(2),...Array(8).fill(1)]);
});
test('T03 reaches a real five-slot loss and replays a winning route from the original board',()=>{
  const s=createLesson('T03');assert.equal(s.retry(),false);
  for(const c of [0,1,2,0,1])pick(s,c);
  assert.equal(s.outcome,'lose');assert.equal(s.state.slots.filter(Boolean).length,5);
  assert.equal(s.select(3),null);assert.equal(s.retry(),true);
  assert.deepEqual(s.state.grid,s.level.board.cells);assert.equal(s.retry(),false);
  for(const c of [3,0,1,2,0,1])pick(s,c);
  assert.equal(s.outcome,'win');
});
test('T04 disjoint shared-engine events span three balls while the fourth remains selectable',()=>{
  const s=createLesson('T04');pick(s,1);pick(s,0);const batch=pick(s,2).events;
  assert.equal(new Set(batch.map(e=>e.ballId)).size,3);
  assert.equal(new Set(batch.map(e=>e.pixel)).size,batch.length);
  assert.equal(pick(s,3).outcome,'win');
});
test('T05 keeps bound partners in rescue, uses a real second-row grab and settles both zones',()=>{
  const s=createLesson('T05');assert.equal(s.rescue(),null);assert.equal(s.armGrab(),false);
  assert.deepEqual(pick(s,1).selected,[2,1]);
  for(const c of [0,1,2])pick(s,c);
  assert.equal(s.outcome,'lose');
  assert.deepEqual(s.rescue(),[2,1]);assert.equal(s.rescue(),null);assertRuntime(s.state);
  assert.equal(s.state.slots.filter(Boolean).length,3);
  assert.equal(s.state.rescueSlots[0].bond,s.state.rescueSlots[1].id);
  assert.equal(s.select(3,1),null);assert.equal(s.armGrab(),true);
  const result=pick(s,3,1);assert.deepEqual(new Set(result.events.map(e=>e.zone)),new Set(['normal','rescue']));
  assert.equal(s.usedGrab,true);assert.equal(s.armGrab(),false);
  assert.equal(s.state.rescueSlots.filter(Boolean).length,0);
  assert.equal(pick(s,3).outcome,'win');
});
test('tutorial completion and skips persist idempotently per audience and preserve unrelated storage',()=>{
  const values=new Map([['animal-catcher-operations','intact']]);
  const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
  const first=tutorialProgress(storage,'official'), internal=tutorialProgress(storage,'internal');
  first.complete('T01');first.complete('T01');internal.skip();
  assert.deepEqual(tutorialProgress(storage,'official').read(),{completed:['T01'],skipped:false});
  assert.deepEqual(internal.read(),{completed:[],skipped:true});
  assert.equal(values.get('animal-catcher-operations'),'intact');
  assert.throws(()=>first.complete('001'));assert.equal(values.size,3);
});
test('starting or replaying a lesson cannot mutate its template or another attempt',()=>{
  const src=JSON.stringify(LESSONS),s=createLesson('T04');pick(s,0);
  const second=createLesson('T04');assert.equal(second.step,0);
  assert.deepEqual(second.state.grid,second.level.board.cells);
  assert.equal(JSON.stringify(LESSONS),src);assert.throws(()=>createLesson('100'));
});

test('every guided branch can finish, including either bonded endpoint and all legal post-retry orders',()=>{
  function apply(s,a){
    if(a==='retry')assert.ok(s.retry());
    else if(a==='rescue')assert.ok(s.rescue());
    else if(a==='grab')assert.ok(s.armGrab());
    else pick(s,...a);
  }
  for(const level of LESSONS){
    const pending=[[]];let wins=0;
    while(pending.length){
      const path=pending.pop(),scene=createLesson(level.id);
      for(const a of path)apply(scene,a);
      if(scene.outcome==='win'){wins++;continue;}
      const choices=[];
      for(let c=0;c<4;c++)for(let r=0;r<3;r++)if(scene.allowed(c,r))choices.push([c,r]);
      if(scene.outcome==='lose')choices.push(level.id==='T03'?'retry':'rescue');
      if(scene.rescued&&!scene.grab&&!scene.usedGrab)choices.push('grab');
      assert.ok(choices.length>0&&path.length<16,'No lesson may stall: '+level.id+' '+path);
      for(const a of choices)pending.push([...path,a]);
    }
    assert.ok(wins>0);
  }
});
