import assert from 'node:assert/strict';
import {readdirSync,existsSync} from 'node:fs';
import {base,read,write,stem,targets,digest,invariant} from './common.mjs';
import {verifyProof} from '../../packages/operations/model.mjs';
const dir='campaign/v0251/',file=dir+'stage1/selection.json';
if(existsSync(file))throw Error('Stage already frozen. Choose a new revision before accessing holdout results.');
const desiredScore=[16,18,20,22,17,22,24,26,27,22],desiredRate=[.90,.85,.80,.76,.88,.72,.67,.63,.57,.72];
const outside=(x,[lo,hi])=>Math.max(0,lo-x,x-hi);
let previous=[];
for(let n=1;n<=10;n++){
 const folder=dir+'audits/search/'+stem(n)+'/',target=targets(n),next=[];
 for(const f of readdirSync(folder)){
   const row=read(folder+f),candidate=read(row.source);
   assert.equal(candidate.proof.fingerprint,row.fingerprint);assert.equal(row.evidence.lookahead.runs,1000);
   const score=row.score.value,rate=row.evidence.simulations.find(s=>s.strategy==='release-slots').winRate;
   if(score===null)continue;
   const early=candidate.analysis.decisions.slice(0,4).flatMap(d=>d.operations.map(op=>op.status));
   const local=10*outside(score,target.score)+650*outside(rate,target.rate)+
     .3*Math.abs(score-desiredScore[n-1])+12*Math.abs(rate-desiredRate[n-1])+
     (n<=3?.5:.08)*early.filter(x=>x!=='solvable').length+
     9*(1-row.score.coverage)+2*outside(rate,[target.rate[0]+.025,target.rate[1]-.025]);
   const pick={n,source:row.source,fingerprint:row.fingerprint,score,rate};
   if(n===1){next.push({cost:local,path:[pick]});continue;}
   let best=null;
   for(const old of previous){
     const last=old.path.at(-1),relief=n%5===0;
     const arc=relief?1.5*Math.max(0,1+score-last.score)+38*Math.max(0,.035+last.rate-rate):
       .52*Math.max(0,last.score-score)+16*Math.max(0,rate-last.rate);
     const cost=old.cost+local+arc;if(!best||cost<best.cost)best={cost,path:[...old.path,pick]};
   }
   next.push(best);
 }
 if(!next.length)throw Error('Missing measured training finalists at '+n);
 previous=next;
}
const selected=previous.sort((a,b)=>a.cost-b.cost)[0].path;
for(const row of selected){
 const old=base[row.n-1],c=read(row.source);
 invariant(old.level,c.level);assert.equal(digest(c.level),row.fingerprint);await verifyProof(c);
 write(dir+'stage1/levels/'+stem(row.n)+'.json',{
   levelId:old.levelId,animalId:old.animalId,name:old.name,sortOrder:old.sortOrder,
   version:old.version+1,previousFingerprint:old.proof.fingerprint,level:c.level,proof:c.proof
 });
}
write(file,{format:'animal-catcher-stage-selection',version:1,selected,selectionFingerprint:digest(selected),selectionData:'Only training results, before independent verification'});
console.table(selected.map(({n,score,rate})=>({n,score,rate})));
