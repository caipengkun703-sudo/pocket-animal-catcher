// From the repository root: node samples/v1210/analysis/produce.mjs R01
import assert from 'node:assert/strict';
import {parse,save} from './common.mjs';
import {rulesForLevel} from '../../../packages/visible-bonds/index.mjs';
import {context,replayPath,seededRandom,analyzeLevel,pressureMetrics} from '../../../packages/analysis/index.mjs';
import {pixelStats} from '../../../packages/editor-model/index.js';
import {simulatePolicies} from '../../../scripts/v0251/common.mjs';
import {simulateLookahead} from '../../../packages/difficulty-v2/metrics.mjs';
import {placeWitnessedPairs,pressureDeal} from '../../../scripts/v0300/difficulty-search-plan.mjs';
import {acyclic,pathMetrics,policyBoard} from '../../../scripts/v0300/stage2-levels-common.mjs';

const choose=(items,rng)=>items[Math.floor(items.length*rng())];
const diff=(a,b)=>Math.abs(a-b);
function base(id,seed){
 const art=parse('art/'+id),{rows,palette,name}=art,level=parse('data/old/'+id),target=parse('data/old/'+id+'.stats');
 assert.equal(name,target.name);assert.equal(art.id,id);assert.equal(palette.length,6);
 assert(rows.every(row=>/^[.0-5]+$/.test(row)&&row.length===rows[0].length));
 const cells=Array.from(rows.join(''),c=>c==='.'?-1:+c);
 level.board={cells,width:rows[0].length,height:rows.length};
 level.palette=palette;level.generation.seed=seed;level.rules.bondMilestones=[];
 // Same generator as editor/src/queue.worker.ts. The source IDs encode the
 // bottom-up witness before the original generator permutes the four lanes.
 const rules=rulesForLevel(level),start=performance.now();
 const generated=rules.generate(cells,level.generation.seed+level.rules.legacyLevelIndex,level.generation.difficulty);
 level.queue=generated.q;
 const stats=pixelStats(level);
 assert(stats.balanced);assert(stats.colors.every(c=>c>0));
 const ordered=level.queue.flat().sort((a,b)=>a.id-b.id);
 // For a long initial sequence, join nearby small fragments of the same color
 // first. This preserves the timing of early releases better than a global pack.
 if(target.order===1||target.order===3){
  const cap=target.order===1?8:12;
  for(let gap=1;gap<=22;gap++){
    for(let i=0;i+gap<ordered.length;i++){
     const a=ordered[i],b=ordered[i+gap];
     if(a.c===b.c&&a.n+b.n<=cap){a.n+=b.n;ordered.splice(i+gap,1);i--;}
    }
  }
  ordered.forEach((b,i)=>b.id=i+1);
 }
 // Repack single-color fragments in balanced balls. Their median source
 // positions are used as the replenishment schedule. Preserve a second,
 // exact release path for the easier starter levels.
 const stock=[];
 for(let c=0;c<6;c++){
   const n=stats.colors[c],count=Math.ceil(n/(target.order===1?8:12)),source=ordered.filter(b=>b.c===c);
   for(let i=0;i<count;i++){
     const a=Math.floor(i*n/count),b=Math.floor((i+1)*n/count);
     let pick,offset=0;
     for(const ball of source){offset+=ball.n;if(offset>=(a+b)/2){pick=ball;break;}}
     stock.push({c,n:b-a,order:pick.id});
   }
 }
 stock.sort((a,b)=>a.order-b.order);
 level.queue=[[],[],[],[]];stock.forEach(({c,n},i)=>level.queue[i%4].push({id:i+1,c,n}));
 assert(pixelStats(level).balanced);
 return {level,target,ordered,editor:{generatorMs:performance.now()-start,sourceStats:stats,localBalls:ordered.length,packed:pixelStats(level)}};
}
function mutate(q,rng,k){
 const positions=q.flatMap((lane,c)=>lane.map((b,r)=>({c,r,b}))).filter(x=>!x.b.bond);
 for(let i=0;i<k;i++){
   const x=choose(positions,rng),y=choose(positions.filter(p=>Math.abs(p.r-x.r)<6),rng);
   [q[x.c][x.r],q[y.c][y.r]]=[q[y.c][y.r],q[x.c][x.r]];
 }
}
function runLimit(q){
 let best=0;
 for(const lane of q){let last=-1,run=0;for(const ball of lane){
   if(last!==ball.c)run=0;
   run++;last=ball.c;best=Math.max(run,best);
 }}
 return best;
}
function signature(q){return q.map(lane=>lane.map(b=>b.c+':'+b.n+':'+(b.bond||0)).join(',')).join('|');}
function solve(level,budget){
 const ctx=context(level),s=ctx.rules.solveLevel(ctx.initial,{capacity:5,total:ctx.total,budget});
 return s.verified?s.path:null;
}
async function search(id,offset=0,rounds=90,finalists=7){
 const seed=20261214+Math.imul(16133,Number(id.slice(1)))+offset;
 const {level:baseLevel,target,ordered,editor}=base(id,seed);
 const rng=seededRandom(seed+131071);
 const easy=target.order<=5;
 const rates=target.policies.map(t=>t.winRate);
 const [a,b,c,d]=rates,release=easy?Math.max(b+.035,.805):b;
 const eligible=[],ever=new Set(),rated=[],start=performance.now();
 const pairGoal=easy?0:Math.max(1,target.pairs);
 const tune=(v,w)=>diff(v,w)+(easy?1.5*Math.max(0,w-v):0);
 const sort=(x,y)=>x.loss-y.loss;
 for(let t=0;t<rounds;t++){
   const elite=offset>=1000 && t%4!==0 && eligible.length>1 ?
     choose(eligible.sort(sort).slice(0,7),rng):null;
   const original=easy&&t%3===1;
   const q=elite?structuredClone(elite.queue):original?[0,1,2,3].map(col=>ordered.filter((_,i)=>i%4===col).map(b=>({...b}))):
      structuredClone((t%8===6&&!easy?pressureDeal(baseLevel,rng):null)||baseLevel.queue);
   if(t>=2)mutate(q,rng,1+Math.floor(rng()*(elite?5:q.flat().length*(easy?.16:.50))));
   if(runLimit(q)>4)continue;
   const level={...baseLevel,queue:q};
   const pairs=elite?q.flat().filter(b=>b.bond).length/2:(pairGoal===1&&t%3===2)?2:pairGoal;
   if(pairs&&!elite){
     const path=solve(level,280);if(!path)continue;
     if(!placeWitnessedPairs(level,rng,pairs,replayPath(level,path).frames))continue;
   }
   const key=signature(q);if(ever.has(key)||!acyclic(q))continue;ever.add(key);
   const path=solve(level,450);if(!path)continue;
   const {frames}=replayPath(level,path),m=pressureMetrics(frames);
   if(m.doubleSlotChoices!==pairs)continue;
   const [rand,r,p]=simulatePolicies(policyBoard(level),seed,offset>=4000?20:14).map(t=>t.winRate);
   const high=m.highPressureRatio;
   const loss=(offset>=4000?Math.max(0,.32-rand)*2.1+Math.max(0,.9-r)*1.45+Math.max(0,.83-p):tune(rand,a)*.58+tune(r,release)*1.6+tune(p,c))+.5*diff(high,target.highRatio)+.45*diff(m.averageOccupancy,target.pressure.averageOccupancy)+
     .09*Math.max(0,m.longestHighPressureRun-Math.max(5,target.metrics.highRun))+.3*Math.max(0,(path.length-target.steps)/target.steps);
   eligible.push({loss,queue:q,path});
 }
 eligible.sort(sort);
 console.log(id,'screened',eligible.length,Math.round((performance.now()-start)/1000),'s');
 for(const {queue,path} of eligible.slice(0,finalists)){
   const level={...baseLevel,queue};
   const analysis=await analyzeLevel(level,{branchBudget:800,totalBudget:180000,runs:10,seed},{path});
   const m=pathMetrics(analysis,analysis.replay.frames);
   if(m.coverage<.97)continue;
   const score=analysis.score.value;
   const sim=policyBoard(level),[rand,r,p]=simulatePolicies(sim,seed+19937,80).map(t=>t.winRate);
   const la=simulateLookahead(sim,{seed:seed+19937,runs:40,depth:3}).winRate;
   const loss=tune(rand,a)*(offset>=4000?1.8:.75)+tune(r,release)*1.8+tune(p,c)+tune(la,d)*2.1+.35*diff(m.fourSteps/m.steps,target.highRatio)+
     .015*diff(score,target.score)+.08*Math.max(0,m.longestUnique-6)+.05*Math.max(0,m.highRun-6)+.23*Math.max(0,(m.steps-target.steps)/target.steps)+
     .12*diff(m.choices,target.metrics.choices)+.07*Number(la===0);
   rated.push({loss,score,policies:[rand,r,p,la],metrics:m,queue});
   rated.sort(sort);
   console.log(id,score,[rand,r,p,la],loss.toFixed(2));
 }
 assert(rated.length);
 const {queue}=rated[0],level={...baseLevel,queue};
 save('analysis/new/'+id+'-calibration',{id,seed,offset,rounds,finalists,eligible:eligible.length,editor,rated});
 save('data/new/'+id,level);
 console.log('selected',id,rated[0].score,rated[0].policies,Math.round((performance.now()-start)/1000),'s');
}
await search(process.argv[2],...process.argv.slice(3).map(Number));
