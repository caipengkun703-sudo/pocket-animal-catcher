import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import assert from 'node:assert/strict';
import {scoreV2} from '../../packages/difficulty-v2/score.mjs';
import {simulateLookahead} from '../../packages/difficulty-v2/metrics.mjs';
import {simulate} from '../expert/measure.mjs';
import {num,read,write} from '../expert/art.mjs';
import {dest} from './review.mjs';

// This seed is for the release audit only; candidate selection never uses it.
const seed=20270317;
if(!isMainThread){
  const n=workerData,stem=num(n),l=read(dest+'levels/'+stem+'.json'),r=read(dest+'reports/'+stem+'.json');
  const simulations=simulate(l,(seed+Math.imul(n,65537))>>>0,1000);
  const lookahead=simulateLookahead(l,{seed,runs:1000,depth:3});
  const score=scoreV2({...r.result.evidence,simulations,lookahead});
  const misses=simulations.filter((s,k)=>s.winRate>[.01,.05,.1][k]).map(s=>s.strategy);
  parentPort.postMessage({n,fingerprint:r.review.proof.fingerprint,simulations,lookahead,score:score.value,raw:score.unrounded,range:score.range,misses});
}else{
  const only=process.argv[2]?.split(',').map(Number);
  const numbers=only??Array.from({length:100},(_,i)=>i+1);
  if(numbers.some(n=>!Number.isInteger(n)||n<1||n>100)||new Set(numbers).size!==numbers.length)throw Error('Invalid selection');
  let cursor=0;const results=only?read(dest+'holdout.json').results.filter(r=>!only.includes(r.n)):[];
  await Promise.all(Array.from({length:5},async()=>{
    while(cursor<numbers.length){
      const n=numbers[cursor++];
      await new Promise((ok,no)=>{const w=new Worker(new URL(import.meta.url),{workerData:n});
        w.on('error',no);w.on('message',row=>results.push(row));w.on('exit',code=>code?no(Error('worker '+n)):ok());});
    }
  }));
  assert.equal(results.length,100);for(const r of results)assert.equal(r.fingerprint,read(dest+'proofs/'+num(r.n)+'.json').fingerprint);results.sort((a,b)=>a.n-b.n);
  write(dest+'holdout.json',{seed,runsPerStrategy:1000,results});
  console.log(JSON.stringify({holdout:results.length,rateMisses:results.filter(r=>r.misses.length).map(r=>r.n),rank100:1+results.filter(r=>r.raw>results[99].raw).length}));
}
