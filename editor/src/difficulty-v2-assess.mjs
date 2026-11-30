import {
  analyzeDecision, branchMetrics, context, createBudget, fingerprint, normalizeConfig,
  pressureMetrics, replayPath, scoreDifficulty
} from '../../packages/analysis/index.mjs';
import {measureEvidence} from '../../packages/difficulty-v2/metrics.mjs';
import {scoreV2} from '../../packages/difficulty-v2/score.mjs';
// Same deterministic, complete baseline strategy trials used to qualify the campaign.
// This helper is pure ESM; its only dependency is the shared analysis package.
import {simulate} from '../../scripts/expert/measure.mjs';

export async function assessDraftV2({level,path,revision,seed,runs,mode},progress=()=>{}){
  if(!Array.isArray(path)||!path.length)throw Error('需要当前修订的完整五槽无道具通关证明');
  if(![50,200,1000].includes(runs))throw Error('每种策略支持 50、200 或 1000 局');
  if(!['quick','deep'].includes(mode))throw Error('未知分支预算模式');
  const config=normalizeConfig({mode,seed,
    branchBudget:mode==='deep'?5000:1500,totalBudget:mode==='deep'?2000000:500000});
  progress({phase:'正在校验通关证明'});
  const replay=replayPath(level,path),ctx=context(level),budget=createBudget(config.totalBudget);
  budget.charge({transitions:path.length,probeVisits:replay.probeVisits});
  const cache=new Map(),decisions=[];
  for(let step=0;step<path.length;step++){
    const d=analyzeDecision(ctx,replay.frames[step].state,step,config,budget,cache);
    decisions.push(d);
    if(step%4===0||step+1===path.length)progress({phase:'分析合法分支',done:step+1,total:path.length});
  }
  const pressure=pressureMetrics(replay.frames),branches=branchMetrics(decisions);
  progress({phase:'模拟随机选择、优先释放槽位与优先消除'});
  const simulations=simulate(level,seed,runs);
  progress({phase:'模拟三步前瞻并计算路径指标'});
  const evidence=measureEvidence(level,path,{decisions},simulations,{seed,runs,depth:3});
  return {
    format:'animal-catcher-editor-difficulty-v2',level:{id:level.id,name:level.name,order:level.order,
      fingerprint:await fingerprint(level),revision},proof:{path:path.slice(),capacity:5,usesTools:false},
    config:{mode,seed,runs,depth:3,branchBudget:config.branchBudget,totalBudget:config.totalBudget},
    branchBudget:{used:budget.used,mainVisits:budget.mainVisits,probeVisits:budget.probeVisits},
    v1:scoreDifficulty(pressure,branches),score:scoreV2(evidence),evidence,
    decisions:decisions.map(d=>({step:d.step,operations:d.operations.map(o=>({ids:o.ids,status:o.status}))}))
  };
}
