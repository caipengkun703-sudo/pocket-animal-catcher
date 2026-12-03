// Reapply the ten column taps that reproduced the original phone photograph.
// Persisted prior wins unlock the stage; every action on 005 is a touch on the built client.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {context,transition} from '../../packages/analysis/index.mjs';
import {readReleaseEntries} from '../build.mjs';
import {openHost} from './operations-host.mjs';

const entries=await readReleaseEntries(),entry=entries[4],prior=entries.slice(0,4);
const output=resolve('docs/v0262.1/diagonal/black-bear');
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
const report={levelId:entry.levelId,animalId:entry.animalId,fingerprint:entry.proof.fingerprint,
  environment:'Windows Chrome '+browser.version()+' / offline WeChat Canvas host, emulated touch',
  originalScreen:{captured:74,total:488,occupied:4,queue:33},touches:[],screens:[],steps:[],errors:[]};
const seed={version:1,stats:{completed:prior.map(e=>e.levelId),collected:prior.map(e=>e.animalId),
  inventory:{undo:3,extra:3,grab:2,net:0}},active:null};
const host=await openHost(browser,{seed,output,report});
const columns=[2,2,1,2,1,3,3,4,3,2],game=context(entry.level);
function inspect(queue){
  return queue.map(lane=>lane.map(b=>[b.id,b.c,b.n,b.bond??null,b.pendingBond??null]));
}
let expected=game.initial;
async function verify(turn,column,allowed){
  const runtime=(await host.session()).runtime;
  assert.deepEqual(inspect(runtime.queue),inspect(expected.q));
  assert.deepEqual(runtime.grid,expected.a);
  for(const lane of runtime.queue)for(const b of lane){
    if(b.bond!=null)assert(!lane.some(other=>other.id===b.bond),'active vertical pair');
  }
  const remaining=runtime.grid.filter(c=>c>=0).length;
  report.steps.push({turn,column,allowed,remaining,captured:game.total-remaining,
    occupied:runtime.slots.filter(Boolean).length,queue:runtime.queue.flat().length,
    visible:inspect(runtime.queue).map(lane=>lane.slice(0,3))});
}
try{
  await host.tap('开始捕捉');await host.label('捕捉槽位');await verify(0,null,null);
  for(const [i,column] of columns.entries()){
    if(game.rules.outcome(expected,5)!=='play')break;
    const allowed=Boolean(game.rules.topPairColumns(expected,column-1,5));
    if(allowed)expected=transition(game,expected,column-1).state;
    await host.pick(column-1);await verify(i+1,column,allowed);
  }
  await host.page.waitForTimeout(600);await host.shot('after-reproduction-input');
  assert.deepEqual(report.errors,[]);report.passed=true;
}finally{
  await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n');
  await host.close();await browser.close();
}
