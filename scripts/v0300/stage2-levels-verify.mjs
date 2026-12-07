import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {context,analyzeLevel,replayPath} from '../../packages/analysis/index.mjs';
import {canActivateDiagonal} from '../../packages/visible-bonds/index.mjs';
import {validateLevel} from '../../packages/visible-bonds/protocol.mjs';
import {measureEvidence} from '../../packages/difficulty-v2/metrics.mjs';
import {scoreV2} from '../../packages/difficulty-v2/score.mjs';
import {verifyProof} from '../../packages/operations/model.mjs';
import {sampleBondStates} from './difficulty-audit-walks.mjs';
import {simulatePolicies} from '../v0251/common.mjs';
import {acyclic,boardFor,entryPath,newAnimals,pathMetrics,proofPath,read,reference,reports,seedFor,suffix,write} from './stage2-levels-common.mjs';
import {candidates,difference} from './stage2-levels-search.mjs';

// Final training review occurs before either audited 1,000-run group is opened.
// Retain this review so resuming the verification can never reselect from holdout evidence.
async function finalTrainingReview(animal,board){
  const id=animal.animalId,log=join(reports,'search',id+'.json');
  const logFile=join(reports,'search',id+'-prevalidation.json');
  if(existsSync(logFile))return;
  for(const group of ['A','B'])assert(!existsSync(join(reports,'groups',id+'-'+group+'.json')),'Independent measurements already started');
  const first=read(log),r=first.matched,ref=first.reference;
  const explore=Math.abs(r.lookahead-ref.lookahead)>.17||Math.abs(r.release-ref.release)>.09||
    (ref.release<.04&&r.release===0)||Math.abs(r.fourRatio-ref.fourRatio)>.20 ||
    (r.score<ref.score-6&&r.fourRatio<ref.fourRatio-.055);
  let selected=first,alternative=null,gateReview=null;
  if(explore){
    console.log(animal.name,'rechecking divergent training profile before opening either audited group');
    const before=read(entryPath(id));
    const training=await candidates(animal,board,{rounds:animal.target>=65?3:2,maxPerRound:animal.target>=65?125:90,startQueue:before.level.queue,startPath:before.proof.path,
      variation:73433711,pathToEvidence:join(reports,'search',id+'-additional-training.json')});
    alternative=training.record;
    if(difference(alternative.matched,ref)<difference(r,ref)){
      selected=alternative;write(log,selected);write(entryPath(id),training.entry);
    }
  }
  if(animal.target>=65 && ((selected.matched.score<ref.score-7 && selected.matched.fourRatio<ref.fourRatio-.06) ||
      Math.abs(selected.matched.lookahead-ref.lookahead)>.235)){
    console.log(animal.name,'second pressure-gate search against the accepted tier before independent testing');
    const prior=read(entryPath(id)),result=await candidates(animal,board,{rounds:2,maxPerRound:115,
      startQueue:prior.level.queue,startPath:prior.proof.path,variation:112575617,
      pathToEvidence:join(reports,'search',id+'-pressure-training.json')});
    gateReview=result.record;
    if(difference(gateReview.matched,ref)<difference(selected.matched,ref)){
      selected=gateReview;write(log,selected);write(entryPath(id),result.entry);
    }
  }
  write(logFile,{animalId:id,holdoutStillUnopened:true,originalFingerprint:first.fingerprint,original:first.matched,
    additionalFingerprint:alternative?.fingerprint??null,additional:alternative?.matched??null,pressureSearch:gateReview?.matched??null,
    pressureFingerprint:gateReview?.fingerprint??null,lockedFingerprint:selected.fingerprint});
}

function activationTrace(level,frames){
  const ctx=context(level),activations=[],selections=[];
  let previous=new Set();
  for(const frame of frames){
    const current=new Set(),positions=new Map(frame.state.q.flatMap((l,column)=>l.map((b,row)=>[b.id,{ball:b,column,row}])));
    const dynamicIds=new Set(frame.events.map(e=>[...e.ids].sort((a,b)=>a-b).join('/')));
    for(const [id,a] of positions){
      if(!a.ball.bond || id>a.ball.bond)continue;
      const b=positions.get(a.ball.bond);assert(b && b.ball.bond===id);
      const key=id+'/'+b.ball.id;current.add(key);
      if(!previous.has(key)){
        assert(canActivateDiagonal(a,b),'Invalid activation '+key+' in '+level.id);
        activations.push({step:frame.step,kind:dynamicIds.has(key)?'dynamic':'static',ids:[id,b.ball.id],positions:[[a.column,a.row],[b.column,b.row]]});
      }
    }
    if(frame.selected.length===2){
      const old=frames[frame.step-1].state;
      const columns=ctx.rules.topPairColumns(old,frame.column,5);
      assert.equal(columns.length,2);assert(old.ss.length<=3);
      const full={...old,ss:Array.from({length:4},(_,i)=>({id:900000+i,c:0,n:1}))};
      for(const col of columns)assert.equal(ctx.rules.topPairColumns(full,col,5),null);
      selections.push({step:frame.step,columns,ids:frame.selected.map(b=>b.id),freeBefore:5-old.ss.length});
    }
    previous=current;
  }
  return {activations,selections};
}
function checkResources(animal,board){
  const ret={};
  for(const name of ['collection','silhouette','level']){
    const path=join('assets/zoo-stage2',animal.animalId,name+'.png');
    assert(existsSync(path),'Resource missing: '+path);
    const data=readFileSync(path);assert.equal(data.subarray(1,4).toString(),'PNG');
    const size=[data.readUInt32BE(16),data.readUInt32BE(20)];
    if(name==='level')assert.deepEqual(size,[board.width,board.height]);else assert.deepEqual(size,[512,512]);
    ret[name]={size,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')};
  }
  return ret;
}
export async function verifyAnimal(animal){
  const board=boardFor(animal),target=reference(animal.target);
  await finalTrainingReview(animal,board);
  const entry=read(entryPath(animal.animalId));
  const {level,proof}=entry;
  assert.equal(entry.animalId,animal.animalId);assert.equal(entry.levelId,level.id);
  assert.deepEqual(level.board,{width:board.width,height:board.height,cells:board.cells});
  assert.deepEqual(level.palette,board.palette);assert.equal(entry.sortOrder,animal.order);
  assert.equal(level.rules.slotCapacity,5);assert.equal(proof.capacity,5);assert.equal(proof.usesTools,false);
  assert.deepEqual(validateLevel(level).errors,[]);assert(await verifyProof(entry));
  const locked=read(join(reports,'search',animal.animalId+'.json'));
  assert.equal(locked.fingerprint,proof.fingerprint);assert.equal(locked.board,board.sha256);
  assert(acyclic(level.queue));const ctx=context(level);
  const independent=ctx.rules.solveLevel(ctx.initial,{total:ctx.total,capacity:5,budget:35000});
  assert(independent.verified,'Independent solve '+independent.status);
  const {frames}=replayPath(level,proof.path),bonds=activationTrace(level,frames);
  assert.equal(bonds.activations.length,2);assert.equal(bonds.selections.length,2);
  const counts=Array(6).fill(0),capacity=Array(6).fill(0);
  for(const c of board.cells)if(c>=0)counts[c]++;
  for(const b of level.queue.flat())capacity[b.c]+=b.n;
  assert.deepEqual(counts,capacity);
  let analysis;
  for(const [branchBudget,totalBudget] of [[800,150000],[5000,600000],[50000,2000000]]){
    analysis=await analyzeLevel(level,{branchBudget,totalBudget,runs:10,seed:300151},{path:proof.path});
    if(analysis.branches.coverage===1)break;
  }
  const m=pathMetrics(analysis,frames),groups={};
  for(const group of ['A','B']){
    const seed=seedFor(animal,group),stored=join(reports,'groups',animal.animalId+'-'+group+'.json');
    let record=existsSync(stored)?read(stored):null;
    if(record && record.simulationInput==='frozen-native-grid'){
      assert.equal(record.fingerprint,proof.fingerprint,'A previously measured queue was edited');
      assert.equal(record.seed,seed);assert(record.policies.every(p=>p.runs===1000));
    }else{
      const start=performance.now(),ordinary=simulatePolicies(level,seed,1000);
      const evidence=measureEvidence(level,proof,analysis,ordinary,{seed,runs:1000,depth:3});
      const policies=[...ordinary,{strategy:'lookahead',runs:evidence.lookahead.runs,wins:evidence.lookahead.wins,winRate:evidence.lookahead.winRate,meanSteps:evidence.lookahead.meanSteps}];
      record={animalId:animal.animalId,fingerprint:proof.fingerprint,lockedBeforeValidation:true,group,seed,depth:3,
        simulationInput:'frozen-native-grid',dimensions:[level.board.width,level.board.height],
        policies,evidence,scoreV2:scoreV2(evidence),measuredSeconds:(performance.now()-start)/1000};
      write(stored,record);
      console.log(animal.name,'Group '+group,policies.map(p=>p.wins).join('/'),record.measuredSeconds.toFixed(1)+'s');
    }
    groups[group]={seed,policies:record.policies,scoreV2:record.scoreV2,elapsedSeconds:record.measuredSeconds};
  }
  assert.notEqual(groups.A.seed,groups.B.seed);
  const r={animalId:animal.animalId,levelId:level.id,name:animal.name,order:animal.order,target:animal.target,reference:target,
    fingerprint:proof.fingerprint,width:board.width,height:board.height,pixels:counts.reduce((a,b)=>a+b),palette:board.palette,colorPixels:counts,colorCapacity:capacity,
    balls:level.queue.flat().length,queueLengths:level.queue.map(l=>l.length),resources:checkResources(animal,board),staticPairDependencyGraphAcyclic:true,bonds,
    independent:{verified:independent.verified,status:independent.status,capacity:5,searchBudget:35000,visited:independent.visits,path:independent.path},
    proof,originalScoreV1:analysis.score,analysisBudget:analysis.config,branches:analysis.branches,metrics:m,threeRatio:m.threeSteps/m.steps,
    fourRatio:m.fourSteps/m.steps,randomBindingWalks:sampleBondStates(level,64),simulationInput:'frozen-native-grid',groups};
  write(proofPath(animal.animalId),r);console.log(animal.name,'verified 8000 games',r.originalScoreV1.value,m.coverage);
  return r;
}
if(import.meta.url.endsWith('/'+process.argv[1]?.replaceAll('\\','/').split('/').pop())){
  const id=process.argv[2],animal=newAnimals().find(a=>a.animalId===id||suffix(a.animalId)===id);
  assert(animal,'Specify a remaining zoo ID');await verifyAnimal(animal);
}
