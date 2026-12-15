// node samples/v1330/analysis/produce.mjs T01 [search-offset] [target-category]
import assert from 'node:assert/strict';
import {parse,save,lookup,grade} from './common.mjs';
import {rulesForLevel} from '../../../packages/visible-bonds/index.mjs';
import {context,replayPath,seededRandom,pressureMetrics} from '../../../packages/analysis/index.mjs';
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
   return {strategy,wins,runs,winRate:wins/runs};
 });
}
import {staticMemo,policies} from '../../v1220/analysis/cache.mjs';
const policy=await policies();
import {placeWitnessedPairs,pressureDeal} from '../../../scripts/v0300/difficulty-search-plan.mjs';
import {acyclic,pathMetrics,policyBoard} from '../../../scripts/v0300/stage2-levels-common.mjs';

const choose=(items,rng)=>items[Math.floor(items.length*rng())];
const diff=(a,b)=>Math.abs(a-b);
function base(id,seed){
 const art=parse('art/'+id),{rows,palette,name}=art,target=lookup(id);
 const level={schemaVersion:'1.0.0',id:target.levelId,name:target.name,order:target.order,emoji:'◆',palette,
  rules:{ruleset:'animal-catcher-v0229',bondPolicy:'visible-diagonal-v1',slotCapacity:5,queueColumns:4,
    visibleRows:3,legacyLevelIndex:target.order-1,bondMilestones:[]},
  generation:{algorithm:'legacy-v0229',seed,difficulty:2}};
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
 const ordered=level.queue.flat().map(({id,c,n})=>({id,c,n})).sort((a,b)=>a.id-b.id);
 // For a long initial sequence, join nearby small fragments of the same color
 // first. This preserves the timing of early releases better than a global pack.
 {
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


import {scoreV2} from '../../../packages/difficulty-v2/score.mjs';
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs';
import {screen} from './screen.mjs';
const distribute=ordered=>[0,1,2,3].map(col=>ordered.filter((_,i)=>i%4===col).map(b=>({...b})));
const selectionProfile={
 1:{target:15,low:8,high:18.7,pairs:[0,1,1],rounds:24,streak:3},
 2:{target:25.5,low:22,high:29,pairs:[1,1,2],rounds:64,streak:4},
 3:{target:35.5,low:32,high:39,pairs:[2,2,3],rounds:96,streak:5},
 4:{target:42.8,low:41.55,high:47.5,pairs:[2,3,3,4],rounds:140,streak:5}
};
async function search(id,offset=0,override=0,maxRound=0){
 const start=performance.now(),seed=20261215+Math.imul(16133,lookup(id).order)+offset;
 const {level:baseLevel,target,ordered,editor}=base(id,seed);
 const idx=override||target.target,profile=selectionProfile[idx],rounds=maxRound||profile.rounds;
 const rng=seededRandom(seed+131071),eligible=[],ever=new Set(),rated=[],shortlist=[];
 const sort=(a,b)=>a.loss-b.loss;
 const parent=process.env.EVOLVE ? parse('parent/'+id) : null;
 if(parent){
   assert.equal(parent.id,id);assert.equal(parent.idx,idx);
   for(const previous of parent.rated.slice(0,3))eligible.push(previous);
 }
 const log=(...msg)=>console.log(id,idx,...msg);
 for(let t=0;t<rounds;t++){
  const elite=(parent||t>=5)&&(parent?t%12<11:idx===4?t%8<7:t%5<3)&&eligible.length>=1?choose(eligible.sort(sort).slice(0,t%3+1),rng):null;
  const local=t%3===1;
  const forced=idx===4&&!elite&&t%3!==0;
  const q=elite?structuredClone(elite.queue):local&&!forced?distribute(ordered):structuredClone((forced||t%8===6&&idx>=3?pressureDeal(baseLevel,rng):null)||baseLevel.queue);
  if((t>=2||parent)&&!forced){
   const k=1+Math.floor(rng()*(parent&&elite?(t%8<6?2:5):elite?(idx===4?2:4):q.flat().length*[0,.13,.28,.52,.95][idx]));
   mutate(q,rng,k,parent&&elite?(t%5===0?16:4):idx===4&&elite&&t%3===0?4:idx>=2&&t%5<=2?22:idx+3);
  }
  for(let n=0;runLimit(q)>4&&n<50;n++){
   const donor=choose(q.filter(lane=>runLimit([lane])>4),rng);
   let run=1;
   for(let i=1;i<donor.length;i++){
     run=donor[i-1].c===donor[i].c?run+1:1;
     if(run<5)continue;
     const ix=[i-2,i-3,i-1,i-4,i].find(k=>!donor[k].bond);
     if(ix===undefined)break;
     const swap=choose(q.flatMap((lane,c)=>lane.map((b,r)=>({c,r,b}))).filter(x=>!x.b.bond&&x.b.c!==donor[i].c),rng);
     if(!swap)break;
     [donor[ix],q[swap.c][swap.r]]=[q[swap.c][swap.r],donor[ix]];
     break;
   }
  }
  if(runLimit(q)>4)continue;
  const level={...baseLevel,queue:q};
  const pairs=elite?q.flat().filter(b=>b.bond).length/2:choose(profile.pairs,rng);
  const sim=policyBoard(level);
  if(pairs&&!elite){
    const path=solve(sim,250);if(!path)continue;
    if(!placeWitnessedPairs(level,rng,pairs,replayPath(sim,path).frames))continue;
  }
  const key=signature(q);if(parent&&parent.rated.some(other=>signature(other.queue)===key))continue;if(ever.has(key)||!acyclic(q))continue;ever.add(key);
  const path=solve(sim,idx===4?800:380);if(!path)continue;
  const {frames}=replayPath(sim,path),m=pressureMetrics(frames);
  if(m.doubleSlotChoices!==pairs || m.longestHighPressureRun>7)continue;
  assertLevel(level);
  const analysis=screen(level,path,frames),pm=pathMetrics(analysis,frames);
  if(pm.coverage<.995||pm.longestUnique>profile.streak+3||analysis.openings.ratio<.72)continue;
  const {openings}=analysis;
  function pilot(s,runs){
   const simulation=simulatePolicies(sim,s,runs);
   policy.bind(staticMemo(sim));
   const evidence=policy.measureEvidence(level,path,analysis,simulation,{seed:s,runs,depth:3,trialBoard:sim});
   const estimate=scoreV2(evidence).unrounded;
   const look=evidence.lookahead.winRate;
   const bestRate=Math.max(look,...simulation.map(x=>x.winRate));
   const loss=Math.max(0,.075-bestRate)*35+diff(estimate,profile.target)*.7+
     Math.max(0,pm.longestUnique-profile.streak)*1.7+
     Math.max(0,.9-openings.ratio)*32+Math.max(0,pm.highRun-5)*1.5+
     Math.max(0,pm.uniqueRatio-.38)*10+.6*Number(!look)+.05*Number(!pairs);
   return {estimate,loss,bestRate,policySeed:s,simulation,look,runsLookahead:runs,m:pm,openings,queue:q,round:t};
  }
  const fast=pilot(seed+19937,20);
  eligible.push(fast);
  if(fast.loss>Math.min(idx===4?4.2:5.6,(rated[0]?.loss??Infinity)+2.5))continue;
  const a=pilot(seed+85937,120);
  rated.push(a);rated.sort(sort);
  if(a.estimate>=profile.low&&a.estimate<=profile.high&&pm.longestUnique<=profile.streak&&pm.highRun<=5&&openings.ratio>=.85&&a.bestRate>=.065&&a.look>=.015&&pm.uniqueRatio<.41){
   rated.splice(rated.indexOf(a),1);rated.unshift(a);break;
  }
 }
 if(!rated.length&&eligible.length)rated.push(...eligible.sort(sort).slice(0,8));
 assert(rated.length,'No valid candidate for '+id);
 const {queue}=rated[0],level={...baseLevel,queue};
 if(process.env.CHECK_ONLY==='1'){log('screen only',offset,rated[0].estimate,rated[0].m.longestUnique,rated[0].m.highRun,rated[0].m.uniqueRatio,rated[0].look,rated[0].openings.ratio);return;}
 save('analysis/new/'+id+'-calibration',{id,seed,offset,idx,rounds,...(parent?{derivedFrom:{offset:parent.offset,seed:parent.seed,queues:parent.rated.slice(0,3).map(r=>r.queue)}}:{}),eligible:eligible.length,editor,rated:rated.slice(0,8),elapsedSeconds:(performance.now()-start)/1000});
 save('data/'+id,level);
 log('selected',rated[0].estimate.toFixed(2),Math.round((performance.now()-start)/1000),'s');
}
await search(process.argv[2],...process.argv.slice(3).map(Number));