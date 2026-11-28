import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initialRuntime,runtimeFor,assertRuntime,planRescue,applyRescue,settleRuntime,confirmRuntime,runtimeOutcome,activateRuntimeBonds} from '../packages/runtime-rescue/index.mjs';

const level=JSON.parse(readFileSync(new URL('../examples/v0236-acceptance/loss.json',import.meta.url))),rules=runtimeFor(level);
const copy=value=>structuredClone(value);
function blocked(){const s=initialRuntime(level);for(let i=0;i<5;i++)s.slots[i]={...s.queue[0].shift(),serial:i+1,ready:true,running:false};return s;}

test('rescue boundaries: forged transfer indices cannot move different balls under valid IDs',()=>{
  const s=blocked(),p=planRescue(rules,s),before=copy(s);
  for(const from of [[2,3],[0,0],[1,0],[0],[-1,2],[0,99]])assert.throws(()=>applyRescue(rules,s,{...p,from}),/策略/);
  assert.deepEqual(s,before);
});

test('rescue boundaries: an unmarked target of a one-sided binding is not a free single',()=>{
  const s=blocked();s.slots[3].bond=1;const plan=planRescue(rules,s);
  assert.deepEqual(plan.ids,[2,3]);assert.equal(s.slots[3].bond,1);
});

test('rescue boundaries: self-bonds and third-party incoming references are excluded without unbinding',()=>{
  const self=blocked();self.slots[0].bond=1;assert.deepEqual(planRescue(rules,self).ids,[2,3]);
  const third=blocked();third.slots[0].bond=2;third.slots[1].bond=1;third.slots[2].bond=1;
  assert.deepEqual(planRescue(rules,third).ids,[4,5]);assert.deepEqual(third.slots.slice(0,3).map(b=>b.bond),[2,1,1]);
});

test('rescue boundaries: eligibility is checked after a used sixth slot actually disappears',()=>{
  const s=blocked();s.slots.push({...s.queue[1].shift(),serial:0,ready:true,running:false});s.extraMode=2;
  s.queue[0][0].bond=s.queue[1][0].id;s.queue[1][0].bond=s.queue[0][0].id;
  // Moving the oldest ball in the temporary slot would leave just one normal
  // free slot after that slot retracts; the pending pair needs two.
  const p=planRescue(rules,s);assert.deepEqual(p.ids,[1,2]);assert.ok(!p.from.includes(5));
  const next=applyRescue(rules,s,p);assert.equal(next.slots.length,6);assert.equal(next.extraMode,2);assert.equal(rules.selection(next.queue,next.slots,0).length,2);
});

test('rescue boundaries: global running, arrivals and net transaction flags prevent planning',()=>{
  for(const field of ['active','arrivals','netBusy']){const s=blocked();s[field]=field==='netBusy'?true:1;assert.throws(()=>planRescue(rules,s),/稳定/);}
});

test('rescue validation: malformed geometry, sparse arrays and non-column queues are rejected',()=>{
  const mutations=[s=>s.grid=[],s=>s.grid.pop(),s=>delete s.grid[0],s=>s.grid[0]=6,s=>s.queue[0]={},s=>delete s.queue[0][0],s=>s.slots={},s=>delete s.slots[0],s=>s.rescueSlots=[null],s=>s.rescueSlots[0]=undefined];
  for(const mutate of mutations){const s=initialRuntime(level);mutate(s);assert.throws(()=>assertRuntime(s));}
});

test('rescue validation: negative or oversized hidden slot capacity and duplicate IDs are rejected',()=>{
  for(const change of [b=>b.n=-1,b=>b.n=13,b=>b.id=0,b=>b.c=NaN,b=>b.serial=-1,b=>b.ready='yes',b=>b.running=1,b=>b.bond=0,b=>b.display=Infinity]){
    const s=blocked();change(s.slots[0]);assert.throws(()=>assertRuntime(s));
  }
  const duplicate=blocked();duplicate.rescueSlots[0]=copy(duplicate.slots[0]);assert.throws(()=>assertRuntime(duplicate),/重复/);
});

test('rescue validation: completed records cannot fabricate an active or queued partner completion',()=>{
  for(const completed of [[1],[6],[999,999],[-1],['999'],null]){const s=blocked();s.completed=completed;assert.throws(()=>assertRuntime(s),/完成/);}
});

test('rescue validation: metadata and temporary slot shape must remain coherent',()=>{
  for(const change of [s=>s.serial=-1,s=>s.bondsActivated=4,s=>s.bondTrySignature=null,s=>s.extraMode=1,s=>s.slots.push(null),s=>{delete s.completed;}]){
    const s=initialRuntime(level);change(s);assert.throws(()=>assertRuntime(s));
  }
});

test('rescue projection: visual zero-capacity balls normalize once while persistent negatives are rejected',()=>{
  const s=initialRuntime(level);s.grid.fill(-1);s.queue=[[],[],[],[]];s.slots[0]={id:1,c:0,n:0,serial:7,ready:true,running:true};
  assert.throws(()=>assertRuntime(s));assertRuntime(s,{allowCompletedSlots:true});
  const settled=settleRuntime(rules,s).state;assert.equal(settled.slots[0],null);assert.deepEqual(settled.completed,[1]);assert.equal(settled.serial,7);assertRuntime(settled);
  assert.deepEqual(settleRuntime(rules,settled).state.completed,[1]);assert.equal(s.slots[0].n,0);
});

function sameColor(){const s=initialRuntime(level);s.grid=[-1,-1,-1,-1,-1,-1,0,0,-1];s.queue=[[],[],[],[]];s.slots[0]={id:1,c:0,n:1,serial:2,ready:true,running:false};s.rescueSlots[1]={id:2,c:0,n:1,serial:1,ready:true,running:false};return s;}

test('rescue projection: minimal animation object preserves serial ownership across physical areas',()=>{
  const s=sameColor(),events=confirmRuntime(rules,{grid:s.grid,slots:s.slots,rescueSlots:s.rescueSlots});
  assert.deepEqual(events.map(e=>[e.ballId,e.zone,e.slot,e.pixel]),[[2,'rescue',1,6],[1,'normal',0,7]]);assert.equal(new Set(events.map(e=>e.pixel)).size,2);
});

test('rescue projection: original arrival barrier applies even when the oldest ball is in rescue',()=>{
  const s=sameColor();s.rescueSlots[1].ready=false;const before=s.grid.slice();assert.deepEqual(confirmRuntime(rules,s),[]);assert.deepEqual(s.grid,before);
  s.rescueSlots[1].ready=true;assert.equal(confirmRuntime(rules,s).length,2);
});

test('rescue projection: mismatched engine dimensions fail before any pixel mutation',()=>{
  const s=sameColor(),before=copy(s),other=runtimeFor({...level,board:{width:1,height:1,cells:[0]},queue:[[{id:1,c:0,n:1}],[],[],[]]});
  assert.throws(()=>confirmRuntime(other,s),/尺寸/);assert.deepEqual(s,before);
});

test('rescue dynamic bindings: arrival and animation guards are forwarded to unchanged core',()=>{
  const source=JSON.parse(readFileSync(new URL('../examples/v0234-C/level.level.json',import.meta.url)));
  const r=runtimeFor(source),s=initialRuntime(source);s.bondTrySignature='unchanged';
  for(const patch of [{active:1},{arrivals:1},{netBusy:true},{done:true}]){
    const v={...copy(s),...patch};const result=activateRuntimeBonds(r,v,100000);assert.equal(result.activated,false);assert.equal(v.bondTrySignature,'unchanged');
  }
});

test('rescue regression: original 30 shared-engine certified paths settle through both-zone runtime without changing results',()=>{
  for(let index=1;index<=30;index++){
    const l=JSON.parse(readFileSync(new URL(`../levels/level-${String(index).padStart(2,'0')}.json`,import.meta.url))),r=runtimeFor(l);
    let s=initialRuntime(l);const proof=r.solveLevel({a:l.board.cells,q:l.queue,ss:[]},{budget:12000,capacity:5,total:l.board.cells.filter(v=>v>=0).length});assert.equal(proof.verified,true,l.id);const path=proof.path;
    for(const column of path){
      const selected=r.selection(s.queue,s.slots,column);assert.ok(selected,`${l.id} column ${column}`);
      for(const {c} of selected){const slot=s.slots.findIndex(b=>!b);s.slots[slot]={...s.queue[c].shift(),serial:++s.serial,ready:true,running:false};}
      s=settleRuntime(r,s).state;activateRuntimeBonds(r,s,l.board.cells.filter(v=>v>=0).length);assertRuntime(s);
    }
    assert.equal(runtimeOutcome(r,s),'win',l.id);assert.deepEqual(s.rescueSlots,[null,null]);
  }
});
