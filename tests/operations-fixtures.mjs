import {readFileSync} from 'node:fs';
import {emptyLibrary,createEntry,createProof} from '../packages/operations/model.mjs';
import {context} from '../packages/analysis/index.mjs';
export function smallLevel(id='acceptance-fox'){
 const l=JSON.parse(readFileSync(new URL('../levels/level-01.json',import.meta.url)));
 Object.assign(l,{id,name:'验收赤狐',order:31,board:{width:3,height:3,cells:[0,1,2,0,1,2,0,1,2]},queue:[[{id:1,c:0,n:3}],[{id:2,c:1,n:3}],[{id:3,c:2,n:3}],[]]});
 l.rules.bondMilestones=[];delete l.referenceSolution;return l;
}
export async function operatingFixture(){
 const w=emptyLibrary();
 for(let i=0;i<4;i++){
  const l=smallLevel('acceptance-'+i);l.name=['验收赤狐','验收家兔','赤狐重复捕捉','停用关卡'][i];
  const e=createEntry(w,l);e.animalId=i===1?'animal-domestic-014':'animal-forest-001';e.proof=await createProof(e.level,[0,1,2]);e.enabled=i!==3;w.entries.push(e);
 }return w;
}
export function parallelLevel(count=5,bound=false){
 const l=smallLevel('parallel-'+count+(bound?'-bound':''));l.name=`${count}球并行验收${bound?'（绑定）':''}`;l.rules.legacyLevelIndex=3;
 // Four waiting colors are hidden above a fifth-color bottom surface.
 const n=count;l.board={width:n,height:n,cells:Array.from({length:n*n},(_,k)=>Math.floor(k/n))};
 l.queue=Array.from({length:4},()=>[]);
 for(let i=0;i<n;i++)l.queue[i%4].push({id:i+1,c:i,n});
 if(bound&&count>=2){l.queue[0][0].bond=2;l.queue[1][0].bond=1;}
 const ctx=context(l),r=ctx.rules.solveLevel(ctx.initial,{total:ctx.total,budget:5000});
 if(r.status!=='solved')throw Error('并行夹具无法通关');l.referenceSolution={scope:'initial-queue-only',path:r.path};return l;
}
