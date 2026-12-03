// Validates saved evidence from actual browser interactions. This script does
// not launch, automate, or replay a browser, and never rewrites source evidence.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DEFAULT_CONFIG,TOOLS} from '../packages/economy/config.mjs';
import {assertEconomy} from '../packages/economy/model.mjs';
import {assertRuntime,runtimeFor,runtimeOutcome} from '../packages/runtime-rescue/index.mjs';
import {activeEntries,readArchivedPackage} from '../packages/operations/model.mjs';

const root=new URL('../',import.meta.url),directory='docs/acceptance-v0237/browser/';
const records=new Map(),inputs=new Map(),checks=[];
function raw(path){const bytes=readFileSync(new URL(path,root));inputs.set(path,{path,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});return bytes.toString('utf8');}
function read(name){if(!records.has(name))records.set(name,JSON.parse(raw(directory+name)));return records.get(name);}
async function check(id,evidence,verify){try{const details=await verify();checks.push({id,status:'passed',evidence,details:details??null});}catch(error){checks.push({id,status:'failed',evidence,error:error.message});}}
const names=readdirSync(new URL(directory,root)).filter(n=>n.endsWith('.json')).sort();
for(const name of names)read(name);
const record=name=>read(name+'.json'),live=balls=>balls.filter(Boolean);
const ordinary=['grid','queue','slots','rescueSlots'];
const snapshots=names.map(n=>[n,read(n)]).filter(([,r])=>r.scope);

await check('recorded-state-validity',snapshots.map(([n])=>n),()=>{
  for(const [name,r] of snapshots){
    assertEconomy(r.economy);assertRuntime(r.session.runtime);
    assert.equal(r.animationAudit.duplicatePixels,0,name+' duplicate capture pixel counter');
    assert.equal(r.slots.length,r.session.runtime.slots.length,name+' normal slot count');
    assert.equal(r.rescueSlots.length,2,name+' separate rescue slot count');
    for(const key of ordinary){
      if(name==='33-active-exit.json'&&key==='slots'){
        // Exiting cancels the visible arrival task after its stable runtime was
        // saved. This explicit observed difference is presentation state only.
        assert.equal(r.session.status,'exited');assert.equal(r.done,true);
        const {ready:visibleReady,...visible}=r.slots[0],{ready:savedReady,...saved}=r.session.runtime.slots[0];
        assert.equal(visibleReady,false);assert.equal(savedReady,true);assert.deepEqual(visible,saved);assert.deepEqual(r.slots.slice(1),r.session.runtime.slots.slice(1));
      }else assert.deepEqual(r[key],r.session.runtime[key],name+' visible '+key+' differs from loaded session');
    }
    if(name!=='49-cross-tab-rejected.json')assert.deepEqual(r.session,r.economy.sessions[r.session.id],name+' loaded session differs from committed snapshot');
  }
  return {snapshotCount:snapshots.length,duplicatePixelCounters:0,scope:'Snapshots include intentional stale loaded session in record 49; it is checked separately.',presentationDifferences:[{file:'33-active-exit.json',path:'slots[0].ready',visible:false,persisted:true,reason:'Exit cancels visual arrival after saving the stable runtime; all other ball fields are identical.'}]};
});
await check('inventory-use-decrements-after-success',['06-protected-win.json','07-tool-undo.json','08-tools-used.json','09-tool-win.json'],()=>{
  const before=record('06-protected-win'),undo=record('07-tool-undo'),used=record('08-tools-used'),win=record('09-tool-win');
  assert.deepEqual(before.economy.inventory,{undo:3,extra:3,grab:3,net:3});
  assert.deepEqual(undo.economy.inventory,{undo:2,extra:2,grab:3,net:3});assert.equal(undo.slots.length,6);
  assert.deepEqual(used.economy.inventory,{undo:2,extra:2,grab:2,net:2});assert.deepEqual(win.economy.inventory,used.economy.inventory);
  const ledger=used.economy.ledger.filter(r=>r.kind==='tool-use'&&r.sessionId===used.session.id);
  assert.equal(ledger.length,4);assert.deepEqual(ledger.map(r=>r.tool).sort(),TOOLS.slice().sort());for(const entry of ledger)assert.equal(entry.amount,-1);
  assert.equal(win.session.status,'won');assert.equal(win.session.energyCharged,0);assert.equal(win.session.usedTools,true);
  return {initial:before.economy.inventory,afterFourSuccessfulTools:used.economy.inventory,distinctUsageRecords:ledger.length};
});
await check('advert-failure-cancellation-and-one-reward',['15-rescue-win.json','16-ad-closed.json','17-ad-load-failure.json','18-ad-play-failure.json','19-ad-completed.json'],()=>{
  let previous=record('15-rescue-win');const result=[];
  for(const [name,state] of [['16-ad-closed','closed'],['17-ad-load-failure','load-failed'],['18-ad-play-failure','play-failed'],['19-ad-completed','completed']]){
    const current=record(name),newReceipts=Object.values(current.economy.ads).filter(r=>!previous.economy.ads[r.id]);assert.equal(newReceipts.length,1);
    const ad=newReceipts[0],ledger=current.economy.ledger.filter(r=>r.id===ad.id);assert.equal(ad.state,state);assert.equal(ad.scene,'undo');assert.equal(ad.claimed,state==='completed');
    if(state==='completed'){assert.equal(ledger.length,1);assert.equal(ledger[0].kind,'ad-tool');assert.deepEqual(ledger[0].tools,{undo:1});assert.equal(current.economy.inventory.undo,previous.economy.inventory.undo+1);}
    else{assert.equal(ledger.length,0);assert.deepEqual(current.economy.inventory,previous.economy.inventory);assert.deepEqual(current.economy.ledger,previous.economy.ledger);}
    for(const tool of TOOLS.filter(t=>t!=='undo'))assert.equal(current.economy.inventory[tool],previous.economy.inventory[tool]);
    result.push({receiptId:ad.id,state:ad.state,claimed:ad.claimed,rewardRows:ledger.length});previous=current;
  }return result;
});
await check('two-rescue-slots-refresh-and-parallel-zones',['11-rescue-pending.json','12-revived-two-slots.json','13-rescue-refreshed.json','14-mixed-rescue-progress.json','15-rescue-win.json'],()=>{
  const before=record('11-rescue-pending'),revived=record('12-revived-two-slots'),restored=record('13-rescue-refreshed'),mixed=record('14-mixed-rescue-progress'),win=record('15-rescue-win');
  assert.equal(before.session.status,'rescue-pending');assert.equal(live(before.slots).length,5);assert.equal(live(before.rescueSlots).length,0);
  assert.equal(revived.session.id,before.session.id);assert.equal(revived.session.status,'revived');assert.equal(revived.session.revives,1);assert.equal(live(revived.slots).length,3);assert.deepEqual(live(revived.rescueSlots).map(b=>b.id),[1,2]);assert.deepEqual(revived.grid,before.grid);
  assert.equal(revived.economy.energy.value,before.economy.energy.value);assert.deepEqual(restored.session.runtime,revived.session.runtime);
  const events=mixed.animationAudit.events;assert.equal(events.length,3);assert.deepEqual([...new Set(events.map(e=>e.zone))].sort(),['normal','rescue']);assert.equal(new Set(events.map(e=>e.ballId)).size,3);assert.ok(mixed.animationAudit.observations.some(o=>o.balls===3));
  assert.equal(win.session.status,'won');assert.equal(win.session.energyCharged,0);assert.equal(win.animationAudit.duplicatePixels,0);assert.equal(new Set(win.animationAudit.events.map(e=>e.pixel)).size,win.animationAudit.events.length);assert.equal(live(win.rescueSlots).length,0);
  assert.equal(runtimeOutcome(runtimeFor(win.session.level),win.session.runtime),'win');
  return {normalOccupiedBefore:5,normalOccupiedAfter:3,rescueOccupiedAfter:2,firstMixedBurstBalls:3,wholeRunPeakBalls:win.animationAudit.peakBalls,remainingPixels:win.grid.filter(c=>c>=0).length};
});
await check('bound-pair-keeps-references-through-rescue',['38-bound-pair-rescued.json','40-bound-rescue-win.json'],()=>{
  const rescued=record('38-bound-pair-rescued'),win=record('40-bound-rescue-win'),[a,b]=rescued.rescueSlots;
  assert.equal(a.id,b.bond);assert.equal(b.id,a.bond);assert.equal(live(rescued.slots).length,3);assert.equal(rescued.session.revives,1);
  assert.equal(win.session.id,rescued.session.id);assert.equal(win.session.status,'won');assert.equal(runtimeOutcome(runtimeFor(win.session.level),win.session.runtime),'win');assert.equal(win.animationAudit.duplicatePixels,0);
  const events=win.animationAudit.events;assert.equal(new Set(events.map(e=>e.pixel)).size,events.length);for(const ball of [a,b])assert.ok(events.some(e=>e.zone==='rescue'&&e.ballId===ball.id));
  return {rescuedIds:[a.id,b.id],bidirectionalBinding:true,peakConcurrentBalls:win.animationAudit.peakBalls,engineOutcome:'win'};
});
await check('second-failure-finalizes-once-after-revive',['41-repeat-rescue-before.json','42-revived-final-failure.json'],()=>{
  const before=record('41-repeat-rescue-before'),after=record('42-revived-final-failure');assert.equal(before.session.id,after.session.id);assert.equal(before.session.status,'revived');assert.equal(before.session.revives,1);assert.equal(after.session.status,'lost');assert.equal(after.session.revives,1);assert.equal(after.session.reviveLimit,1);assert.equal(after.session.energyCharged,1);
  assert.equal(after.economy.energy.value,before.economy.energy.value-1);assert.equal(after.economy.activeSessionId,null);assert.equal(runtimeOutcome(runtimeFor(after.session.level),after.session.runtime),'lose');
  const settlements=after.economy.ledger.filter(r=>r.kind==='settlement'&&r.sessionId===after.session.id);assert.equal(settlements.length,1);assert.equal(settlements[0].energy,-1);
  const rewards=after.economy.ledger.filter(r=>r.kind==='revive'&&r.sessionId===after.session.id);assert.equal(rewards.length,1);
  return {energyBefore:before.economy.energy.value,energyAfter:after.economy.energy.value,reviveRewards:rewards.length,finalSettlements:settlements.length};
});
await check('preview-cannot-change-official-player',['46-official-before-preview.json','47-preview-win.json','48-official-after-preview.json'],()=>{
  const before=record('46-official-before-preview'),preview=record('47-preview-win'),after=record('48-official-after-preview');assert.equal(preview.scope,'preview');assert.equal(preview.session.status,'won');assert.equal(preview.session.chargeable,false);assert.equal(preview.session.energyCharged,0);
  for(const key of ['inventory','sessions','ledger','signIn','milestones','badges','ads','adDays','activeSessionId','migration','energy'])assert.deepEqual(after.state[key],before.state[key],key+' changed by preview');assert.deepEqual(after.player,before.player);
  const changedKeys=Object.keys(before.state).filter(k=>JSON.stringify(before.state[k])!==JSON.stringify(after.state[k]));assert.deepEqual(changedKeys.sort(),['clock','revision']);assert.ok(after.state.clock>=before.state.clock);assert.ok(after.state.revision>before.state.revision);
  return {officialInventoryUnchanged:true,playerUnchanged:true,sessionsUnchanged:true,ledgerUnchanged:true,expectedReadMetadataDifferences:changedKeys};
});
await check('stale-board-rejected-then-refresh-restores-progress',['49-cross-tab-rejected.json','50-cross-tab-restored.json','51-cross-tab-win.json'],()=>{
  const old=record('49-cross-tab-rejected'),saved=old.economy.sessions[old.session.id],restored=record('50-cross-tab-restored'),win=record('51-cross-tab-win');
  assert.equal(old.session.revision,1);assert.equal(saved.revision,2);assert.notDeepEqual(old.grid,saved.runtime.grid);assert.equal(restored.session.id,old.session.id);assert.equal(restored.session.revision,saved.revision);assert.deepEqual(restored.session.runtime,saved.runtime);
  assert.equal(win.session.id,old.session.id);assert.equal(win.session.status,'won');assert.equal(runtimeOutcome(runtimeFor(win.session.level),win.session.runtime),'win');
  return {oldLoadedRevision:old.session.revision,persistedRevision:saved.revision,restoredRevision:restored.session.revision,finalOutcome:'win'};
});
await check('temporary-catalog-restored-to-no-active-levels',['52-archived-test-release.json'],async()=>{
  const library=await readArchivedPackage(record('52-archived-test-release'));assert.equal(activeEntries(library).length,0);assert.equal(library.animals.length,100);assert.equal(library.categories.length,4);assert.ok(library.entries.length>=10);assert.ok(library.entries.every(e=>!e.enabled));
  return {activeLevels:0,archivedLevels:library.entries.filter(e=>e.archived).length,disabledLevels:library.entries.length,animals:library.animals.length,categories:library.categories.length};
});
await check('default-operations-parameters-restored',['53-restored-default-config.json'],()=>{
  const actual=record('53-restored-default-config'),{revision:actualRevision,...actualValues}=actual,{revision:defaultRevision,...defaultValues}=DEFAULT_CONFIG;assert.deepEqual(actualValues,defaultValues);assert.ok(actualRevision>=defaultRevision);
  return {parametersMatchDefaults:true,expectedRevisionDifference:{actual:actualRevision,default:defaultRevision}};
});
await check('recorded-full-test-log-complete',['../final/11-test-final.log','../final/11-test-final.command.json'],()=>{
  const text=raw('docs/acceptance-v0237/final/11-test-final.log'),command=JSON.parse(raw('docs/acceptance-v0237/final/11-test-final.command.json'));
  assert.equal(command.command,'npm.cmd test');assert.equal(command.exitCode,0);assert.equal(command.log,'11-test-final.log');assert.ok(command.seconds>0);
  const count=name=>{const m=text.match(new RegExp('^.*?\\b'+name+' (\\d+)\\s*$','m'));assert.ok(m,'Missing '+name+' summary');return Number(m[1]);};
  assert.equal(count('tests'),490);assert.equal(count('pass'),490);for(const name of ['fail','cancelled','skipped','todo'])assert.equal(count(name),0);assert.match(text,/duration_ms\s+\d+(?:\.\d+)?/);
  const successfulTestLines=text.split(/\r?\n/).filter(line=>/^\s*✔ /.test(line));assert.equal(successfulTestLines.length,490);
  return {tests:490,pass:490,fail:0,cancelled:0,skipped:0,todo:0,individualPassedTestLines:successfulTestLines.length};
});
// Include the relevant screenshots in the integrity manifest; this checks their
// presence and file bytes, not the appearance of individual image pixels.
await check('supporting-screenshots-present',['07-tool-undo.jpg','12-revived-two-slots.jpg','14-mixed-rescue-progress.jpg','23-mobile-inventory.jpg','38-bound-pair-rescued.jpg','39-mobile-bound-rescue.jpg','40-mobile-bound-win.jpg','42-revived-final-failure.jpg','47-preview-win.jpg','49-cross-tab-rejected.jpg','52-restored-empty-catalog.jpg','53-operations-config.jpg'],()=>{
  const names=['07-tool-undo.jpg','12-revived-two-slots.jpg','14-mixed-rescue-progress.jpg','23-mobile-inventory.jpg','38-bound-pair-rescued.jpg','39-mobile-bound-rescue.jpg','40-mobile-bound-win.jpg','42-revived-final-failure.jpg','47-preview-win.jpg','49-cross-tab-rejected.jpg','52-restored-empty-catalog.jpg','53-operations-config.jpg'];
  for(const name of names){raw(directory+name);assert.ok(inputs.get(directory+name).bytes>1000,name+' is missing/truncated');}return {screenshots:names.length,visualAppearanceNotReinterpreted:true};
});
const failed=checks.filter(c=>c.status==='failed');
const report={format:'animal-catcher-browser-evidence-verification',version:1,verifiedAt:new Date().toISOString(),status:failed.length?'failed':'passed',method:'Independent assertions over existing actual browser JSON observations, screenshots and executed test log; this command does not drive or rerun a browser.',sourceEvidenceModified:false,checks,summary:{passed:checks.length-failed.length,failed:failed.length,recordedBrowserSnapshots:snapshots.length},inputs:[...inputs.values()].sort((a,b)=>a.path.localeCompare(b.path)),limitations:['Screenshot presence and SHA-256 are checked; visual appearance is covered by the recorded human-facing browser workflow, not image recognition here.','Clock and global save revision may advance during explicit backup reads; protected gameplay, inventory and collection fields are compared exactly.','This script verifies the recorded 490-test execution log; it does not run npm test or a production build.']};
writeFileSync(new URL('docs/acceptance-v0237/browser-verification.json',root),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({status:report.status,...report.summary,report:'docs/acceptance-v0237/browser-verification.json',failed:failed.map(c=>({id:c.id,error:c.error}))},null,2));
if(failed.length)process.exitCode=1;
