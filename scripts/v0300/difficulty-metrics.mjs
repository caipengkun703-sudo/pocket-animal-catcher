import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,renameSync,mkdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {analyzeLevel,replayPath} from '../../packages/analysis/index.mjs';
import {measureEvidence} from '../../packages/difficulty-v2/metrics.mjs';
import {scoreV2} from '../../packages/difficulty-v2/score.mjs';
import {verifyProof} from '../../packages/operations/model.mjs';
import {simulatePolicies} from '../v0251/common.mjs';
const [phase,id,expectedFingerprint]=process.argv.slice(2);
const ids=['001','011','021','023','025'];
assert(['before','after'].includes(phase)&&ids.includes(id),'Usage: node scripts/v0300/difficulty-metrics.mjs before|after 001|011|021|023|025');
const animalId='animal-zoo-'+id;
const file='campaign/v0300/stage1/levels/'+animalId+'.json';
const baselineFingerprints={
  "001": "ff5bdb8b13de6a3d2c384e65a4adb2a60b70a3e1ed26dd4e47b3692783456285",
  "011": "ec01664f017fde7d895744f87b4bbe92a7bc29972dc9205b406f68f81d019f68",
  "021": "6f553e6fd1d4b40e6225320facf05b736ef190a22f4d131eac601174a5c958af",
  "023": "f9cabb40e89922df653c658a150a5027072f18e9fb97a1004ab492f846dd44bc",
  "025": "345ccb0112aaf2d3d0541a54349db44454bf969c4a9cc1f9b00f0787299168a2"
};
const entry=JSON.parse(readFileSync(phase==='before'?file:'campaign/v0300/difficulty-v2/selected/'+animalId+'.json','utf8'));
if(phase==='before')assert.equal(entry.proof.fingerprint,baselineFingerprints[id],'Unexpected 6766243 baseline');
const {level,proof}=entry;
assert(await verifyProof(entry));
if(expectedFingerprint)assert.equal(proof.fingerprint,expectedFingerprint,'Candidate changed after lock');
const dir=join('docs/v0300-stage1/difficulty-v2/metrics',phase);
mkdirSync(dir,{recursive:true});
const write=(name,data)=>{const out=join(dir,id+'-'+name+'.json'),tmp=out+'.tmp';writeFileSync(tmp,JSON.stringify(data,null,2)+'\n');renameSync(tmp,out);};
const read=name=>{const out=join(dir,id+'-'+name+'.json');if(!existsSync(out))return;const r=JSON.parse(readFileSync(out));return r.fingerprint===proof.fingerprint?r:null;};
const results={};
for(const [group,baseSeed] of [['A',30071001],['B',0x30bb5200]]){
  const seed=(baseSeed+Math.imul(level.order,65537))>>>0;
  let r=read('strategy-'+group);
  if(!r || r.seed!==seed){
    const start=performance.now();
    const policies=simulatePolicies(level,seed,1000);
    r={fingerprint:proof.fingerprint,group,baseSeed,seed,policies,seconds:(performance.now()-start)/1000};write('strategy-'+group,r);
  }
  results[group]=r;
  console.log(phase,id,group,'standard policies',r.policies.map(p=>p.wins),r.seconds.toFixed(1)+'s');
}
const config={branchBudget:200,totalBudget:24000,runs:10,seed:3001};
let analysis=await analyzeLevel(level,config,{path:proof.path});
if(analysis.branches.coverage<1)analysis=await analyzeLevel(level,{...config,branchBudget:1500,totalBudget:500000},{path:proof.path});
if(analysis.branches.coverage<1)analysis=await analyzeLevel(level,{...config,branchBudget:50000,totalBudget:2000000},{path:proof.path});
const {frames}=replayPath(level,proof.path);
const decisions=analysis.decisions.map(d=>({step:d.step,operations:d.operations.map(o=>({key:o.key,status:o.status}))}));
const pressureAfter=frames.slice(1).map(f=>f.pressure.after);
const decisionCount=analysis.branches.decisionStates;
const meanProven=analysis.branches.solvableOperations/decisionCount;
const staticIds=new Set(level.queue.flat().filter(b=>b.bond).map(b=>Math.min(b.id,b.bond)+':'+Math.max(b.id,b.bond)));
const activated=[];
let previousPairs=new Set();
for(const frame of frames){
  const currentPairs=new Set();
  const positions=new Map(frame.state.q.flatMap((lane,column)=>lane.map((ball,row)=>[ball.id,{column,row}])));
  const keyFor=ids=>ids.slice().sort((a,b)=>a-b).join(':');
  const dynamic=new Set((frame.events??[]).map(e=>keyFor(e.ids)));
  for(const lane of frame.state.q)for(const ball of lane)if(ball.bond && ball.id<ball.bond){
    const key=keyFor([ball.id,ball.bond]);currentPairs.add(key);
    if(previousPairs.has(key))continue;
    const kind=dynamic.has(key)?'dynamic':'static',a=positions.get(ball.id),b=positions.get(ball.bond);
    assert(a&&b&&Math.abs(a.column-b.column)===1&&Math.min(a.row,b.row)===0&&Math.max(a.row,b.row)===1,'Bad activation at step '+frame.step);
    if(kind==='static')assert(staticIds.has(key));
    activated.push({balls:[ball.id,ball.bond],kind,firstVisibleStep:frame.step,positions:[a,b]});
  }
  previousPairs=currentPairs;
}
assert.equal(activated.filter(a=>a.kind==='dynamic').length,frames.at(-1).state.bondsActivated??0);
const analysisStats={fingerprint:proof.fingerprint,phase,levelId:level.id,name:level.name,levelVersion:entry.version,proof,
  scoreV1:analysis.score,analysisConfig:analysis.config,branches:analysis.branches,pressure:analysis.pressure,decisionCount,meanProven,
  meanUpperBound:(analysis.branches.solvableOperations+analysis.branches.unknownOperations)/decisionCount,
  stableSlotHistogram:Array.from({length:6},(_,n)=>pressureAfter.filter(v=>v===n).length),
  longestUniqueRun:analysis.decisions.reduce((s,d)=>{const n=d.uniqueCorrect?s.n+1:0;return {n,max:Math.max(s.max,n)};},{n:0,max:0}).max,
  operationsByStep:decisions,bondActivations:activated,dynamicEngineActivations:frames.at(-1).state.bondsActivated??0,
  boundSelections:frames.slice(1).filter(f=>f.selected.length===2).map(f=>({step:f.step,ids:f.selected.map(b=>b.id)}))};
write('path',analysisStats);
for(const [group,r] of Object.entries(results)){
  const cached=read('evidence-'+group);
  if(cached?.seed===r.seed && cached?.evidence?.lookahead?.runs===1000 &&
    (cached.branchBudget===analysis.config.branchBudget || cached.branchBudget===undefined && analysis.branches.coverage===1 && cached.evidence.decisions.unknown===0) &&
    (JSON.stringify(cached.proofPath)===JSON.stringify(proof.path) || phase==='before' && !cached.proofPath))continue;
  const start=performance.now();
  const evidence=measureEvidence(level,proof,analysis,r.policies,{seed:r.seed,runs:1000,depth:3});
  const score=scoreV2(evidence);
  write('evidence-'+group,{fingerprint:proof.fingerprint,group,seed:r.seed,proofPath:proof.path,branchBudget:analysis.config.branchBudget,evidence,scoreV2:score,seconds:(performance.now()-start)/1000});
  console.log(phase,id,group,'lookahead wins',evidence.lookahead.wins,'V1',analysis.score.value,'V2',score.value);
}
