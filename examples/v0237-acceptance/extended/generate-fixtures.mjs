import {readFileSync,writeFileSync} from 'node:fs';
import {assertLevel} from '../../../packages/level-format/index.js';
import {createDraft} from '../../../packages/editor-model/index.js';
import {context} from '../../../packages/analysis/index.mjs';
import {createProof,backupArchivedPackage,readArchivedPackage} from '../../../packages/operations/model.mjs';
import {initialRuntime,runtimeFor,settleRuntime,runtimeOutcome,planRescue,applyRescue,assertRuntime} from '../../../packages/runtime-rescue/index.mjs';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const write=(name,value)=>writeFileSync(new URL(name,import.meta.url),JSON.stringify(value,null,2)+'\n');
const base=read('../../v0236-acceptance/loss.json');
const packageData=await readArchivedPackage(read('../temporary-test-release.json'));
const added=[];
for(const [suffix,order,name] of [['loss-a',7,'第7关 · 体力扣减验收'],['loss-b',8,'第8关 · 退出与零体力验收']]){
 const level=structuredClone(base);level.id='economy-'+suffix;level.order=order;level.name=name;
 const ctx=context(level),proof=ctx.rules.solveLevel(ctx.initial,{budget:50000});if(!proof.verified)throw Error('Unsolved loss fixture');level.referenceSolution={scope:'initial-queue-only',path:proof.path};assertLevel(level);write(suffix+'.level.json',level);added.push(level);
}
const bound=structuredClone(base);bound.id='economy-binding-rescue';bound.order=9;bound.name='第9关 · 绑定双球救援验收';
const balls=new Map(bound.queue.flat().map(ball=>[ball.id,ball]));balls.get(1).bond=2;balls.get(2).bond=1;
bound.queue=[[1,3,4,5,6].map(id=>balls.get(id)),[2,7,8,9].map(id=>balls.get(id)),[],[]];
const ctx=context(bound),proof=ctx.rules.solveLevel(ctx.initial,{budget:50000});if(!proof.verified)throw Error('Bound fixture lacks ordinary five-slot proof');bound.referenceSolution={scope:'initial-queue-only',path:proof.path};assertLevel(bound);write('binding-rescue.level.json',bound);
const draft=createDraft({order:39,name:bound.name,level:bound,id:'draft-economy-binding-rescue-qa',now:'2026-11-28T13:45:00.000Z',source:{kind:'import',id:bound.id,name:bound.name,order:bound.order}});draft.targetPixels={min:9,max:9};write('binding-rescue.draft.json',draft);
const rules=runtimeFor(bound);let runtime=initialRuntime(bound),events=[];
const step=column=>{const picks=rules.selection(runtime.queue,runtime.slots,column);if(!picks)throw Error('Illegal QA click '+column);for(const p of picks){const index=runtime.slots.findIndex(ball=>!ball);runtime.slots[index]={...runtime.queue[p.c].shift(),serial:++runtime.serial,ready:true,running:false};}const settled=settleRuntime(rules,runtime);runtime=settled.state;events.push(...settled.events);assertRuntime(runtime);};
const failurePath=[0,0,0,0];failurePath.forEach(step);if(runtimeOutcome(rules,runtime)!=='lose')throw Error('Expected five-slot deadlock');const before=structuredClone(runtime),plan=planRescue(rules,runtime);if(plan.ids.join(',')!=='1,2')throw Error('Expected bound pair #1+#2');runtime=applyRescue(rules,runtime,plan);const afterRescue=structuredClone(runtime),remainingPath=[0,1,1,1];remainingPath.forEach(step);if(runtimeOutcome(rules,runtime)!=='win')throw Error('Rescue route did not win');
write('binding-rescue.proof.json',{purpose:'Temporary browser acceptance only; not a production default',levelId:bound.id,basicFiveSlotProof:proof,basePathColumnsOneBased:proof.path.map(c=>c+1),failurePathColumnsOneBased:failurePath.map(c=>c+1),rescuePairIds:plan.ids,beforeRescue:before,afterRescue,postRescuePathColumnsOneBased:remainingPath.map(c=>c+1),captureEvents:events,finalRuntime:runtime,outcome:'win'});
added.push(bound);
for(const level of added){const e={levelId:level.id,name:level.name,animalId:'animal-forest-001',sortOrder:level.order,enabled:true,archived:false,version:1,level,analysisSummary:null};e.proof=await createProof(level,level.referenceSolution.path);packageData.entries.push(e);}
write('temporary-extended-release.json',await backupArchivedPackage(packageData));
console.log(JSON.stringify({entries:packageData.entries.length,binding:bound.id,basicProof:proof.path,failureClicksOneBased:failurePath.map(c=>c+1),rescuedIds:plan.ids,postRescueClicksOneBased:remainingPath.map(c=>c+1),outcome:runtimeOutcome(rules,runtime)}));
