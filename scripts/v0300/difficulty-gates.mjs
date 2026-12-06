// Move an existing late demand in front of an accessible colour. Use a solved parent's
// next few turns to estimate when that demand could release, then solve the new queue.
import {readFileSync,writeFileSync} from 'node:fs';
import {context,replayPath,analyzeLevel,pressureMetrics,analyzeDecision,createBudget,seededRandom} from '../../packages/analysis/index.mjs';
import {simulatePolicies} from '../v0251/common.mjs';
const order=Number(process.argv[2]),batch=Number(process.argv[3]??62),count=Number(process.argv[4]??420);
const id='animal-zoo-'+String(order-100).padStart(3,'0');
const prefix='campaign/v0300/difficulty-v2/search/'+id+'-',load=f=>JSON.parse(readFileSync(f));
const base=load('campaign/v0300/stage1/levels/'+id+'.json').level;
const parents=load(prefix+'calibrated.json').filter(c=>c.summary.pairs>=2);
const rng=seededRandom(batch*173701+order*65537+30071001),pick=n=>Math.floor(rng()*n);
const seed=30071001+order*65537;
const [goal,lo,hi]=order===111?[55,.05,.15]:[70,.01,.03];
const gap=r=>Math.max(0,lo-r,r-hi);
function mutate(parent){
  const level={...base,queue:parent.queue},ctx=context(level);
  const turns=parent.turns??=replayPath(level,parent.path).frames;
  const spot=pick(Math.max(1,turns.length-15));
  const early=turns[spot+1].selected.filter(b=>!b.bond);
  if(!early.length)return;
  const a=early[pick(early.length)],positions=new Map(level.queue.flatMap((lane,c)=>lane.map((b,r)=>[b.id,[c,r]])));
  const [ac,ar]=positions.get(a.id);
  const demand=Array(6).fill(0),window=3+pick(12);
  for(let i=spot+1;i<Math.min(spot+window+1,turns.length);i++){
    const before=turns[i-1].state.a,after=turns[i].state.a;
    for(let j=0;j<before.length;j++)if(before[j]>=0&&after[j]<0)demand[before[j]]++;
  }
  const options=turns.slice(spot+2,spot+32).flatMap(f=>f.selected).filter(b=>!b.bond && (b.c!==a.c || b.n!==a.n) && positions.get(b.id)[1]>=ar);
  if(!options.length)return;
  const dir=rng()<.76?1:-1;
  const ranked=options.map(b=>({b,rank:dir*(b.n-Math.min(18,demand[b.c]))+rng()*11})).sort((x,y)=>y.rank-x.rank);
  const b=ranked[pick(Math.min(3,ranked.length))].b,[bc,br]=positions.get(b.id);
  const q=level.queue.map(l=>l.slice());[q[ac][ar],q[bc][br]]=[q[bc][br],q[ac][ar]];
  return q;
}
const seen=new Set(),pool=[],shortlist=[],stats={order,batch,seed,attempted:0,solved:0,validPaired:0};
for(let i=0;i<count;i++){
  const parent=(pool.length && rng()<.68)?pool[pick(Math.min(9,pool.length))]:parents[pick(parents.length)];
  const queue=mutate(parent);if(!queue)continue;
  const key=JSON.stringify(queue.map(q=>q.map(b=>b.id)));if(seen.has(key))continue;seen.add(key);stats.attempted++;
  const level={...base,queue},ctx=context(level),sol=ctx.rules.solveLevel(ctx.initial,{budget:1500,capacity:5,total:ctx.total});
  if(!sol.verified)continue;stats.solved++;
  const f=replayPath(level,sol.path).frames,pressure=pressureMetrics(f),pairs=queue.flat().filter(b=>b.bond).length/2;
  if(pressure.doubleSlotChoices!==pairs)continue;stats.validPaired++;
  const w=simulatePolicies(level,seed,32,['release-slots'])[0];
  if(w.winRate>hi+.14)continue;
  const proofSteps=sol.path.length,sub=10,dec=[],budget=createBudget(2000);
  for(let j=0;j<sub;j++){const i=Math.floor((j+.5)/sub*proofSteps);dec.push(analyzeDecision(ctx,f[i].state,i,{branchBudget:120},budget));}
  const total=dec.reduce((n,d)=>n+d.legalCount-d.counts.unknown,0),bad=dec.reduce((n,d)=>n+d.counts.failure+d.counts.unsolvable,0);
  const score=30*(.5*pressure.averageOccupancy+.3*pressure.peakOccupancy+.2*pressure.highPressureRatio)+30*bad/Math.max(total,1)+20*dec.filter(d=>d.uniqueCorrect).length/sub+10*pressure.doubleSlotLoad+.1*proofSteps;
  const priority=Math.abs(goal-score)+120*gap(w.winRate)+(w.wins?0:3);
  pool.push({queue,path:sol.path,turns:f,priority,attempt:i});
  pool.sort((a,b)=>a.priority-b.priority);pool.length=Math.min(28,pool.length);
}
for(const c of pool){
  const level={...base,queue:c.queue},pairs=c.queue.flat().filter(b=>b.bond).length/2;
  const a=await analyzeLevel(level,{branchBudget:700,totalBudget:150000,runs:10,seed:3001},{path:c.path});
  if(a.score.value===null)continue;
  let unique=0,longest=0;for(const d of a.decisions){unique=d.uniqueCorrect?unique+1:0;longest=Math.max(longest,unique);}
  const w=simulatePolicies(level,seed+977,300,['release-slots'])[0];
  const loss=Math.abs(goal-a.score.value)+190*gap(w.winRate)+Math.max(0,longest-5)*1.6+(w.wins===0?8:0);
  const summary={phase:'paired-gates',batch,attempt:c.attempt,seed,rankSeed:seed+977,rankRuns:300,score:a.score.value,targetScore:goal,coverage:a.branches.coverage,releaseWins:w.wins,releaseRate:w.winRate,targetRate:[lo,hi],pairs,pairedSteps:pairs,highSteps:a.pressure.highPressureSteps,unique:a.branches.uniqueCorrectNodes,longestUnique:longest,steps:c.path.length,loss};
  shortlist.push({queue:c.queue,path:c.path,summary});
}
shortlist.sort((a,b)=>a.summary.loss-b.summary.loss);
writeFileSync(prefix+'shortlist'+batch+'.json',JSON.stringify(shortlist)+'\n');
writeFileSync(prefix+'batch'+batch+'.json',JSON.stringify({...stats,shortlisted:shortlist.map(x=>x.summary)})+'\n');
console.log(order,stats,shortlist.slice(0,6).map(r=>[r.summary.score,r.summary.releaseRate,r.summary.longestUnique]));
