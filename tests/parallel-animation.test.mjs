import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRules} from '../packages/core/index.js';
import {context} from '../packages/analysis/index.mjs';
import {confirmCaptures,createCaptureAnimator} from '../game/capture-animation.mjs';
import {parallelLevel} from './operations-fixtures.mjs';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const b=(id,c,n,serial=id)=>({id,c,n,serial,ready:true,running:false});
for(const count of [2,3,5])test(`parallel: ${count} balls receive unique engine-confirmed events and share real settlement`,()=>{
 const l=parallelLevel(count),ctx=context(l),slots=l.queue.flat().sort((a,b)=>a.id-b.id).map(x=>b(x.id,x.c,x.n)),grid=l.board.cells.slice();
 const expected=ctx.rules.settle({a:grid,q:l.queue,ss:slots}),events=confirmCaptures(ctx.rules,grid,slots);
 assert.equal(new Set(events.map(e=>e.ballId)).size,count);assert.equal(new Set(events.map(e=>e.pixel)).size,count*count);assert.deepEqual(grid,expected.a);assert.ok(slots.every(s=>s.n===0));
});
test('parallel: same-color balls receive disjoint pixels in original serial order',()=>{const rules=createRules({size:3,levelIndex:3}),grid=Array(9).fill(0),slots=[b(2,0,5,2),b(1,0,4,1)],events=confirmCaptures(rules,grid,slots);assert.deepEqual(events.map(e=>e.ballId),[1,1,1,1,2,2,2,2,2]);assert.equal(new Set(events.map(e=>e.pixel)).size,9);assert.equal(events.at(-1).remaining,0);});
test('parallel: a waiting ball cannot block other colors and resumes when exposed',()=>{const rules=createRules({size:2,levelIndex:3}),grid=[0,0,1,1],slots=[b(1,0,2)];assert.deepEqual(confirmCaptures(rules,grid,slots),[]);slots.push(b(2,1,2));const events=confirmCaptures(rules,grid,slots);assert.deepEqual(events.map(e=>e.ballId),[2,2,1,1]);assert.ok(grid.every(v=>v===-1));});
test('parallel: arrival barriers and outer-layer order remain the engine responsibility',()=>{const rules=createRules({size:2,levelIndex:3}),grid=[0,0,1,1],slots=[{...b(1,0,2),ready:false},b(2,1,2)];assert.deepEqual(confirmCaptures(rules,grid,slots),[]);slots[0].ready=true;const events=confirmCaptures(rules,grid,slots);assert.ok(events.slice(0,2).every(e=>e.pixel>=2));});
test('parallel: calling pump twice cannot settle any pixel twice',()=>{const rules=createRules({size:2,levelIndex:3}),grid=[0,1,0,1],slots=[b(1,0,2),b(2,1,2)];const a=confirmCaptures(rules,grid,slots),c=confirmCaptures(rules,grid,slots);assert.equal(a.length,4);assert.deepEqual(c,[]);});
test('parallel: bound pair confirmation equals atomic shared-engine selection',()=>{const l=parallelLevel(2,true),ctx=context(l),selected=ctx.rules.selection(l.queue,Array(5).fill(null),0),slots=selected.map(({c})=>b(l.queue[c][0].id,l.queue[c][0].c,l.queue[c][0].n));assert.equal(slots.length,2);const grid=l.board.cells.slice();assert.equal(new Set(confirmCaptures(ctx.rules,grid,slots).map(e=>e.ballId)).size,2);assert.deepEqual(grid,ctx.rules.advanceRuntime(ctx.initial,0).a);});
for(const count of [2,3,5])test(`animation lanes: all ${count} balls actually start before any particle resolves`,async()=>{
 const running=new Set(),release=[],finished=[];
 const a=createCaptureAnimator({play:async e=>{running.add(e.ballId);await new Promise(r=>release.push(r));},finish:async id=>finished.push(id)});
 a.enqueue(Array.from({length:count},(_,i)=>({ballId:i+1,pixel:i})));
 await tick();assert.equal(running.size,count);assert.equal(a.active,count);assert.equal(a.particles,count);assert.equal(finished.length,0);release.splice(0).forEach(r=>r());await tick();assert.equal(a.active,0);assert.equal(finished.length,count);
});
test('animation lanes: global particle cap is respected without starving a ball',async()=>{
 const release=[],played=[],a=createCaptureAnimator({limit:5,perBall:2,play:async e=>{played.push(e.ballId);await new Promise(r=>release.push(r));}});
 a.enqueue(Array.from({length:30},(_,i)=>({ballId:i%5,pixel:i})));
 await tick();assert.equal(a.particles,5);for(let i=0;i<20&&a.active;i++){release.splice(0).forEach(r=>r());await tick();assert.ok(a.particles<=5);}assert.equal(played.length,30);assert.equal(new Set(played).size,5);assert.equal(a.active,0);
});
test('animation lanes: appending new exposures never creates a second lane for same ball',async()=>{
 const release=[],played=[],starts=[],finished=[],a=createCaptureAnimator({start:id=>starts.push(id),play:async e=>{played.push(e.pixel);await new Promise(r=>release.push(r));},finish:async id=>finished.push(id)});
 a.enqueue([{ballId:1,pixel:2}]);await tick();a.enqueue([{ballId:1,pixel:3},{ballId:2,pixel:4}]);await tick();assert.deepEqual(starts,[1,2]);for(let i=0;i<3;i++){release.splice(0).forEach(r=>r());await tick();}assert.deepEqual(played.sort(),[2,3,4]);assert.deepEqual(finished.sort(),[1,2]);
});
test('animation lanes: undo/restart/exit cancellation prevents stale completion and releases pool',async()=>{
 const release=[],finished=[],a=createCaptureAnimator({limit:2,play:async(e,signal)=>{await new Promise(r=>release.push(r));assert.equal(signal.aborted,true);},finish:async id=>finished.push(id)});
 a.enqueue(Array.from({length:10},(_,i)=>({ballId:i,pixel:i})));await tick();a.cancel();assert.equal(a.active,0);assert.equal(a.particles,0);release.splice(0).forEach(r=>r());await tick();assert.deepEqual(finished,[]);assert.equal(a.particles,0);
});
test('animation lanes: a new generation is independent of unresolved prior particles',async()=>{
 const release=[],completed=[],a=createCaptureAnimator({limit:1,play:async e=>{if(e.ballId===1)await new Promise(r=>release.push(r));},finish:async id=>completed.push(id)});
 a.enqueue([{ballId:1,pixel:0}]);await tick();a.cancel();a.enqueue([{ballId:2,pixel:1}]);await tick();assert.deepEqual(completed,[2]);release.forEach(r=>r());await tick();assert.deepEqual(completed,[2]);assert.equal(a.particles,0);
});
test('parallel: all historical reference paths match shared settlement at every step',()=>{
 for(let i=1;i<=30;i++){
  const l=JSON.parse(readFileSync(new URL(`../levels/level-${String(i).padStart(2,'0')}.json`,import.meta.url))),ctx=context(l);
  const solved=ctx.rules.solveLevel(ctx.initial,{budget:50000,total:ctx.total});assert.equal(solved.status,'solved');let state=ctx.initial;
  for(const col of solved.path){const expected=ctx.rules.advanceRuntime(state,col),selected=ctx.rules.selection(state.q,[...state.ss,...Array(5-state.ss.length).fill(null)],col),q=structuredClone(state.q),grid=state.a.slice();let serial=Math.max(0,...state.ss.map(b=>b.serial??0));const slots=state.ss.map(x=>({...x,ready:true,running:false}));for(const {c} of selected)slots.push({...q[c].shift(),ready:true,running:false,serial:++serial});confirmCaptures(ctx.rules,grid,slots);assert.deepEqual(grid,expected.a);assert.deepEqual(slots.filter(b=>b.n>0).map(({id,c,n})=>({id,c,n})),expected.ss.map(({id,c,n})=>({id,c,n})));state=expected;const binding=ctx.rules.activateBonds({grid:state.a,queue:state.q,slots:[...state.ss,...Array(5-state.ss.length).fill(null)],total:ctx.total,bondsActivated:state.bondsActivated??0,bondTrySignature:state.bondTrySignature??''});state.bondsActivated=binding.bondsActivated;state.bondTrySignature=binding.bondTrySignature;}
  assert.equal(ctx.rules.outcome(state,5),'win');
 }
});
