import assert from 'node:assert/strict';
import {context,transition,replayPath,branchMetrics,scoreDifficulty,summarizeDecision} from '../../packages/analysis/index.mjs';
import {analyze,simulate} from '../expert/measure.mjs';
import {num,read,write} from '../expert/art.mjs';
import {verifyParallel} from '../expert/verify.mjs';
import {createProof} from '../../packages/operations/model.mjs';

export const dest='campaign/expert100-v2/';
export const base='campaign/expert100/';
export const original=n=>read(base+'levels/'+num(n)+'.json');
export const oldReport=n=>read(base+'reports/'+num(n)+'.json');

// Spend extra nodes only on a previously unknown branch. Keep all resolved operations
// and preserve the distinction between a proven loss and a bounded search cutoff.
export function refine(level,path,analysis,budgets=[15000,50000,120000]){
  const before=analysis.branches.coverage,attempts=[];
  if(before===1)return {before,after:before,attempts};
  const ctx=context(level),frames=replayPath(level,path).frames;
  for(const budget of budgets){
    for(const d of analysis.decisions){
      for(const op of d.operations.filter(o=>o.status==='unknown')){
        for(const v of op.variants.filter(v=>v.status==='unknown')){
          const next=transition(ctx,frames[d.step].state,v.column);
          const result=ctx.rules.solveLevel(next.state,{capacity:5,total:ctx.total,budget});
          attempts.push({step:d.step,column:v.column,budget,visits:result.visits,probeVisits:result.probeVisits,status:result.status});
          Object.assign(v,{status:result.verified?'solvable':result.status==='unsolved'?'unsolvable':'unknown',reason:result.status,visits:result.visits});
          if(result.verified)break;
        }
        const statuses=op.variants.map(v=>v.status);
        op.status=statuses.includes('solvable')?'solvable':statuses.includes('unknown')?'unknown':statuses.every(x=>x==='failure')?'failure':'unsolvable';
      }
      d.uniqueCorrect=summarizeDecision(d).uniqueCorrect;
    }
    analysis.branches=branchMetrics(analysis.decisions.map(summarizeDecision));
    if(analysis.branches.coverage===1)break;
  }
  analysis.score=scoreDifficulty(analysis.pressure,analysis.branches);
  return {before,after:analysis.branches.coverage,attempts};
}
export async function review(level,path,n,{checkHistory=false}={}){
  const historical=oldReport(n);
  const analysis=await analyze({level,path},historical.analysis.config.seed);
  if(checkHistory)assert.deepEqual(analysis.score,historical.analysis.score);
  const refinement=refine(level,path,analysis);
  const simulations=simulate(level,historical.simulationSeed,1000);
  if(checkHistory)assert.deepEqual(simulations,historical.simulations);
  const parallel=verifyParallel(level,path);
  const proof=await createProof(level,path);
  return {number:n,name:level.name,proof,analysis,refinement,simulations,parallel,seed:historical.simulationSeed};
}
// Only applies to the immutable, unbound first level identified by the full fingerprint.
export function applyFirstLevelCertificate(result,level,certificate){
  assert.equal(result.proof.fingerprint,certificate.fingerprint);
  assert.deepEqual(result.proof.path,certificate.originalVerifiedPath);
  assert.equal(level.rules.bondMilestones.length,0);assert.ok(level.queue.flat().every(b=>!b.bond));
  const analysis=result.analysis,ctx=context(level);
  for(const row of certificate.rows){
    const d=analysis.decisions[row.step],op=d.operations.find(o=>o.variants.some(v=>v.column===row.column));
    assert.equal(op.variants.length,1);
    if(row.status==='solvable')assert.ok(ctx.rules.validateSolution(ctx.initial,[...result.proof.path.slice(0,row.step),row.column,...row.tail],{capacity:5,total:ctx.total}).valid);
    else if(row.status==='unsolvable'){
      assert.equal(row.originalSolver?.status,'unsolved');assert.ok(row.originalSolver.visits<=row.originalSolver.budget);
      assert.ok(certificate.verifiedDeadStates>0&&certificate.deadStatePostorderSha256.length===64);
    }
    else continue;
    assert.ok(op.status==='unknown'||op.status===row.status);
    Object.assign(op.variants[0],{status:row.status,reason:'first-level-certificate',visits:row.expanded});op.status=row.status;
    d.uniqueCorrect=summarizeDecision(d).uniqueCorrect;
  }
  analysis.branches=branchMetrics(analysis.decisions.map(summarizeDecision));
  analysis.score=scoreDifficulty(analysis.pressure,analysis.branches);
  result.refinement.after=analysis.branches.coverage;
  result.refinement.certificate='docs/difficulty-v2/coverage-witness.json';
}
export async function reviewOriginal(n){
  const level=original(n),r=oldReport(n);
  const ctx=context(level),solution=ctx.rules.solveLevel(ctx.initial,{capacity:5,total:ctx.total,budget:5000});
  assert.deepEqual(solution.path,r.proof.path);
  const result=await review(level,solution.path,n,{checkHistory:true});
  if(n===1)applyFirstLevelCertificate(result,level,read('docs/difficulty-v2/coverage-witness.json'));
  write(dest+'baseline-v1/'+num(n)+'.json',result);
  return {n,coverage:result.refinement.after};
}
