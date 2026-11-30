import test from 'node:test';
import assert from 'node:assert/strict';
import {context,fingerprint,scoreDifficulty,branchMetrics,summarizeDecision} from '../packages/analysis/index.mjs';
import {scoreV2} from '../packages/difficulty-v2/score.mjs';
import {validateLevel} from '../packages/level-format/index.js';
import {read,num} from '../scripts/expert/art.mjs';
import {verifyParallel} from '../scripts/expert/verify.mjs';
import {selectionPolicy} from '../scripts/difficulty-v2/selection.mjs';
const dir='campaign/expert100-v2/',old='campaign/expert100/';
const rows=read(dir+'comparison.json'),original=read('public/expert100/release.json').payload,release=read('public/expert100-v2/release.json').payload;
test('dual campaign tables cover precisely the same 100 animals and stable IDs',()=>{
  assert.equal(rows.length,100);assert.equal(release.entries.length,100);
  assert.equal(new Set(rows.map(r=>r.animalId)).size,100);
  assert.deepEqual(release.animals,original.animals);assert.deepEqual(release.assets,original.assets);
  const baseline=rows.map(r=>({n:r.number,...read(dir+'baseline-v2/'+num(r.number)+'.json')}));
  assert.deepEqual(selectionPolicy(baseline),read(dir+'selection-policy.json'));
  const gaps=rows.filter(r=>r.historicalCoverage<1);assert.equal(gaps.length,11);
  assert.ok(gaps.every(r=>r.baselineCoverage>=r.historicalCoverage));
});
for(const [i,row] of rows.entries())test('V2 edition '+num(i+1)+' fingerprint, branch score, frozen board and shared-engine proof',async()=>{
  const stem=num(i+1),l=read(dir+'levels/'+stem+'.json'),r=read(dir+'reports/'+stem+'.json'),base=original.entries[i],next=release.entries[i];
  assert.equal(l.order,i+1);assert.equal(l.id,base.levelId);assert.equal(next.animalId,base.animalId);
  assert.deepEqual(l,next.level);assert.deepEqual(l.board,base.level.board);assert.deepEqual(l.palette,base.level.palette);
  assert.deepEqual(l.queue.flat().sort((a,b)=>a.id-b.id),base.level.queue.flat().sort((a,b)=>a.id-b.id));
  assert.equal(validateLevel(l).valid,true);assert.equal(next.version,base.version+Number(row.changed));
  if(!row.changed)assert.deepEqual(l,base.level);
  else {assert.notDeepEqual(l.queue,base.level.queue);assert.ok(row.gains.length>=2);}
  const proof=read(dir+'proofs/'+stem+'.json'),ctx=context(l);
  assert.deepEqual(proof,next.proof);assert.equal(proof.fingerprint,await fingerprint(l));
  assert.ok(ctx.rules.validateSolution(ctx.initial,proof.path,{capacity:5,total:ctx.total}).valid);
  assert.deepEqual(verifyParallel(l,proof.path),r.review.parallel);
  const v1=r.review.analysis,branches=branchMetrics(v1.decisions.map(summarizeDecision));
  assert.deepEqual(v1.branches,branches);assert.deepEqual(scoreDifficulty(v1.pressure,branches),v1.score);
  assert.deepEqual(scoreV2(r.result.evidence),r.result.score);
  assert.equal(read(old+'reports/'+stem+'.json').analysis.score.value,row.historicalV1);
  for(const s of [...r.review.simulations,r.result.evidence.lookahead]){assert.equal(s.runs,1000);assert.equal(s.winRate,s.wins/1000);}
  assert.equal(row.rawAfter,r.result.score.unrounded);assert.equal(row.rankAfter,1+rows.filter(o=>o.rawAfter>row.rawAfter).length);
});
