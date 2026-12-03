import {analyze} from '../expert/measure.mjs';
import {simulatePolicies} from '../v0251/common.mjs';
import {measureEvidence} from '../../packages/difficulty-v2/metrics.mjs';
import {scoreV2} from '../../packages/difficulty-v2/score.mjs';

export async function measure(entry,seed,runs){
  const {level,proof}=entry;
  const analysis=await analyze({level,path:proof.path},seed);
  const simulations=simulatePolicies(level,seed,runs);
  const evidence=measureEvidence(level,proof,analysis,simulations,{seed,runs,depth:3});
  const {value,rating,range,coverage,confidence}=scoreV2(evidence);
  return {fingerprint:proof.fingerprint,seed,runsPerStrategy:runs,pathLength:proof.path.length,
    v1:{value:analysis.score.value,range:analysis.score.range,confidence:analysis.score.confidence,coverage:analysis.score.coverage},
    v2:{value,rating,range,confidence,coverage},pressure:analysis.pressure,uniqueDecisions:evidence.decisions.uniqueCorrect,
    searchBudget:analysis.config,policyResults:[...simulations,evidence.lookahead].map(({strategy,wins,runs,winRate})=>({strategy,wins,runs,winRate}))};
}
