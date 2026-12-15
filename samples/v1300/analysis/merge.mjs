import assert from 'node:assert/strict';

// Combine integer counters from the two immutable group results. Compute every
// mean after summation, avoiding separate counters in the inner simulation loop.
export function mergePolicies(groups){
 assert.equal(groups.length,2);
 return groups[0].policies.map(({strategy},i)=>{
   const [a,b]=groups.map(group=>group.policies[i]);
   assert.equal(a.strategy,b.strategy);
   assert.equal(a.runs,1000);assert.equal(b.runs,1000);
   const totals=Object.fromEntries(Object.keys(a.totals).map(k=>[k,a.totals[k]+b.totals[k]]));
   const {runs,wins,steps,remaining,pressure,pairs,activations,full,pairNeedsTwoSlots,noLegalMove}=totals;
   assert.equal(runs,2000);assert.equal(wins+full+pairNeedsTwoSlots+noLegalMove,runs);
   return {strategy,runs,wins,winRate:wins/runs,averageSteps:steps/runs,averageRemaining:remaining/runs,
     averagePressure:pressure/(5*steps),averagePairs:pairs/runs,averageActivations:activations/runs,
     failures:{full,pairNeedsTwoSlots,noLegalMove},totals};
 });
}
