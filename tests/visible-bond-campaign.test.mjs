import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readAcceptedEntries,readVisibleEntries,releaseDigest} from '../scripts/visible-bonds/release-entries.mjs';
import {candidateQueue,inspectPairs,relocateEndpoints} from '../scripts/visible-bonds/rearrange.mjs';
import {readArchivedPackage} from '../packages/operations/model.mjs';
import {validateLevel} from '../packages/visible-bonds/protocol.mjs';

test('every migrated production queue preserves the previously released players, boards and bond identities',async()=>{
  const [old,now]=await Promise.all([readAcceptedEntries(),readVisibleEntries()]);
  assert.equal(now.length,100);
  for(const [i,entry] of now.entries()){
    const before=old[i];
    assert.equal(entry.levelId,before.levelId);assert.equal(entry.animalId,before.animalId);
    assert.deepEqual(entry.level.board,before.level.board);assert.deepEqual(entry.level.palette,before.level.palette);
    const ordered=q=>q.flat().sort((a,b)=>a.id-b.id);
    assert.deepEqual(ordered(entry.level.queue),ordered(before.level.queue));
    assert.deepEqual(entry.level.rules.bondMilestones,before.level.rules.bondMilestones);
    assert.equal(validateLevel(entry.level).valid,true);
    assert.equal(entry.proof.fingerprint,releaseDigest(entry.level));
    const pairs=inspectPairs(entry.level.queue);
    assert.ok(pairs.every(p=>p.distance<=3&&p.a.column!==p.b.column));
    if(i<3)assert.equal(entry.proof.fingerprint,before.proof.fingerprint);
    else assert.equal(entry.level.rules.bondPolicy,'visible-distance-3-v1');
  }
});

test('archived release verifies its historical proofs and matches the frozen distance-policy catalog',async()=>{
  const pkg=JSON.parse(await readFile(new URL('../public/visible-bonds/release.json',import.meta.url)));
  const library=await readArchivedPackage(pkg);
  const entries=await readVisibleEntries();
  assert.deepEqual(library.entries,entries);
});

test('a necessary endpoint reposition preserves unrelated balls and always accepts the same seeded proposal',async()=>{
  const {level}= (await readAcceptedEntries())[19];
  const input=structuredClone(level.queue),unbound=q=>q.map(c=>c.filter(b=>b.bond===undefined).map(b=>b.id));
  assert.ok(inspectPairs(input).some(p=>p.distance>3));
  for(const move of [candidateQueue,relocateEndpoints]){
    const result=move(input,20001);
    assert.ok(result);assert.deepEqual(result,move(input,20001));assert.deepEqual(input,level.queue);
    assert.deepEqual(unbound(result),unbound(input));assert.ok(inspectPairs(result).every(p=>p.distance<=3));
  }
});
