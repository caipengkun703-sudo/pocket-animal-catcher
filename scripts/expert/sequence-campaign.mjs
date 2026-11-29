import assert from 'node:assert/strict';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {context} from '../../packages/analysis/index.mjs';
import {createProof} from '../../packages/operations/model.mjs';
import {artwork,num,exists,read,write} from './art.mjs';
import {tier} from './design.mjs';
import {analyze,simulate,misses} from './measure.mjs';
const src='.expert-work/',out='campaign/expert100/';
function inputs(){
  const option=read(src+'finale.json').best;
  return Array.from({length:100},(_,i)=>option?.r.number===i+1?option.r:read(src+'reports/'+num(i+1)+'.json'));
}
function order(rows){
  const rank=(a,b)=>a.analysis.score.value-b.analysis.score.value||a.analysis.branches.uniqueCorrectNodes-b.analysis.branches.uniqueCorrectNodes||a.analysis.pressure.highPressureRatio-b.analysis.pressure.highPressureRatio||a.number-b.number;
  const rest=rows.slice(3).sort(rank);
  const take=item=>rest.splice(rest.indexOf(item),1)[0];
  const finale=take(rest.filter(r=>r.dynamicEvents.length).at(-1));
  // Reserve a measured chapter boss, then order the supporting levels. This keeps
  // the tenth selection a real jump in difficulty rather than a display badge.
  const bosses=new Map();
  const sorted=rest.slice();
  for(let n=10;n<=90;n+=10){
    const target=Math.max(...rows.slice(0,3).map(r=>r.analysis.score.value),sorted[Math.floor((.56+n*.0042)*(sorted.length-1))].analysis.score.value);
    const options=rest.filter(r=>n===10?!r.dynamicEvents.length:n===70?!!r.dynamicEvents.length:true);
    options.sort((a,b)=>Math.abs(a.analysis.score.value-target)-Math.abs(b.analysis.score.value-target)||b.analysis.branches.uniqueCorrectNodes-a.analysis.branches.uniqueCorrectNodes||rank(a,b));
    bosses.set(n,take(options[0]));
  }
  const first=Array.from({length:6},()=>take(rest.find(r=>!r.dynamicEvents.length)));
  // Reserve ten mixed-binding designs closest to the 61–70 score band.
  const ten=[];
  for(let n=61;n<70;n++){
    const target=rest[Math.min(rest.length-1,n-11-ten.length)].analysis.score.value;
    const preferred=rest.filter(r=>r.dynamicEvents.length).sort((a,b)=>Math.abs(a.analysis.score.value-target)-Math.abs(b.analysis.score.value-target)||rank(a,b))[0];
    ten.push(take(preferred));
  }
  ten.sort(rank);
  const early=[rows[0],...rows.slice(1,3).sort(rank),...first];
  return Array.from({length:100},(_,i)=>{
    const n=i+1;
    const picked=n===100?finale:bosses.get(n)??(n<10?early.shift():n>=61&&n<70?ten.shift():rest.shift());
    return picked.number;
  });
}
async function finalize(number,design){
  const option=read(src+'finale.json').best,alt=option?.r.number===design;
  const r=alt?option.r:read(src+'reports/'+num(design)+'.json');
  const l=alt?option.level:read(src+'levels/'+num(design)+'.json');
  const art=await artwork(design,r.art.endsWith('/large.png')?'large':'medium');
  const originalIndex=l.rules.legacyLevelIndex;
  l.id='expert-'+r.animalId;l.name=num(number)+' · '+art.name;l.order=number;l.rules.legacyLevelIndex=number-1;
  // The protected engine seeds its dynamic diagonal chooser with seed + index * 17011.
  // Preserve the authored binding sequence across display-order changes.
  if(l.rules.bondMilestones.length)l.generation.seed=(l.generation.seed+(originalIndex-l.rules.legacyLevelIndex)*17011)>>>0;
  const ctx=context(l),sol=ctx.rules.solveLevel(ctx.initial,{budget:5000,capacity:5,total:ctx.total});
  assert.equal(sol.verified,true);assert.deepEqual(sol.path,r.proof.path);assert.deepEqual(sol.bondEvents,r.dynamicEvents);
  const analysis=await analyze({level:l,path:sol.path},r.analysis.config.seed);assert.deepEqual(analysis.score,r.analysis.score);
  const seed=(18031991+Math.imul(number,3266489917))>>>0;
  const simulations=simulate(l,seed,1000),flags=misses(analysis,simulations);
  const result={...r,number,designNumber:design,designTier:tier(number),challenge:number%10===0,queueSeed:r.seed,seed:l.generation.seed,
    qualificationSimulations:r.simulations,qualificationSeed:r.simulationSeed,simulationSeed:seed,simulations,
    analysis,proof:await createProof(l,sol.path),misses:flags,acceptance:flags.length?'playable-below-design-target':'accepted-expert'};
  write(out+'levels/'+num(number)+'.json',l);
  write(out+'art/'+num(number)+'.json',art);
  write(out+'reports/'+num(number)+'.json',result);
  return number;
}
if(!isMainThread){parentPort.postMessage(await finalize(...workerData));}
else{
  const path=out+'order.json',ids=exists(path)&&!process.argv.includes('--arrange-new-edition')?read(path):order(inputs());
  assert.equal(ids.length,100);assert.equal(new Set(ids).size,100);write(path,ids);
  write(out+'finale-candidates.json',read(src+'finale.json').audits);
  const only=process.argv.find(x=>x.startsWith('--only='))?.slice(7).split(',').map(Number);
  const numbers=only??Array.from({length:100},(_,i)=>i+1);
  let cursor=0;
  await Promise.all(Array.from({length:Math.min(6,numbers.length)},async()=>{
    while(cursor<numbers.length){
      const n=numbers[cursor++];
      await new Promise((ok,no)=>{const worker=new Worker(new URL(import.meta.url),{workerData:[n,ids[n-1]]});worker.on('error',no);worker.on('exit',code=>code?no(Error('worker '+code)):ok());});
    }
  }));
  console.log('Final-order analyses and fresh simulation trials completed:',numbers.length);
}
