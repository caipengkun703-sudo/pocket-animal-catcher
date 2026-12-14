// From the repository root: node samples/v1220/analysis/produce.mjs R004
import assert from 'node:assert/strict';
import {parse,save} from './common.mjs';
import {rulesForLevel} from '../../../packages/visible-bonds/index.mjs';
import {context,replayPath,seededRandom,analyzeLevel,pressureMetrics} from '../../../packages/analysis/index.mjs';
import {pixelStats} from '../../../packages/editor-model/index.js';
import {simulateTrial,STRATEGIES} from '../../../packages/analysis/index.mjs';
// Identical policy and seed ordering to scripts/v0251/common.mjs.
// Pilot runs only. Every final trajectory is replayed against the native grid.
function simulatePolicies(level,seed,runs){
 const tree=staticMemo(level);
 return STRATEGIES.map((strategy,k)=>{
   let wins=0;
   for(let i=1;i<=runs;i++){
     const trial=simulateTrial(tree.ctx,strategy,(seed+Math.imul(i,2654435761)+Math.imul(k+1,2246822519))>>>0,undefined,tree);
     wins+=+(trial.status==='win');
   }
   return {winRate:wins/runs};
 });
}
import {staticMemo,policies} from './cache.mjs';
const policy=await policies();
import {placeWitnessedPairs,pressureDeal} from '../../../scripts/v0300/difficulty-search-plan.mjs';
import {acyclic,pathMetrics,policyBoard} from '../../../scripts/v0300/stage2-levels-common.mjs';

const choose=(items,rng)=>items[Math.floor(items.length*rng())];
const diff=(a,b)=>Math.abs(a-b);
function base(id,seed){
 const art=parse('art/'+id),{rows,palette,name}=art,level=parse('data/old/'+id),target=parse('data/old/'+id+'.stats');
 assert(!target.frozen);assert.equal(name,target.name);assert.equal(art.id,id);assert.equal(palette.length,6);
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
 if(target.order<=25){
  const cap=12;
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
   const n=stats.colors[c],count=Math.ceil(n/12),source=ordered.filter(b=>b.c===c);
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
function mutate(q,rng,k,spread=6){
 const positions=q.flatMap((lane,c)=>lane.map((b,r)=>({c,r,b}))).filter(x=>!x.b.bond);
 for(let i=0;i<k;i++){
   const x=choose(positions,rng),y=choose(positions.filter(p=>Math.abs(p.r-x.r)<spread),rng);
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

// Compute on candidates only. No adjustment of the two official scoring functions.
async function search(id,offset=0,rounds=66,finalists=4){
 const focused=offset>=90000,secondary=offset>=95000;
 const seed=20261215+Math.imul(16133,Number(id.slice(1)))+offset;
 const {level:baseLevel,target,ordered,editor}=base(id,seed);
 const rng=seededRandom(seed+131071),easy=target.order<=5,early=target.order<=25;
 const [a,b,c,d]=target.policies.map(t=>t.winRate);
 if(!early){
   rounds=Math.max(rounds,86);
   finalists=Math.max(finalists,9);
 }
 const originalPairRate=target.policies.reduce((s,r)=>s+r.averagePairs,0)/4;
 const release=easy?Math.max(b,.45):early?Math.max(b,.065):b;
 const look=easy?Math.max(d,.88):early?Math.max(d,secondary?.205:.28):Math.max(d,.075);
 const eligible=[],ever=new Set(),rated=[],start=performance.now();
 const pairGoal=early&&target.pairs===0?0:target.pairs;
 const tune=(v,w)=>diff(v,w)+(easy?3.0:1.65)*Math.max(0,w-v-.02);
 const sort=(x,y)=>x.loss-y.loss;
 for(let t=0;t<rounds;t++){
   const elite=t>=8&&t%3===0&&eligible.length>1?choose(eligible.sort(sort).slice(0,5),rng):null;
   const original=early&&t%5===1&&ordered.length-pairGoal<=target.steps*1.22;
   const broad=focused&&(d<=.36||secondary)&&!elite&&(t%5!==2);
   const q=elite?structuredClone(elite.queue):original?[0,1,2,3].map(col=>ordered.filter((_,i)=>i%4===col).map(b=>({...b}))):structuredClone((t%8===6&&!early?pressureDeal(baseLevel,rng):null)||baseLevel.queue);
   if(broad)mutate(q,rng,Math.floor(q.flat().length*(.17+(secondary?1.48:1.1)*rng())),45);
   else if(t>=2)mutate(q,rng,1+Math.floor(rng()*(elite?4:q.flat().length*(early?.26:.53))));
   if(runLimit(q)>4)continue;
   const level={...baseLevel,queue:q};
   const pairs=elite?q.flat().filter(b=>b.bond).length/2:!easy&&pairGoal>0&&originalPairRate<pairGoal-.5&&t%4===3?pairGoal-1:pairGoal;
   const sim=policyBoard(level);
   if(pairs&&!elite){
     const path=solve(sim,180);if(!path)continue;
     if(!placeWitnessedPairs(level,rng,pairs,replayPath(sim,path).frames))continue;
   }
   const key=signature(q);if(ever.has(key)||!acyclic(q))continue;ever.add(key);
   const path=solve(sim,280);if(!path)continue;
   const {frames}=replayPath(sim,path),m=pressureMetrics(frames);
   if(m.doubleSlotChoices!==pairs)continue;
   const [rand,r,p]=simulatePolicies(sim,seed,10).map(t=>t.winRate);
   const high=m.highPressureRatio;
   const loss=(focused?1.45*diff(high,target.highRatio)+.8*diff(m.averageOccupancy,target.pressure.averageOccupancy):0)+(early?0:.95*diff(high,target.highRatio)+.035*diff(m.longestHighPressureRun,target.metrics.highRun))+
    tune(rand,a)*.4+tune(r,release)*1.8+tune(p,c)*.73+
    .52*diff(high,target.highRatio)+.5*diff(m.averageOccupancy,target.pressure.averageOccupancy)+
    .09*Math.max(0,m.longestHighPressureRun-Math.max(4,target.metrics.highRun))+
    .28*Math.max(0,(path.length-target.steps)/target.steps)+.115*diff(pairs,pairGoal);
   eligible.push({loss,queue:q,path,m});
 }
 eligible.sort(sort);
 console.log(id,'screened',eligible.length,Math.round((performance.now()-start)/1000),'s');
 for(const {queue,path,m} of eligible.slice(0,finalists)){
   const level={...baseLevel,queue};
   const sim=policyBoard(level),[rand,r,p]=simulatePolicies(sim,seed+19937,34).map(t=>t.winRate);
   policy.bind(staticMemo(sim));const la=policy.simulateLookahead(sim,{seed:seed+19937,runs:focused?40:early?9:16,depth:3}).winRate;
   const loss=(focused?2.1*diff(m.highPressureRatio,target.highRatio)+1.1*diff(m.averageOccupancy,target.pressure.averageOccupancy)+tune(la,look):0)+(early?0:diff(m.highPressureRatio,target.highRatio)+.035*diff(m.longestHighPressureRun,target.metrics.highRun)+1.2*tune(la,look))+
     tune(rand,a)*.52+tune(r,release)*2+tune(p,c)*.83+tune(la,look)*2.45+
     .48*diff(m.highPressureRatio,target.highRatio)+.35*diff(m.averageOccupancy,target.pressure.averageOccupancy)+
     .07*Math.max(0,m.longestHighPressureRun-Math.max(4,target.metrics.highRun))+
     .23*Math.max(0,(path.length-target.steps)/target.steps)+.14*diff(m.doubleSlotChoices,pairGoal)+.15*Number(la===0);
   rated.push({loss,policies:[rand,r,p,la],metrics:m,queue});
   rated.sort(sort);
   console.log(id,[rand,r,p,la],loss.toFixed(2));
 }
 assert(rated.length,'No valid candidate for '+id);
 const {queue}=rated[0],level={...baseLevel,queue};
 save('analysis/new/'+id+'-calibration',{id,seed,offset,rounds,finalists,eligible:eligible.length,editor,rated,elapsedSeconds:(performance.now()-start)/1000});
 save('data/new/'+id,level);
 console.log('selected',id,rated[0].policies,Math.round((performance.now()-start)/1000),'s');
}
await search(process.argv[2],...process.argv.slice(3).map(Number));
