import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {readDiagonalEntries} from '../diagonal-bonds/release-entries.mjs';
import {importTypeScript} from './difficulty-audit-save.mjs';

const phase=process.argv[2],out=process.env.ZOO_AUDIT_OUT??'docs/v0300-stage2/audit';
assert(['baseline','final'].includes(phase));
mkdirSync(out,{recursive:true});
const now=Date.UTC(2026,11,7,4),sha=data=>createHash('sha256').update(data).digest('hex');
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const {practiceFlag,CapturePractice}=await importTypeScript('wechat-minigame/src/capture-practice.ts');
const formal=await readDiagonalEntries(),get=phase==='baseline'?formal:await (await import('./stage2-content.mjs')).readOfficialEntries();
const baseCatalog=JSON.parse(readFileSync('assets/cartoon-gallery/catalog.json')).animals;
const zooCatalog=phase==='baseline'?[]:JSON.parse(readFileSync('campaign/v0300/stage2/roster.json')).animals.map(a=>({...a,categoryId:'zoo',category:'动物园动物'}));
const art=new Map([...baseCatalog,...zooCatalog].map(a=>[a.animalId,a]));
const playable=get.map(e=>({...e,...Object.fromEntries(['name','categoryId','category','caption','displayNumber'].map(k=>[k,art.get(e.animalId)[k]]))}));
const sound='animal-catcher.wechat.preferences.sound.v1',music='animal-catcher.wechat.preferences.music.v1';
let serial=0;
const create=store=>new OperationsSession(playable,store,{catalogAnimals:playable,now:()=>now,makeId:()=>phase+'-acceptance-'+ ++serial});
const check=result=>assert(result.ok,result.message);
const open=(s,e)=>check(s.start(e.levelId));
const play=(s,path)=>{for(const column of path)check(s.pick(column));};
const stats=s=>({inventory:structuredClone(s.stats.inventory),completed:[...s.stats.completed],collected:[...s.stats.collected],energy:s.getEnergy().value});
const snap=(file,map)=>writeFileSync(join(out,file),gzipSync(JSON.stringify([...map]),{level:9}));
const read=file=>new Map(JSON.parse(gunzipSync(readFileSync(join(out,file)))));
const metadata={fixture:'Generated local acceptance data using official challenge and settlement APIs at a fixed time; no real player identifiers.'};
const record=json=>writeFileSync(join(out,phase+'-save.json'),JSON.stringify({...metadata,...json},null,2)+'\n');
const preferences=map=>[map.get(music),map.get(sound),map.get(practiceFlag)];
if(phase==='baseline'){
  const map=new Map(),session=create(map);
  // These exact preferences are the persisted values used by the shipped sound switches.
  map.set(music,'off');map.set(sound,'on');
  const practice=new CapturePractice(map,()=>{},()=>'practice-proof-audit',()=>now);
  assert(practice.skip());assert.equal(map.get(practiceFlag),'skipped');
  let priorEnergy;
  for(const [i,e] of playable.entries()){
    if(i===5){
      // Exercise an actual inventory debit and energy settlement; the migration must keep both.
      open(session,e);check(session.pick(e.proof.path[0]));priorEnergy=session.getEnergy().value;
      check(session.tool('extra'));check(session.exitChallenge());
      assert.equal(session.getEnergy().value,priorEnergy-1);
    }
    open(session,e);
    if(i===99){
      const split=Math.floor(e.proof.path.length/2);
      play(session,e.proof.path.slice(0,split));
      snap('legacy-mid-100.json.gz',map);
      play(session,e.proof.path.slice(split));
    }else play(session,e.proof.path);
    assert.equal(session.outcome,'win');
    assert.equal(session.stats.completed.length,i+1);
  }
  snap('legacy-after-100.json.gz',map);
  const current=stats(session);
  assert.equal(current.completed.length,100);assert.equal(current.collected.length,100);
  assert.equal(current.energy,priorEnergy-1);
  const files=['legacy-mid-100.json.gz','legacy-after-100.json.gz'].map(name=>({name,bytes:readFileSync(join(out,name)).length,sha256:sha(readFileSync(join(out,name)))}));
  record({sourceCommit:'447f2d84a7703c3d8304528badb28680c3d3ebd5',formalWins:100,realNonProtectedExit:1,extraToolUses:1,energy:current.energy,inventory:current.inventory,preferences:preferences(map),files});
  console.log('Recorded original 100 wins, 1 energy debit and 1 extra-slot inventory debit; active/final snapshots saved.');
}else{
  const mid=read('legacy-mid-100.json.gz'),end=read('legacy-after-100.json.gz');
  const oldReport=JSON.parse(readFileSync(join(out,'baseline-save.json')));
  const pre=create(mid);
  assert.equal(pre.stats.completed.length,99);assert.equal(pre.stats.collected.length,99);
  assert(pre.resumable);check(pre.resume());
  assert.equal(pre.challenge.levelId,formal[99].levelId);
  assert.equal(pre.challenge.version,formal[99].version);
  assert.equal(pre.getEnergy().value,oldReport.energy);
  const initialBoard=structuredClone(pre.runtime);
  play(pre,formal[99].proof.path.slice(Math.floor(formal[99].proof.path.length/2)));
  assert.equal(pre.outcome,'win');assert.equal(pre.stats.completed.length,100);
  const proofRestore={resumedId:formal[99].levelId,savedGridCells:initialBoard.grid.length,savedSerial:initialBoard.serial,completedAfterFinish:pre.stats.completed.length};
  const session=create(end),before=stats(session);
  assert.deepEqual(stats(pre),before);
  assert.equal(before.energy,oldReport.energy);assert.deepEqual(before.inventory,oldReport.inventory);
  assert.deepEqual(preferences(end),oldReport.preferences);assert.deepEqual(preferences(mid),oldReport.preferences);
  assert.deepEqual(before.completed,formal.map(e=>e.levelId));assert.deepEqual(before.collected,formal.map(e=>e.animalId));
  const zoo=playable.slice(100);assert.equal(zoo.length,25);
  assert.equal(session.isUnlocked(zoo[0].levelId),true);
  assert.equal(zoo.slice(1).some(e=>session.isUnlocked(e.levelId)),false);
  assert.equal(zoo.some(e=>before.collected.includes(e.animalId)),false);
  const milestones=[];
  for(const [i,e] of zoo.entries()){
    open(session,e);play(session,e.proof.path);
    assert.equal(session.outcome,'win');assert(session.firstCatch);
    assert.equal(session.stats.collected.length,101+i);
    assert.equal(session.stats.completed.length,101+i);
    const choices=session.getMilestones('zoo');
    assert.equal(choices.length,5);
    for(const prize of choices){assert.equal(prize.collected,i+1);assert.equal(prize.status,prize.count<=i+1?'available':'locked');}
    if((i+1)%5===0)milestones.push({unique:i+1,rewards:choices});
    if(i+1<zoo.length)assert(session.isUnlocked(zoo[i+1].levelId));
  }
  const won=stats(session),last=zoo.at(-1);
  open(session,last);play(session,last.proof.path);
  assert.equal(session.firstCatch,false);
  assert.deepEqual(stats(session),won);
  const again=create(end);assert(!again.resumable);
  assert.equal(won.collected.length,125);assert.equal(won.completed.length,125);
  assert.deepEqual(stats(again),won);assert.deepEqual(preferences(end),oldReport.preferences);
  assert.deepEqual(won.inventory,oldReport.inventory);assert.equal(won.energy,oldReport.energy);
  const training=new CapturePractice(end,()=>{},()=>'local-test',()=>now);
  assert(!training.shouldOffer(again.hasFormalProgress));
  const rewardStore=new Map(end),rewardSession=create(rewardStore),expectedInventory={...won.inventory};
  for(const {id,reward} of rewardSession.getMilestones('zoo')){
    check(rewardSession.claimMilestone(id));
    for(const [tool,count] of Object.entries(reward.tools??{}))expectedInventory[tool]+=count;
  }
  assert.deepEqual(rewardSession.stats.inventory,expectedInventory);
  const rewardReopen=create(rewardStore);
  assert(rewardReopen.economy.badges.includes('zoo-collector'));
  assert(rewardReopen.getMilestones('zoo').every(m=>m.status==='claimed'));
  for(const prize of rewardReopen.getMilestones('zoo'))assert.equal(rewardReopen.claimMilestone(prize.id).ok,false);
  assert.deepEqual(rewardReopen.stats.inventory,expectedInventory);
  record({legacyMidChallenge:proofRestore,zooRewards:{counts:[5,10,15,20,25],awardEnabledByOriginalConfig:true,secondClaimBlockedAfterRestart:true,inventoryAfterFivePrizes:expectedInventory},oldCompletedCarried:100,oldCollectionsCarried:100,zooAnimalsInitiallyUncollected:25,initiallyAccessibleZooLevels:1,
    firstAccessibleZoo:zoo[0].levelId,lastLevel:last.levelId,orderTransitions:25,
    firstWinsWithFirstCatch:25,repeatFinalFirstCatch:false,completed:won.completed.length,collected:won.collected.length,
    energyBefore:before.energy,energyAfter:won.energy,inventoryBefore:before.inventory,inventoryAfter:won.inventory,
    preferences:preferences(end),musicSetting:preferences(end)[0],soundSetting:preferences(end)[1],practiceSetting:preferences(end)[2],
    entireSaveSurvivesSecondRestart:true,checkpoints:milestones});
  console.log('100→101→125 passed in official session. Restored original active/final saves, preserved preferences, assets and duplicate protection.');
}
