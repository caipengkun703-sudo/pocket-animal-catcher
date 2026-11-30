import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {context,seededRandom,replayPath,pressureMetrics} from '../../packages/analysis/index.mjs';
import {validateLevel} from '../../packages/level-format/index.js';

// Move existing balls. IDs, capacities, colors, pixels and reciprocal references are never created anew.
export function rearrange(parent,random,finale,deepGates=false){
  const lanes=parent.queue.map(q=>q.slice());
  const pick=n=>Math.floor(random()*n), nonempty=()=>lanes.map((q,i)=>q.length?i:-1).filter(i=>i>=0);
  if(deepGates&&random()<.45){
    const a=pick(4),b=pick(4),start=pick(lanes[a].length),block=lanes[a].splice(start,2+pick(4));
    lanes[b].splice(pick(lanes[b].length+1),0,...block);
  }
  const edits=1+pick(4);
  for(let k=0;k<edits;k++){
    const eligible=nonempty(),a=eligible[pick(eligible.length)];
    const b=random()<.5?a:pick(4);
    const index=pick(lanes[a].length),[ball]=lanes[a].splice(index,1);
    const distance=1+pick(finale?12:8),offset=random()<.5?-distance:distance;
    const target=a===b?Math.max(0,Math.min(lanes[b].length,index+offset)):pick(lanes[b].length+1);
    lanes[b].splice(target,0,ball);
  }
  if(lanes.some(l=>l.length<2))return null;
  let milestones=parent.rules.bondMilestones;
  if(finale&&random()<.24)milestones=[(.30+pick(48)*.01)].map(v=>Number(v.toFixed(2)));
  const level={...parent,queue:lanes,rules:{...parent.rules,bondMilestones:milestones}};
  return validateLevel(level).valid?level:null;
}
const signature=l=>createHash('sha256').update(JSON.stringify([l.queue.map(q=>q.map(b=>b.id)),l.rules.bondMilestones])).digest('hex');
// In later finale rounds, look for queue gates blocking a color under a waiting ball.
function waitingGate(state,size){
  const wanted=new Set(state.ss.map(b=>b.c));if(!wanted.size)return 0;
  const front=Array(6).fill(Infinity);
  for(const lane of state.q)lane.forEach((b,i)=>{front[b.c]=Math.min(front[b.c],i);});
  let deepest=0;
  for(let x=0;x<size;x++){
    let outer=-1;
    for(let i=state.a.length-size+x;i>=0;i-=size){
      const c=state.a[i];if(c<0)continue;
      if(outer<0)outer=c;
      else if(c!==outer&&wanted.has(c)&&Number.isFinite(front[outer]))deepest=Math.max(deepest,front[outer]);
    }
  }
  return Math.min(1,deepest/4);
}
function evaluate(level,budget,deepGates){
  const ctx=context(level),proof=ctx.rules.solveLevel(ctx.initial,{budget,capacity:5,total:ctx.total});
  if(!proof.verified)return {reason:proof.status};
  if(proof.bondEvents.length!==level.rules.bondMilestones.length)return {reason:'inactive-binding'};
  const replay=replayPath(level,proof.path),p=pressureMetrics(replay.frames);
  if(p.highPressureRatio<.30)return {reason:'pressure'};
  let terminals=0,choices=0,gates=0;
  for(const frame of replay.frames.slice(0,-1)){
    if(deepGates)gates+=waitingGate(frame.state,level.board.width);
    const seen=new Set();
    for(let col=0;col<4;col++){
      const pair=ctx.rules.topPairColumns(frame.state,col,5);
      if(!pair)continue;
      const key=pair.slice().sort().join(',');if(seen.has(key))continue;seen.add(key);
      choices++;
      const next=ctx.rules.advanceRuntime(frame.state,col,5);
      // This is a shortlist heuristic only. Formal branch reports use the full dynamic-bond transition.
      if(ctx.rules.outcome(next,5)==='lose')terminals++;
    }
  }
  return {level,path:proof.path,pressure:p.highPressureRatio,longest:p.longestHighPressureRun,immediate:terminals/choices,
    proxy:deepGates?.28*p.highPressureRatio+.22*terminals/choices+.30*gates/proof.path.length+.10*p.averageOccupancy+.10*Math.min(1,p.longestHighPressureRun/8):.43*p.highPressureRatio+.31*terminals/choices+.15*p.averageOccupancy+.11*Math.min(1,p.longestHighPressureRun/8)};
}
export function proposals(level,{attempts=100,round=0,seed=27031991,champion=level}={}){
  const random=seededRandom((seed+Math.imul(level.order,2654435761)+Math.imul(round,99173))>>>0);
  const seen=new Set([signature(level),signature(champion)]),population=[],trace={attempts,round,seed,failures:{},unique:0,proven:0};
  for(let i=0;i<attempts;i++){
    const r=random(),parent=r<.32?level:r<.53||!population.length?champion:population[Math.floor(random()*Math.min(10,population.length))].level;
    const next=rearrange(parent,random,level.order===100,round>=12),sig=next&&signature(next);
    if(!next||seen.has(sig)){const k=next?'duplicate':'invalid-placement';trace.failures[k]=(trace.failures[k]??0)+1;continue;}
    seen.add(sig);trace.unique++;
    const result=evaluate(next,level.order===100?1300:650,round>=12);
    if(result.reason){trace.failures[result.reason]=(trace.failures[result.reason]??0)+1;continue;}
    trace.proven++;
    population.push({...result,signature:sig});population.sort((a,b)=>b.proxy-a.proxy||a.signature.localeCompare(b.signature));
    if(population.length>28)population.pop();
  }
  return {population,trace};
}
