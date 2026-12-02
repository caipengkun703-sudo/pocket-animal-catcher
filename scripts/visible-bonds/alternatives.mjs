import {context,canonical} from '../../packages/analysis/index.mjs';
import {measureEvidence} from '../../packages/difficulty-v2/metrics.mjs';
import {scoreV2} from '../../packages/difficulty-v2/score.mjs';
import {analyze} from '../expert/measure.mjs';
import {simulatePolicies,write} from '../v0251/common.mjs';
import {readAcceptedEntries,readVisibleEntries,stem,releaseDigest} from './content.mjs';
import {candidateQueue,relocateEndpoints} from './rearrange.mjs';

const input=await readAcceptedEntries(),revised=await readVisibleEntries();
for(const arg of process.argv.slice(2)){
  const n=Number(arg),old=input[n-1],current=revised[n-1];
  const base=old.level.queue,seen=new Set(),trials=[],seed=1026201+101*n;
  for(let i=0;i<300&&trials.length<10;i++){
    const queue=i%2===1?relocateEndpoints(base,n*1000+i):candidateQueue(base,n*1000+i);
    if(!queue)continue;
    const identity=canonical(queue.map(col=>col.map(b=>b.id)));
    if(seen.has(identity))continue;seen.add(identity);
    const level={...current.level,queue},ctx=context(level);
    const result=ctx.rules.solveLevel(ctx.initial,{budget:4000,total:ctx.total,capacity:5});
    if(!result.verified)continue;
    const path=result.path;
    const a=await analyze({level,path},seed),sim=simulatePolicies(level,seed,30);
    const ev=measureEvidence(level,path,a,sim,{seed,runs:30,depth:3}),score=scoreV2(ev);
    const changed=base.flatMap((col,c)=>col.filter((b,r)=>queue[c][r]?.id!==b.id)).length;
    trials.push({i,kind:i%2?'relocate':'in-column',fingerprint:releaseDigest(level),steps:path.length,changed,
      v2:score.value,v1:a.score.value,rates:[...sim,ev.lookahead].map(s=>s.winRate),path});
  }
  write('reports/v0262.1/visibility/alternatives/'+stem(n)+'.json',{order:n,seed,runsPerPolicy:30,source:old.proof.fingerprint,trials});
  console.log(n,trials.map(t=>[t.i,t.v2,t.rates.at(-1),t.changed].join('/')).join(' '));
}
