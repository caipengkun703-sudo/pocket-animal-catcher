import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {assertLevel} from '../../../packages/level-format/index.js';
import {createDraft} from '../../../packages/editor-model/index.js';
import {context} from '../../../packages/analysis/index.mjs';
import {activeEntries,createProof,backupArchivedPackage,readArchivedPackage} from '../../../packages/operations/model.mjs';
import {initialRuntime,runtimeFor,settleRuntime,runtimeOutcome,planRescue,applyRescue,assertRuntime} from '../../../packages/runtime-rescue/index.mjs';
import {DEFAULT_CONFIG} from '../../../packages/economy/config.mjs';
import {reduceEconomy} from '../../../packages/economy/model.mjs';
import {emptyPlayer} from '../../../packages/operations/model.mjs';

const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8'));
const write=(name,data)=>writeFileSync(new URL(name,import.meta.url),JSON.stringify(data,null,2)+'\n');
const level=read('../../v0236-acceptance/loss.json');
level.id='economy-repeat-failure';level.order=10;level.name='复活后再次失败验收（临时）';
level.board={width:4,height:4,cells:Array.from({length:16},(_,i)=>Math.floor(i/4))};
level.rules.bondMilestones=[];
level.queue=[
  Array.from({length:8},(_,i)=>({id:i+1,c:i<4?0:1,n:1})),
  Array.from({length:4},(_,i)=>({id:i+9,c:3,n:1})),
  Array.from({length:4},(_,i)=>({id:i+13,c:2,n:1})),
  []
];
delete level.referenceSolution;
assertLevel(level);
const ctx=context(level),baseProof=ctx.rules.solveLevel(ctx.initial,{budget:50000,capacity:5,total:16});
assert.equal(baseProof.status,'solved');assert.equal(baseProof.verified,true);
const baseReplay=ctx.rules.validateSolution(ctx.initial,baseProof.path,{capacity:5,total:16});assert.equal(baseReplay.valid,true);
level.referenceSolution={scope:'initial-queue-only',path:baseProof.path};
write('level.json',level);
const draft=createDraft({order:40,level,name:level.name,id:'draft-economy-repeat-failure-qa',now:'2026-11-28T15:00:00.000Z',source:{kind:'import',id:level.id,name:level.name,order:level.order}});
draft.targetPixels={min:16,max:16};write('draft.json',draft);

const rules=runtimeFor(level);let runtime=initialRuntime(level);const events=[];
function step(column){
  const picks=rules.selection(runtime.queue,runtime.slots,column);assert.ok(picks,'QA click must be legal');
  for(const p of picks){const index=runtime.slots.findIndex(ball=>!ball);runtime.slots[index]={...runtime.queue[p.c].shift(),serial:++runtime.serial,ready:true,running:false};}
  const result=settleRuntime(rules,runtime);runtime=result.state;events.push(...result.events);assertRuntime(runtime);
}
const firstFailurePath=[0,0,0,0,0];firstFailurePath.forEach(step);
assert.equal(runtimeOutcome(rules,runtime),'lose');assert.equal(runtime.slots.filter(Boolean).length,5);assert.equal(runtime.rescueSlots.filter(Boolean).length,0);
const beforeRescue=structuredClone(runtime),plan=planRescue(rules,runtime);assert.deepEqual(plan.ids,[1,2]);
runtime=applyRescue(rules,runtime,plan);const afterRescue=structuredClone(runtime);
assert.equal(runtimeOutcome(rules,runtime),'play');assert.equal(runtime.slots.filter(Boolean).length,3);assert.equal(runtime.rescueSlots.filter(Boolean).length,2);
const secondFailurePath=[0,0];secondFailurePath.forEach(step);
assert.equal(runtimeOutcome(rules,runtime),'lose');assert.equal(runtime.slots.filter(Boolean).length,5);assert.equal(runtime.rescueSlots.filter(Boolean).length,2);assert.equal(events.length,0);assert.equal(runtime.grid.filter(v=>v>=0).length,16);

const library=await readArchivedPackage(read('../extended/temporary-extended-release.json'));
assert.equal(library.entries.length,9);
const oldEntries=structuredClone(library.entries),entry={levelId:level.id,name:level.name,version:1,archived:false,level,analysisSummary:null};
entry.enabled=true;entry.animalId='animal-forest-001';entry.sortOrder=7;entry.proof=await createProof(level,baseProof.path);library.entries.push(entry);
assert.deepEqual(library.entries.slice(0,9),oldEntries);
const sorted=activeEntries(library);assert.equal(sorted.findIndex(e=>e.levelId===level.id),7);
write('temporary-release.json',await backupArchivedPackage(library));

// Verify actual operator lifecycle too: first failure is pending, completed ad
// moves two balls, the second full ordinary area causes one final deduction.
const config=structuredClone(DEFAULT_CONFIG),player=emptyPlayer();
for(const e of sorted.slice(0,7)){
  player.completed[e.levelId]={animalId:e.animalId,version:e.version,firstAt:'2026-11-28T15:00:00.000Z'};
  player.unlocked[e.animalId]={levelId:e.levelId,firstAt:'2026-11-28T15:00:00.000Z'};
}
const now=Date.parse('2026-11-28T15:00:00.000Z');let economy=null;
const dispatch=action=>{const update=reduceEconomy(economy,action,{config,library,player,now});economy=update.state;return update;};
dispatch({type:'begin',id:'repeat-failure-proof-session',levelId:level.id});
dispatch({type:'checkpoint',sessionId:economy.activeSessionId,runtime:beforeRescue,started:true});
dispatch({type:'fail',sessionId:economy.activeSessionId});assert.equal(economy.sessions[economy.activeSessionId].status,'rescue-pending');assert.equal(economy.energy.value,5);
const sessionId=economy.activeSessionId;
dispatch({type:'ad-begin',id:'repeat-failure-proof-ad',scene:'revive',sessionId});dispatch({type:'ad-state',id:'repeat-failure-proof-ad',state:'playing'});dispatch({type:'ad-state',id:'repeat-failure-proof-ad',state:'completed'});dispatch({type:'ad-claim',id:'repeat-failure-proof-ad'});
assert.equal(economy.sessions[sessionId].revives,1);assert.deepEqual(economy.sessions[sessionId].runtime,afterRescue);
dispatch({type:'checkpoint',sessionId,runtime,started:true});dispatch({type:'fail',sessionId});assert.equal(economy.sessions[sessionId].status,'lost');assert.equal(economy.energy.value,4);
dispatch({type:'finish',sessionId,status:'lost'});assert.equal(economy.energy.value,4);

write('proof.json',{
  purpose:'Temporary acceptance fixture. Shared-engine and economy execution only; browser operation evidence must be recorded separately.',
  levelId:level.id,pixels:16,balls:16,basicFiveSlotProof:baseProof,basicFiveSlotReplay:{valid:baseReplay.valid,reason:baseReplay.reason,steps:baseReplay.step},
  basePathColumnsOneBased:baseProof.path.map(c=>c+1),firstFailurePathColumnsOneBased:firstFailurePath.map(c=>c+1),rescuePairIds:plan.ids,
  beforeRescue,afterRescue,secondFailurePathColumnsOneBased:secondFailurePath.map(c=>c+1),afterSecondFailure:runtime,captureEvents:events,
  economyResult:{firstFailureEnergy:5,revives:economy.sessions[sessionId].revives,status:economy.sessions[sessionId].status,finalEnergy:economy.energy.value,energyCharged:economy.sessions[sessionId].energyCharged,settlementRows:economy.ledger.filter(row=>row.kind==='settlement').length},
  package:{entries:library.entries.length,displayPosition:8,sortOrder:entry.sortOrder,existingNineEntriesUnchanged:true}
});
console.log(JSON.stringify({levelId:level.id,basePathColumnsOneBased:baseProof.path.map(c=>c+1),firstFailurePathColumnsOneBased:firstFailurePath.map(c=>c+1),rescuePairIds:plan.ids,secondFailurePathColumnsOneBased:secondFailurePath.map(c=>c+1),finalStatus:economy.sessions[sessionId].status,energy:economy.energy.value,releaseEntries:library.entries.length,displayPosition:8}));
