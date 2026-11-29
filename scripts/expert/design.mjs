import {createRules} from '../../packages/core/index.js';
import {context,seededRandom,replayPath,pressureMetrics,simulateTrial,STRATEGIES} from '../../packages/analysis/index.mjs';
import {num} from './art.mjs';

export function tier(n){
  return n===100?'终极挑战':n>=91?'极限级+':n>=71?'极限级':n>=51?'大师级+':n>=31?'大师级':n>=11?'专家级+':'专家级';
}
// Allocate the minimum possible number of balls per color, respecting the first-level cap.
function inventory(counts,limit){
  return counts.map(count=>{
    const n=Math.ceil(count/limit),base=Math.floor(count/n);
    return Array.from({length:n},(_,i)=>base+(i<count%n?1:0));
  });
}
// Search for a chronological draft sequence while the actual engine tests which balls
// leave a slot occupied and which unlock the next bottom edge. Each variant builds
// dependencies from this specific animal's artwork, before distributing the four lanes.
function sequence(art,rules,random,profile){
  const stock=inventory(art.counts,art.number===1?8:12),limit=stock.flat().length;
  let visits=0;
  function place(state,balls){
    if(balls.length===limit)return state.a.every(c=>c===-1)?balls:null;
    if(++visits>260)return null;
    const options=[];
    for(let c=0;c<6;c++){
      const n=stock[c].at(-1);
      if(!n)continue;
      const ball={id:balls.length+1,c,n};
      const next=rules.advanceRuntime({...state,q:[[ball],[],[],[]]},0,5);
      if(!next||next.ss.length===5)continue;
      const repeat=balls.at(-1)?.ball.c===c?1:0;
      const bias=state.ss.length<4?3:1.5;
      const backlog=profile>=2?next.ss.reduce((sum,b)=>sum+b.n,0)*.09:0;
      options.push({ball,next,rank:next.ss.length*bias+backlog-repeat+random()*2});
    }
    options.sort((a,b)=>b.rank-a.rank);
    for(const item of options){
      stock[item.ball.c].pop();
      const found=place(item.next,[...balls,{ball:item.ball,before:state.ss.length}]);
      stock[item.ball.c].push(item.ball.n);
      if(found)return found;
    }
    return null;
  }
  return place({a:art.board.cells,q:[],ss:[]},[]);
}
function arrange(seq,art,random,chapterDesign){
  const n=art.number,queues=[[],[],[],[]],pairs=n<4?0:n>=61?2:n%10===0?3:2;
  const starts=new Set();
  for(let i=0;i<pairs;i++){
    const target=Math.round((i+0.42)*seq.length/(pairs+.3));
    const options=seq.map((v,j)=>j).filter(j=>j+1<seq.length&&seq[j].before<=3&&![j-1,j,j+1].some(k=>starts.has(k)));
    options.sort((a,b)=>Math.abs(a-target)-Math.abs(b-target));
    if(!options.length)return null;
    starts.add(options[Math.floor(random()*Math.min(3,options.length))]);
  }
  let lane=0;
  const longGates=chapterDesign>=2&&random()<.7;
  for(let i=0;i<seq.length;i++){
    const chapter=Math.ceil(n/10);
    const laneSwitch=chapterDesign?[.36,.30,.24,.17,.28,.19,.24,.15,.21,.17][chapter-1]:.27;
    // Mid-chapter forks switch lanes. Longer runs bury keys behind waiting balls.
    const fork=chapterDesign&&chapter>=4&&seq[i].ball.c!==seq[Math.max(0,i-1)].ball.c&&i%9===0;
    if(random()<(longGates?.09:laneSwitch)||i===0||fork)lane=Math.floor(random()*4);
    const b={...seq[i].ball};queues[lane].push(b);
    if(starts.has(i)){
      const partner={...seq[++i].ball},adjacent=[lane-1,lane+1].filter(k=>k>=0&&k<4);
      const other=adjacent[Math.floor(random()*adjacent.length)];
      b.bond=partner.id;partner.bond=b.id;queues[other].push(partner);
    }
  }
  if(queues.some(q=>q.length<2))return null;
  return queues;
}
export function candidate(art,seed,solverBudget,chapterDesign=false){
  const n=art.number,random=seededRandom(seed),milestones=n>=61?[n===100?.74:chapterDesign?.83-(n-61)*.003:.84]:[];
  const rules=createRules({size:art.board.width,levelIndex:n-1,seed,bondMilestones:milestones});
  const seq=sequence(art,rules,random,chapterDesign);
  if(!seq)return {reason:'construction-budget'};
  const q=arrange(seq,art,random,chapterDesign);
  if(!q)return {reason:'lane-or-bond-placement'};
  const level={schemaVersion:'1.0.0',id:'expert-animal-'+num(n),order:n,name:num(n)+' · '+art.name,emoji:'◆',palette:art.palette,board:art.board,
    rules:{ruleset:'animal-catcher-v0229',slotCapacity:5,queueColumns:4,visibleRows:3,legacyLevelIndex:n-1,bondMilestones:milestones},
    generation:{algorithm:'legacy-v0229',seed,difficulty:2},queue:q};
  const ctx=context(level),solution=rules.solveLevel(ctx.initial,{total:ctx.total,capacity:5,budget:solverBudget});
  if(!solution.verified)return {reason:solution.status};
  if(milestones.length&&!solution.bondEvents.length)return {reason:'inactive-dynamic-binding'};
  const replay=replayPath(level,solution.path),pressure=pressureMetrics(replay.frames);
  const trials=STRATEGIES.map((key,k)=>Array.from({length:4},(_,i)=>simulateTrial(ctx,key,(seed+31*i+3571*k)>>>0).status==='win').filter(Boolean).length);
  const wrongTurns=replay.frames.slice(1).filter(f=>f.pressure.before===4&&f.pressure.legalChoices>=2).length;
  const quality=pressure.highPressureRatio*40+pressure.averageOccupancy*12+Math.min(wrongTurns,15)-trials.reduce((a,b)=>a+b,0)*4;
  return {level,path:solution.path,quality,pressure,trials,wrongTurns,solverVisits:solution.visits,events:solution.bondEvents};
}
