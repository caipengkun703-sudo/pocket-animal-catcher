// Screening policy for this expert-targeted edition. These cutoffs control which
// queues to rework; they do not enter the V1 or V2 score.
export function selectionPolicy(all){
  const sorted=all.map(x=>x.score.unrounded).sort((a,b)=>a-b);
  const lowerQuartile=sorted[Math.floor((sorted.length-1)*.25)];
  return all.map(({n,score,evidence})=>{
    const reasons=[];
    if(evidence.lookahead.winRate>.25)reasons.push('depth-3-win-above-25pct');
    if(score.components.unique.estimate<.55)reasons.push('unique-choice-density-below-55pct');
    if(score.components.pressure.estimate<.50)reasons.push('sustained-pressure-below-half');
    if(score.components.error.estimate<.50)reasons.push('effective-error-exposure-below-half');
    const eligible=score.value!==null&&score.coverage>=.99&&score.unrounded<81&&reasons.length>=2&&
      (score.unrounded<=lowerQuartile||evidence.lookahead.winRate>.50);
    return {n,selected:n===100||eligible,reason:n===100?'finale-mandate':eligible?'confirmed-weakness':'retain-layout',signals:reasons,lowerQuartile};
  });
}
