import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {verifyProof} from '../../packages/operations/model.mjs';
import {replayPath} from '../../packages/analysis/index.mjs';
import {assetPath,levelPath,manifestPath,pointerPath} from '../../packages/offline-content/layout.mjs';
import {base,read,write,stem,digest,invariant,targets} from './common.mjs';

const dir='campaign/v0251/',out='docs/v0251/',selection=read(dir+'stage1/selection.json');
assert.equal(digest(selection.selected),selection.selectionFingerprint);
const pack=p=>read('stage1-dist/'+p),pointer=pack(pointerPath),{manifest}=pack(manifestPath(pointer.releaseId));
assert.equal(pointer.releaseId,2);assert.equal(pointer.sha256,digest(manifest));
assert.equal(manifest.animals.length,100);assert.equal(manifest.levels.length,100);
const basePointer=read('player-dist/'+pointerPath),oldManifest=read('player-dist/'+manifestPath(basePointer.releaseId)).manifest;
for(const key of ['animals','assets','categories'])assert.deepEqual(manifest[key],oldManifest[key]);
for(const a of manifest.assets)assert.deepEqual(readFileSync('stage1-dist/'+assetPath(a.sha256)),readFileSync('player-dist/'+assetPath(a.sha256)));
const rows=[];
function summarize(entry,samples,analysis){
 const {level,proof}=entry,ev=samples.holdout.evidence;
 const replay=replayPath(level,proof.path),staticIds=new Set(level.queue.flat().filter(b=>b.bond).map(b=>b.id));
 return {fingerprint:proof.fingerprint,version:entry.version,queue:level.queue.map(q=>q.map(b=>b.id)),proof,
   samples:Object.fromEntries(Object.entries(samples).map(([group,r])=>[group,{seed:r.seed,score:r.score.value,coverage:r.score.coverage,scoreRange:r.score.range,
     strategies:Object.fromEntries([...r.evidence.simulations,r.evidence.lookahead].map(s=>[s.strategy,{wins:s.wins,runs:s.runs,rate:s.winRate}]))}])),
   highSteps:ev.pressure.highSteps,longestHighRun:ev.pressure.longestHighRun,uniqueDecisions:ev.decisions.uniqueCorrect,
   meanProvenChoices:(ev.diversity.provenAlternativeOperations+proof.path.length)/proof.path.length,
   unknownOperations:ev.decisions.unknown,steps:proof.path.length,
   opening:analysis.decisions.slice(0,5).map((d,i)=>{
     const ops=d.operations.map(o=>o.variants.some(v=>v.column===proof.path[i])?'solvable':o.status);
     return {step:i,legal:ops.length,provedWinning:ops.filter(s=>s==='solvable').length,provedWrong:ops.filter(s=>['unsolvable','failure'].includes(s)).length,unknown:ops.filter(s=>s==='unknown').length};
   }),
   staticSelections:replay.frames.filter(f=>f.selected.length===2&&staticIds.has(f.selected[0].id)).map(f=>({step:f.step,ids:f.selected.map(b=>b.id)})),
   dynamicActivations:replay.frames.flatMap(f=>f.events.map(e=>({step:f.step,ids:e.ids})))};
}
const inRange=(x,r)=>x!==null&&x>=r[0]&&x<=r[1];
for(let i=0;i<100;i++){
 const n=i+1,key=stem(n),old=base[i],row=manifest.levels[i],baseline=read(dir+'baseline/metrics/'+key+'.json');
 const historical=read('campaign/expert100-v2/reports/'+key+'.json').review;
 assert.equal(baseline.fingerprint,digest(old.level));assert.ok(await verifyProof(old));
 const before=summarize(old,baseline.samples,historical.analysis);
 let after=before,entry=old;
 if(n<=10){
   const c=selection.selected[i];entry=read(dir+'stage1/levels/'+key+'.json');const data=read(c.source);
   const samples=Object.fromEntries(['search','holdout'].map(g=>[g,read(dir+'audits/'+g+'/'+key+'/'+c.fingerprint+'.json')]));
   for(const s of Object.values(samples))assert.equal(s.fingerprint,entry.proof.fingerprint);
   invariant(old.level,entry.level);after=summarize(entry,samples,data.analysis);
 }
 assert.equal(entry.levelId,row.levelId);assert.equal(entry.animalId,row.animalId);assert.equal(entry.sortOrder,row.sortOrder);
 assert.equal(row.version,entry.version);assert.equal(row.sha256,digest(entry.level));assert.ok(await verifyProof(entry));
 assert.deepEqual(pack(levelPath(row.sha256)),entry.level);
 if(n>10)assert.deepEqual(row,oldManifest.levels[i]);
 const cells=[0,0,0,0,0,0],capacity=cells.slice();for(const c of entry.level.board.cells)if(c>=0)cells[c]++;
 for(const b of entry.level.queue.flat())capacity[b.c]+=b.n;assert.deepEqual(cells,capacity);
 const target=targets(n),check=after.samples.holdout;
 const issues=[];
 if(!inRange(check.score,target.score))issues.push('独立 V2 评分超出目标区间');
 if(!inRange(check.strategies['release-slots'].rate,target.rate))issues.push('独立释放槽位胜率超出目标区间');
 if(n<=10)assert.notEqual(before.fingerprint,after.fingerprint);
 const position=q=>new Map(q.flatMap((lane,col)=>lane.map((id,index)=>[id,[col,index]])));
 const prev=position(before.queue),next=position(after.queue);
 const moves=[...prev].filter(([id,p])=>String(p)!==String(next.get(id))).map(([id,from])=>({id,from,to:next.get(id)}));
 rows.push({n,id:entry.levelId,name:entry.name,animalId:entry.animalId,stage:n<=10?'optimized':'original-pending-approval',target,
  eligible:n<=10?issues.length===0:null,issues:n<=10?issues:['保留原版，阶段一未重排'],capacity,cells,balls:entry.level.queue.flat().length,
  thresholds:entry.level.rules.bondMilestones,before,after,moves});
}
mkdirSync(out,{recursive:true});write(out+'levels.json',{release:pointer,selectionFingerprint:selection.selectionFingerprint,rows});
const quote=x=>'"'+String(x).replaceAll('"','""')+'"';
const csv=[];
for(const r of rows){
 const line={关卡:r.n,关卡ID:r.id,动物:r.name,动物ID:r.animalId,阶段:r.stage,有效像素:r.cells.reduce((a,b)=>a+b),球数:r.balls,位置改变数:r.moves.length,
 'V2目标':r.target.score.join('–'),'释放槽位胜率目标':r.target.rate.join('–'),验收:r.eligible===null?'待后续确认':r.eligible?'达标':'未达标',备注:r.issues.join('；')};
 for(const [direction,s] of [['原',r.before],['现',r.after]]){
   Object.assign(line,{[direction+'版本']:s.version,[direction+'指纹']:s.fingerprint,[direction+'四列ID']:JSON.stringify(s.queue),[direction+'证明路径']:JSON.stringify(s.proof.path),
     [direction+'唯一决策']:s.uniqueDecisions,[direction+'平均已证明可通关选择']:s.meanProvenChoices,[direction+'四槽步数']:s.highSteps,[direction+'最长高压']:s.longestHighRun,
     [direction+'步数']:s.steps,[direction+'静态联合选取']:JSON.stringify(s.staticSelections),[direction+'动态激活']:JSON.stringify(s.dynamicActivations)});
   for(const [group,x] of Object.entries(s.samples)){line[direction+group+'种子']=x.seed;line[direction+group+'V2']=x.score;
     line[direction+group+'覆盖率']=x.coverage;for(const [k,p] of Object.entries(x.strategies))line[direction+group+k]=p.rate;}
 }
 if(!csv.length)csv.push(Object.keys(line).map(quote).join(','));csv.push(Object.values(line).map(quote).join(','));
}
writeFileSync(out+'levels.csv','\ufeff'+csv.join('\r\n')+'\r\n');
console.log('100 public boards, 200 PNGs and all proofs verified. Stage target hits:',rows.slice(0,10).filter(r=>r.eligible).length);
