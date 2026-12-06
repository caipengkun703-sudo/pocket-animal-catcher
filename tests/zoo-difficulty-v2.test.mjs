import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareZooContent} from '../wechat-minigame/zoo-content.mjs';
import {packStage,openStage} from '../wechat-minigame/packed-level.mjs';
import {validateLevel} from '../packages/visible-bonds/protocol.mjs';
import {verifyProof} from '../packages/operations/model.mjs';
import {auditUpgrade} from '../scripts/v0300/difficulty-audit-save.mjs';

const read=async path=>JSON.parse(await readFile(new URL('../'+path,import.meta.url),'utf8'));
const roster=await read('campaign/v0300/stage1/roster.json');
const entries=directory=>Promise.all(roster.samples.map(s=>read(directory+'/'+s.animalId+'.json')));
const baseline=await entries('campaign/v0300/stage1/levels');
const revised=await entries('campaign/v0300/difficulty-v2/selected');

test('difficulty preview packages the exact five verified queues and existing artwork',async()=>{
  const previous=await prepareZooContent();
  const current=await prepareZooContent({difficulty:true});
  assert.deepEqual(current.images,previous.images);
  assert.deepEqual(current.entries.map(s=>s.levelId),previous.entries.map(s=>s.levelId));
  for(const [i,stage] of current.entries.entries()){
    assert.equal(stage.version,baseline[i].version+1);
    assert.equal(stage.fingerprint,revised[i].proof.fingerprint);
    assert.notEqual(stage.fingerprint,previous.entries[i].fingerprint);
    assert.deepEqual(openStage(packStage(stage)).level,revised[i].level);
    assert(!('proof' in stage) && !('referenceSolution' in stage.level));
    assert(validateLevel(stage.level).valid);
    assert(await verifyProof(revised[i]));
  }
});

test('difficulty preview preserves every pixel, ball ID, capacity and four-lane distribution',()=>{
  const balls=level=>level.queue.flat().map(({id,c,n})=>[id,c,n]).sort((a,b)=>a[0]-b[0]);
  for(const [i,entry] of revised.entries()){
    const original=baseline[i];
    assert.equal(entry.animalId,original.animalId);assert.equal(entry.sortOrder,original.sortOrder);
    assert.deepEqual(entry.level.board,original.level.board);
    assert.deepEqual(entry.level.palette,original.level.palette);
    assert.deepEqual(balls(entry.level),balls(original.level));
    const counts=entry.level.queue.map(lane=>lane.length);
    assert.equal(counts.length,4);assert(Math.max(...counts)-Math.min(...counts)<=1);
  }
});

test('old zoo challenges settle with their pinned boards; new challenges load revised queues',async()=>{
  const cases=await auditUpgrade(baseline,revised);
  assert.equal(cases.length,5);
  assert(cases.every(row=>row.oldWinCommittedAndPersisted && row.newChallengeUsesNewQueue));
});
