import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {scoreV2,tier,winInterval,WEIGHTS} from '../packages/difficulty-v2/score.mjs';
import {scoreDifficulty,DEFAULT_WEIGHTS} from '../packages/analysis/scoring.mjs';

function evidence(full=false,runs=1000){
  const r=full?0:runs;
  return {
    decisions:{coverage:1,choiceNodes:8,uniqueCorrect:full?8:0,possibleUnique:full?8:0,wrongExposure:full?[1,1]:[0,0]},
    pressure:{steps:10,highSteps:full?10:0,adjacentHighPairs:full?9:0},
    color:{selections:10,depthSum:full?20:0,layered:full?10:0},
    queue:{steps:10,depthSum:full?30:0,blockedSteps:full?10:0},
    irreversibility:{wrong:full?16:0,unknown:0,tailDepthSum:full?48:0,maxDepth:3},
    diversity:{logLegalSum:8,logChoiceSum:full?0:8,logChoiceUpperSum:full?0:8},
    simulations:['random','release-slots','remove-pixels'].map(strategy=>({strategy,runs,wins:r})),
    lookahead:{strategy:'lookahead',runs,wins:r},
  };
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' != '+b);

test('V2 counts ten normalized components and does not change V1 defaults or tier cutoffs',()=>{
  assert.equal(Object.keys(WEIGHTS).length,10);
  assert.equal(Object.values(WEIGHTS).reduce((s,x)=>s+x,0),100);
  assert.deepEqual(DEFAULT_WEIGHTS,{pressure:30,risk:30,decisions:20,binding:10,length:10});
  assert.equal(tier(80),'困难');assert.equal(tier(81),'专家');
  assert.equal(scoreDifficulty({steps:10,averageOccupancy:0,peakOccupancy:0,highPressureRatio:0,doubleSlotLoad:0},
    {coverage:1,knownOperations:10,provenWrongRatio:0,uniqueCorrectNodes:0,wrongRatioLower:0,wrongRatioUpper:0,uncertainStates:0}).value,1);
});
test('V2 component envelope spans 0–100 and finite-sample intervals include each estimate',()=>{
  for(const full of [false,true]){
    const result=scoreV2(evidence(full));
    assert.equal(result.value,full?100:0);assert.equal(result.rating,full?'专家':'入门');
    assert.ok(result.range[0]<=result.unrounded&&result.unrounded<=result.range[1]);
  }
});
test('single positive or zero-win observation cannot certify an expert rate or a population probability',()=>{
  const [lo,hi]=winInterval(0,1);assert.equal(lo,0);assert.ok(hi>.8);
  assert.ok(winInterval(0,1000)[1]<hi);
  const r=scoreV2(evidence(true,1));assert.equal(r.value,100);assert.equal(r.rating,null);assert.equal(r.provisionalRating,'专家');
});
test('unknown branches widen the interval and coverage below 90% withholds the point rating',()=>{
  const e=evidence();e.decisions={coverage:.7,choiceNodes:8,uniqueCorrect:0,possibleUnique:8,wrongExposure:[0,1]};
  e.irreversibility.unknown=8;e.diversity.logChoiceSum=0;
  const r=scoreV2(e);assert.equal(r.value,null);assert.equal(r.rating,null);
  assert.ok(r.components.unique.high>r.components.unique.low);
  assert.ok(r.components.irreversibility.high>r.components.irreversibility.low);
  assert.ok(r.components.diversity.high>r.components.diversity.low);
});
test('forced steps, including a one-action path, do not receive unique-choice or route-diversity credit',()=>{
  const e=evidence();e.pressure.steps=e.queue.steps=e.color.selections=1;
  e.decisions.choiceNodes=0;e.diversity={logLegalSum:0,logChoiceSum:0,logChoiceUpperSum:0};
  assert.equal(scoreV2(e).value,0);
});
test('longer paths without changes to rates, depths or consecutive pressure do not increase V2',()=>{
  const a=evidence();a.color.depthSum=6;const b=structuredClone(a);
  b.pressure.steps=b.queue.steps=b.color.selections=100;b.color.depthSum=60;
  assert.deepEqual(scoreV2(a),scoreV2(b));
});
test('sustained four-slot occupancy outranks isolated pressure with the same number of high turns',()=>{
  const e=evidence();e.pressure.highSteps=4;const x=scoreV2(e);
  e.pressure.adjacentHighPairs=3;const y=scoreV2(e);
  assert.ok(x.components.pressure.points<y.components.pressure.points);
});
test('greedy resistance uses the stronger of the two greedy players, never their loss average',()=>{
  const e=evidence();e.simulations[1].wins=0;
  assert.equal(scoreV2(e).components.greedy.points,0);
  e.simulations[2].wins=250;close(scoreV2(e).components.greedy.estimate,.5);
});
test('delayed irreversible errors are distinguished from immediate loss with identical error exposure',()=>{
  const e=evidence(true);e.irreversibility.tailDepthSum=0;
  close(scoreV2(e).components.irreversibility.estimate,.4);
  e.irreversibility.tailDepthSum=24;close(scoreV2(e).components.irreversibility.estimate,.7);
});
test('a proven alternative raises route freedom without enumerating or multiplying whole-path counts',()=>{
  const e=evidence(true);e.diversity.logChoiceSum=e.diversity.logChoiceUpperSum=4;
  close(scoreV2(e).components.diversity.estimate,.5);
});
test('partial visibility of structural depths is bounded by normalization and invalid counts fail explicitly',()=>{
  const e=evidence(true);e.color.depthSum=10000;e.queue.depthSum=10000;
  const r=scoreV2(e);assert.equal(r.components.queue.estimate,1);assert.equal(r.components.color.estimate,1);
  assert.throws(()=>winInterval(2,1),/trials/);assert.throws(()=>winInterval(0,0),/trials/);
  e.pressure.highSteps=11;assert.throws(()=>scoreV2(e),/denominator/);
});
test('fixed independent same-board calibration fixtures keep measured ordinal separation',()=>{
  const cal=JSON.parse(readFileSync(new URL('../docs/difficulty-v2/calibration.json',import.meta.url)));
  const digest=createHash('sha256').update(readFileSync(new URL('../packages/difficulty-v2/score.mjs',import.meta.url))).digest('hex');
  assert.equal(cal.scoreSourceSha256,digest);
  const gate=cal.samples.filter(s=>s.label.startsWith('gate-'));
  assert.deepEqual(gate.map(s=>s.path.length),[48,48,48,48]);
  for(const s of cal.samples)assert.deepEqual(scoreV2(s.evidence),s.score);
  for(let i=1;i<gate.length;i++)assert.ok(gate[i-1].score.range[1]<gate[i].score.range[0]);
});
