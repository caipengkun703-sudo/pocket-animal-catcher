// node samples/v1310/validation/audit.mjs original|proposal [--partial]
import {readFileSync,existsSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {folder,parse,save,grade,labels,ids,kinds,lookup,original} from './common.mjs';
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs';
import {scoreDifficulty} from '../../../packages/analysis/scoring.mjs';
import {replayPath,STRATEGIES,pressureMetrics,branchMetrics} from '../../../packages/analysis/index.mjs';
import {verifyProof} from '../../../packages/operations/model.mjs';
import {pixelStats} from '../../../packages/editor-model/index.js';
import {scoreV2} from '../../../packages/difficulty-v2/score.mjs';
import {acyclic} from '../../../scripts/v0300/stage2-levels-common.mjs';
const strategies=[...STRATEGIES,'lookahead'];
const side=process.argv[2];
assert(kinds.includes(side));
const registry=ids.map(lookup),partial=process.argv.includes('--partial');
const allSeeds=new Set(),allFingerprints=new Set(),trialSeeds=new Set(),summary=[];
const sha=b=>createHash('sha256').update(b).digest('hex');
const file=k=>readFileSync(folder+'/'+k);
const round=n=>Number(n.toFixed(3)),pct=n=>round(100*n),sum=a=>a.reduce((s,n)=>s+n,0);
const tag=['','轻松','普通','困难','挑战'];
function checkMeans(t,computed){
 assert.deepEqual(t.totals,computed);
 assert.equal(t.wins,computed.wins);assert.equal(t.runs,computed.runs);assert.equal(t.winRate,t.wins/t.runs);
 assert.equal(t.averagePressure,computed.pressure/(5*computed.steps));
 assert.equal(t.averageSteps,computed.steps/t.runs);
 assert.equal(t.averageRemaining,computed.remaining/t.runs);
 assert.equal(t.averagePairs,computed.pairs/t.runs);
 assert.equal(t.averageActivations,computed.activations/t.runs);
 for(const k in t.failures)assert.equal(t.failures[k],computed[k]);
}
for(const row of registry){
 const {id}=row;
 if(partial&&!existsSync(folder+'/data/'+id+'.stats.json'))continue;
 const level=parse('data/'+id),proof=parse('data/'+id+'.proof'),s=parse('data/'+id+'.stats'),art=JSON.parse(readFileSync('samples/v1300/art/'+id+'.json','utf8'));
 const branch=parse('analysis/new/'+id+'-branches'),src=JSON.parse(readFileSync(original(id),'utf8'));
 assertLevel(level);assert(acyclic(level.queue));
 assert.equal(level.rules.slotCapacity,5);assert.equal(level.rules.queueColumns,4);assert.equal(level.rules.visibleRows,3);
 assert.equal(level.rules.bondPolicy,'visible-diagonal-v1');assert.equal(level.rules.bondMilestones.length,0);
 assert.equal(s.comparisonSide,side);
 assert.equal(sha(file('data/'+id+'.json')),s.levelFileSha256);
 if(side==='original')assert(file('data/'+id+'.json').equals(readFileSync(original(id))));
 assert.deepEqual({...level,queue:src.queue},src);
 const inventory=q=>q.flat().map(({id,c,n})=>({id,c,n})).sort((a,b)=>a.id-b.id);
 assert.deepEqual(inventory(level.queue),inventory(src.queue));
 assert.equal(row.levelId,level.id);assert.equal(row.order,level.order);
 assert.equal(row.name,art.name);assert.equal(row.name,level.name);
 assert.deepEqual(art.palette,level.palette);
 assert.equal(art.rows.length,level.board.height);
 assert.equal(art.rows[0].length,level.board.width);
 assert.deepEqual(Array.from(art.rows.join(''),c=>c==='.'?-1:+c),level.board.cells);
 const metrics=pixelStats(level);assert(metrics.balanced);
 assert(metrics.colors.every(n=>n>0));assert.equal(new Set(art.palette).size,6);assert.deepEqual(metrics.colors,s.colors);assert.deepEqual(metrics.capacity,s.colors);
 assert(metrics.total>=400&&metrics.total<=1000);assert.equal(metrics.total,s.pixels);
 assert.equal(level.queue.flat().length,s.balls);
 assert.equal(proof.levelId,level.id);assert.equal(proof.fingerprint,s.fingerprint);assert.equal(branch.fingerprint,s.fingerprint);
 assert(!allFingerprints.has(s.fingerprint));allFingerprints.add(s.fingerprint);
 assert(await verifyProof({level,proof}));
 assert.equal(proof.usesTools,false);assert.equal(proof.ad,false);assert.equal(proof.rescue,false);assert.equal(proof.capacity,5);
 const {frames}=replayPath(level,proof.path);assert.deepEqual(JSON.parse(JSON.stringify(frames)),proof.frames);
 assert.deepEqual(pressureMetrics(frames),s.pressure);
 assert.equal(frames.at(-1).status,'win');assert.equal(frames.at(-1).remainingPixels,0);assert(s.peak<=5);
 assert.equal(frames.length,s.steps+1);assert.equal(s.steps+s.pairs,s.balls);
 assert.equal(proof.bonds.selected.length,s.pairs);assert.equal(proof.bonds.activations.length,s.pairs);
 assert.equal(s.pairs,level.queue.flat().filter(b=>b.bond).length/2);
 for(const {positions:[[ca,ra],[cb,rb]]} of proof.bonds.activations){assert.equal(Math.abs(ca-cb),1);assert.deepEqual([ra,rb].sort(),[0,1]);}
 for(const {freeBefore} of proof.bonds.selected)assert(freeBefore>=2);
 assert.equal(branch.decisions.length,s.steps);
 assert.deepEqual(branchMetrics(branch.decisions),s.branches);
 assert.deepEqual(scoreDifficulty(s.pressure,s.branches),s.scoring);
 let streak=0,max=0;
 for(const d of branch.decisions){
  const statuses=d.operations.map(o=>o.status);
  const single=statuses.length>=2&&statuses.filter(k=>k==='solvable').length===1&&!statuses.includes('unknown');
  assert.equal(d.uniqueCorrect,single);
  streak=single?streak+1:0;max=Math.max(streak,max);
 }
 assert.equal(max,s.metrics.longestUnique);
 const combined=strategies.map(()=>({}));
 for(const g of s.groups){
   if(side==='original'){
    const previous=JSON.parse(readFileSync('samples/v1300/data/'+id+'.stats.json','utf8'));
    const ref=previous.groups.find(t=>t.group===g.group);
    assert.equal(previous.fingerprint,s.fingerprint);assert.equal(g.seed,ref.seed);assert.equal(g.traceSha256,ref.traceSha256);
    assert.equal(ref.scoreV2,g.scoreV2);assert.equal(previous.V1,s.V1);
   }
   const info=parse('analysis/new/'+id+'-'+g.group);
   const blob=file('analysis/new/'+info.trialLog);
   assert.equal(sha(blob),info.traceSha256);assert.equal(g.traceSha256,info.traceSha256);
   const raw=JSON.parse(gunzipSync(blob));
   assert.equal(g.seed,(([0x231eac48,0xc937affa]['AB'.indexOf(g.group)])+Number(id.slice(1))*65537)>>>0);
   assert.equal(raw.id,level.id);assert.equal(raw.seed,g.seed);assert.equal(info.seed,g.seed);assert.equal(raw.group,g.group);
   assert(!allSeeds.has(g.seed));allSeeds.add(g.seed);
   assert.equal(raw.fingerprint,s.fingerprint);assert.equal(info.fingerprint,s.fingerprint);
   assert.deepEqual(raw.strategies,strategies);
   assert.equal(raw.traces.length,4);assert.deepEqual(info.policies,g.policies);
   for(const [k,rows] of raw.traces.entries()){
    assert.equal(rows.length,1000);
    const totals={runs:1000,wins:0,steps:0,remaining:0,pressure:0,pairs:0,activations:0,full:0,pairNeedsTwoSlots:0,noLegalMove:0};
    for(const [t,row] of rows.entries()){
     assert.equal(row.seed,(g.seed+Math.imul(t+1,2654435761)+(k===3?0:Math.imul(k+1,2246822519)))>>>0);
     assert(!trialSeeds.has(row.seed),'Duplicate seed '+row.seed);trialSeeds.add(row.seed);
     assert.equal(row.steps,row.path.length);assert(/^[0-3]+$/.test(row.path));
     assert.equal(row.failure==='none',row.remaining===0);
     assert(row.pairs<=row.activations&&row.activations<=s.pairs);
     totals[row.failure==='none'?'wins':row.failure]++;
     for(const f of ['steps','remaining','pressure','pairs','activations'])totals[f]+=row[f];
    }
    assert.equal(totals.wins+totals.full+totals.noLegalMove+totals.pairNeedsTwoSlots,1000);
    checkMeans(g.policies[k],totals);
    for(const f in totals)combined[k][f]=(combined[k][f]||0)+totals[f];
   }
   assert.equal(info.evidence.lookahead.wins,g.policies[3].wins);
   assert.deepEqual(info.evidence.simulations,g.policies.slice(0,3));
   assert.equal(scoreV2(info.evidence).value,g.scoreV2);
 }
 assert.equal(s.groups.length,2);assert.deepEqual(s.groups.map(g=>g.group),['A','B']);
 for(const [k,totals] of combined.entries())checkMeans(s.policies[k],totals);
 assert.equal(s.V2,sum(s.groups.map(g=>g.scoreV2))/2);
 assert.equal(s.V1,s.scoring.value);assert.equal(labels[grade(s.V2)],s.label);
 const {fingerprint,steps,balls,pairs,peak,pixels,V1,V2,label}=s;

 const possible=s.branches.legalOperations-steps;
 const ag=sum(combined.map(t=>t.activations)),dbl=sum(combined.map(t=>t.pairs));
 summary.push({...row,side,fingerprint,sha256:sha(file('data/'+id+'.json')),proofSha256:sha(file('data/'+id+'.proof.json')),artSha256:sha(readFileSync('samples/v1300/art/'+id+'.json')),
   width:level.board.width,height:level.board.height,pixels,balls,steps,peak,pairs,
   actualActivations:proof.bonds.activations.length,actualSelections:proof.bonds.selected.length,
   V1,V2,label,grade:grade(s.V2),targetLabel:tag[row.target],scoreGroups:s.groups.map(g=>g.scoreV2),
   seeds:s.groups.map(g=>g.seed),win:combined.map(t=>t.wins/20),
   pressure:pct(s.pressure.averageOccupancy),highRun:s.metrics.highRun,high:pct(s.highRatio),
   longestUnique:max,unique:max,unknown:s.metrics.unknown,alternatives:s.alternativeWins,releaseSteps:s.freeSlotSteps,
   freeChoiceCount:possible,alternativePct:pct(s.alternativeWins/possible),
      solverMs:round(s.solverMs),policySeconds:round(sum(s.groups.map(g=>g.elapsedSeconds))),
   actualActivationsAvg:ag/8000,actualSelectionsAvg:dbl/8000,simulationPressure:pct(sum(combined.map(t=>t.pressure))/(5*sum(combined.map(t=>t.steps)))),
   statsByStrategy:s.policies});
}
assert.equal(summary.length*8000,trialSeeds.size);
const split=[1,2,3,4].map(k=>summary.filter(s=>s.grade===k).length);
const out={side,levels:summary.length,split,actualRuns:trialSeeds.size,groups:allSeeds.size,checks:['protocol','art id+matrix+palette','six-color conservation','native 5-slot proof replay','witnessed diagonal activations','branch decisions','group SHA-256','trial totals','all trial seeds unique','V1 score from native replay','V2 score from saved evidence']};
if(side==='original')out.matchingStage3TraceHashes=allSeeds.size;
console.log(out);
if(!partial){
 assert.equal(summary.length,7);assert.equal(trialSeeds.size,56000);
 writeFileSync('samples/v1310/validation/'+side+'-summary.json',JSON.stringify(summary,null,2)+'\n');
 writeFileSync('samples/v1310/validation/'+side+'-audit.json',JSON.stringify(out,null,2)+'\n');
 const data=[['编号','候选号','动物','V1','V2A','V2B','V2均值','档位','原定档位','随机%','优先释放%','优先消除%','三步前瞻%','五槽证明步数','球数','配对数','证明实际双选','证明平均槽压%','模拟平均槽压%','最长高压','最长唯一','每模拟局激活','每模拟局双选','可解备选数','备选总数','分支未决','配置指纹'],
 ...summary.map(s=>[s.id,s.order,s.name,s.V1,...s.scoreGroups,s.V2,s.label,s.targetLabel,...s.win,s.steps,s.balls,s.pairs,s.actualSelections,s.pressure,s.simulationPressure,s.highRun,s.longestUnique,s.actualActivationsAvg,s.actualSelectionsAvg,s.alternatives,s.freeChoiceCount,s.unknown,s.fingerprint])];
 writeFileSync('samples/v1310/validation/'+side+'-metrics.csv','\uFEFF'+data.map(row=>row.join(',')).join('\r\n')+'\r\n');
}
