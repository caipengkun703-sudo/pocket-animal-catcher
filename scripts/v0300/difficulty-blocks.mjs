// Optimize optional continuous runs of the witness in a lane without changing lane sizes.
import {readFileSync,writeFileSync} from 'node:fs';
import {context,seededRandom,analyzeLevel,replayPath} from '../../packages/analysis/index.mjs';
import {simulatePolicies} from '../v0251/common.mjs';
import {placeWitnessedPairs} from './difficulty-search-plan.mjs';
const order=Number(process.argv[2]),batch=Number(process.argv[3]??61);
const id='animal-zoo-'+String(order-100).padStart(3,'0');
const {level:base}=JSON.parse(readFileSync('campaign/v0300/stage1/levels/'+id+'.json'));
const prefix='campaign/v0300/difficulty-v2/search/'+id+'-';
const rng=seededRandom(30071001+order*65537+173701*batch);
const choose=n=>Math.floor(rng()*n);
const {rules}=context(base);
const stock=base.queue.flat().sort((a,b)=>a.id-b.id);
function trace(sequence){
  let st={a:base.board.cells,q:[[],[],[],[]],ss:[],bondsActivated:0,bondTrySignature:''},pressure=0;
  for(const b of sequence){
    if(st.ss.length===5)return -1;
    st=rules.advanceRuntime({...st,q:[[b],[],[],[]]},0,5);
    if(!st)return -1;
    pressure+=st.ss.length**2;
  }
  return st.a.some(c=>c>=0)?-1:pressure;
}
function route(){
  let seq=stock.slice(),best=trace(seq);
  for(let k=0;k<90;k++){
    const next=seq.slice();
    const position=choose(seq.length-1);
    const other=Math.min(next.length-1,position+1+choose(25));
    const forward=rng()<.83;
    const [ball]=next.splice(forward?other:position,1);
    next.splice(forward?position:other,0,ball);
    const rating=trace(next);
    if(rating>=best){seq=next;best=rating;}
  }
  return seq;
}
function blockDeal(sequence){
  const q=[[],[],[],[]],slots=base.queue.map(q=>q.length);
  let col=choose(4),run=0;
  const block=3+choose(7);
  for(const b of sequence){
    if(run===0 || slots[col]===0){
      const lanes=[0,1,2,3].filter(c=>slots[c]>0);
      col=lanes[choose(lanes.length)];run=1+choose(block);
    }
    q[col].push({...b});slots[col]--;run--;
  }
  return q;
}
const goals={111:[55,.05,.15],125:[70,.01,.03]};
const [goal,lo,hi]=goals[order];
let tested=0,solved=0,usedPairs=0;const candidates=[];
for(let p=0;p<20;p++){
  const seq=route();
  for(let lay=0;lay<18;lay++){
    const queue=blockDeal(seq),level={...base,queue};tested++;
    const c=context(level),sol=c.rules.solveLevel(c.initial,{budget:1000,total:c.total,capacity:5});
    if(!sol.verified)continue;
    const frames=replayPath(level,sol.path).frames;
    if(!placeWitnessedPairs(level,rng,2+Number(rng()<.25),sol,frames))continue;
    const t=context(level),s=t.rules.solveLevel(t.initial,{budget:1800,total:t.total,capacity:5});
    if(!s.verified)continue;solved++;
    const turns=replayPath(level,s.path).frames.slice(1);
    const pairs=queue.flat().filter(b=>b.bond).length/2;
    if(turns.filter(f=>f.selected.length===2).length!==pairs)continue;
    usedPairs++;const highSteps=turns.filter(f=>f.pressure.after>=4).length;
    if(highSteps<turns.length*.28)continue;
    const w=simulatePolicies(level,30071001+order*65537,45,['release-slots'])[0];
    const gap=Math.max(0,lo-w.winRate,w.winRate-hi);
    const proxy=highSteps/turns.length-3*gap-(w.wins===0?.16:0);
    candidates.push({level,path:s.path,pairs,proxy,highSteps});
  }
}
const rows=[];
for(const item of candidates.sort((a,b)=>b.proxy-a.proxy).slice(0,24)){
  const {level,path,pairs,highSteps}=item;
  const a=await analyzeLevel(level,{branchBudget:600,totalBudget:190000,runs:10,seed:31011},{path});
  const seed=30071001+order*65537,rankSeed=seed+977;
  const w=simulatePolicies(level,rankSeed,300,['release-slots'])[0];
  let unique=0,longest=0;
  for(const d of a.decisions){unique=d.uniqueCorrect?unique+1:0;longest=Math.max(longest,unique);}
  const score=a.score.value;
  if(score==null)continue;
  const summary={phase:'paired-blocks',batch,attempt:rows.length,seed,rankSeed,rankRuns:300,score,targetScore:goal,
    releaseWins:w.wins,releaseRate:w.winRate,targetRate:[lo,hi],pairs,pairedSteps:pairs,highSteps,coverage:a.branches.coverage,
    unique:a.branches.uniqueCorrectNodes,longestUnique:longest,steps:path.length,
    loss:Math.abs(goal-score)+190*Math.max(0,lo-w.winRate,w.winRate-hi)+Math.max(0,longest-5)*2+(w.wins===0?8:0)};
  rows.push({queue:level.queue,path,summary});
}
rows.sort((a,b)=>a.summary.loss-b.summary.loss);
writeFileSync(prefix+'shortlist'+batch+'.json',JSON.stringify(rows)+'\n');
writeFileSync(prefix+'batch'+batch+'.json',JSON.stringify({order,batch,tested,solved,usedPairs,shortlisted:rows.map(r=>r.summary)})+'\n');
console.log(order,tested,solved,usedPairs,rows.slice(0,5).map(r=>[r.summary.score,r.summary.releaseRate,r.summary.longestUnique]));
