import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './analysis-fixtures.mjs';
import {context,fingerprint} from '../packages/analysis/index.mjs';
import {assessDraftV2} from '../editor/src/difficulty-v2-assess.mjs';
import {createAnalysisSession} from '../editor/src/analysis-session.mjs';
import {simulate} from '../scripts/expert/measure.mjs';

const level=fixture(),ctx=context(level);
const input={level,path:ctx.rules.solveLevel(ctx.initial,{capacity:5,total:ctx.total}).path,
  revision:'fixture:7',seed:4321,runs:50,mode:'quick'};
test('V2 editor worker requires and replays the current complete proof before sampling',async()=>{
  for(const path of [null,[],input.path.slice(1),[...input.path,0]]){
    await assert.rejects(assessDraftV2({...input,path}));
  }
  await assert.rejects(assessDraftV2({...input,runs:0}));
  await assert.rejects(assessDraftV2({...input,seed:-1}));
});
test('V2 editor reports actual completed samples, the same seed streams and a current level fingerprint',async()=>{
  const phases=[],before=structuredClone(input);
  const r=await assessDraftV2(input,p=>phases.push(p.phase));
  assert.deepEqual(input,before);
  assert.equal(r.level.fingerprint,await fingerprint(input.level));
  assert.equal(r.level.revision,input.revision);assert.deepEqual(r.proof.path,input.path);
  assert.equal(r.score.version,'2.0.0');assert.equal(Object.keys(r.score.components).length,10);
  assert.equal(r.evidence.lookahead.runs,50);assert.deepEqual(r.evidence.simulations,simulate(level,input.seed,50));
  assert.ok(r.score.range[0]<=r.score.unrounded&&r.score.range[1]>=r.score.unrounded);
  assert.ok(phases.includes('分析合法分支'));assert.ok(typeof r.v1.value==='number');
});
test('V2 results cannot arrive after cancellation or a change to the current proof',()=>{
  let current='revision-1|path-0',completed=0;
  const worker=()=>({terminate(){this.stopped=true;}}),jobs=createAnalysisSession(()=>current);
  const a=worker();const t=jobs.start(a,()=>{},()=>completed++,assert.fail);
  current='revision-2|no-proof';
  a.onmessage({data:{token:t,type:'result',report:{value:99}}});assert.equal(completed,0);
  const b=worker();const u=jobs.start(b,()=>{},()=>completed++,assert.fail);assert.equal(a.stopped,true);
  jobs.stop();b.onmessage({data:{token:u,type:'result',report:{value:99}}});
  assert.equal(completed,0);assert.equal(b.stopped,true);
});
