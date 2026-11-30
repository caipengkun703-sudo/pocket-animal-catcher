import assert from 'node:assert/strict';
import {fingerprint} from '../../packages/analysis/index.mjs';
import {analyze,simulate,misses} from '../expert/measure.mjs';
import {num,read,write,exists} from '../expert/art.mjs';
import {original,oldReport,review,dest} from './review.mjs';
import {evaluate} from './evaluate.mjs';
import {proposals} from './design.mjs';

export const trialDir='.difficulty-v2-work/';
const scoreOf=c=>c.result.score.unrounded;
const component=(r,k)=>r.score.components[k].estimate;
export function improvements(a,b){
  return ['error','unique','pressure','lookahead','irreversibility','queue','color','diversity'].filter(key=>component(b,key)-component(a,key)>=.015);
}
export async function search(n,{round=0,attempts=n===100?180:62,seed=18062026,shortlist=n===100?6:3}={}){
  const stem=num(n),originalLevel=original(n),origReview=oldReport(n);
  const baseline=read(dest+'baseline-v2/'+stem+'.json');
  const stamp=trialDir+'rounds/'+stem+'-'+round+'.json';
  if(exists(stamp)){
    const prior=read(stamp);
    if(prior.seed!==seed||prior.attempts!==attempts||prior.shortlist!==shortlist)throw Error('Cached round configuration differs: '+stamp);
    return prior.summary;
  }
  const bestFile=trialDir+'best/'+stem+'.json';
  const previous=exists(bestFile)?read(bestFile):null;
  const {population,trace}=proposals(originalLevel,{attempts,round,seed,champion:previous?.level??originalLevel});
  const evaluated=[],top=[];
  for(const c of population.slice(0,shortlist)){
    const analysis=await analyze(c,origReview.analysis.config.seed);
    const simulations=simulate(c.level,(origReview.simulationSeed+1927)>>>0,48);
    const sample=evaluate(c.level,{analysis,simulations,proof:{path:c.path}},{seed:293711,runs:48,depth:3});
    const screen={signature:c.signature,proxy:c.proxy,value:sample.score.value,coverage:sample.score.coverage,lookahead:sample.evidence.lookahead.winRate,pressure:c.pressure,simulations};
    evaluated.push(screen);
    if(analysis.branches.uniqueCorrectNodes>=10&&simulations.every((s,k)=>s.winRate<=[.05,.15,.20][k])&&sample.score.value!==null)top.push({c,screen,rank:sample.score.unrounded});
  }
  top.sort((a,b)=>b.rank-a.rank);
  let best=previous;
  for(const {c,screen} of top.slice(0,n===100?2:1)){
    const checked=await review(c.level,c.path,n),result=evaluate(c.level,checked);
    // Report point estimates, measured intervals and raw changes; a V1 grade change
    // alone never qualifies a layout for replacement.
    const gains=improvements(baseline,result),flags=misses(checked.analysis,checked.simulations).filter(x=>x!=='score-below-expert');
    screen.qualification={score:result.score,lookahead:result.evidence.lookahead.winRate,simulations:checked.simulations,gains,flags};
    if(flags.length||result.score.coverage<.99||result.score.value===null||gains.length<2||
       scoreOf({result})<baseline.score.unrounded+1.5||best&&scoreOf({result})<=scoreOf(best))continue;
    assert.deepEqual(c.level.board,originalLevel.board);
    assert.deepEqual(c.level.queue.flat().sort((a,b)=>a.id-b.id),originalLevel.queue.flat().sort((a,b)=>a.id-b.id));
    assert.notDeepEqual(c.level.queue,originalLevel.queue);
    best={level:c.level,review:checked,result,round,gains,signature:c.signature,fingerprint:await fingerprint(c.level)};
  }
  if(best&&best!==previous)write(bestFile,best);
  const summary={number:n,round,before:baseline.score.value,selected:best?.result.score.value??null,proven:trace.proven};
  write(stamp,{...trace,shortlist,evaluated,summary});return summary;
}
