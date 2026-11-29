import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {availableParallelism} from 'node:os';
import {artwork,num,write,exists,read} from './art.mjs';
import {candidate,tier} from './design.mjs';
import {fingerprint} from '../../packages/analysis/index.mjs';
import {createProof} from '../../packages/operations/model.mjs';
const dest='.expert-work/';
import {analyze,simulate,misses} from './measure.mjs';
const limits=[.01,.05,.1];
const PILOTS=[1,4,10,30,50,75,100];
const seedFor=(base,n,i)=>(base+Math.imul(n,4435761)+Math.imul(i,2654435761))>>>0;
async function make({n,base,rounds,runs,force,improve}){
  const stem=num(n),reportPath=dest+'reports/'+stem+'.json';
  if(!force&&exists(reportPath)){
    const saved=read(reportPath);
    const completedPass=saved.optimizationPass??0;
    const sufficient=completedPass>improve||(completedPass===improve&&(saved.lastRounds??saved.rounds)>=rounds);
    if(saved.baseSeed===base&&sufficient&&saved.requestedRuns===runs&&exists(dest+'levels/'+stem+'.json')&&exists(dest+'art/'+stem+'.json')&&saved.proof.fingerprint===await fingerprint(read(dest+'levels/'+stem+'.json')))return 'resumed '+stem;
  }
  const art=await artwork(n,improve>=4?'large':undefined);
  const previous=improve&&exists(reportPath)?read(reportPath):null;
  if(improve&&(!previous||previous.baseSeed!==base||previous.requestedRuns!==runs))throw Error('Optimize after a matching base production run');
  const log=previous?.attempts.slice()??[],pool=previous?.finalists.slice()??[];
  const samples=n%10===0?48:36;
  let best=null;
  for(let round=0;round<rounds||!best&&round<8;round++){
    const group=[];
    for(let i=0;i<samples;i++){
      const seed=seedFor(base,n,improve*5000+round*samples+i),c=candidate(art,seed,round<2?500:1000,improve);
      if(c.reason){log.push({seed,result:c.reason});continue;}
      log.push({seed,result:'solved',pressure:c.pressure.highPressureRatio,quality:c.quality});
      group.push(c);
    }
    group.sort((a,b)=>(improve>=2?100*(Number(b.pressure.highPressureRatio>=.3)-Number(a.pressure.highPressureRatio>=.3)):0)||b.quality-a.quality);
    for(const c of group.slice(0,improve?3:2)){
      const seed=seedFor(base,n,99991);
      const analysis=await analyze(c,seed),screen=simulate(c.level,seed,32);
      const flags=misses(analysis,screen);
      if(improve>=5&&screen.slice(1).some(m=>m.winRate>.03))flags.push('strategy-margin');
      const rank=(improve>=2?-100*flags.length:0)+(analysis.score.value??0)+12*Math.min(1,analysis.pressure.highPressureRatio/.30)+10*Math.min(1,analysis.branches.uniqueCorrectNodes/10)
        -screen.reduce((s,m,k)=>s+80*Math.max(0,m.winRate-limits[k]),0);
      pool.push({seed:c.level.generation.seed,rank,value:analysis.score.value,coverage:analysis.branches.coverage,pressure:analysis.pressure.highPressureRatio,unique:analysis.branches.uniqueCorrectNodes,screen,flags});
      if(!best||rank>best.rank)best={rank,c,analysis};
    }
    if(best&&misses(best.analysis,pool.find(f=>f.seed===best.c.level.generation.seed).screen).length===0)break;
  }
  if(!best&&previous){write(reportPath,{...previous,attempts:log,finalists:pool,lastRounds:rounds,optimizationPass:improve});return 'retained '+stem;}
  if(!best)throw Error('No certified candidate: '+stem);
  const {c,analysis}=best,seed=seedFor(base,n,88973),simulations=simulate(c.level,seed,runs),flags=misses(analysis,simulations);
  if(previous){
    // Meet secondary gates first, break ties on the published score, then pressure.
    const order=(missing,score,pressure,unique,sims)=>-100*missing.length+(score??0)+Math.min(.8,pressure)+Math.min(99,unique)/1000-(improve>=5&&sims.slice(1).some(m=>m.winRate>.03)?40:0);
    if(order(previous.misses,previous.analysis.score.value,previous.analysis.pressure.highPressureRatio,previous.analysis.branches.uniqueCorrectNodes,previous.simulations)>=order(flags,analysis.score.value,analysis.pressure.highPressureRatio,analysis.branches.uniqueCorrectNodes,simulations)){
      write(reportPath,{...previous,attempts:log,finalists:pool,lastRounds:rounds,optimizationPass:improve});return 'retained '+stem;
    }
  }
  const proof=await createProof(c.level,c.path);
  write(dest+'art/'+stem+'.json',art);
  write(dest+'levels/'+stem+'.json',c.level);
  write(reportPath,{number:n,animalId:art.animalId,name:art.name,category:art.category,designTier:tier(n),challenge:n%10===0,
    baseSeed:base,rounds,optimizationPass:improve,selectedPass:improve,requestedRuns:runs,seed:c.level.generation.seed,simulationSeed:seed,art:art.file,colorCount:6,pixels:art.pixels,minDeltaE00:art.minDeltaE00,
    balls:c.level.queue.flat().length,staticPairs:c.level.queue.flat().filter(b=>b.bond).length/2,dynamicEvents:c.events,
    solver:{status:'solved',visits:c.solverVisits},proof,replay:'win',analysis,simulations,misses:flags,acceptance:flags.length?'playable-below-design-target':'accepted-expert',attempts:log,finalists:pool});
  return [stem,c.level.name,analysis.score.value,analysis.branches.uniqueCorrectNodes,analysis.pressure.highPressureRatio.toFixed(2),simulations.map(s=>s.wins).join('/'),log.length].join(' ');
}
if(!isMainThread){
  try{parentPort.postMessage({line:await make(workerData)});}catch(e){parentPort.postMessage({error:e.stack});}
}else{
  const args=Object.fromEntries(process.argv.slice(2).map(s=>s.replace(/^--/,'').split('=')));
  const base=Number(args.seed??20261130),rounds=Number(args.rounds??2),runs=Number(args.runs??1000),workers=Number(args.jobs??Math.min(5,availableParallelism()));
  if(!Number.isInteger(base)||base<0||base>4294967295||![rounds,runs,workers].every(v=>Number.isInteger(v)&&v>=1))throw Error('Invalid seed, rounds, runs or jobs');
  async function batch(numbers){
    let cursor=0;
    await Promise.all(Array.from({length:Math.min(workers,numbers.length)},async()=>{
      while(cursor<numbers.length){
        const n=numbers[cursor++];
        await new Promise((ok,no)=>{
          const thread=new Worker(new URL(import.meta.url),{workerData:{n,base,rounds,runs,improve:Number(args.improve??0),force:args.force!==undefined}});
          let reported=false;
          thread.on('message',m=>{reported=true;if(m.error)no(Error(m.error));else{console.log(m.line);ok();}});
          thread.on('error',no);thread.on('exit',code=>{if(!reported||code)no(Error('Worker stopped '+n));});
        });
      }
    }));
  }
  if(args.level){
    const final=Number(args.level),ids=read('campaign/expert100/order.json');
    if(!Number.isInteger(final)||final<1||final>100)throw Error('Invalid final level');
    await batch([ids[final-1]]);
  }else if(args.only){
    const numbers=[...new Set(args.only.split(',').map(Number))];if(numbers.some(n=>!Number.isInteger(n)||n<1||n>100))throw Error('Invalid level');
    await batch(numbers);
  }else{
    await batch(PILOTS);
    for(let start=1;start<=100;start+=10){await batch(Array.from({length:10},(_,i)=>start+i));console.log('batch complete',start,start+9);}
  }
}
