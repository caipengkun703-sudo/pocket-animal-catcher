import assert from 'node:assert/strict';
import {build} from 'esbuild';

async function importTypeScript(entry){
  const {outputFiles}=await build({entryPoints:[entry],bundle:true,platform:'node',format:'esm',write:false});
  return import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
}

export async function auditUpgrade(previous,next){
  const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
  const items=entries=>entries.map(e=>({...e,name:e.level.name,displayNumber:e.sortOrder,caption:''}));
  const oldItems=items(previous),newItems=items(next);
  const result=[];
  for(const [i,old] of oldItems.entries()){
    // Each independent journal contains an earned collection and an unfinished, different animal.
    const finished=oldItems[(i+1)%oldItems.length],store=new Map();
    let serial=0;
    const make=records=>new OperationsSession(records,store,{reviewAnimals:records,makeId:()=>`audit-${++serial}`,now:()=>1796590800000});
    const oldSession=make(oldItems),check=move=>assert.equal(move.ok,true,move.message);
    check(oldSession.start(finished.levelId));
    for(const column of finished.proof.path)check(oldSession.pick(column));
    assert.equal(oldSession.outcome,'win');assert(oldSession.stats.collected.includes(finished.animalId));
    check(oldSession.start(old.levelId));
    const split=Math.floor(old.proof.path.length/2);
    for(const column of old.proof.path.slice(0,split))check(oldSession.pick(column));
    const previousId=oldSession.challenge.id,checkpoint=structuredClone(oldSession.runtime),assets=structuredClone(oldSession.stats);
    const energy=oldSession.getEnergy().value;
    const upgraded=make(newItems);
    assert(upgraded.resumable);check(upgraded.resume());
    assert.equal(upgraded.challenge.id,previousId);assert.equal(upgraded.entry.version,old.version);
    assert.deepEqual(upgraded.runtime,checkpoint);assert.deepEqual(upgraded.stats,assets);
    for(const column of old.proof.path.slice(split))check(upgraded.pick(column));
    assert.equal(upgraded.outcome,'win');assert.equal(upgraded.challenge,null);
    assert(upgraded.stats.collected.includes(finished.animalId)&&upgraded.stats.collected.includes(old.animalId));
    assert.deepEqual(upgraded.stats.inventory,assets.inventory);assert.equal(upgraded.getEnergy().value,energy);
    const reopened=make(newItems);assert.deepEqual(reopened.stats,upgraded.stats);
    check(reopened.start(old.levelId));assert.equal(reopened.challenge.version,newItems[i].version);
    assert.deepEqual(reopened.challenge.level.queue,newItems[i].level.queue);
    result.push({animalId:old.animalId,oldVersion:old.version,newVersion:newItems[i].version,savedAtStep:split,
      resumedOriginalChallenge:true,oldWinCommittedAndPersisted:true,earnedCollections:upgraded.stats.collected,
      energyBefore:energy,energyAfter:upgraded.getEnergy().value,inventoryUnchanged:true,newChallengeUsesNewQueue:true});
  }
  return result;
}

export {importTypeScript};
