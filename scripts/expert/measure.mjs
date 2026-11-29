import {context,analyzeLevel,simulateTrial,STRATEGIES} from '../../packages/analysis/index.mjs';
const limits=[.01,.05,.1];
export function simulate(level,base,runs){
  const ctx=context(level);
  return STRATEGIES.map((strategy,k)=>{
    let wins=0,steps=0;
    for(let i=0;i<runs;i++){
      const seed=(base+Math.imul(i+1,2654435761)+Math.imul(k+1,2246822519))>>>0;
      const trial=simulateTrial(ctx,strategy,seed);
      if(!['win','lose'].includes(trial.status))throw Error('Incomplete simulation');
      wins+=Number(trial.status==='win');steps+=trial.steps;
    }
    return {strategy,runs,wins,winRate:wins/runs,meanSteps:steps/runs};
  });
}
export async function analyze(c,seed){
  const config={mode:'deep',branchBudget:1500,totalBudget:500000,runs:10,seed};
  let report=await analyzeLevel(c.level,config,{path:c.path});
  if(report.branches.coverage<.96)report=await analyzeLevel(c.level,{...config,branchBudget:5000,totalBudget:2000000},{path:c.path});
  const {pressure,score,branches,decisions,config:used,budget}=report;
  return {pressure,score,branches,config:used,budget,decisions:decisions.map(d=>({step:d.step,uniqueCorrect:d.uniqueCorrect,operations:d.operations.map(o=>({key:o.key,status:o.status,variants:o.variants.map(v=>({column:v.column,status:v.status,reason:v.reason,visits:v.visits}))}))}))};
}
export function misses(r,s){
  const flags=[];
  if(r.branches.coverage<.9)flags.push('insufficient-coverage');
  if(r.score.rating!=='专家')flags.push('score-below-expert');
  if(r.branches.uniqueCorrectNodes<10)flags.push('unique-decisions-below-10');
  if(r.pressure.highPressureRatio<.3)flags.push('pressure-below-30pct');
  s.forEach((m,k)=>{if(m.winRate>limits[k])flags.push(m.strategy+'-win-rate');});
  return flags;
}
