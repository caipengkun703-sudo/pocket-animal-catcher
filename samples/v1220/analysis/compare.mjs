// Optional pass for levels needing a better match to the original profile.
// The candidates are from the generation pilot. Use only pilot seeds here.
import {parse,save} from './common.mjs';
import {context,replayPath,analyzeLevel} from '../../../packages/analysis/index.mjs';
import {pathMetrics} from '../../../scripts/v0300/stage2-levels-common.mjs';
import assert from 'node:assert/strict';
for(const id of process.argv.slice(2)){
 const old=parse('data/old/'+id+'.stats'),source=parse('data/new/'+id);
 assert(!old.frozen);
 const search=parse('analysis/new/'+id+'-calibration');
 const options=[];
 for(const [index,candidate] of search.rated.entries()){
  const level={...source,queue:candidate.queue};
  const ctx=context(level),s=ctx.rules.solveLevel(ctx.initial,{total:ctx.total,capacity:5,budget:50000});
  if(!s.verified)continue;
  const {frames}=replayPath(level,s.path);
  const analysis=await analyzeLevel(level,{branchBudget:1000,totalBudget:2000000,runs:10,seed:20261214},{path:s.path});
  const m=pathMetrics(analysis,frames);
  const {policies}=candidate,[a,b,c,d]=old.policies.map(p=>p.winRate);
  const diff=policies.map((x,i)=>x-[a,b,c,d][i]);
  const penalty=Math.max(0,m.longestUnique-old.metrics.longestUnique-3)+Math.max(0,m.highRun-old.metrics.highRun-3)+Math.max(0,m.steps-1.25*old.steps);
  const cost=penalty*1.5+m.unknown*.35+.4*candidate.loss+
   Math.abs(analysis.score.value-old.score)*.06+
   4*Math.max(0,-diff[1]-.05,-diff[3]-.05)+
   .45*Math.abs(diff[0])+1.4*Math.abs(diff[1])+.65*Math.abs(diff[2])+1.7*Math.abs(diff[3]);
  options.push({index,cost,score:analysis.score.value,metrics:m,policies,diff});
 }
 options.sort((a,b)=>a.cost-b.cost);
 const best=options[0];
 console.log(id,'selected',best.index,best.score,best.policies.map(v=>Math.round(v*100)),'unique',best.metrics.longestUnique);
 save('analysis/new/'+id+'-review',{id,options});
 if(best.index!==(search.selectedIndex||0)){
   save('analysis/new/'+id+'-calibration',{...search,selectedIndex:best.index});
   save('data/new/'+id,{...source,queue:search.rated[best.index].queue});
   console.log(id,'selected new candidate, run verify');
 }
}
