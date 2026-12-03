import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {editLevelQueue} from '../editor/src/queue-edit.mjs';
import {createQueueDrag} from '../editor/src/queue-drag.mjs';
import {exportVerifiedLevel} from '../editor/src/editor-jobs.mjs';
import {assertDraft,changeDraft,createDraft,importAsDraft,parseDraftJson} from '../packages/editor-model/index.js';
import {assertLevel} from '../packages/level-format/index.js';
import {createEntry,createProof,emptyLibrary,gate,validateRelease} from '../packages/operations/model.mjs';
import {seededRandom} from '../packages/analysis/index.mjs';
import {mutate} from '../scripts/v0251/design.mjs';
import {VISIBLE_BOND_POLICY} from '../packages/visible-bonds/policy.mjs';

const directory=JSON.parse(readFileSync(new URL('../public/expert100-v2/release.json',import.meta.url)));
const original=directory.payload.entries.find(e=>e.sortOrder===4);
function movedLevel(){
  const level=structuredClone(original.level);
  const [four]=level.queue[1].splice(0,1);
  assert.equal(four.id,4);
  level.queue[0].splice(3,0,four);
  return level;
}

test('P0: JSON apply, imported draft, queue patch and export block the same-column pair 3/4',()=>{
  const d=createDraft({level:original.level});
  const invalid=movedLevel();
  assert.throws(()=>parseDraftJson(d,JSON.stringify(invalid)));
  assert.throws(()=>changeDraft(d,{level:invalid}));
  const old={...d,level:{...invalid,id:d.id}};
  assert.throws(()=>importAsDraft(old,[]));
  assert.throws(()=>exportVerifiedLevel(old,{status:'solved',verified:true,path:[0]},'revision','revision'));
  // Existing malformed drafts remain readable so the original queue can be repaired.
  assert.equal(assertDraft(old),old);
  const repaired=editLevelQueue(old.level,{type:'move',id:4,column:1,index:0});
  assert.deepEqual(repaired,original.level.queue);
  assert.deepEqual(changeDraft(old,{level:{...old.level,queue:repaired}}).level.queue,original.level.queue);
  for(const mode of ['self','dangling','one-way','second claimant','duplicate ID']){
    const l=structuredClone(original.level);
    const ball=l.queue[0][2],other=l.queue[1][0],third=l.queue[0][0];
    if(mode==='self')ball.bond=ball.id;
    if(mode==='dangling')ball.bond=2147483647;
    if(mode==='one-way')delete other.bond;
    if(mode==='second claimant')third.bond=ball.id;
    if(mode==='duplicate ID')third.id=ball.id;
    assert.throws(()=>importAsDraft({...d,level:{...l,id:d.id}},[]),mode);
    assert.throws(()=>parseDraftJson(d,JSON.stringify(l)),mode);
  }
});

test('P0: drag reject is atomic; valid reorder and moving a bound ball to a free column retain its partner',()=>{
  const old=structuredClone(original.level);
  const drag=createQueueDrag();drag.begin(4,7,0,0);drag.move(7,80,80);
  const action=drag.finish(7,{column:0,index:3});
  assert.equal(action.type,'move');
  assert.throws(()=>editLevelQueue(original.level,action));
  assert.deepEqual(original.level,old);
  for(const column of [1,2]){
    const queue=editLevelQueue(original.level,{type:'move',id:4,column,index:1});
    assert.equal(queue[column].find(b=>b.id===4).bond,3);
    assertLevel({...original.level,queue});
  }
});

test('P0: optimizer seed 1 no longer returns an illegal proposal on formal level 004',()=>{
  const queue=mutate(original.level.queue,seededRandom(1));
  assert.deepEqual(queue,original.level.queue);
  assertLevel({...original.level,queue});
});

test('P0: swapping a bound ball onto its partner’s column is blocked, but swapping the actual partners stays legal',()=>{
  const q=[[{id:1,bond:3},{id:2}],[{id:3,bond:1},{id:4}],[{id:5}],[]];
  const edit=(method,target)=>{
    const samples=[0,0,method,0,target];
    return mutate(q,()=>samples.shift(),VISIBLE_BOND_POLICY);
  };
  assert.deepEqual(edit(.45,.7),q);
  assert.deepEqual(edit(.65,.2),q);
  const legal=edit(.45,0);
  assert.deepEqual(legal.map(l=>l.map(b=>b.id)),[[3,2],[1,4],[5],[]]);
  assert.deepEqual(legal[0][0],q[1][0]);
});

test('P0: formal import and both local publication gates reject illegal bonds even when presented with a proof',async()=>{
  const level=movedLevel(),library=emptyLibrary(),entry={...original,level};
  assert.throws(()=>assertLevel(level));
  assert.throws(()=>createEntry(library,level));
  library.entries.push(entry);
  await assert.rejects(gate(library,entry),/绑定/);
  await assert.rejects(validateRelease(library),/绑定/);
  await assert.rejects(createProof(level,original.proof.path),/绑定/);
});

test('P0: reciprocally bound pairs on different columns still require a selectable proof',async()=>{
  const b=(id,bond)=>({id,bond,c:0,n:1});
  const deadlock={...original.level,board:{width:2,height:2,cells:[0,0,0,0]},queue:[[b(1,3),b(2,4)],[b(4,2),b(3,1)],[],[]]};
  assertLevel(deadlock);
  await assert.rejects(createProof(deadlock,[0,1]),/通关/);
});
