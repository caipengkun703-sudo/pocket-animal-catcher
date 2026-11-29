import {context} from '../../packages/analysis/index.mjs';
import {createProof} from '../../packages/operations/model.mjs';
import {num,read,write} from './art.mjs';
import {analyze,simulate,misses} from './measure.mjs';
const base='.expert-work/';
const reports=Array.from({length:100},(_,i)=>read(base+'reports/'+num(i+1)+'.json'));
const options=reports.filter(r=>r.number>3&&r.staticPairs===2&&!r.dynamicEvents.length)
  .sort((a,b)=>b.analysis.score.value-a.analysis.score.value).slice(0,10);
options.push(reports.filter(r=>r.dynamicEvents.length).sort((a,b)=>b.analysis.score.value-a.analysis.score.value)[0]);
let best=null;const audits=[];
for(const r of options){
  const original=read(base+'levels/'+num(r.number)+'.json');
  for(const trigger of [.23,.33,.43,.53,.61,.65,.69,.74,.75,.78,.82,.85,.88,.91,.94]){
    const l=structuredClone(original);l.rules.bondMilestones=[trigger];
    const ctx=context(l),sol=ctx.rules.solveLevel(ctx.initial,{budget:2500,capacity:5,total:ctx.total});
    const record={design:r.number,trigger,solver:sol.status};audits.push(record);
    if(!sol.verified||sol.bondEvents.length!==1)continue;
    const analysis=await analyze({level:l,path:sol.path},r.analysis.config.seed);
    record.score=analysis.score.value;record.coverage=analysis.branches.coverage;
    if(analysis.score.value<(best?.r.analysis.score.value??50)||analysis.pressure.highPressureRatio<.3||analysis.branches.uniqueCorrectNodes<10)continue;
    const simulations=simulate(l,r.simulationSeed,1000),flags=misses(analysis,simulations);
    record.misses=flags;
    if(flags.some(f=>f!=='score-below-expert'))continue;
    best={level:l,r:{...r,analysis,simulations,misses:flags,proof:await createProof(l,sol.path),
      solver:{status:sol.status,visits:sol.visits},dynamicEvents:sol.bondEvents,finaleTrigger:trigger}};
  }
}
const existing=Math.max(...reports.filter(r=>r.dynamicEvents.length).map(r=>r.analysis.score.value??0));
if(best&&best.r.analysis.score.value<=existing)best=null;
write(base+'finale.json',{best,audits,existingMixedScore:existing});console.log('finale alternatives',audits.length,'selected',best?.r.number,best?.r.analysis.score.value);
