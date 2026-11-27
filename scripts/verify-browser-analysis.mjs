// Checks saved evidence from real browser interactions; does not drive a browser.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {analyzeLevel,context,scoreDifficulty} from '../packages/analysis/index.mjs';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8')),e='docs/acceptance-v0235/';
const before=read(e+'C-before.draft.json'),after=read(e+'C-after-replay.draft.json');assert.deepEqual(after,before);
assert.deepEqual(read(e+'C-after-edit-undo.draft.json'),read(e+'C-after-refresh.draft.json'));assert.deepEqual(read(e+'C-after-refresh.draft.json').level,before.level);
assert.deepEqual(read(e+'player-save-before.json'),read(e+'player-save-after.json'));
const r=read(e+'C-browser.analysis.json'),observations=read(e+'browser-frame-checks.json'),ctx=context(before.level);
assert.equal(observations.observedFrames.length,58);assert.equal(observations.checks.length,58);
for(let i=0;i<58;i++){const f=observations.observedFrames[i];assert.deepEqual(f,r.replay.frames[i]);assert.deepEqual(f.state,ctx.rules.validateSolution(ctx.initial,r.replay.path.slice(0,i),{total:ctx.total,capacity:5}).state);assert.equal(observations.checks[i].queueMatches,true);assert.equal(observations.checks[i].slotsMatch,true);}
for(const name of ['C-browser','C-custom-weights','C-budget-exhausted','C-branch-budget','C-quick','C-10-trials','C-100-trials','C-restored-deep','A-browser','B-browser']){
 const report=read(e+name+'.analysis.json'),letter=name[0],level=read(`examples/v0234-${letter}/level.level.json`);level.id=report.level.id;level.order=report.level.order;
 const generated=await analyzeLevel(level,report.config,report.proofSource==='current-proof'?{path:report.replay.path}:{});
 assert.deepEqual(generated,report,name+' browser worker differs from independent run');console.log('PASS actual browser export reproduced: '+name);
}
const partial=read(e+'C-cancelled.analysis.json');assert.equal(partial.status,'cancelled');assert.ok(partial.branches.coverage<1);assert.deepEqual(scoreDifficulty(partial.pressure,partial.branches,partial.config.weights),partial.score);
const unknown=read(e+'C-budget-exhausted.analysis.json');assert.equal(unknown.branches.coverage,0);assert.equal(unknown.score.value,null);assert.ok(unknown.branches.unknownOperations>0);
console.log('PASS: 58 browser UI frames; queue/slots; 10 exact worker report reproductions; cancellation; draft and player-save isolation.');
