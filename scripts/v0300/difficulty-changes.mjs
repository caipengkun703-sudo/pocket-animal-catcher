// Print native queue positions in player-facing one-based coordinates.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const read=async file=>JSON.parse(await readFile(file,'utf8'));
const output='docs/v0300-stage1/difficulty-v2';
const changes=[];
const roster=await read('campaign/v0300/stage1/roster.json');
const positions=level=>new Map(level.queue.flatMap((lane,c)=>lane.map((ball,r)=>[ball.id,{
  column:c+1,row:r+1,color:ball.c,capacity:ball.n,partner:ball.bond??null
}])));
for(const {animalId,name} of roster.samples){
  const old=await read('campaign/v0300/stage1/levels/'+animalId+'.json');
  const next=await read('campaign/v0300/difficulty-v2/selected/'+animalId+'.json');
  const a=positions(old.level),b=positions(next.level);
  const balls=[...a].sort(([i],[j])=>i-j).map(([id,before])=>{
    const after=b.get(id);
    assert(after && before.capacity===after.capacity && before.color===after.color);
    return {id,before,after};
  });
  assert.equal(a.size,b.size);
  changes.push({animalId,name,id:next.levelId,previousVersion:old.version,version:next.version,
    previousFingerprint:old.proof.fingerprint,fingerprint:next.proof.fingerprint,
    lanes:next.level.queue.map(c=>c.length),crossColumn:balls.filter(({before,after})=>before.column!==after.column).length,
    withinColumn:balls.filter(({before,after})=>before.column===after.column&&before.row!==after.row).length,
    configuredPairs:balls.filter(({id,after})=>after.partner!==null&&id<after.partner).map(({id,after})=>[id,after.partner]),
    dynamicTriggers:{before:old.level.rules.bondMilestones,after:next.level.rules.bondMilestones},balls});
}
await mkdir(output,{recursive:true});
await writeFile(output+'/queue-changes.json',JSON.stringify({positions:'从左到右、从队首开始，行列均从1计数',changes},null,2)+'\n');
