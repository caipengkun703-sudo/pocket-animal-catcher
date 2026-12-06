import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {simulatePolicies} from '../v0251/common.mjs';

const dir='campaign/v0300/stage1/';
const {samples}=JSON.parse(await readFile(dir+'roster.json','utf8'));
const rows=[];
for(const {name,animalId} of samples){
  const path=dir+'levels/'+animalId+'.json';
  const before=JSON.parse(execFileSync('git',['show','7cb5ea2:'+path],{encoding:'utf8'}));
  const after=JSON.parse(await readFile(path,'utf8'));
  const {queue:oldQueue,...oldBoard}=before.level;
  const {queue:newQueue,...newBoard}=after.level;
  assert.deepEqual(newBoard,oldBoard);
  const balls=lanes=>lanes.flat().sort((a,b)=>a.id-b.id);
  assert.deepEqual(balls(newQueue),balls(oldQueue));
  const lengths=newQueue.map(lane=>lane.length);
  assert(Math.max(...lengths)-Math.min(...lengths)<=1);
  const seed=811672+after.sortOrder;
  const test=level=>simulatePolicies(level,seed,200,['random','release-slots']);
  const row={animalId,name,oldLanes:oldQueue.map(lane=>lane.length),newLanes:lengths,
    unchangedBoardAndBalls:true,oldFingerprint:before.proof.fingerprint,newFingerprint:after.proof.fingerprint,
    seed,before:test(before.level),after:test(after.level)};
  console.log(name,JSON.stringify(row.newLanes),row.after.map(s=>s.wins+'/'+s.runs).join(' '));rows.push(row);
}
await writeFile('docs/v0300-stage1/queue-review/comparison.json',JSON.stringify(rows,null,2)+'\n');
