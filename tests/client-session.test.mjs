import test from 'node:test';
import assert from 'node:assert/strict';
import {createSessionCommands} from '../game/session-commands.mjs';
test('client session: simultaneous binding checkpoint and final settlement use committed revisions in order',async()=>{
  const s={id:'session',revision:4},seen=[];
  const command=createSessionCommands(()=>s,async a=>{seen.push(a);await Promise.resolve();assert.equal(a.expectedRevision,s.revision);s.revision++;return a;});
  await Promise.all([command('checkpoint'),command('checkpoint'),command('finish',{status:'won'})]);
  assert.deepEqual(seen.map(a=>a.expectedRevision),[4,5,6]);assert.equal(seen.at(-1).status,'won');
});
test('client session: failed write does not poison subsequent retry and never increments the local revision',async()=>{
  const s={id:'session',revision:2};let fail=true;
  const command=createSessionCommands(()=>s,async a=>{if(fail){fail=false;throw Error('write failed');}assert.equal(a.expectedRevision,2);s.revision++;});
  await assert.rejects(command('checkpoint'),/write failed/);await command('checkpoint');assert.equal(s.revision,3);
});
test('client session: old queued operation cannot mutate a newly started challenge',async()=>{
  let current={id:'old',revision:0},release;const blocker=new Promise(r=>release=r);const seen=[];
  const command=createSessionCommands(()=>current,async a=>{seen.push(a);await blocker;});
  const first=command('checkpoint');await Promise.resolve();const stale=command('finish');current={id:'new',revision:0};release();await first;
  await assert.rejects(stale,/已切换/);assert.equal(seen.length,1);
});
