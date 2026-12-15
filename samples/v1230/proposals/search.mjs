// Only unbound balls change positions within one lane. No official input files are written.
import {focus,base,parse,save,swap} from './space.mjs';
import assert from 'node:assert/strict';
import {staticMemo,policies as fastPolicies} from '../../v1220/analysis/cache.mjs';
import {context,replayPath,simulateTrial,STRATEGIES,analyzeLevel,pressureMetrics} from '../../../packages/analysis/index.mjs';
import {acyclic,pathMetrics,policyBoard} from '../../../scripts/v0300/stage2-levels-common.mjs';
const fast=await fastPolicies();
const rnd=x=>+x.toFixed(4);
for(const id of process.argv.slice(2)){
 const ref=base('data/new/'+id),original=base('data/new/'+id+'.stats'),orig=base('data/new/'+id+'.proof');
 const {decisions}=base('analysis/new/'+id+'-branches');
 const band=decisions.map(x=>x.uniqueCorrect?'x':'_').join(''),runs=[...band.matchAll(/x+/g)].sort((a,b)=>b[0].length-a[0].length);
 const seed=0x51a30000+Number(id.slice(1));
 const candidates=[];
 for(const [col,items] of ref.queue.entries())for(let i=0;i<items.length;i++)for(let j=i+1;j<Math.min(i+6,items.length);j++){
  if(items[i].bond||items[j].bond||items[i].c===items[j].c)continue;
  const s=[col,i,j];
  const start=orig.frames.find(f=>f.selected.some(b=>b.id===items[i].id)).step;
  const from=runs[0].index+1,to=from+runs[0][0].length-1;
  const dist=Math.max(0,from-start,start-to);
  const affinity=id==='R040'?i*2+(j-i):dist*2+(j-i)+(start<from?-1:0)+(start>to?2:0);
  candidates.push({s,start,affinity});
 }
 const target={R010:[.48,20,2],R016:[.27,29,5],R034:[.085,34,6],R040:[.115,35,5],R052:[.10,33,6],R060:[.17,40,6],R084:[.055,37,5],R093:[.17,32,6]}[id];
 const rated=[];
 const chosen=candidates.sort((a,b)=>a.affinity-b.affinity).slice(0,54);
 for(const {s,start,affinity} of chosen){
  const level=swap(id,...s),ctx=context(level);
  const solution=ctx.rules.solveLevel(ctx.initial,{capacity:5,total:ctx.total,budget:5000});
  if(!solution.verified)continue;
  const {frames}=replayPath(level,solution.path);
  const pressure=pressureMetrics(frames),pairs=frames.filter(f=>f.selected.length===2).length;
  if(pairs!==original.pairs||frames.length-1!==original.steps||pressure.longestHighPressureRun>original.metrics.highRun+1)continue;
  const a=await analyzeLevel(level,{branchBudget:220,totalBudget:300000,runs:10,seed:20261214},{path:solution.path});
  const m=pathMetrics(a,frames),alt=a.branches.solvableOperations-m.steps;
  if(m.longestUnique>Math.max(target[2]+2,original.metrics.longestUnique-2)||alt<original.alternativeWins-8||m.unknown>5)continue;
  const score=a.score.value;
  if(id==='R040'&&a.decisions[0].counts.solvable!==3)continue;
  if(score<target[1]-8||score>target[1]+5)continue;
  const pilot=staticMemo(level);
  const prob=STRATEGIES.map((strategy,j)=>Array.from({length:45},(_,i)=>simulateTrial(pilot.ctx,strategy,(seed+Math.imul(i+1,2654435761)+Math.imul(j+1,2246822519))>>>0,undefined,pilot).status==='win').filter(Boolean).length/45);
  const board=policyBoard(level);fast.bind(staticMemo(board));
  prob.push(fast.simulateLookahead(board,{seed,runs:56,depth:3}).winRate);
  const [random,release,eliminate,look]=prob;
  // Local pilot sorting only. Official V1 and V2 scores are untouched.
  const cost=rnd(Math.abs(score-target[1])*.16+.06*(s[2]-s[1])+.05*affinity+Math.abs(look-target[0])*(id==='R010'?5:11)
    +(m.longestUnique>target[2]?1:.13)*Math.max(0,m.longestUnique-target[2])+.038*m.uniqueCount+.08*m.highRun+.3*m.unknown
    +Math.max(0,original.alternativeWins+5-alt)*.08+(look<.025?1.9:0)+(id==='R010'&&Math.min(release,eliminate)<.08?1.6:0)
    +(id==='R016'&&release<.06?1.5:0)+(id==='R060'&&alt<42?1.5:0));
  rated.push({s,start,cost,score,unique:m.longestUnique,uniqueCount:m.uniqueCount,high:m.highRun,alt,unknown:m.unknown,prob:prob.map(rnd)});
 }
 rated.sort((a,b)=>a.cost-b.cost);
 save('search/'+id,{id,seed,pilots:[45,45,45,56],range:runs[0].index+1,length:runs[0][0].length,chosen:chosen.length,rated});
 console.log(id,rated.length,rated.slice(0,3));
}
