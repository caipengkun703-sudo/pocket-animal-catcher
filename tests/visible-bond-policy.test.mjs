import test from 'node:test';
import assert from 'node:assert/strict';
import {initialQueue,rulesForLevel,syncVisibleBonds,canActivatePositions,VISIBLE_BOND_POLICY} from '../packages/visible-bonds/index.mjs';
import {validateLevel} from '../packages/visible-bonds/protocol.mjs';
import {context,replayPath} from '../packages/analysis/index.mjs';
import {initialRuntime,runtimeFor,assertRuntime,settleRuntime} from '../packages/runtime-rescue/index.mjs';
import {assertQueueLineage,indexQueueBonds,checkedActivation} from '../packages/runtime-rescue/queue-bonds.mjs';
const ball=id=>({id,c:0,n:1});
function example(){
  const queue=[[1,2,3],[4,5,6,7],[8],[9]].map(col=>col.map(ball));
  queue[0][2].bond=7;queue[1][3].bond=3;
  return {schemaVersion:'1.0.0',id:'visibility',order:8,name:'visible fixture',emoji:'A',
    board:{width:3,height:3,cells:Array(9).fill(0)},palette:['#000000','#FF0000','#00FF00','#0000FF','#FFFF00','#FF00FF'],
    queue,rules:{ruleset:'animal-catcher-v0229',slotCapacity:5,queueColumns:4,visibleRows:3,legacyLevelIndex:7,bondMilestones:[],bondPolicy:VISIBLE_BOND_POLICY},
    generation:{algorithm:'legacy-v0229',seed:17,difficulty:2}};
}
const free=()=>Array(5).fill(null);
test('protocol versions separate hidden presets and legacy always-active pairs',()=>{
  const level=example(),before=structuredClone(level);
  assert.ok(validateLevel(level).valid);
  const queue=initialQueue(level);
  assert.equal(queue[0][2].pendingBond,7);
  assert.equal(queue[0][2].bond,undefined);
  assert.deepEqual(level,before);
  delete level.rules.bondPolicy;
  assert.equal(initialQueue(level)[0][2].bond,7);
  level.rules.bondPolicy='unrecognized';
  assert.equal(validateLevel(level).valid,false);
});
test('published configuration rejects D4 and pending checkpoint fields',()=>{
  const l=example();
  [l.queue[0][0],l.queue[0][2]]=[l.queue[0][2],l.queue[0][0]];
  assert.match(validateLevel(l).errors.join(),/3/);
  delete l.rules.bondPolicy;
  assert.ok(validateLevel(l).valid);
  l.queue[0][0].pendingBond=7;
  assert.equal(validateLevel(l).valid,false);
});
test('just-exposed presets activate, retain partners during refill, and require two normal slots',()=>{
  const l=example(),rules=rulesForLevel(l),start=context(l).initial;
  let state=rules.advanceRuntime(start,1);
  assert.equal(state.q[0][2].bond,7);
  assert.equal(state.q[1][2].bond,3);
  assert.equal(start.q[0][2].pendingBond,7);
  for (const c of [0,0,1,1]) state=rules.advanceRuntime(state,c);
  assert.deepEqual(rules.selection(state.q,free(),0),[{c:0,row:0},{c:1,row:0}]);
  assert.equal(rules.selection(state.q,[1,1,1,1,null],0),null);
  assert.equal(rules.advanceRuntime(state,0).q.flat().some(b=>b.id===3||b.id===7),false);
});
test('active D3 pair stays bound after refill increases its current distance to four',()=>{
  const q=[[ball(1),ball(2),{...ball(3),pendingBond:7}],[],[ball(4),{...ball(7),pendingBond:3}],[]];
  syncVisibleBonds(q);
  assert.equal(q[0][2].bond,7);
  q[2].shift();
  syncVisibleBonds(q);
  assert.equal(canActivatePositions({column:0,row:2},{column:2,row:0}),false);
  assert.equal(q[0][2].bond,7);
});
test('early normal pick and grab cancel pending pair in both areas, undo snapshot remains unchanged',()=>{
  const l=example(),rules=runtimeFor(l);
  for (const lower of [false,true]) {
    let state=initialRuntime(l);
    if (!lower) for (let step=0;step<2;step++){
      state.slots[0]={...state.queue[0].shift(),serial:++state.serial};
      state=settleRuntime(rules,state).state;
    }
    const old=structuredClone(state),row=lower?2:0;
    assert.ok(rules.selection(state.queue,state.slots,0,row,lower));
    state.slots[0]={...state.queue[0].splice(row,1)[0],serial:++state.serial};
    state=settleRuntime(rules,state).state;
    assert.equal(state.queue[1][3].pendingBond,undefined);
    assert.equal(state.queue[1][3].bond,undefined);
    assert.equal(old.queue[0][row].pendingBond,7);
    assertRuntime(state);assertQueueLineage(state,l);
  }
});
test('net removing a pending partner cancels only that preset; dynamic picker reserves pending balls',()=>{
  const l=example(),rules=runtimeFor(l),q=initialQueue(l);
  const revised=rules.rebalanceNetColor(q,free(),0,1,0);
  assert.equal(revised.q[1].some(b=>b.id===7),false);
  assert.equal(revised.q[0][2].pendingBond,undefined);
  const testQueue=[[{...ball(1),pendingBond:8}], [ball(2),ball(3),ball(4),{...ball(8),pendingBond:1}],[],[]];
  const dynamic=rulesForLevel({...l,rules:{...l.rules,bondMilestones:[.25]}});
  const ctx={grid:[0,...Array(8).fill(-1)],queue:testQueue,slots:free(),total:9,bondsActivated:0};
  assert.equal(checkedActivation(dynamic,ctx).activated,false);
  assert.equal(indexQueueBonds(testQueue).get(1).ball.pendingBond,8);
});
test('solver, stepped replay and rescue runtime agree on policy and five-slot proof',()=>{
  const level=example(),ctx=context(level),result=ctx.rules.solveLevel(ctx.initial,{budget:100});
  assert.equal(result.status,'solved');
  assert.ok(ctx.rules.validateSolution(ctx.initial,result.path).valid);
  const replay=replayPath(level,result.path);
  assert.equal(replay.frames.at(-1).remainingPixels,0);
  const state=initialRuntime(level);
  assertQueueLineage(state,level);
  state.queue[0][2].bond=7;state.queue[1][3].bond=3;
  delete state.queue[0][2].pendingBond;delete state.queue[1][3].pendingBond;
  assert.throws(()=>assertQueueLineage(state,level),/visible/);
});

test('public player bundle replays visible presets without exposing editor search or answer APIs',async()=>{
  const {build}=await import('vite');
  const {fileURLToPath}=await import('node:url');
  const {playerRulesPlugin}=await import('../scripts/v0250/web-rules.mjs');
  const built=await build({configFile:false,logLevel:'error',plugins:[playerRulesPlugin()],
    build:{write:false,minify:false,lib:{entry:fileURLToPath(new URL('../packages/visible-bonds/index.mjs',import.meta.url)),name:'Rules',formats:['es']}}});
  const chunk=[built].flat().flatMap(e=>e.output).find(e=>e.type==='chunk');
  const mod=await import('data:text/javascript;base64,'+Buffer.from(chunk.code).toString('base64'));
  const level=example(),player=mod.rulesForLevel(level);
  assert.equal(player.solveLevel,undefined);
  assert.equal(player.validateSolution,undefined);
  assert.equal(player.solve,undefined);
  assert.equal(player.generate,undefined);
  assert.equal(player.feasible,undefined);
  const source=context(level),proof=source.rules.solveLevel(source.initial,{budget:150});
  let state={...source.initial,q:mod.initialQueue(level)};
  for (const col of proof.path) state=player.advanceRuntime(state,col);
  assert.equal(player.outcome(state,5),'win');
  const dynamicLevel=example();
  dynamicLevel.rules.bondMilestones=[.25];
  dynamicLevel.queue[0].forEach(b=>delete b.bond);
  dynamicLevel.queue[1].forEach(b=>delete b.bond);
  const dyn=mod.rulesForLevel(dynamicLevel),q=mod.initialQueue(dynamicLevel);
  const args={grid:[0,0,0,0,0,0,-1,-1,-1],queue:q,slots:free(),total:9};
  const activation=dyn.activateBonds(args);
  assert.equal(activation.activated,true);
  assert.equal(activation.proof,null);
  assert.equal(indexQueueBonds(q).get(activation.freshBondIds[0]).ball.bond,activation.freshBondIds[1]);
});

test('activation agrees with the full four-column distance and visibility table, including first hidden row',()=>{
  for(let ca=0;ca<4;ca++) for(let cb=0;cb<4;cb++)
    for(let ra=0;ra<5;ra++) for(let rb=0;rb<5;rb++) {
      const a={column:ca,row:ra},b={column:cb,row:rb};
      assert.equal(canActivatePositions(a,b),ca!==cb && ra<3 && rb<3 && Math.abs(ca-cb)+Math.abs(ra-rb)<=3);
    }
});
test('both visible endpoints outside distance stay individually playable until a later qualifying refill',()=>{
  const q=[[{...ball(1),pendingBond:5}],[],[ball(3),ball(4),{...ball(5),pendingBond:1}],[]];
  syncVisibleBonds(q);
  assert.equal(q[0][0].bond,undefined);
  assert.equal(q[2][2].pendingBond,1);
  assert.deepEqual(rulesForLevel(example()).selection(q,free(),0),[{c:0,row:0}]);
  q[2].shift();syncVisibleBonds(q);
  assert.equal(q[0][0].bond,5);
  assert.equal(rulesForLevel(example()).selection(q,free(),0),null);
});
test('corrupt reciprocal pending markers cannot become a silently repaired saved snapshot',()=>{
  const level=example(),runtime=initialRuntime(level);
  delete runtime.queue[1][3].pendingBond;
  assert.throws(()=>assertRuntime(runtime),/pending/);
  assert.throws(()=>settleRuntime(runtimeFor(level),runtime),/pending/);
});
