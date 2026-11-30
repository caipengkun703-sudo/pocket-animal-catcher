import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeLevel, context, legalOperations, simulateTrial} from '../packages/analysis/index.mjs';
import {fixture} from './analysis-fixtures.mjs';
import {measureEvidence, simulateLookahead} from '../packages/difficulty-v2/metrics.mjs';

function solve(level) {
  const ctx=context(level);
  return ctx.rules.solveLevel(ctx.initial,{total:ctx.total,capacity:5,budget:5000}).path;
}
async function input(level) {
  const path=solve(level);
  const analysis=await analyzeLevel(level,{mode:'quick',runs:10,seed:9},{path});
  return {path,analysis};
}

test('V2 path evidence measures decisions, delayed failures, and consecutive stable four-slot states', async()=>{
  const level=fixture(), {path,analysis}=await input(level);
  const before=JSON.stringify([level,analysis]);
  const e=measureEvidence(level,{path},analysis,[],{runs:16,seed:1});
  assert.equal(JSON.stringify([level,analysis]),before);
  assert.equal(e.decisions.choiceNodes,6);assert.equal(e.decisions.uniqueCorrect,2);
  assert.equal(e.decisions.possibleUnique,2);assert.equal(e.decisions.wrong,2);
  assert.deepEqual(e.decisions.wrongExposure,[1/3,1/3]);
  assert.equal(e.irreversibility.delayed,1);assert.equal(e.irreversibility.tailDepthSum,1);
  assert.equal(e.pressure.highSteps,1);assert.equal(e.pressure.adjacentHighPairs,0);
  assert.equal(e.pressure.longestHighRun,1);
  assert.equal(e.diversity.provedPathLowerBound,5);assert.equal(e.diversity.logLegalSum,6);
  // Count all winning column sequences independently on this small unbound fixture.
  const ctx=context(level);
  function wins(state){
    const result=ctx.rules.outcome(state,5);
    if(result!=='play')return Number(result==='win');
    return legalOperations(ctx.rules,state).reduce((sum,o)=>sum+wins(ctx.rules.advanceRuntime(state,o.initiators[0],5)),0);
  }
  assert.ok(wins(ctx.initial)>=e.diversity.provedPathLowerBound);
});

test('unknown side branches stay unknown; the actual winning suffix certifies its own move only',async()=>{
  const level=fixture(),{path,analysis}=await input(level);
  for (const d of analysis.decisions) for (const o of d.operations) o.status='unknown';
  const e=measureEvidence(level,path,analysis,[],{runs:4});
  assert.equal(e.decisions.proofResolved,path.length);
  assert.equal(e.decisions.wrong,0);assert.equal(e.decisions.uniqueCorrect,0);
  assert.equal(e.decisions.possibleUnique,e.decisions.choiceNodes);
  assert.deepEqual(e.decisions.wrongExposure,[0,1]);assert.ok(e.decisions.coverage<1);
  assert.equal(e.irreversibility.tailDepthSum,0);assert.equal(e.diversity.provedPathLowerBound,1);
  assert.equal(e.diversity.logChoiceSum,0);assert.equal(e.diversity.logChoiceUpperSum,e.diversity.logLegalSum);
});

test('foreign-color runs below the target and mandatory queue depth use actual grid and queue geometry',async()=>{
  const level=fixture(),{path,analysis}=await input(level);
  const e=measureEvidence(level,path,analysis,[],{runs:1,seed:17});
  assert.equal(e.color.selections,9);assert.equal(e.color.depthSum,8);assert.equal(e.color.blocked,5);
  assert.equal(e.color.layered,3);assert.equal(e.color.peakDepth,2);
  assert.equal(e.queue.depthSum,4);assert.equal(e.queue.blockedSteps,4);assert.equal(e.queue.peakDepth,1);
  // Noncontiguous holes carry no pigment. Opening a gap between each occupied row
  // leaves exactly the same required obstructions and color depths.
  const gap=fixture();gap.board={width:5,height:5,cells:[
    0,0,0,-1,-1, -1,-1,-1,-1,-1, 1,1,1,-1,-1, -1,-1,-1,-1,-1, 2,2,2,-1,-1]};
  const sample=await input(gap),g=measureEvidence(gap,sample.path,sample.analysis,[],{runs:1,seed:17});
  assert.equal(g.color.depthSum,e.color.depthSum);assert.equal(g.queue.depthSum,e.queue.depthSum);
});

test('two initiating columns for one bond are one choice, even when sampled column sequences differ',async()=>{
  const level=fixture();
  level.board={width:2,height:2,cells:[0,1,-1,-1]};
  level.queue=[[{id:1,c:0,n:1,bond:2}],[{id:2,c:1,n:1,bond:1}],[],[]];
  const {path,analysis}=await input(level),e=measureEvidence(level,path,analysis,[],{runs:64,seed:88});
  assert.equal(e.decisions.operations,1);assert.equal(e.decisions.choiceNodes,0);
  assert.deepEqual(e.decisions.wrongExposure,[0,0]);assert.equal(e.diversity.provedPathLowerBound,1);
  assert.equal(e.diversity.logLegalSum,0);assert.equal(e.color.selections,2);assert.equal(e.lookahead.wins,64);
  assert.equal(e.lookahead.distinctWinningColumnSequences,2);
});

function twoPlyTrap(){
  const level=fixture(),balls=level.queue.flat();
  level.queue=[[5,2,8,7,9,6],[4,1],[3],[]].map(col=>col.map(id=>balls.find(b=>b.id===id)));
  return level;
}

test('the three-ply strategy can escape choices that fool the two-ply and greedy strategies',()=>{
  const level=twoPlyTrap(),ctx=context(level),options={runs:60,seed:93};
  const short=simulateLookahead(level,{...options,depth:2}),long=simulateLookahead(level,{...options,depth:3});
  let greedyWins=0;
  for(let i=0;i<options.runs;i++)greedyWins+=Number(simulateTrial(ctx,'release-slots',i).status==='win');
  assert.ok(long.wins>short.wins);assert.ok(short.wins>greedyWins);assert.equal(long.wins,60);
  for(const result of [short,long])for(const [status,witness] of Object.entries(result.witnesses)){
    const replay=ctx.rules.validateSolution(ctx.initial,witness.path,{capacity:5,total:ctx.total});
    assert.equal(ctx.rules.outcome(replay.state,5),status);
    assert.equal(witness.seed,(options.seed+Math.imul(witness.trial+1,2654435761))>>>0);
  }
  assert.deepEqual(simulateLookahead(level,{...options,depth:3}),long);assert.ok(long.cacheHits>0);
});

test('lookahead cache preserves true dynamic binding outcomes',async()=>{
  const level=fixture();level.rules.bondMilestones=[.05];
  const ctx=context(level),result=simulateLookahead(level,{runs:32,seed:7,depth:3});
  assert.ok(result.dynamicProbeVisits>0);
  for(const [status,witness] of Object.entries(result.witnesses)){
    const replay=ctx.rules.validateSolution(ctx.initial,witness.path,{capacity:5,total:ctx.total});
    assert.equal(ctx.rules.outcome(replay.state,5),status);
  }
});

test('V2 rejects invalid budgets, missing legal operations and stale losing proofs',async()=>{
  const level=fixture(),{path,analysis}=await input(level);
  for(const invalid of [{depth:1},{depth:5},{seed:-1},{runs:0},{runs:1.5}])
    assert.throws(()=>simulateLookahead(level,invalid));
  assert.throws(()=>measureEvidence(level,path.slice(1),analysis,[],{runs:1}));
  const before=structuredClone(analysis);
  before.decisions[0].operations.pop();
  assert.throws(()=>measureEvidence(level,path,before,[],{runs:1}),/Stale/);
  analysis.decisions[0].operations.forEach(o=>{o.status='failure';});
  assert.throws(()=>measureEvidence(level,path,analysis,[],{runs:1}),/solution classified/);
});
