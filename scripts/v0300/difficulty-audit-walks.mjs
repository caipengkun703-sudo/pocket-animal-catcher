import assert from 'node:assert/strict';
import {context,transition,seededRandom} from '../../packages/analysis/index.mjs';
import {indexQueueBonds} from '../../packages/runtime-rescue/queue-bonds.mjs';
import {canActivateDiagonal} from '../../packages/visible-bonds/policy.mjs';

export function sampleBondStates(level,runs=128){
  const ctx=context(level),seed=927401+level.order;
  let checks=0,pairsChecked=0,newBindings=0,won=0,lostFull=0,lostOneFree=0;
  for(let run=0;run<runs;run++){
    const rng=seededRandom((seed+Math.imul(run,2654435761))>>>0);
    let state=ctx.initial,prior=new Map(),removed=new Set();
    while(true){
      const positions=indexQueueBonds(state.q),pairs=new Map();
      for(const [id,a] of positions){
        if(a.ball.bond===undefined||a.ball.bond<id)continue;
        const b=positions.get(a.ball.bond),key=id+'/'+b.ball.id;
        pairs.set(key,[id,b.ball.id]);pairsChecked++;
        if(!prior.has(key)){
          assert(canActivateDiagonal(a,b),key+' activated at illegal geometry');newBindings++;
        }
      }
      for(const [k,ids] of prior)if(!pairs.has(k))assert(ids.every(id=>removed.has(id)&&!positions.has(id)));
      checks++;
      const outcome=ctx.rules.outcome(state,5);
      const options=[0,1,2,3].filter(c=>ctx.rules.topPairColumns(state,c,5));
      if(outcome==='win'){won++;break;}
      if(outcome==='lose'){
        const vacancies=5-state.ss.length;
        assert.equal(options.length,0);
        assert(vacancies<=1,'Queue deadlock with space for two balls in '+level.id+' run '+run);
        if(vacancies===1)lostOneFree++;else lostFull++;
        break;
      }
      assert(options.length>0);
      const pick=options[Math.floor(rng()*options.length)];
      const next=transition(ctx,state,pick);
      removed=new Set(next.selected.map(b=>b.id));prior=pairs;state=next.state;
    }
  }
  assert.equal(won+lostFull+lostOneFree,runs);
  return {seed,runs,positionsChecked:checks,activePairObservations:pairsChecked,initialActivationsObserved:newBindings,
    wins:won,lossWithNoSlot:lostFull,lossWithOnlyOneSlot:lostOneFree,unexplainedStalls:0};
}
