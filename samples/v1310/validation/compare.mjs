// node samples/v1310/validation/compare.mjs [N16 ...]
import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {ids,kinds,original} from './common.mjs';
const root='samples/v1310/';
const names=process.argv.length>2?process.argv.slice(2):ids;
const out=[];
function sha(b){return createHash('sha256').update(b).digest('hex');}
function load(k){
 const file=root+k;
 return JSON.parse(readFileSync(file,'utf8'));
}
function group(side,id,g){
 const log=root+side+'/analysis/new/'+id+'-'+g.group+'.json.gz';
 const bytes=readFileSync(log);assert.equal(sha(bytes),g.traceSha256);
 const raw=JSON.parse(gunzipSync(bytes));
 assert.equal(g.seed,raw.seed);assert.equal(g.group,raw.group);
 return raw;
}
function inventory(level){
 return level.queue.flat().map(({id,c,n})=>({id,c,n})).sort((a,b)=>a.id-b.id);
}
function links(level){
 return level.queue.flat().filter(b=>b.bond&&b.id<b.bond).map(({id,bond})=>[id,bond]).sort((a,b)=>a[0]-b[0]);
}
function summary(s){
 return {comparisonSide:s.comparisonSide,V1:s.V1,V2:s.V2,label:s.label,
  steps:s.steps,peak:s.peak,balls:s.balls,pairs:s.pairs,meanPressure:s.pressure.averageOccupancy,
  uniqueRun:s.metrics.longestUnique,highRun:s.metrics.highRun,uniqueCount:s.uniqueCount,uniqueRatio:s.uniqueRatio,
  branches:s.branches,freeSlotSteps:s.freeSlotSteps,
  fingerprint:s.fingerprint,fileSha256:s.levelFileSha256,
  wins:s.policies.map(p=>p.wins),rates:s.policies.map(p=>p.wins/20),
  groups:s.groups.map(g=>({group:g.group,seed:g.seed,scoreV2:g.scoreV2,traceSha256:g.traceSha256}))};
}
for(const id of names){
 assert(ids.includes(id));
 const [a,b]=kinds.map(side=>load(side+'/data/'+id+'.stats.json'));
 const [base,alt]=kinds.map(side=>load(side+'/data/'+id+'.json'));
 assert.equal(a.levelFileSha256,sha(readFileSync(original(id))));
 assert.equal(b.levelFileSha256,sha(readFileSync(root+'proposal/data/'+id+'.json')));
 assert.deepEqual({...alt,queue:base.queue},base);
 assert.deepEqual(inventory(alt),inventory(base));
 assert.deepEqual(links(alt),links(base));
 const expected=structuredClone(base),changes=load('planning/choices.json')[id];
 for(const [c,i,j] of changes){
  const lane=expected.queue[c-1],a=lane[i-1],b=lane[j-1];
  assert(!a.bond&&!a.pendingBond&&!b.bond&&!b.pendingBond&&a.c!==b.c);
  lane[i-1]=b;lane[j-1]=a;
 }
 assert.deepEqual(expected,alt);
 assert.notEqual(a.fingerprint,b.fingerprint);
 const moves=[];
 for(const [c,lane] of base.queue.entries())for(const [r,ball] of lane.entries()){
  const col=alt.queue.findIndex(q=>q.some(qb=>qb.id===ball.id)),row=alt.queue[col].findIndex(qb=>qb.id===ball.id);
  if(col!==c||row!==r)moves.push({id:ball.id,color:ball.c,capacity:ball.n,from:[c+1,r+1],to:[col+1,row+1]});
 }
 const byStrategy=a.policies.map(p=>({strategy:p.strategy,bothWin:0,winOnlyOriginal:0,winOnlyProposal:0,bothLose:0,runs:0}));
 const seen=new Set();
 for(let g=0;g<2;g++){
  const x=group('original',id,a.groups[g]),y=group('proposal',id,b.groups[g]);
  assert.equal(x.fingerprint,a.fingerprint);assert.equal(y.fingerprint,b.fingerprint);
  assert.equal(x.seed,y.seed);assert.equal(x.group,y.group);
  assert.deepEqual(x.strategies,y.strategies);assert.equal(x.strategies.length,4);
  for(const [k,group] of x.traces.entries()){
   const counter=byStrategy[k];assert.equal(counter.strategy,x.strategies[k]);
   assert.equal(group.length,1000);assert.equal(y.traces[k].length,1000);
   for(const [i,row] of group.entries()){
    const other=y.traces[k][i];assert.equal(row.seed,other.seed);
    assert(!seen.has(row.seed));seen.add(row.seed);
    const winA=row.failure==='none',winB=other.failure==='none';
    counter[winA?(winB?'bothWin':'winOnlyOriginal'):(winB?'winOnlyProposal':'bothLose')]++;
    counter.runs++;
   }
  }
 }
 for(const [k,v] of byStrategy.entries()){
  assert.equal(v.bothWin+v.winOnlyOriginal,a.policies[k].wins);
  assert.equal(v.bothWin+v.winOnlyProposal,b.policies[k].wins);
  assert.equal(v.runs,2000);
  v.changePercentagePoints=(v.winOnlyProposal-v.winOnlyOriginal)/20;
 }
 assert.equal(seen.size,8000);
 const row={id,order:a.order,name:a.name,changes,sameSeeds:seen.size,original:summary(a),proposal:summary(b),
  movedPositions1Based:moves,originalLinks:links(base),proposalLinks:links(alt),byStrategy};
 out.push(row);
 console.log(id,a.V2,'=>',b.V2,'paired seeds',seen.size,'delta (pp)',byStrategy.map(x=>x.changePercentagePoints));
}
if(process.argv.length===2){
 const n=out.reduce((z,r)=>z+r.sameSeeds,0);assert.equal(n,56000);
 const excludedFolder=root+'validation/screened/';
 const excluded=existsSync(excludedFolder)?readdirSync(excludedFolder).map(name=>{
  const info=load('validation/screened/'+name+'/excluded.json');
  assert.equal(info.includedInFinalPairedCount,false);
  const {id,fingerprint,V2,policies}=info.stats;
  assert(!out.some(item=>item.proposal.fingerprint===fingerprint));
  return {id,fingerprint,V2,archive:'screened/'+name,runs:policies.reduce((s,p)=>s+p.runs,0)};
 }):[];
 writeFileSync(root+'validation/comparison.json',JSON.stringify({actualRuns:2*n,pairedSeeds:n,levels:out,excluded},null,2)+'\n');
 const hdr=['关号','样例','动物','版本','V1','V2','四档标签','随机胜局','优先释放胜局','优先消除胜局','前瞻胜局','每策略局数','总步数','球数','双选','平均槽压%','连续高压','连续唯一','可解分支','合法分支','未决','关卡指纹','配置SHA-256'];
 const rows=[hdr,...out.flatMap(item=>kinds.map(side=>{
  const x=item[side];return [item.order,item.id,item.name,side==='original'?'原版':'建议',x.V1,x.V2,x.label,...x.wins,2000,x.steps,x.balls,x.pairs,(x.meanPressure*100).toFixed(3),x.highRun,x.uniqueRun,x.branches.solvableOperations,x.branches.legalOperations,x.branches.unknownOperations,x.fingerprint,x.fileSha256];
 }))];
 writeFileSync(root+'validation/comparison.csv','\uFEFF'+rows.map(row=>row.join(',')).join('\r\n')+'\r\n');
}
