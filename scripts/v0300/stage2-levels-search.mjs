import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {analyzeDecision,analyzeLevel,context,createBudget,replayPath,seededRandom} from '../../packages/analysis/index.mjs';
import {simulateLookahead} from '../../packages/difficulty-v2/metrics.mjs';
import {createProof,verifyProof} from '../../packages/operations/model.mjs';
import {DIAGONAL_BOND_POLICY,rulesForLevel} from '../../packages/visible-bonds/index.mjs';
import {validateLevel} from '../../packages/visible-bonds/protocol.mjs';
import {placeWitnessedPairs,pressureDeal} from './difficulty-search-plan.mjs';
import {simulatePolicies} from '../v0251/common.mjs';
import {acyclic,boardFor,entryPath,newAnimals,pathMetrics,policyBoard,read,reference,reports,seedFor,suffix,write} from './stage2-levels-common.mjs';

const rngPick=(r,n)=>Math.floor(r()*n);
function baseQueue(animal,board,seed){
  const {width,height,cells,palette}=board;
  const level={schemaVersion:'1.0.0',id:'zoo-'+suffix(animal.animalId),name:animal.name,order:animal.order,
    emoji:'◆',palette,board:{width,height,cells},queue:[[],[],[],[]],
    rules:{ruleset:'animal-catcher-v0229',slotCapacity:5,queueColumns:4,visibleRows:3,legacyLevelIndex:animal.order-1,
      bondMilestones:[],bondPolicy:DIAGONAL_BOND_POLICY},generation:{algorithm:'legacy-v0229',seed,difficulty:2}};
  const rules=rulesForLevel(level),work=cells.slice(),ordered=[],random=seededRandom(seed);
  while(work.some(c=>c>=0)){
    const options=palette.map((_,c)=>({c,n:rules.consume(work.slice(),c,12),offset:random()}));
    options.sort((a,b)=>b.n-a.n||a.offset-b.offset);
    const {c,n}=options[0];assert(n>0);
    const ball={id:ordered.length+1,c,n:rules.consume(work,c,n)};ordered.push(ball);
    level.queue[(ball.id-1)%4].push(ball);
  }
  assert(validateLevel(level).valid);
  return level;
}

function copyQueue(q){return q.map(l=>l.map(b=>({...b})));}
// Transfer the timing of the accepted sample's early/late balls to a fresh stock
// sorted by when each new board exposes its colours. IDs and capacities remain
// specific to this animal; every transferred arrangement must pass the solver.
function referenceDeal(base,accepted,random){
  const stock=base.queue.flat().sort((a,b)=>a.id-b.id),oldCount=accepted.flat().length;
  const lanes=base.queue.map(()=>[]),slots=[];
  const reverse=random()<.5;
  for(let c=0;c<4;c++){
    const lane=accepted[reverse?3-c:c],needed=base.queue[c].length;
    for(let i=0;i<needed;i++){
      const u=(i+.5)*lane.length/needed-.5;
      const low=Math.max(0,Math.floor(u)),high=Math.min(lane.length-1,Math.ceil(u));
      const t=Math.max(0,u-low),rank=((1-t)*lane[low].id+t*lane[high].id)/oldCount;
      slots.push({c,i,rank:rank+random()*.025});
    }
  }
  slots.sort((a,b)=>a.rank-b.rank);
  slots.forEach(({c,i},k)=>{lanes[c][i]={...stock[k]};});
  return lanes;
}
function exchange(queue,rng,count){
  const available=queue.flatMap((lane,c)=>lane.map((ball,r)=>({c,r,ball}))).filter(p=>!p.ball.bond);
  for(let n=0;n<count;n++){
    const a=available[rngPick(rng,available.length)],b=available[rngPick(rng,available.length)];
    const left=queue[a.c][a.r],right=queue[b.c][b.r];
    if(left.c===right.c && left.n===right.n)continue;
    [queue[a.c][a.r],queue[b.c][b.r]]=[queue[b.c][b.r],queue[a.c][a.r]];
  }
}
function delayGate(queue,parentPath,base,rng){
  if(!parentPath)return;
  const frames=replayPath({...base,queue},parentPath).frames;
  const start=rngPick(rng,Math.max(1,frames.length-11)),window=4+rngPick(rng,7);
  const early=frames[start+1].selected.filter(b=>!b.bond);if(!early.length)return;
  const first=early[rngPick(rng,early.length)];
  const used=Array(6).fill(0);
  for(let i=start+1;i<Math.min(frames.length,start+window+1);i++){
    const before=frames[i-1].state.a,after=frames[i].state.a;
    for(let p=0;p<before.length;p++)if(before[p]>=0&&after[p]<0)used[before[p]]++;
  }
  const late=frames.slice(start+3,start+27).flatMap(f=>f.selected).filter(b=>!b.bond&&b.c!==first.c);
  const ranked=late.map(b=>({b,rank:b.n-Math.min(b.n,used[b.c])+rng()*7})).sort((a,b)=>b.rank-a.rank);
  if(!ranked.length)return;
  const second=ranked[rngPick(rng,Math.min(3,ranked.length))].b;
  const c1=first.column,c2=second.column,i=queue[c1].findIndex(b=>b.id===first.id),j=queue[c2].findIndex(b=>b.id===second.id);
  [queue[c1][i],queue[c2][j]]=[queue[c2][j],queue[c1][i]];
}
function solve(level,budget,stats){
  const ctx=context(level),out=ctx.rules.solveLevel(ctx.initial,{capacity:5,total:ctx.total,budget});
  if(!out.verified){stats[out.status==='unsolved'?'exhaustivelyRejected':out.status]=(stats[out.status==='unsolved'?'exhaustivelyRejected':out.status]??0)+1;}
  return out.verified?out.path:null;
}
function rateLoss(rate,target){return Math.abs(Math.log((rate+.012)/(target+.012)));}
function screenLoss(row,target){
  return 5*rateLoss(row.release,target.release)+10*Math.abs(row.fourRatio-target.fourRatio)
    +6*Math.abs(row.threeRatio-target.threeRatio)+.5*Math.max(0,row.highRun-target.highRun-2)
    +3*Math.abs(row.uniqueRatio-target.uniqueRatio)+Math.abs(row.choices-target.choices)
    +.3*Math.abs(row.steps-target.steps)/target.steps;
}
export function difference(row,target){
  // Selection only. The ratings reported later come from the unmodified scoring modules.
  return 3.6*rateLoss(row.release,target.release)+16*Math.abs(row.lookahead-target.lookahead)
    +3*Math.abs(Math.log((row.lookahead+.04)/(target.lookahead+.04)))
    +4*Math.abs(row.remove-target.remove)+2*Math.abs(row.random-target.random)+12*Math.abs(row.fourRatio-target.fourRatio)
    +7*Math.abs(row.threeRatio-target.threeRatio)+6*Math.abs(row.uniqueRatio-target.uniqueRatio)
    +2.2*Math.abs(row.choices-target.choices)+.25*Math.abs(row.score-target.target)
    +.80*Math.max(0,target.score-row.score-3)+10*Math.max(0,target.fourRatio-row.fourRatio-.055)
    +.5*Math.max(0,row.highRun-target.highRun-1)+.8*Math.max(0,row.longestUnique-target.firstUniqueRun-1);
}
const sig=q=>createHash('sha256').update(JSON.stringify(q)).digest('hex');

export async function candidates(animal,board,{rounds=3,maxPerRound=128,pathToEvidence,startQueue,startPath,variation=0}={}){
  const target=reference(animal.target),seed=seedFor(animal,'A'),base=baseQueue(animal,board,seed),rng=seededRandom((seed+variation)>>>0);
  const template=read('campaign/v0300/difficulty-v2/selected/'+target.animalId+'.json').level.queue;
  const solutionPool=[],finalists=[],seen=new Set(),tested=new Set(),stats={iterations:0,pairedProofs:0,nonActivating:0,
    cyclic:0,duplicate:0,missingPairs:0,unboundAncestorUnavailable:0};
  const planningParents=[];
  const gameLevel=q=>({...base,queue:q});
  const byLoss=(a,b)=>a.loss-b.loss;
  for(let round=0;round<rounds;round++){
    const planningProbe=[];
    for(let i=0;i<maxPerRound;i++){
      stats.iterations++;
      const probePlanning=variation && animal.target===70;
      const parent=probePlanning && planningParents.length && i%4===1?
        planningParents[rngPick(rng,Math.min(5,planningParents.length))]:startQueue&&i%3===0?{queue:startQueue,path:startPath}:
        solutionPool.length && i%4>0?solutionPool[rngPick(rng,Math.min(solutionPool.length,12))]:null;
      const queue=parent?copyQueue(parent.queue):copyQueue(i%3===0?pressureDeal(base,rng)??base.queue:i%3===1?referenceDeal(base,template,rng):base.queue);
      if(variation&&parent?.path&&i%3!==2)delayGate(queue,parent.path,base,rng);
      else exchange(queue,rng,parent?1+rngPick(rng,5):1+rngPick(rng,Math.ceil(base.queue.flat().length/2)));
      const level=gameLevel(queue);
      if(!parent || i%9===0){
        for(const ball of queue.flat())delete ball.bond;
        const first=solve(level,900,stats);if(!first){stats.unboundAncestorUnavailable++;continue;}
        if(!placeWitnessedPairs(level,rng,2,replayPath(level,first).frames)){stats.missingPairs++;continue;}
      }
      if(!acyclic(queue)){stats.cyclic++;continue;}
      const key=sig(queue);if(seen.has(key)){stats.duplicate++;continue;}seen.add(key);
      const path=solve(level,1600,stats);if(!path)continue;
      const replay=replayPath(level,path),frames=replay.frames.slice(1);
      if(frames.filter(f=>f.selected.length===2).length!==2){stats.nonActivating++;continue;}
      stats.pairedProofs++;
      const count=n=>frames.filter(f=>f.pressure.after===n).length;
      let high=0,max=0;for(const f of frames){high=f.pressure.after>=4?high+1:0;max=Math.max(max,high);}
      const r=simulatePolicies(policyBoard(level),seed,64,['release-slots'])[0];
      const ctx=context(level),budget=createBudget(5000),decisions=[];
      for(let part=0;part<7;part++){
        const step=Math.floor(((part+.5)*path.length)/7);
        decisions.push(analyzeDecision(ctx,replay.frames[step].state,step,{branchBudget:180},budget));
      }
      const choices=decisions.filter(d=>d.legalCount>1);
      const m={release:r.winRate,threeRatio:count(3)/path.length,fourRatio:count(4)/path.length,highRun:max,steps:path.length,
        choices:decisions.reduce((s,d)=>s+d.counts.solvable,0)/7,
        uniqueRatio:choices.filter(d=>d.uniqueCorrect).length/Math.max(1,choices.length)};
      const loss=screenLoss(m,target);
      const candidate={queue,path,key,loss,screen:m};
      solutionPool.push(candidate);solutionPool.sort(byLoss);solutionPool.length=Math.min(solutionPool.length,48);
      // A promising three-step queue can initially be too easy for single-step
      // release. Sample this family separately, then move buried gates forward.
      if(probePlanning && r.winRate>=.04 && r.winRate<=.48){
        planningProbe.push(candidate);
        const bridge=x=>Math.abs(Math.log((x.screen.release+.01)/.15))+2*Math.abs(x.screen.fourRatio-target.fourRatio);
        planningProbe.sort((a,b)=>bridge(a)-bridge(b));planningProbe.length=Math.min(4,planningProbe.length);
      }
    }
    // Measure the leading queues and a spread of slightly different occupancy patterns.
    const pick=solutionPool.filter(c=>!tested.has(c.key)).filter((c,k)=>k<5 || [6,9,13,19,26,34,42].includes(k));
    for(const c of planningProbe)if(!tested.has(c.key)&&!pick.includes(c))pick.push(c);
    for(const c of pick){
      tested.add(c.key);
      const level=gameLevel(c.queue);
      const a=await analyzeLevel(level,{branchBudget:800,totalBudget:160000,seed:300151,runs:10},{path:c.path});
      if(a.score.value===null || a.branches.coverage<.97)continue;
      const m=pathMetrics(a,replayPath(level,c.path).frames);
      if(m.longestUnique>Math.max(10,target.firstUniqueRun+2)||m.choices<1.40)continue;
      const simulation=policyBoard(level);
      const [rnd,rel,rem]=simulatePolicies(simulation,seed,160);
      const la=simulateLookahead(simulation,{seed,runs:48,depth:3});
      const measured={...m,score:a.score.value,threeRatio:m.threeSteps/m.steps,fourRatio:m.fourSteps/m.steps,
        random:rnd.winRate,release:rel.winRate,remove:rem.winRate,lookahead:la.winRate};
      const graded={...c,measured,loss:difference(measured,target)};
      finalists.push(graded);finalists.sort(byLoss);
      if(variation && animal.target===70){
        const planningLoss=x=>2.8*Math.abs(x.measured.lookahead-target.lookahead)+
          Math.abs(x.measured.fourRatio-target.fourRatio)+.35*rateLoss(x.measured.release,target.release);
        planningParents.push(graded);planningParents.sort((a,b)=>planningLoss(a)-planningLoss(b));planningParents.length=Math.min(10,planningParents.length);
      }
    }
    if(pathToEvidence)write(pathToEvidence,{animalId:animal.animalId,seed,round:round+1,stats,
      finalists:finalists.map(({key,measured,loss})=>({key,measured,loss}))});
    const best=finalists[0]?.measured;
    console.log(animal.name,'round',round+1,'verified candidate proofs',stats.pairedProofs,'measured finalists',finalists.length,
      'best training profile',best && {v1:best.score,release:best.release,lookahead:best.lookahead,high:best.fourRatio});
    if(best && round>=0 && Math.abs(best.release-target.release)<(target.release>.06?.052:.028) &&
      Math.abs(best.lookahead-target.lookahead)<.16 && Math.abs(best.fourRatio-target.fourRatio)<.15 &&
      Math.abs(best.uniqueRatio-target.uniqueRatio)<.22 && best.score>=target.score-3)break;
  }
  assert(finalists.length,'No verified candidate; more search is required for '+animal.name);
  const shortlist=finalists.slice(0,6);
  for(const c of shortlist){
    const level=policyBoard(gameLevel(c.queue));
    const m={...c.measured},[rnd,rel,rem]=simulatePolicies(level,seed,400);
    m.random=rnd.winRate;m.release=rel.winRate;m.remove=rem.winRate;
    m.lookahead=simulateLookahead(level,{seed,runs:200,depth:3}).winRate;
    c.ranked=m;c.loss=difference(m,target);
  }
  const chosen=shortlist.sort(byLoss)[0],level=gameLevel(chosen.queue),proof=await createProof(level,chosen.path);
  const entry={level,animalId:animal.animalId,levelId:level.id,version:1,sortOrder:animal.order,proof};
  assert(await verifyProof(entry));assert(acyclic(level.queue));
  const record={animalId:animal.animalId,name:animal.name,order:animal.order,target:animal.target,board:board.sha256,
    fingerprint:proof.fingerprint,trainingSeed:seed,constructiveSeed:(seed+variation)>>>0,independentSeedUsed:false,reference:target,stats,
    matched:chosen.ranked,chosen:chosen.key,ranked:shortlist.map(({key,ranked,loss})=>({key,ranked,loss})),
    branchBudget:1600,slots:5,staticPairs:2,dynamicMilestones:[],laneLengths:level.queue.map(q=>q.length)};
  return {entry,record};
}

if(import.meta.url.endsWith('/'+process.argv[1]?.replaceAll('\\','/').split('/').pop())){
  const id=process.argv[2],animal=newAnimals().find(a=>a.animalId===id||suffix(a.animalId)===id);
  assert(animal,'Specify a remaining zoo ID');
  const output=entryPath(animal.animalId),log=join(reports,'search',animal.animalId+'.json');
  const board=boardFor(animal);
  if(existsSync(output)&&existsSync(log)){
    const entry=read(output),previous=read(log);
    assert.equal(previous.board,board.sha256,'Art changed after queue was frozen');
    assert.equal(entry.proof.fingerprint,previous.fingerprint);assert(await verifyProof(entry));console.log('Already frozen',animal.name);
  }else{
    const {entry,record}=await candidates(animal,board,{pathToEvidence:join(reports,'search',animal.animalId+'-training.json')});
    write(log,record);write(output,entry);
    console.log('Frozen',animal.name,record.fingerprint,record.matched.score,record.matched.release,record.matched.lookahead);
  }
}
