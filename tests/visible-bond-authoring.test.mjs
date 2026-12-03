import test from 'node:test';
import assert from 'node:assert/strict';
import {createDraft,changeDraft,importAsDraft,parseDraftJson} from '../packages/editor-model/index.js';
import {createEntry,emptyLibrary} from '../packages/operations/model.mjs';
import {adoptVisibleBonds,assertPublicationBonds} from '../packages/visible-bonds/authoring.mjs';
import {editQueue} from '../editor/src/queue-edit.mjs';
import {bondPairs} from '../editor/src/rule-edit.mjs';
import {mutate} from '../scripts/v0251/design.mjs';
import {VISIBLE_BOND_POLICY,validatePresetDistances,initialQueue} from '../packages/visible-bonds/index.mjs';

const ball=(id)=>({id,c:0,n:1});
function fixture(row=2){
  const d=createDraft({size:3});
  d.level.board.cells.fill(-1);
  d.level.queue=[[1,2,3,4].map(ball),[5,6,7,8].map(ball),[],[]];
  const [a,b]=[d.level.queue[0][0],d.level.queue[1][row]];a.bond=b.id;b.bond=a.id;
  d.level.board.cells.fill(0,0,8);return d;
}

test('draft, JSON, formal import and publishing enforce geometric bounds even when a legacy source omits the marker',()=>{
  const filtered=fixture(3),original=structuredClone(filtered);
  const legacy=structuredClone(filtered.level);delete legacy.rules.bondPolicy;
  for(const level of [filtered.level,legacy]){
    assert.throws(()=>importAsDraft(level,[]),/距离/);
    assert.throws(()=>createEntry(emptyLibrary(),level),/距离/);
    assert.throws(()=>assertPublicationBonds(level),/距离/);
  }
  const good=fixture(2);
  assert.throws(()=>parseDraftJson(good,JSON.stringify(filtered.level)),/距离/);
  assert.throws(()=>changeDraft(good,{level:filtered.level}),/距离/);
  assert.deepEqual(filtered,original);
});
test('authored source migration does not carry an old proof or silently downgrade visible timing',()=>{
  const d=fixture(1),old=structuredClone(d.level);delete old.rules.bondPolicy;old.referenceSolution={path:[1]};
  const revised=adoptVisibleBonds(old);
  assertPublicationBonds(revised);assert.throws(()=>assertPublicationBonds(old),/斜向/);
  assert.ok(old.referenceSolution);assert.equal(revised.referenceSolution,undefined);
  assert.throws(()=>parseDraftJson(d,JSON.stringify(old)),/保留/);
  assert.throws(()=>changeDraft(d,{level:old}),/保留/);
});
test('insertion and moving an unbound ball cannot indirectly separate preset partners beyond three cells',()=>{
  const q=fixture().level.queue,before=structuredClone(q);
  assert.throws(()=>editQueue(q,{type:'copy',id:5},VISIBLE_BOND_POLICY),/距离/);
  assert.throws(()=>editQueue(q,{type:'move',id:4,column:1,index:0},VISIBLE_BOND_POLICY),/距离/);
  assert.deepEqual(q,before);
  let seed=2166136261;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  let candidate=q;for(let i=0;i<200;i++){candidate=mutate(candidate,rand,VISIBLE_BOND_POLICY);assert.deepEqual(validatePresetDistances(candidate),[]);}
});
test('editor preview distinguishes initially active and deferred partners using board coordinates',()=>{
  const l=fixture().level;l.rules.bondPolicy=VISIBLE_BOND_POLICY;
  assert.equal(bondPairs(l.queue,VISIBLE_BOND_POLICY)[0].visible,true);
  for(const lane of l.queue.slice(0,2))lane.unshift(ball(lane[0].id+10));
  assert.equal(bondPairs(l.queue,VISIBLE_BOND_POLICY)[0].distance,3);
  assert.equal(bondPairs(l.queue,VISIBLE_BOND_POLICY)[0].visible,false);
  const q=initialQueue(l);assert.equal(q[0][1].pendingBond,7);assert.equal(q[0][1].bond,undefined);
});

test('JSON authoring rejects injected transient pair state on a draft',()=>{
  const d=fixture(),l=structuredClone(d.level);
  for(const col of l.queue)for(const ball of col)if(ball.bond!==undefined){
    ball.pendingBond=ball.bond;delete ball.bond;
  }
  assert.throws(()=>parseDraftJson(d,JSON.stringify(l)),/待激活/);
  assert.throws(()=>importAsDraft(l,[]),/待激活/);
});
