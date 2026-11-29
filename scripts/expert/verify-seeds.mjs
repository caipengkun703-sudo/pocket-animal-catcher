import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import assert from 'node:assert/strict';
import {num,read,write} from './art.mjs';
import {candidate} from './design.mjs';
import {simulate} from './measure.mjs';
const base='campaign/expert100/';
if(!isMainThread){
  const stem=num(workerData),r=read(base+'reports/'+stem+'.json'),l=read(base+'levels/'+stem+'.json');
  const art=read(base+'art/'+stem+'.json');
  const copy=candidate(art,r.queueSeed,5000,r.selectedPass??0);
  assert.ok(copy.level,'Unable to regenerate design '+stem);assert.deepEqual(copy.level.queue,l.queue);
  if(r.finaleTrigger===undefined)assert.deepEqual(copy.level.rules.bondMilestones,l.rules.bondMilestones);
  assert.deepEqual(simulate(l,r.simulationSeed,1000),r.simulations);
  parentPort.postMessage({number:stem,queueReproduced:true,simulationRates:r.simulations.map(s=>s.winRate),verifiedRuns:3000});
}else{
  let n=0;const results=[];
  await Promise.all(Array.from({length:6},async()=>{
    while(n<100){
      const number=++n;
      await new Promise((ok,no)=>{const w=new Worker(new URL(import.meta.url),{workerData:number});
        w.on('message',r=>results.push(r));w.on('error',no);w.on('exit',code=>code?no(Error('worker '+number)):ok());});
    }
  }));
  assert.equal(results.length,100);results.sort((a,b)=>a.number.localeCompare(b.number));
  write('docs/expert100/seed-verification.json',{regeneratedQueues:100,repeatedSimulations:300000,results});
  console.log('100 queues reproduced exactly; 300000 repeated fixed-seed trials matched the original outcomes and mean steps.');
}
