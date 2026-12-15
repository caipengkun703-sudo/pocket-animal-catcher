// Stage2.2 verifier with private input/output paths; original analysis/scoring unchanged.
import {staticMemo,policies as fastPolicies} from '../../v1220/analysis/cache.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {writeFileSync} from 'node:fs';
import {parse,save,folder} from './space.mjs';
import {canActivateDiagonal} from '../../../packages/visible-bonds/index.mjs';
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs';
import {context,replayPath,simulateTrial,transition,STRATEGIES,analyzeLevel} from '../../../packages/analysis/index.mjs';
import {importAsDraft,pixelStats,queueNeedsUpdate} from '../../../packages/editor-model/index.js';
import {createProof,verifyProof} from '../../../packages/operations/model.mjs';
import {scoreV2} from '../../../packages/difficulty-v2/score.mjs';
import {simulateLookahead} from '../../../packages/difficulty-v2/metrics.mjs';
import {acyclic,pathMetrics,policyBoard} from '../../../scripts/v0300/stage2-levels-common.mjs';

// The native lookahead API emits only two witness paths. For telemetry only,
// add a passive observer at its per-trial reporting site in a private module
// instance. No change to rank, state, horizon, RNG, solver or score functions.
async function tracedMetrics(id){
 const src=readFileSync('packages/difficulty-v2/metrics.mjs','utf8');
 const site='policiesSeen.add(path);';assert.equal(src.split(site).length,2);
 // Hold a larger local memo table for the larger sample set. Only retention
 // is different; confirm agreement with the original API on an audit prefix.
 const source=src.replace('grouped, 1800','grouped, 12000').replace('best, 32000','best, 108000');
 const code=source.replace("'../analysis/index.mjs'","'"+new URL('../../../packages/analysis/index.mjs',import.meta.url).href+"'")
   .replace('const lookahead=simulateLookahead(level,options);','const lookahead=simulateLookahead(options.trialBoard,options);')
   .replace(site,site+' optionsObserver.push(path);')+'\nexport const optionsObserver=[];\n';
 return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}
function bonds(level,frames){
 const activations=[],selected=[],seen=new Set();
 const ctx=context(level);
 for(const {step,state:qState,selected:balls,column} of frames){
   const pos=new Map(qState.q.flatMap((q,column)=>q.map((b,row)=>[b.id,{column,row,b}])));
   for(const [id,a] of pos){
     if(!a.b.bond || a.b.bond<id||seen.has(id))continue;
     const b=pos.get(a.b.bond);assert.equal(b.b.bond,id);
     assert(canActivateDiagonal(a,b));
     seen.add(id);activations.push({step,ids:[id,b.b.id],positions:[[a.column,a.row],[b.column,b.row]]});
   }
   if(balls.length===2){
     const old=frames[step-1].state;assert(old.ss.length<=3);
     const cols=ctx.rules.topPairColumns(old,column,5);assert.equal(cols.length,2);
     for(const c of cols)assert.equal(ctx.rules.topPairColumns({...old,ss:[...Array(4)].map(()=>({c:0,n:1}))},c,5),null);
     selected.push({step,columns:cols,ids:balls.map(b=>b.id),freeBefore:5-old.ss.length});
   }
 }
 assert(activations.length<=level.queue.flat().filter(b=>b.bond).length/2+level.rules.bondMilestones.length);
 assert.equal(selected.length,activations.length);
 return {activations,selected};
}
function traversal(level,staticOnly=false){
 const ctx=context(level),cache=new WeakMap();
 const step=(ctx,state,column)=>{
  let children=cache.get(state);if(!children)cache.set(state,children=[]);
  if(!staticOnly)return children[column]??=transition(ctx,state,column);
  // New levels carry witnessed presets, no dynamic milestones. advanceRuntime
  // already settles captures and promotes presets, including pending pairs.
  // Only selected paths go through this cache; no policy runs on cached data.
  assert.equal(ctx.rules.milestones.length,0);
  if(children[column])return children[column];
  const columns=ctx.rules.topPairColumns(state,column,5);assert(columns);
  const selected=columns.map(c=>state.q[c][0]);
  const next=ctx.rules.advanceRuntime(state,column,5);assert(next);
  const capacity=(sum,b)=>sum+b.n;
  const removed=state.ss.reduce(capacity,0)+selected.reduce(capacity,0)-next.ss.reduce(capacity,0);
  return children[column]={state:next,removed,selected,status:ctx.rules.outcome(next,5)};
 };
 return {ctx,initial:ctx.initial,step};
}
function active(state){
 let count=0;
 for(const col of state.q)for(const b of col)if(b.bond!=null)count++;
 assert.equal(count%2,0);return count/2;
}
function inspect(trace,path){
 let state=trace.initial,pressure=0,status='play',remaining=trace.ctx.total,pairs=0;
 for(const col of path){
   assert.equal(status,'play');
   const next=trace.step(trace.ctx,state,Number(col));
   status=next.status;state=next.state;
   pressure+=state.ss.length;
   pairs+=Number(next.selected.length===2);
   remaining-=next.removed;
 }
 assert.notEqual(status,'play');
 assert.equal(remaining,state.a.reduce((s,c)=>s+(c>=0),0));
 const failure=status==='win'?'none':state.ss.length===5?'full':state.ss.length===4?'pairNeedsTwoSlots':'noLegalMove';
 return {path,steps:path.length,pressure,pairs,activations:pairs+active(state),remaining,failure};
}
function summarize(strategy,rows){
 const totals={runs:rows.length,wins:0,steps:0,remaining:0,pressure:0,pairs:0,activations:0,full:0,pairNeedsTwoSlots:0,noLegalMove:0};
 for(const row of rows){
   totals[row.failure==='none'?'wins':row.failure]++;
   for(const f of ['steps','remaining','pressure','pairs','activations'])totals[f]+=row[f];
 }
 const {runs,wins,steps,remaining,pressure,pairs,full,pairNeedsTwoSlots,noLegalMove}=totals;
 return {strategy,runs,wins,winRate:wins/runs,averageSteps:steps/runs,averageRemaining:remaining/runs,
   averagePressure:pressure/(5*steps),averagePairs:pairs/runs,averageActivations:totals.activations/runs,failures:{full,pairNeedsTwoSlots,noLegalMove},totals};
}
function simulate(level,proof,analysis,group,seed,traced,id,kind){
 const start=performance.now(),runs=1000;
 const traces=[],policies=[],fast=kind==='new';
 for(const [k,strategy] of STRATEGIES.entries()){
   let tree,prepared;
   const rows=[];
   for(let t=0;t<runs;t++){
    if(t%100===0){
      tree=traversal(level,fast);
      prepared=fast?staticMemo(level):tree;
    }
    const trialSeed=(seed+Math.imul(t+1,2654435761)+Math.imul(k+1,2246822519))>>>0;
    const trial=simulateTrial(prepared.ctx,strategy,trialSeed,undefined,prepared);
    if(fast&&t<16)assert.deepEqual(trial.path,simulateTrial(tree.ctx,strategy,trialSeed).path);
    const row=inspect(tree,trial.path.join(''));
    assert.equal(trial.status,row.failure==='none'?'win':'lose');
    assert.equal(trial.progress,(tree.ctx.total-row.remaining)/tree.ctx.total);
    rows.push({...row,seed:trialSeed});
   }
   traces.push(rows);policies.push(summarize(strategy,rows));
 }
 const {optionsObserver,measureEvidence}=traced;
 optionsObserver.length=0;
 const original=simulateLookahead(level,{seed,runs:16,depth:3});
 const trialBoard=level.rules.bondMilestones.length?level:policyBoard(level);
 if(kind==='new')traced.bind(staticMemo(trialBoard));
 const probe=traced.simulateLookahead(trialBoard,{seed,runs:16,depth:3});
 for(const key of Object.keys(original))if(!['cacheHits','simulatedEdges'].includes(key))assert.deepEqual(original[key],probe[key]);
 optionsObserver.length=0;
 const evidence=measureEvidence(level,proof,analysis,policies.slice(),{seed,runs,depth:3,trialBoard});
 assert.equal(optionsObserver.length,runs);
 let tree=traversal(level,fast);
 const rows=optionsObserver.map((path,t)=>{
   if(t%100===0)tree=traversal(level,fast);
   return {...inspect(tree,path),seed:(seed+Math.imul(t+1,2654435761))>>>0};
 });
 traces.push(rows);
 const lookahead=summarize('lookahead',rows);
 assert.equal(lookahead.wins,evidence.lookahead.wins);
 assert.equal(lookahead.averageSteps,evidence.lookahead.meanSteps);
 assert(Math.abs(lookahead.averageRemaining/tree.ctx.total+evidence.lookahead.meanProgress-1)<1e-8);
 policies.push(lookahead);
 const result={id,fingerprint:proof.fingerprint,group,seed,policies,scoreV2:scoreV2(evidence),evidence,
   elapsedSeconds:(performance.now()-start)/1000,trialLog:id+'-'+group+'.json.gz'};
 const raw=gzipSync(JSON.stringify({id:level.id,fingerprint:proof.fingerprint,group,seed,strategies:[...STRATEGIES,'lookahead'],traces}));
 writeFileSync(folder+'/analysis/'+kind+'/'+result.trialLog,raw);
 result.traceSha256=createHash('sha256').update(raw).digest('hex');
 save('analysis/'+kind+'/'+id+'-'+group,result);
 console.log(level.id,group,policies.map(p=>p.wins),result.scoreV2.value,result.elapsedSeconds);
 return {result,traces};
}
async function verify(kind,id){
 const j=Number(id.slice(1))-1;
 const row=parse("analysis/roster")[j];assert.equal(row.id,id);assert.equal(row.frozen,false);
 const level=parse("data/"+kind+"/"+id);assert.equal(level.id,row.levelId);assertLevel(level);assert(acyclic(level.queue));
 const metrics=pixelStats(level);assert(metrics.balanced);
 const draft=importAsDraft(level,Array.from({length:125},(_,i)=>i+1));
 assert(!queueNeedsUpdate(draft));assert.deepEqual(draft.level.queue,level.queue);assert.deepEqual(draft.level.board,level.board);
 const ctx=context(level),start=performance.now(),solution=ctx.rules.solveLevel(ctx.initial,{total:ctx.total,budget:50000,capacity:5}),solverMs=performance.now()-start;
 if(kind==='new')assert(solution.verified);
 const proof=kind==="old"?parse("data/old/"+id+".proof"):await createProof(level,solution.path);
 assert(await verifyProof({level,proof}));
 const {frames}=replayPath(level,proof.path);
 const trace=bonds(level,frames);
 assert.equal(frames.at(-1).remainingPixels,0);assert.equal(frames.at(-1).status,'win');
 assert(frames.every(f=>f.pressure.allocationOccupancy<=5));
 let analysis;
 for(const branchBudget of [1000,5000,50000]){
   analysis=await analyzeLevel(level,{branchBudget,totalBudget:2000000,runs:10,seed:20261214},{path:proof.path});
   if(analysis.branches.coverage===1)break;
 }
 const m=pathMetrics(analysis,frames);
 const stats={...row,kind,target:kind==="new"?parse("data/old/"+id+".stats").score:analysis.score.value,score:analysis.score.value,fingerprint:proof.fingerprint,steps:m.steps,peak:analysis.pressure.allocationPeak,
   balls:metrics.balls,pairs:m.pairedSteps,uniqueCount:m.uniqueCount,uniqueRatio:m.uniqueRatio,highRatio:m.fourSteps/m.steps,solverMs,
   solverBudget:50000,visited:solution.visits,solverStatus:solution.status,pixels:metrics.total,colors:metrics.colors,capacity:metrics.capacity,
   pressure:analysis.pressure,branches:analysis.branches,metrics:m,scoring:analysis.score,
   freeSlotSteps:frames.filter(f=>f.pressure.required&&f.pressure.after<f.pressure.allocationOccupancy).length,
   pixelsPerStep:metrics.total/m.steps,alternativeWins:analysis.branches.solvableOperations-m.steps,
   maxColorRun:Math.max(...level.queue.map(col=>col.reduce(({last,run,max},b)=>({last:b.c,run:b.c===last?run+1:1,max:Math.max(max,b.c===last?run+1:1)}),{run:0,max:0}).max)),

   importedWithEditor:true};
 console.log(id,stats.score,stats.steps,stats.balls,m,solverMs);

 const group=undefined;
 if(!group||group==='A'){
   save('data/'+kind+'/'+id+'.proof',{...proof,levelId:level.id,frames,bonds:trace,ad:false,rescue:false,steps:m.steps,remainingPixels:0,peak:stats.peak});
   save('analysis/'+kind+'/'+id+'-branches',{fingerprint:proof.fingerprint,decisions:analysis.decisions,budget:analysis.budget});
 }
 const traced=kind==='new'?await fastPolicies():await tracedMetrics(id),runs=['A','B'].map((g,k)=>{
   const seed=([0x4b6ade61,0xde056c0f][k]+(j+1)*65537)>>>0;
   if(group==='join'){
     const result=parse('analysis/'+kind+'/'+id+'-'+g);
     assert.equal(result.seed,seed);assert.equal(result.fingerprint,proof.fingerprint);
     const log=JSON.parse(gunzipSync(readFileSync(folder+'/analysis/'+kind+'/'+result.trialLog)));
     assert.equal(log.fingerprint,proof.fingerprint);return {result,traces:log.traces};
   }
   if(!group||group===g)return simulate(level,proof,analysis,g,seed,traced,id,kind);
 });
 if(group==='A'||group==='B')return;
 stats.groups=runs.map(({result:r})=>({seed:r.seed,group:r.group,policies:r.policies,scoreV2:r.scoreV2.value,traceSha256:r.traceSha256,elapsedSeconds:r.elapsedSeconds}));
 stats.policies=[...STRATEGIES,'lookahead'].map((k,i)=>summarize(k,runs.flatMap(g=>g.traces[i])));
 assert.equal(stats.policies.reduce((s,p)=>s+p.runs,0),8000);
 save('data/'+kind+'/'+id+'.stats',stats);
}
import {focus as targets,swap} from './space.mjs';
for(const id of process.argv.slice(2)){
 assert(targets.includes(id));
 const choice=parse('search/choice')[id];
 const level=swap(id,...choice);
 save('data/new/'+id,level);
 await verify('new',id);
}
